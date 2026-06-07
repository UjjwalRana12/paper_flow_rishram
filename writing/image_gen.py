"""AI image generation via an OpenRouter image-capable model.

Uses the OpenAI-compatible chat-completions endpoint with image output
(``modalities: ["image", "text"]``). The response carries the PNG as a base64
data URL under ``message.images``. Any failure returns None so the paper still
builds without the figure.
"""

from __future__ import annotations

import base64
import pathlib

import requests

from core.config import settings


def _decode_data_url(url: str) -> bytes | None:
    if not url:
        return None
    if "," in url:  # "data:image/png;base64,XXXX"
        url = url.split(",", 1)[1]
    try:
        return base64.b64decode(url)
    except Exception:
        return None


def _extract_image(message: dict) -> bytes | None:
    # Preferred shape: message.images = [{image_url: {url: "data:..."}}]
    for img in message.get("images") or []:
        url = (img.get("image_url") or {}).get("url") or img.get("url")
        data = _decode_data_url(url or "")
        if data:
            return data
    # Some models embed the data URL directly in the content string.
    content = message.get("content")
    if isinstance(content, str) and content.startswith("data:image"):
        return _decode_data_url(content)
    return None


def generate_image(prompt: str, out_path: pathlib.Path) -> pathlib.Path | None:
    """Generate an image for `prompt` and save it to `out_path`. Returns the path or None."""
    if not settings.api_key:
        return None

    url = settings.base_url.rstrip("/") + "/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.api_key}",
        "Content-Type": "application/json",
    }
    if settings.use_openrouter:
        headers["X-Title"] = "z_Research_paper"

    payload = {
        "model": settings.image_model,
        "messages": [{"role": "user", "content": prompt}],
        "modalities": ["image", "text"],
    }

    try:
        resp = requests.post(url, headers=headers, json=payload, timeout=180)
        resp.raise_for_status()
        message = resp.json()["choices"][0]["message"]
        data = _extract_image(message)
    except Exception as exc:
        print(f"     ⚠️  image generation failed: {exc}")
        return None

    if not data:
        print("     ⚠️  image model returned no image (check IMAGE_MODEL supports image output)")
        return None

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(data)
    return out_path
