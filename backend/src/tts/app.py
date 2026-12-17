"""TtsFunction: converts dynamic regional text to natural audio using standard library urllib."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
import os
import sys
import urllib.parse
import urllib.request

# Add parent dir to sys.path so 'common' package can be imported
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from common.http import (
    ValidationError,
    error_response,
    parse_body,
    success_response,
    validate_payload,
)

LANG_MAP = {
    "hi": "hi",
    "mr": "mr",
    "gu": "gu",
    "ta": "ta",
    "bn": "bn",
    "te": "te",
    "kn": "kn",
    "pa": "pa",
    "en": "en-IN",
}


def _google_translate(text: str, tl: str) -> str:
    q = urllib.parse.quote(text)
    url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={tl}&dt=t&q={q}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return "".join(part[0] for part in data[0] if part and part[0])


def lambda_handler(event, context):
    try:
        body = parse_body(event)
    except ValidationError as e:
        return error_response(e.message, status_code=400)

    if body.get("action") == "translate":
        target_lang = str(body.get("targetLang", "hi")).split("-")[0].lower()
        tl = LANG_MAP.get(target_lang, target_lang or "hi")
        if tl == "en-IN":
            tl = "en"

        # Mode A: Batch translate arbitrary strings { texts: [...] }
        raw_texts = body.get("texts")
        if isinstance(raw_texts, list) and raw_texts:
            unique_texts = []
            seen = set()
            for t in raw_texts[:40]:
                s = str(t).strip()[:500]
                if s and s not in seen:
                    seen.add(s)
                    unique_texts.append(s)
            text_map = {}

            def _tr_text(s):
                try:
                    return s, _google_translate(s, tl)
                except Exception:
                    return s, ""

            with ThreadPoolExecutor(max_workers=8) as ex:
                for orig, tr in ex.map(_tr_text, unique_texts):
                    if tr:
                        text_map[orig] = tr
            return success_response({"textMap": text_map})

        # Mode B: Translate product items { items: [{ id, title, desc? }] }
        items = body.get("items", [])
        if not isinstance(items, list) or not items:
            return success_response({"translations": {}, "descTranslations": {}})

        def _tr_item(it):
            if not isinstance(it, dict):
                return None, "", ""
            item_id = str(it.get("id", "")).strip()
            src_title = str(it.get("title", "")).strip()[:200]
            src_desc = str(it.get("desc", "")).strip()[:600]
            if not item_id:
                return None, "", ""
            tr_title, tr_desc = "", ""
            try:
                if src_title:
                    tr_title = _google_translate(src_title, tl)
            except Exception as e:
                print(f"Translate title notice for {item_id}: {e}")
            try:
                if src_desc:
                    tr_desc = _google_translate(src_desc, tl)
            except Exception as e:
                print(f"Translate desc notice for {item_id}: {e}")
            return item_id, tr_title, tr_desc

        translations = {}
        desc_translations = {}
        with ThreadPoolExecutor(max_workers=8) as ex:
            for item_id, tr_t, tr_d in ex.map(_tr_item, items[:15]):
                if item_id:
                    if tr_t:
                        translations[item_id] = tr_t
                    if tr_d:
                        desc_translations[item_id] = tr_d
        return success_response({"translations": translations, "descTranslations": desc_translations})

    try:
        validate_payload(
            body,
            required=["text"],
            length_caps={"text": (1, 1500)},
        )
    except ValidationError as e:
        return error_response(e.message, status_code=400)

    text = body["text"].strip()
    raw_lang = body.get("language", "hi")
    lang_code = raw_lang.split("-")[0].lower() if raw_lang else "hi"
    target_lang = LANG_MAP.get(lang_code, "hi")

    # Split text into chunks <= 180 chars
    words = text.split()
    chunks = []
    current_chunk = []
    current_len = 0
    for w in words:
        if current_len + len(w) + 1 > 180:
            if current_chunk:
                chunks.append(" ".join(current_chunk))
                current_chunk = [w]
                current_len = len(w)
            else:
                chunks.append(w[:180])
                current_chunk = []
                current_len = 0
        else:
            current_chunk.append(w)
            current_len += len(w) + 1
    if current_chunk:
        chunks.append(" ".join(current_chunk))

    if not chunks:
        chunks = [text[:180]]

    # Download and concatenate audio chunks
    combined_audio = bytearray()
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}

    for chunk in chunks[:5]:  # Max 5 chunks (~900 chars)
        params = urllib.parse.urlencode({
            "ie": "UTF-8",
            "q": chunk,
            "tl": target_lang,
            "client": "tw-ob",
        })
        url = f"https://translate.google.com/translate_tts?{params}"
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                combined_audio.extend(resp.read())
        except Exception as e:
            print(f"TTS fetch notice for chunk '{chunk[:30]}': {e}")
            break

    if not combined_audio:
        return error_response("Failed to synthesize speech", status_code=502)

    b64_audio = base64.b64encode(combined_audio).decode("utf-8")
    audio_data_url = f"data:audio/mp3;base64,{b64_audio}"

    return success_response({
        "audioDataUrl": audio_data_url,
        "language": target_lang,
    })
