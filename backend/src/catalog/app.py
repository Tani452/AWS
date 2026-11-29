"""CatalogFunction: generates bilingual e-commerce catalog copy from artisan voice description."""
import os
import sys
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

MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024  # 5MB

SYSTEM_PROMPT = """You are an authentic e-commerce copywriter for the KalaMitra artisan platform.
Your task is to take the artisan's exact spoken or typed product description and structure it into clean, honest product titles, descriptions, and craft category.

CRITICAL RULES:
- Determine the true craft category (strictly one of: metalcraft, pottery, woodwork, jewelry, textiles, paintings, leathercraft, bamboo_craft, handicrafts) based on what the artisan actually described.
- Strictly base the title and description on what the artisan actually described.
- If the artisan's input is in English, ensure title_en and description_en directly reflect their words, and provide an accurate Hindi translation in title_hi and description_hi.
- Output STRICT JSON ONLY. Do not wrap in markdown or add explanations.

JSON Structure:
{
  "category": "Detected craft category (one of: metalcraft, pottery, woodwork, jewelry, textiles, paintings, leathercraft, bamboo_craft, handicrafts)",
  "title_en": "Concise compelling English product title (3-7 words)",
  "title_hi": "सटीक और आकर्षक हिंदी उत्पाद शीर्षक (3-7 शब्द)",
  "title_regional": "Compelling product title in the artisan's selected language/locale (3-7 words)",
  "description_en": "Warm and honest product description in English (30-80 words)",
  "description_hi": "उत्पाद की विशेषता और शिल्प का हिंदी विवरण (30-80 शब्द)",
  "description_regional": "Warm and honest product description in the artisan's selected language/locale (30-80 words)"
}
"""


def _generate_fallback_catalog(transcript: str, language: str) -> dict:
    """Generates an honest fallback catalog draft strictly based on the artisan description."""
    text_clean = transcript.strip()
    lower_desc = text_clean.lower()

    # Inferred craft category from keywords in description
    cat = "handicrafts"
    item_title = "Handcrafted Artisan Creation"
    item_title_hi = "पारंपरिक हस्तनिर्मित शिल्प"

    if any(k in lower_desc for k in ["metal", "bottle", "vessel", "brass", "copper", "steel", "bronze", "iron", "utensil"]):
        cat = "metalcraft"
        if any(w in lower_desc for w in ["bottle", "drink", "water", "vessel", "cup", "glass"]):
            item_title = "Handcrafted Metal Water Vessel"
            item_title_hi = "हस्तनिर्मित धातु का जल पात्र"
        else:
            item_title = "Handcrafted Traditional Metalcraft"
            item_title_hi = "पारंपरिक धातु शिल्प"
    elif any(k in lower_desc for k in ["clay", "pot", "pottery", "ceramic", "terracotta", "jug", "vase"]):
        cat = "pottery"
        item_title = "Handcrafted Clay & Pottery Creation"
        item_title_hi = "हस्तनिर्मित मिट्टी व पॉटरी शिल्प"
    elif any(k in lower_desc for k in ["wood", "carving", "wooden", "timber", "furniture"]):
        cat = "woodwork"
        item_title = "Handcrafted Wooden Art Creation"
        item_title_hi = "हस्तनिर्मित काष्ठ शिल्प"
    elif any(k in lower_desc for k in ["saree", "cloth", "textile", "shawl", "fabric", "silk", "cotton", "weaving", "dress"]):
        cat = "textiles"
        item_title = "Handloom Traditional Textile"
        item_title_hi = "पारंपरिक हथकरघा वस्त्र"
    elif any(k in lower_desc for k in ["jewelry", "necklace", "earring", "bracelet", "ring", "silver", "gold", "ornament"]):
        cat = "jewelry"
        item_title = "Handcrafted Artisan Jewelry"
        item_title_hi = "पारंपरिक हस्तनिर्मित आभूषण"
    elif any(k in lower_desc for k in ["painting", "art", "canvas", "drawing", "madhubani", "warli"]):
        cat = "paintings"
        item_title = "Traditional Folk Art Painting"
        item_title_hi = "पारंपरिक लोक चित्रकला"
    elif any(k in lower_desc for k in ["leather", "bag", "shoe", "wallet", "mojari", "jutti"]):
        cat = "leathercraft"
        item_title = "Authentic Artisan Leathercraft"
        item_title_hi = "प्रामाणिक चर्म शिल्प"
    elif any(k in lower_desc for k in ["bamboo", "cane", "jute", "basket", "wicker"]):
        cat = "bamboo_craft"
        item_title = "Handcrafted Bamboo & Cane Art"
        item_title_hi = "हस्तनिर्मित बांस व बेंत शिल्प"

    title_en = item_title
    title_hi = item_title_hi

    desc_en = f"Authentic handcrafted creation made with traditional techniques. {text_clean.capitalize()}." if text_clean else "Handcrafted with artisanal care and dedication."
    desc_hi = f"पारंपरिक कारीगरी से तैयार किया गया शुद्ध हस्तशिल्प। {text_clean}।" if text_clean else "कारीगरी और निष्ठा से तैयार किया गया हस्तशिल्प।"

    lang_code = language.split("-")[0] if language else "hi"
    if lang_code == "en":
        title_regional = title_en
        desc_regional = desc_en
    else:
        title_regional = title_hi
        desc_regional = desc_hi

    return {
        "category": cat,
        "title_en": title_en,
        "title_hi": title_hi,
        "title_regional": title_regional,
        "description_en": desc_en,
        "description_hi": desc_hi,
        "description_regional": desc_regional,
        "isFallback": True,
        "notice": "Draft generated directly from artisan description.",
    }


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
            required=["transcript"],
            length_caps={"transcript": (1, 2000)},
        )
    except ValidationError as e:
        return error_response(e.message, status_code=400)

    transcript = body["transcript"]
    language = body.get("language", "hi-IN")
    image_key = body.get("imageKey")

    image_bytes = None
    image_mime = "image/jpeg"

    # 2. Fetch image if imageKey is provided
    if image_key:
        valid_prefix = (f"tmp/{user_id}/", f"media/{user_id}/")
        if any(image_key.startswith(p) for p in valid_prefix):
            media_bucket = os.environ.get("MEDIA_BUCKET", "kalamitra-media")
            region_name = os.environ.get("AWS_REGION_NAME", "ap-southeast-2")
            s3 = boto3.client("s3", region_name=region_name)

            try:
                obj = s3.get_object(Bucket=media_bucket, Key=image_key)
                content_len = obj.get("ContentLength", 0)
                if content_len <= MAX_IMAGE_SIZE_BYTES:
                    image_bytes = obj["Body"].read()
                    image_mime = "image/png" if image_key.lower().endswith(".png") else "image/jpeg"
                else:
                    print(f"Notice: Image exceeds 5MB ({content_len} bytes), cataloging with text description.")
            except Exception as e:
                print(f"Notice: S3 image fetch skipped for {image_key} ({e}), cataloging with text description.")
                image_bytes = None

    # 3. Formulate prompt for Gemini
    user_prompt = (
        f"Artisan Description ({language}):\n\"{transcript}\"\n\n"
        f"Generate the structured catalog entry JSON based strictly on the artisan description above. "
        f"Do NOT invent or assume any categories, materials, or departments (such as textiles or pottery) if not explicitly mentioned by the artisan. "
        f"If the language is English ({language}), ensure title_en and description_en accurately represent the item."
    )

    try:
        ai_data = generate_json(
            system_prompt=SYSTEM_PROMPT,
            user_text=user_prompt,
            image_bytes=image_bytes,
            image_mime=image_mime,
        )
    except (AIError, Exception) as e:
        # Graceful fallback so demo / live hackathon presentations never crash
        print(f"Notice: Gemini catalog generation failed ({type(e).__name__}: {str(e)}), generating honest fallback draft.")
        ai_data = _generate_fallback_catalog(transcript, language)

    return success_response(ai_data)
