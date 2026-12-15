"""ShopFunction (Public): returns public-safe product listing for an artisan's storefront or all shops."""
import os
import sys
import boto3
from boto3.dynamodb.conditions import Key, Attr

# Add parent dir to sys.path so 'common' package can be imported
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from common.http import error_response, success_response

PRESIGNED_GET_EXPIRY = 3600  # 1 hour


def _attach_product_ratings(products_list, enquiries_table, single_shop_id=None):
    """Computes average rating (out of 10) per product from buyer feedbacks.
    When a buyer buys multiple products and rates them collectively, each product receives that rating."""
    if not products_list:
        return
    try:
        if single_shop_id:
            fb_resp = enquiries_table.query(
                KeyConditionExpression=Key("shopId").eq(single_shop_id),
                FilterExpression=Attr("recordType").eq("feedback"),
            )
        else:
            fb_resp = enquiries_table.scan(
                FilterExpression=Attr("recordType").eq("feedback"),
            )
        fb_items = fb_resp.get("Items", [])
    except Exception as e:
        print(f"Rating lookup notice: {e}")
        return

    for p in products_list:
        p_shop = p.get("shopId", "")
        t_en = str(p.get("title_en", "")).strip().lower()
        t_hi = str(p.get("title_hi", "")).strip().lower()
        ratings = []
        for fb in fb_items:
            if str(fb.get("shopId", "")) != p_shop:
                continue
            prod_str = str(fb.get("productName", ""))
            selected = [s.strip().lower() for s in prod_str.split(",") if s.strip()]
            matched = any(
                s == t_en or s == t_hi or (s and t_en and (s in t_en or t_en in s))
                for s in selected
            )
            if matched:
                try:
                    r_val = float(fb.get("rating", 0))
                    if 1 <= r_val <= 10:
                        ratings.append(r_val)
                except (ValueError, TypeError):
                    pass
        if ratings:
            p["avgRating"] = round(sum(ratings) / len(ratings), 1)
            p["ratingCount"] = len(ratings)
        else:
            p["avgRating"] = None
            p["ratingCount"] = 0


def lambda_handler(event, context):
    path_params = event.get("pathParameters") or {}
    shop_id = path_params.get("shopId")

    if not shop_id:
        # Fallback to query string or direct path parsing
        query_params = event.get("queryStringParameters") or {}
        shop_id = query_params.get("shopId")

    if not shop_id:
        return error_response("Missing required shopId in path", status_code=400)

    region_name = os.environ.get("AWS_REGION_NAME", "ap-southeast-2")
    media_bucket = os.environ.get("MEDIA_BUCKET", "kalamitra-media")
    table_name = os.environ.get("PRODUCTS_TABLE", "kalamitra-products")
    enquiries_table_name = os.environ.get("ENQUIRIES_TABLE", "kalamitra-enquiries")

    from botocore.config import Config
    s3_config = Config(
        region_name=region_name,
        signature_version="s3v4",
        s3={"addressing_style": "virtual"},
    )
    dynamodb = boto3.resource("dynamodb", region_name=region_name)
    s3 = boto3.client("s3", region_name=region_name, config=s3_config)
    table = dynamodb.Table(table_name)
    enquiries_table = dynamodb.Table(enquiries_table_name)

    # If browsing all shops or marketplace exploration
    if shop_id in ("all", "explore", "marketplace"):
        try:
            resp = table.scan(Limit=200)
            items = resp.get("Items", [])
        except Exception as e:
            return error_response(f"Failed to scan marketplace: {str(e)}", status_code=500)

        shops_map = {}
        all_products = []
        for item in items:
            p_owner = item.get("ownerId") or item.get("shopId") or "artisan"
            image_key = item.get("imageKey", "")
            image_url = ""
            if image_key:
                try:
                    image_url = s3.generate_presigned_url(
                        ClientMethod="get_object",
                        Params={"Bucket": media_bucket, "Key": image_key},
                        ExpiresIn=PRESIGNED_GET_EXPIRY,
                    )
                except Exception:
                    image_url = ""

            artisan_name = item.get("artisanName") or "Artisan"
            p_data = {
                "productId": item.get("productId"),
                "shopId": p_owner,
                "artisanName": artisan_name,
                "category": item.get("category", "handicrafts"),
                "title_en": item.get("title_en", ""),
                "title_hi": item.get("title_hi", ""),
                "title_regional": item.get("title_regional", ""),
                "description_en": item.get("description_en", ""),
                "description_hi": item.get("description_hi", ""),
                "description_regional": item.get("description_regional", ""),
                "language": item.get("language", ""),
                "price": float(item.get("price", 0)),
                "imageUrl": image_url,
                "createdAt": item.get("createdAt", ""),
            }
            # Include any specific language localized titles and descriptions
            for k, v in item.items():
                if (k.startswith("title_") or k.startswith("description_")) and k not in p_data:
                    p_data[k] = v

            all_products.append(p_data)

            if p_owner not in shops_map:
                shops_map[p_owner] = {
                    "shopId": p_owner,
                    "artisanName": artisan_name if artisan_name != "Artisan" else f"Artisan Store ({p_owner[:8]})",
                    "productCount": 0,
                    "sampleImage": image_url,
                    "sampleTitle": item.get("title_en") or item.get("title_hi") or "",
                }
            shops_map[p_owner]["productCount"] += 1
            if not shops_map[p_owner]["sampleImage"] and image_url:
                shops_map[p_owner]["sampleImage"] = image_url
            if artisan_name != "Artisan":
                shops_map[p_owner]["artisanName"] = artisan_name

        shops_list = list(shops_map.values())
        _attach_product_ratings(all_products, enquiries_table)

        return success_response({
            "shopId": shop_id,
            "shops": shops_list,
            "products": all_products,
            "count": len(all_products),
        })

    # Single artisan shop query
    try:
        resp = table.query(KeyConditionExpression=Key("ownerId").eq(shop_id))
        items = resp.get("Items", [])
    except Exception as e:
        return error_response("Failed to retrieve artisan shop products", status_code=500)

    # Filter strictly to public-safe fields with presigned image URLs
    public_products = []
    artisan_name = "Artisan"
    for item in items:
        if item.get("artisanName"):
            artisan_name = item.get("artisanName")
        image_key = item.get("imageKey", "")
        image_url = ""
        if image_key:
            try:
                image_url = s3.generate_presigned_url(
                    ClientMethod="get_object",
                    Params={"Bucket": media_bucket, "Key": image_key},
                    ExpiresIn=PRESIGNED_GET_EXPIRY,
                )
            except Exception:
                image_url = ""

        p_data = {
            "productId": item.get("productId"),
            "shopId": shop_id,
            "artisanName": item.get("artisanName") or artisan_name,
            "category": item.get("category", "handicrafts"),
            "title_en": item.get("title_en", ""),
            "title_hi": item.get("title_hi", ""),
            "title_regional": item.get("title_regional", ""),
            "description_en": item.get("description_en", ""),
            "description_hi": item.get("description_hi", ""),
            "description_regional": item.get("description_regional", ""),
            "language": item.get("language", ""),
            "price": float(item.get("price", 0)),
            "imageUrl": image_url,
            "createdAt": item.get("createdAt", ""),
        }
        for k, v in item.items():
            if (k.startswith("title_") or k.startswith("description_")) and k not in p_data:
                p_data[k] = v

        public_products.append(p_data)

    _attach_product_ratings(public_products, enquiries_table, single_shop_id=shop_id)

    return success_response({
        "shopId": shop_id,
        "artisanName": artisan_name,
        "products": public_products,
        "count": len(public_products),
    })
