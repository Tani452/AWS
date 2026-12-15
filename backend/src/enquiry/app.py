"""EnquiryFunction (Public): receives customer inquiries for artisan crafts with honeypot protection."""
import os
import sys
import uuid
from datetime import datetime, timezone
import boto3

# Add parent dir to sys.path so 'common' package can be imported
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from common.http import (
    ValidationError,
    error_response,
    parse_body,
    success_response,
    validate_payload,
)

# Common honeypot field names used to trap spam bots
HONEYPOT_FIELDS = {"honeypot", "website", "hp_field", "_gotcha", "company_url"}


def lambda_handler(event, context):
    try:
        body = parse_body(event)
    except ValidationError as e:
        return error_response(e.message, status_code=400)

    # 1. Honeypot Anti-Spam Check:
    # If any honeypot field is populated, silently discard and return 200 OK
    for hp in HONEYPOT_FIELDS:
        val = body.get(hp)
        if val and str(val).strip():
            # Return fake success without persisting to DynamoDB
            return success_response({
                "ok": True,
                "message": "Enquiry submitted successfully",
            }, status_code=200)

    region_name = os.environ.get("AWS_REGION_NAME", "ap-southeast-2")
    table_name = os.environ.get("ENQUIRIES_TABLE", "kalamitra-enquiries")
    dynamodb = boto3.resource("dynamodb", region_name=region_name)
    table = dynamodb.Table(table_name)

    # 1b. Handle artisan note update on an existing enquiry
    if body.get("action") == "saveNote":
        shop_id = str(body.get("shopId", "")).strip()
        enquiry_id = str(body.get("enquiryId", "")).strip()
        artisan_note = str(body.get("artisanNote", "")).strip()[:1000]
        if not shop_id or not enquiry_id:
            return error_response("shopId and enquiryId are required", status_code=400)
        try:
            table.update_item(
                Key={"shopId": shop_id, "enquiryId": enquiry_id},
                UpdateExpression="SET artisanNote = :n, updatedAt = :u",
                ExpressionAttributeValues={
                    ":n": artisan_note,
                    ":u": datetime.now(timezone.utc).isoformat(),
                },
            )
            return success_response({"ok": True, "artisanNote": artisan_note})
        except Exception as e:
            return error_response(f"Failed to save note: {str(e)}", status_code=500)

    # 1c. Handle public buyer feedback + payment proof submission
    if body.get("action") == "submitFeedback":
        shop_id = str(body.get("shopId", "")).strip()
        buyer_name = str(body.get("buyerName", "")).strip()[:100]
        buyer_phone = str(body.get("buyerPhone", "")).strip()[:50]
        product_name = str(body.get("productName", "")).strip()[:150]
        feedback_text = str(body.get("feedback", "")).strip()[:1000]
        payment_image = str(body.get("paymentImageDataUrl", "")).strip()
        if len(payment_image) > 320000:
            return error_response("Payment image is too large. Please upload a smaller image.", status_code=400)
        try:
            qty = max(1, min(10000, int(body.get("quantity", 1))))
        except (ValueError, TypeError):
            qty = 1
        try:
            rating = max(1, min(10, int(body.get("rating", 10))))
        except (ValueError, TypeError):
            rating = 10
        try:
            total_amount = round(max(0.0, float(body.get("totalAmount", 0))), 2)
        except (ValueError, TypeError):
            total_amount = 0.0

        if not shop_id or not buyer_name or not buyer_phone or not product_name:
            return error_response("Name, phone, product name, and shopId are required", status_code=400)

        fb_id = f"fb-{uuid.uuid4()}"
        now_iso = datetime.now(timezone.utc).isoformat()
        fb_item = {
            "shopId": shop_id,
            "enquiryId": fb_id,
            "recordType": "feedback",
            "buyerName": buyer_name,
            "buyerPhone": buyer_phone,
            "productName": product_name,
            "quantity": qty,
            "rating": rating,
            "totalAmount": str(total_amount),
            "feedback": feedback_text,
            "paymentImageDataUrl": payment_image,
            "createdAt": now_iso,
        }
        try:
            table.put_item(Item=fb_item)
            return success_response({"ok": True, "feedbackId": fb_id}, status_code=201)
        except Exception as e:
            return error_response(f"Failed to save feedback: {str(e)}", status_code=500)

    # 2. Input validation and length capping
    try:
        validate_payload(
            body,
            required=["shopId", "buyerName", "buyerContact", "message"],
            length_caps={
                "shopId": (1, 100),
                "productId": 100,
                "buyerName": (1, 100),
                "buyerContact": (1, 100),
                "message": (1, 1000),
            },
        )
    except ValidationError as e:
        return error_response(e.message, status_code=400)

    try:
        quantity = int(body.get("quantity", 1))
        if quantity < 1 or quantity > 10000:
            quantity = 1
    except (ValueError, TypeError):
        quantity = 1

    shop_id = body["shopId"].strip()
    product_id = body.get("productId", "general").strip()
    buyer_name = body["buyerName"].strip()
    buyer_contact = body["buyerContact"].strip()
    message = body["message"].strip()

    raw_items = body.get("items")
    clean_items = []
    if isinstance(raw_items, list):
        for entry in raw_items[:20]:
            if isinstance(entry, dict):
                clean_items.append({
                    "productId": str(entry.get("productId", ""))[:100],
                    "title": str(entry.get("title", ""))[:120],
                    "price": str(entry.get("price", ""))[:30],
                    "quantity": int(entry.get("quantity", 1)) if str(entry.get("quantity", 1)).isdigit() else 1,
                })

    enquiry_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()

    item = {
        "shopId": shop_id,
        "enquiryId": enquiry_id,
        "productId": product_id,
        "buyerName": buyer_name,
        "buyerContact": buyer_contact,
        "message": message,
        "quantity": quantity,
        "createdAt": now_iso,
        "status": "new",
    }
    if clean_items:
        item["items"] = clean_items

    try:
        table.put_item(Item=item)
    except Exception as e:
        return error_response(f"Failed to save enquiry: {str(e)}", status_code=500)

    return success_response({
        "ok": True,
        "enquiryId": enquiry_id,
        "message": "Enquiry submitted successfully",
    }, status_code=201)
