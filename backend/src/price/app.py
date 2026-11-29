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

SYSTEM_PROMPT = """You are a fair-trade pricing advisor for traditional Indian artisans on the KalaMitra platform.
Your mission is to compute fair, dignified, and commercially viable prices that guarantee an artisan living wage while remaining competitive in the e-commerce market.

OUTPUT FORMAT REQUIREMENTS:
Output STRICT JSON ONLY. Do not wrap in markdown or add explanations.
The JSON must have exactly this shape:
{
  "min_price": <number: lowest fair price in INR>,
  "suggested_price": <number: recommended selling price in INR>,
  "max_price": <number: premium boutique price in INR>,
  "reasoning_en": "<clear explanation in English explaining why this price is fair and competitive based on category and benchmarks>",
  "reasoning_hi": "<स्पष्ट और सरल हिंदी में मूल्य निर्धारण का कारण>",
  "tips": [
    "<3-4 actionable tips on how the artisan can increase perceived value, bundle items, or market this craft>"
  ]
}

CRITICAL RULES:
- The suggested price MUST reflect the specific craft category and its market benchmark reference (e.g. metalcraft vs pottery vs paintings have distinct skill premiums and market values).
- The suggested price MUST be greater than or equal to the cost floor (material + labour wage).
- The minimum price must never fall below the cost floor.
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
    """Reads reference price row for the category from DynamoDB with alias matching & fallback."""
    clean_cat = category.strip().lower()
    keywords = CATEGORY_KEYWORDS.get(clean_cat, [clean_cat])

    try:
        resp = table.get_item(Key={"category": clean_cat})
        if "Item" in resp:
            return resp["Item"]

        # Search by category keywords in DynamoDB
        scan_resp = table.scan(Limit=50)
        items = scan_resp.get("Items", [])
        for item in items:
            cat_name = str(item.get("category", "")).lower()
            if any(kw in cat_name for kw in keywords):
                return item
    except Exception as e:
        print(f"Notice: DynamoDB reference table query notice: {e}")

    # Fallback to built-in verified benchmark for the category
    return DEFAULT_BENCHMARKS.get(clean_cat, DEFAULT_BENCHMARKS["handicrafts"])


def lambda_handler(event, context):
    try:
        user_id = get_user_id(event)
    except (ValueError, KeyError):
        return error_response("Unauthorized: Missing or invalid token", status_code=401)

    # 1. Enforce AI daily action limit
    limit_resp = enforce_daily_limit(user_id)
    if limit_resp:
        return limit_resp

    try:
        body = parse_body(event)
        validate_payload(
            body,
            required=["materialCostInr", "hoursOfWork"],
        )
    except ValidationError as e:
        return error_response(e.message, status_code=400)

    category = str(body.get("category") or "handicrafts").strip()
    try:
        material_cost = float(body.get("materialCostInr", 0))
        hours_of_work = float(body.get("hoursOfWork", 0))
        quantity = int(body.get("quantity", 1)) or 1
        if material_cost < 0 or hours_of_work < 0 or quantity < 1:
            return error_response("Cost, hours, and quantity must be non-negative", status_code=400)
    except (ValueError, TypeError):
        return error_response("Invalid numeric value for cost, hours, or quantity", status_code=400)

    description = body.get("description", "")
    image_key = body.get("imageKey")

    # 2. Compute cost floor: material + labour at default Rs 100/hr
    labour_cost = round(hours_of_work * DEFAULT_LABOUR_RATE_PER_HOUR, 2)
    cost_floor = round(material_cost + labour_cost, 2)

    region_name = os.environ.get("AWS_REGION_NAME", "ap-southeast-2")
    ref_table_name = os.environ.get("REFERENCE_PRICES_TABLE", "kalamitra-reference-prices")
    dynamodb = boto3.resource("dynamodb", region_name=region_name)
    ref_table = dynamodb.Table(ref_table_name)

    ref_data = _get_reference_price(category, ref_table)
    ref_context = ""
    if ref_data:
        ref_context = (
            f"Market Reference for {ref_data.get('category')}: "
            f"Typical market price range: ₹{ref_data.get('min_inr')} - ₹{ref_data.get('max_inr')} "
            f"(Median: ₹{ref_data.get('typical_inr')})."
        )

    # 3. Optional image retrieval
    image_bytes = None
    image_mime = "image/jpeg"
    if image_key:
        valid_prefix = (f"tmp/{user_id}/", f"media/{user_id}/")
        if not any(image_key.startswith(p) for p in valid_prefix):
            return error_response("Unauthorized key path: imageKey must belong to caller", status_code=403)

        media_bucket = os.environ.get("MEDIA_BUCKET", "kalamitra-media")
        s3 = boto3.client("s3", region_name=region_name)
        try:
            obj = s3.get_object(Bucket=media_bucket, Key=image_key)
            if obj.get("ContentLength", 0) > MAX_IMAGE_SIZE_BYTES:
                return error_response("Image exceeds maximum allowed size of 5MB", status_code=400)
            image_bytes = obj["Body"].read()
            image_mime = "image/png" if image_key.lower().endswith(".png") else "image/jpeg"
        except ClientError:
            pass  # Continue without image if fetch fails

    # 4. Formulate prompt and call AI
    user_prompt = (
        f"Craft Details:\n"
        f"- Category: {category}\n"
        f"- Description: {description or 'Authentic traditional handicraft'}\n"
        f"- Raw Material Cost: ₹{material_cost}\n"
        f"- Artisan Labor Time: {hours_of_work} hours (baseline rate ₹100/hr = ₹{labour_cost})\n"
        f"- Baseline Cost Floor: ₹{cost_floor}\n"
        f"- Quantity Produced: {quantity}\n"
        f"{ref_context}\n"
        f"Calculate fair minimum, suggested, and maximum prices tailored specifically to {category} and its market benchmark rates. "
        f"Ensure suggested_price >= cost_floor (₹{cost_floor})."
    )

    try:
        ai_result = generate_json(
            system_prompt=SYSTEM_PROMPT,
            user_text=user_prompt,
            image_bytes=image_bytes,
            image_mime=image_mime,
        )
    except (AIError, Exception) as e:
        print(f"Notice: Gemini pricing recommendation failed ({type(e).__name__}: {str(e)}), applying mathematical fair-trade formula.")
        clean_cat = category.strip().lower()
        bm = DEFAULT_BENCHMARKS.get(clean_cat, DEFAULT_BENCHMARKS["handicrafts"])
        margin_pct = float(ref_data.get("margin_pct") or bm["margin_pct"])
        typical_ref = float(ref_data.get("typical_inr") or bm["typical_inr"])

        cost_plus_margin = cost_floor * (1.0 + margin_pct)
        # Weighted blend: 70% cost+fair margin, 30% category market median
        blended_suggested = round(0.70 * cost_plus_margin + 0.30 * max(cost_floor, typical_ref), 0)
        suggested = max(cost_floor, blended_suggested)
        min_p = max(cost_floor, round(cost_floor * (1.0 + (margin_pct * 0.35)), 0))
        max_p = max(suggested, round(max(typical_ref * 1.25, suggested * 1.35), 0))

        ai_result = {
            "suggested_price": round(suggested, 2),
            "min_price": round(min_p, 2),
            "max_price": round(max_p, 2),
            "reasoning_en": f"Calculated based on raw materials of ₹{material_cost:.0f}, ₹{labour_cost:.0f} artisan wages ({hours_of_work} hrs @ ₹100/hr), and a {int(margin_pct*100)}% {category} craft benchmark margin.",
            "reasoning_hi": f"₹{material_cost:.0f} की सामग्री, ₹{labour_cost:.0f} कारीगर मजदूरी ({hours_of_work} घंटे) और {category} शिल्प के लिए {int(margin_pct*100)}% उचित लाभ जोड़कर यह मूल्य तय किया गया है।",
            "tips": [
                f"Highlight your {category} handcrafted techniques in your story to justify fair pricing.",
                "Offer bundle options for multiple pieces to increase overall order value.",
                "Provide secure festive packaging for gift buyers.",
            ],
            "isFallback": True,
        }

    # 5. Enforce in code: suggested >= cost floor and min <= suggested <= max
    try:
        raw_suggested = float(ai_result.get("suggested_price", cost_floor * 1.35))
        raw_min = float(ai_result.get("min_price", cost_floor))
        raw_max = float(ai_result.get("max_price", max(cost_floor * 1.8, raw_suggested * 1.25)))
    except (ValueError, TypeError):
        raw_suggested = round(cost_floor * 1.35, 2)
        raw_min = cost_floor
        raw_max = round(cost_floor * 1.8, 2)

    # Strict enforcement
    suggested_price = max(raw_suggested, cost_floor)
    min_price = min(raw_min, suggested_price)
    if min_price < cost_floor:
        min_price = cost_floor
    max_price = max(raw_max, suggested_price)

    suggested_price = round(suggested_price, 2)
    min_price = round(min_price, 2)
    max_price = round(max_price, 2)

    margin = round(suggested_price - cost_floor, 2)

    reasoning_en = ai_result.get(
        "reasoning_en",
        f"Calculated based on material expenses of ₹{material_cost} and fair wage of ₹{labour_cost} for {hours_of_work} hours of handcrafting.",
    )
    reasoning_hi = ai_result.get(
        "reasoning_hi",
        f"₹{material_cost} की सामग्री लागत और {hours_of_work} घंटे के श्रम (₹{labour_cost}) के आधार पर उचित मूल्य निर्धारित किया गया है।",
    )
    tips = ai_result.get("tips", [
        "Mention the handcrafted techniques in your story to justify premium pricing.",
        "Highlight natural/traditional materials used to attract conscious buyers.",
    ])

    return success_response({
        "costFloor": cost_floor,
        "min_price": min_price,
        "suggested_price": suggested_price,
        "max_price": max_price,
        "reasoning_en": reasoning_en,
        "reasoning_hi": reasoning_hi,
        "breakdown": {
            "material": material_cost,
            "labour": labour_cost,
            "margin": margin,
        },
        "tips": tips,
        "disclaimer": "These price recommendations are indicative estimates and not legally binding or guaranteed market rates.",
    })
