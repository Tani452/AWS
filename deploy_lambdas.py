import io
import zipfile
import os
import boto3

buf = io.BytesIO()
src_dir = os.path.abspath('backend/src')
with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(src_dir):
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src_dir)
            z.write(full, rel)

zip_bytes = buf.getvalue()
print(f'Zip created, size: {len(zip_bytes)} bytes')

client = boto3.client('lambda', region_name='ap-southeast-2')
targets = [
    'kalamitra-ProductsFunction-0G8RoBeN1HMp',
    'kalamitra-ShopFunction-Jqlejv0uXxl3',
    'kalamitra-CatalogFunction-vwTldcAtW1Hm',
    'kalamitra-PriceFunction-RhqG1v4ZTybg',
    'kalamitra-EnquiryFunction-LOqEXpVTz8Zw',
    'kalamitra-TtsFunction-EtW2uNNI4dBD',
    'kalamitra-StatsFunction-WpO0Y68nC6pv'
]

for fn in targets:
    res = client.update_function_code(FunctionName=fn, ZipFile=zip_bytes)
    print(f"Updated {fn}: {res.get('LastUpdateStatus', 'SUCCESS')}")
