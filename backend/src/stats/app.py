"""StatsFunction: computes artisan business impact metrics and estimated cataloging time saved."""
import os
import sys
import boto3
from boto3.dynamodb.conditions import Key, Attr

# Add parent dir to sys.path so 'common' package can be imported
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from common.http import error_response, success_response
from common.limits import get_user_id

MINUTES_SAVED_PER_PRODUCT = 15  # Benchmark: 15 mins saved vs manual bilingual cataloging


def lambda_handler(event, context):
    try:
        user_id = get_user_id(event)
    except (ValueError, KeyError):
        return error_response("Unauthorized: Missing or invalid token", status_code=401)

    claims = event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
    caller_email = str(claims.get("email", "")).strip().lower()
    is_government = (
        caller_email == "government_incharge1@example.com"
        or user_id == "690e94f8-4051-7090-91b1-99e0389461f6"
    )

    region_name = os.environ.get("AWS_REGION_NAME", "ap-southeast-2")
    products_table_name = os.environ.get("PRODUCTS_TABLE", "kalamitra-products")
    enquiries_table_name = os.environ.get("ENQUIRIES_TABLE", "kalamitra-enquiries")

    dynamodb = boto3.resource("dynamodb", region_name=region_name)
    products_table = dynamodb.Table(products_table_name)
    enquiries_table = dynamodb.Table(enquiries_table_name)

    # 1. Count products for artisan
    try:
        prod_resp = products_table.query(
            KeyConditionExpression=Key("ownerId").eq(user_id),
            Select="COUNT",
        )
        products_count = prod_resp.get("Count", 0)
    except Exception:
        products_count = 0

    # 2. Query buyer enquiries & buyer feedbacks received for this artisan (or all feedbacks for government)
    try:
        if is_government:
            enq_resp = enquiries_table.scan(
                FilterExpression=Attr("recordType").eq("feedback"),
            )
            enquiries_items = enq_resp.get("Items", [])
        else:
            enq_resp = enquiries_table.query(
                KeyConditionExpression=Key("shopId").eq(user_id),
            )
            enquiries_items = enq_resp.get("Items", [])
        enquiries = []
        feedbacks = []
        shop_products_cache = {}
        for item in enquiries_items:
            if item.get("recordType") == "feedback":
                fb_shop_id = str(item.get("shopId", user_id))
                qty = int(item.get("quantity", 1))
                prod_name_str = str(item.get("productName", ""))
                try:
                    stored_total = float(item.get("totalAmount", 0) or 0)
                except (ValueError, TypeError):
                    stored_total = 0.0

                if fb_shop_id not in shop_products_cache:
                    try:
                        p_resp = products_table.query(
                            KeyConditionExpression=Key("ownerId").eq(fb_shop_id)
                        )
                        shop_products_cache[fb_shop_id] = p_resp.get("Items", [])
                    except Exception:
                        shop_products_cache[fb_shop_id] = []
                prods = shop_products_cache[fb_shop_id]
                artisan_name = next(
                    (str(p.get("artisanName", "")).strip() for p in prods if p.get("artisanName")),
                    f"Artisan ({fb_shop_id[:8]})",
                )

                if stored_total <= 0 and prod_name_str:
                    selected_names = [n.strip().lower() for n in prod_name_str.split(",") if n.strip()]
                    unit_sum = 0.0
                    for s_name in selected_names:
                        for p in prods:
                            t_en = str(p.get("title_en", "")).strip().lower()
                            t_hi = str(p.get("title_hi", "")).strip().lower()
                            if s_name == t_en or s_name == t_hi or (s_name and (s_name in t_en or t_en in s_name)):
                                try:
                                    unit_sum += float(p.get("price", 0) or 0)
                                except (ValueError, TypeError):
                                    pass
                                break
                    stored_total = round(unit_sum * qty, 2)

                feedbacks.append({
                    "feedbackId": str(item.get("enquiryId", "")),
                    "shopId": fb_shop_id,
                    "artisanName": artisan_name,
                    "buyerName": str(item.get("buyerName", "")),
                    "buyerPhone": str(item.get("buyerPhone", "")),
                    "productName": prod_name_str,
                    "quantity": qty,
                    "rating": int(item.get("rating", 10)),
                    "totalAmount": round(stored_total, 2),
                    "feedback": str(item.get("feedback", "")),
                    "paymentImageDataUrl": str(item.get("paymentImageDataUrl", "")),
                    "createdAt": str(item.get("createdAt", "")),
                })
            else:
                enquiries.append({
                    "enquiryId": str(item.get("enquiryId", "")),
                    "shopId": str(item.get("shopId", user_id)),
                    "productId": str(item.get("productId", "")),
                    "buyerName": str(item.get("buyerName", "")),
                    "buyerContact": str(item.get("buyerContact", "")),
                    "message": str(item.get("message", "")),
                    "quantity": int(item.get("quantity", 1)),
                    "artisanNote": str(item.get("artisanNote", "")),
                    "items": item.get("items", []),
                    "createdAt": str(item.get("createdAt", "")),
                    "status": str(item.get("status", "new")),
                })
        enquiries.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
        feedbacks.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
        enquiries_count = len(enquiries)
    except Exception:
        enquiries = []
        feedbacks = []
        enquiries_count = 0

    # 3. Calculate estimated time saved
    estimated_minutes_saved = products_count * MINUTES_SAVED_PER_PRODUCT

    return success_response({
        "productsCount": products_count,
        "enquiriesCount": enquiries_count,
        "enquiries": enquiries,
        "feedbacks": feedbacks,
        "estimatedMinutesSaved": estimated_minutes_saved,
        "isEstimate": True,
        "note": "estimatedMinutesSaved is an indicative estimate based on 15 minutes cataloging time saved per product",
    })
