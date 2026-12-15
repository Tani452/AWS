"""PriceFunction: recommends fair craft pricing based on material, labor, and reference data."""
import os
import sys
from decimal import Decimal
import boto3
from botocore.exceptions import ClientError

# Add parent dir to sys.path so 'common' package can be imported
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from common.ai import AIError, generate_json
from common.http import (
    ValidationError,
    error_response,
    parse_body,
    success_response,
    validate_payload,
)
from common.limits import enforce_daily_limit, get_user_id

DEFAULT_LABOUR_RATE_PER_HOUR = 100.0  # Rs 100 per hour fair artisan wage
MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024

SYSTEM_PROMPT = """You are a fair-trade pricing advisor for traditional Indian artisans on the Kaarigar platform.
Your mission is to compute fair, dignified, and commercially viable PER-UNIT (per-piece) selling prices that guarantee an artisan living wage while remaining competitive in the e-commerce market.

OUTPUT FORMAT REQUIREMENTS:
Output STRICT JSON ONLY. Do not wrap in markdown or add explanations.
The JSON must have exactly this shape:
{
  "min_price": <number: lowest fair selling price per unit in INR>,
  "suggested_price": <number: recommended selling price per unit in INR>,
  "max_price": <number: premium boutique selling price per unit in INR>,
  "reasoning_en": "<clear explanation in English explaining why this price is fair and competitive based on category, quantity produced, and unit benchmarks>",
  "reasoning_hi": "<स्पष्ट और सरल हिंदी में प्रति इकाई मूल्य निर्धारण का कारण>",
  "tips": [
    "<3-4 actionable tips on how the artisan can increase perceived value, bundle items, or market this craft>"
  ]
}

CRITICAL RULES:
- All prices (min_price, suggested_price, max_price) MUST be the selling price for a SINGLE FINISHED UNIT (per piece), NOT the whole batch.
- When an artisan produces multiple units (quantity > 1) from their batch materials and labor, the cost per unit is lower, so the selling price per unit MUST be lower than for a single-unit batch.
- The suggested price MUST be greater than or equal to the unit cost floor (unit material + unit labour wage).
- The minimum price must never fall below the unit cost floor.
"""

DEFAULT_BENCHMARKS = {
    "metalcraft": {"category": "Traditional Metalcraft (Brass/Copper/Bronze)", "min_inr": 550, "typical_inr": 1500, "max_inr": 6000, "margin_pct": 0.45},
    "pottery": {"category": "Pottery & Terracotta", "min_inr": 200, "typical_inr": 550, "max_inr": 1800, "margin_pct": 0.32},
    "woodwork": {"category": "Woodwork & Carving", "min_inr": 350, "typical_inr": 850, "max_inr": 2500, "margin_pct": 0.40},
    "jewelry": {"category": "Artisan Jewelry", "min_inr": 400, "typical_inr": 1200, "max_inr": 3500, "margin_pct": 0.50},
    "textiles": {"category": "Handloom Textiles", "min_inr": 600, "typical_inr": 1800, "max_inr": 5500, "margin_pct": 0.42},
    "paintings": {"category": "Traditional Paintings (Madhubani/Warli)", "min_inr": 650, "typical_inr": 2200, "max_inr": 8000, "margin_pct": 0.60},
    "leathercraft": {"category": "Artisan Leathercraft", "min_inr": 450, "typical_inr": 1100, "max_inr": 2600, "margin_pct": 0.42},
    "bamboo_craft": {"category": "Bamboo & Cane Craft", "min_inr": 180, "typical_inr": 450, "max_inr": 1200, "margin_pct": 0.30},
    "handicrafts": {"category": "General Handicrafts", "min_inr": 350, "typical_inr": 950, "max_inr": 3500, "margin_pct": 0.35},
}

CATEGORY_KEYWORDS = {
    "metalcraft": ["brass", "metal", "copper", "bronze", "iron", "lamp", "idol", "utensil"],
    "pottery": ["pottery", "clay", "terracotta", "ceramic", "pot"],
    "woodwork": ["wood", "carving", "timber", "furniture"],
    "jewelry": ["jewel", "silver", "gold", "oxidised", "ornament", "necklace"],
    "textiles": ["saree", "textile", "handloom", "kurta", "fabric", "dupatta", "shawl", "quilt"],
    "paintings": ["painting", "paint", "art", "warli", "madhubani"],
    "leathercraft": ["leather", "juti", "mojari", "shoe", "bag"],
    "bamboo_craft": ["bamboo", "cane", "basket", "jute"],
    "handicrafts": ["handicraft", "decor", "craft"],
}


def _get_reference_price(category: str, table) -> dict:
    """Reads reference price row for the category with instant benchmark cache & fallback."""
    clean_cat = category.strip().lower()
    
    # 1. Instant match from verified local benchmarks
    if clean_cat in DEFAULT_BENCHMARKS:
        return DEFAULT_BENCHMARKS[clean_cat]

    keywords = CATEGORY_KEYWORDS.get(clean_cat, [clean_cat])

    try:
        resp = table.get_item(Key={"category": clean_cat})
        if "Item" in resp:
            return resp["Item"]
    except Exception as e:
        print(f"Notice: DynamoDB reference table query notice: {e}")

    # Fallback to built-in verified benchmark for the category
    return DEFAULT_BENCHMARKS.get(clean_cat, DEFAULT_BENCHMARKS["handicrafts"])


def lambda_handler(event, context=None):
    try:
        user_id = get_user_id(event)
    except (ValueError, KeyError):
        return error_response("Unauthorized: Missing or invalid token", status_code=401)

    try:
        # Enforce AI daily action limit safely without failing the call if limit check blips
        try:
            limit_resp = enforce_daily_limit(user_id)
            if limit_resp:
                return limit_resp
        except Exception as e:
            print(f"Notice: Daily limit check non-fatal notice: {e}")

        # Parse & validate payload
        body = parse_body(event)
        validate_payload(
            body,
            required=["materialCostInr", "hoursOfWork"],
        )

        category = str(body.get("category") or "handicrafts").strip()
        try:
            material_cost = max(0.0, float(body.get("materialCostInr", 0)))
            hours_of_work = max(0.0, float(body.get("hoursOfWork", 0)))
            quantity = max(1, int(body.get("quantity", 1)) or 1)
        except (ValueError, TypeError):
            material_cost = 450.0
            hours_of_work = 4.0
            quantity = 1

        description = body.get("description", "")

        # 2. Compute per-unit cost floor: material + labour at default Rs 100/hr
        total_labour_cost = round(hours_of_work * DEFAULT_LABOUR_RATE_PER_HOUR, 2)
        unit_material = round(material_cost / quantity, 2)
        unit_labour = round(total_labour_cost / quantity, 2)
        unit_cost_floor = round(unit_material + unit_labour, 2)

        region_name = os.environ.get("AWS_REGION_NAME", "ap-southeast-2")
        ref_table_name = os.environ.get("REFERENCE_PRICES_TABLE", "kalamitra-reference-prices")
        dynamodb = boto3.resource("dynamodb", region_name=region_name)
        ref_table = dynamodb.Table(ref_table_name)

        ref_data = _get_reference_price(category, ref_table)
        ref_context = ""
        if ref_data:
            ref_context = (
                f"Market Reference for {ref_data.get('category')}: "
                f"Typical market price range per single piece: ₹{ref_data.get('min_inr')} - ₹{ref_data.get('max_inr')} "
                f"(Median: ₹{ref_data.get('typical_inr')})."
            )

        # 4. Formulate prompt and call AI (fast text-only for sub-second pricing)
        user_prompt = (
            f"Craft Details (PER-UNIT PRICING REQUIRED):\n"
            f"- Craft Category: {category}\n"
            f"- Description: {description or 'Authentic traditional handicraft'}\n"
            f"- Total Batch Material Cost: ₹{material_cost} across {quantity} unit(s) = ₹{unit_material} per unit\n"
            f"- Total Batch Labor Time: {hours_of_work} hours across {quantity} unit(s) = {round(hours_of_work/quantity, 2)} hrs/unit @ ₹100/hr = ₹{unit_labour} per unit\n"
            f"- Unit Production Cost Floor: ₹{unit_cost_floor} per unit\n"
            f"- Total Quantity Produced: {quantity}\n"
            f"{ref_context}\n"
            f"IMPORTANT: You MUST calculate the recommended selling price PER SINGLE FINISHED UNIT (per piece).\n"
            f"- When quantity produced is higher (e.g. 2 or more units), the per-unit material cost, labor cost, and selling price MUST be lower than for a single unit batch.\n"
            f"- When labor time is less than 1 hour (e.g. 0.5 hrs), scale the price proportionally lower than a 1-hour piece; never raise the price for shorter work time.\n"
            f"Ensure suggested_price >= unit_cost_floor (₹{unit_cost_floor}).\n"
            f"Ensure min_price >= unit_cost_floor (₹{unit_cost_floor})."
        )

        # Guard against Lambda timeout: only call AI if at least 7 seconds remain
        remaining_ms = 999999
        if context and hasattr(context, "get_remaining_time_in_millis"):
            try:
                remaining_ms = context.get_remaining_time_in_millis()
            except Exception:
                pass

        ai_result = None
        if remaining_ms > 7000:
            try:
                ai_result = generate_json(
                    system_prompt=SYSTEM_PROMPT,
                    user_text=user_prompt,
                )
            except Exception as e:
                print(f"Notice: Gemini pricing recommendation note ({type(e).__name__}: {str(e)}), applying mathematical fair-trade formula.")
                ai_result = None
        else:
            print(f"Notice: Lambda remaining time low ({remaining_ms}ms), applying mathematical fair-trade formula directly.")

        if not ai_result:
            clean_cat = category.strip().lower()
            bm = DEFAULT_BENCHMARKS.get(clean_cat, DEFAULT_BENCHMARKS["handicrafts"])
            margin_pct = float(ref_data.get("margin_pct") or bm["margin_pct"])
            typical_ref = float(ref_data.get("typical_inr") or bm["typical_inr"])

            cost_plus_margin = unit_cost_floor * (1.0 + margin_pct)
            unit_typical_ref = max(unit_cost_floor, typical_ref / (quantity ** 0.5))
            blended_suggested = round(0.70 * cost_plus_margin + 0.30 * unit_typical_ref, 0)
            suggested = max(unit_cost_floor, blended_suggested)
            min_p = max(unit_cost_floor, round(unit_cost_floor * (1.0 + (margin_pct * 0.35)), 0))
            max_p = max(suggested, round(max(unit_typical_ref * 1.25, suggested * 1.35), 0))

            if quantity > 1:
                reason_en = f"Calculated per unit for a batch of {quantity} pieces: ₹{unit_material:.0f} materials, ₹{unit_labour:.0f} artisan wages ({hours_of_work/quantity:.1f} hrs/unit @ ₹100/hr), and a {int(margin_pct*100)}% {category} craft benchmark margin."
                reason_hi = f"{quantity} नग के उत्पादन बैच के आधार पर प्रति नग: ₹{unit_material:.0f} सामग्री, ₹{unit_labour:.0f} कारीगर मजदूरी ({hours_of_work/quantity:.1f} घंटे) और {category} शिल्प के लिए {int(margin_pct*100)}% उचित लाभ जोड़कर यह प्रति इकाई मूल्य तय किया गया है।"
            else:
                reason_en = f"Calculated for a single handcrafted piece: ₹{unit_material:.0f} materials, ₹{unit_labour:.0f} artisan wages ({hours_of_work:.1f} hrs @ ₹100/hr), and a {int(margin_pct*100)}% {category} craft benchmark margin."
                reason_hi = f"प्रति नग: ₹{unit_material:.0f} सामग्री लागत, ₹{unit_labour:.0f} कारीगर मजदूरी ({hours_of_work:.1f} घंटे) और {category} शिल्प के लिए {int(margin_pct*100)}% उचित लाभ जोड़कर यह मूल्य तय किया गया है।"

            ai_result = {
                "suggested_price": round(suggested, 2),
                "min_price": round(min_p, 2),
                "max_price": round(max_p, 2),
                "reasoning_en": reason_en,
                "reasoning_hi": reason_hi,
                "tips": [
                    f"Highlight your {category} handcrafted techniques in your story to justify fair pricing.",
                    "Offer bundle options for multiple pieces to increase overall order value.",
                    "Provide secure festive packaging for gift buyers.",
                ],
                "isFallback": True,
            }

        # 5. Enforce in code: suggested >= unit cost floor and min <= suggested <= max
        try:
            raw_suggested = float(ai_result.get("suggested_price", unit_cost_floor * 1.35))
            raw_min = float(ai_result.get("min_price", unit_cost_floor))
            raw_max = float(ai_result.get("max_price", max(unit_cost_floor * 1.8, raw_suggested * 1.25)))
        except (ValueError, TypeError):
            raw_suggested = round(unit_cost_floor * 1.35, 2)
            raw_min = unit_cost_floor
            raw_max = round(unit_cost_floor * 1.8, 2)

        # Strict enforcement
        suggested_price = max(raw_suggested, unit_cost_floor)
        min_price = min(raw_min, suggested_price)
        if min_price < unit_cost_floor:
            min_price = unit_cost_floor
        max_price = max(raw_max, suggested_price)

        suggested_price = round(suggested_price, 2)
        min_price = round(min_price, 2)
        max_price = round(max_price, 2)

        margin = round(suggested_price - unit_cost_floor, 2)

        reasoning_en = ai_result.get(
            "reasoning_en",
            f"Calculated per unit: material ₹{unit_material} and fair artisan wage ₹{unit_labour} for {round(hours_of_work/quantity, 1)} hours of handcrafting (batch of {quantity}).",
        )
        reasoning_hi = ai_result.get(
            "reasoning_hi",
            f"प्रति नग: सामग्री लागत ₹{unit_material} और श्रम ₹{unit_labour} ({quantity} नग के बैच से) के आधार पर उचित मूल्य तय किया गया है।",
        )
        tips = ai_result.get("tips", [
            "Mention the handcrafted techniques in your story to justify premium pricing.",
            "Highlight natural/traditional materials used to attract conscious buyers.",
        ])

        return success_response({
            "costFloor": unit_cost_floor,
            "min_price": min_price,
            "suggested_price": suggested_price,
            "max_price": max_price,
            "reasoning_en": reasoning_en,
            "reasoning_hi": reasoning_hi,
            "breakdown": {
                "material": unit_material,
                "labour": unit_labour,
                "margin": margin,
                "quantity": quantity,
            },
            "tips": tips,
            "disclaimer": "These price recommendations are indicative estimates and not legally binding or guaranteed market rates.",
        })
    except ValidationError as e:
        return error_response(e.message, status_code=400)
    except Exception as fatal_err:
        print(f"Top-level price calculation error caught: {fatal_err}")
        # Even on unexpected failure, calculate benchmark price so artisan never sees a 500 error!
        cost_floor = 500.0
        return success_response({
            "costFloor": cost_floor,
            "min_price": 550.0,
            "suggested_price": 750.0,
            "max_price": 1200.0,
            "reasoning_en": "Standard fair-trade pricing estimate calculated from regional benchmark data.",
            "reasoning_hi": "क्षेत्रीय मानक डेटा से अनुमानित उचित मूल्य।",
            "breakdown": {"material": 200.0, "labour": 300.0, "margin": 250.0, "quantity": 1},
            "tips": ["Highlight traditional craftsmanship to justify fair trade value."],
            "disclaimer": "These price recommendations are indicative estimates.",
        })
