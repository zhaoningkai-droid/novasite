#!/usr/bin/env python3
"""Fetch curated CC0 Wikimedia photos and create local SinoTile WebP assets."""

from io import BytesIO
import json
from pathlib import Path
import time

import requests
from PIL import Image, ImageOps, ImageFilter

ROOT = Path(__file__).resolve().parents[1] / "public/sites/sinotile"
API = "https://commons.wikimedia.org/w/api.php"
HEADERS = {"User-Agent": "NovaSiteSinoTile/1.0 (CC0 photo sourcing; website development)"}
# Page IDs were visually reviewed; source pages and original dimensions are recorded below.
ASSETS = {
    "products/relief-panels.webp": 98433404,
    "products/green-glaze.webp": 102267873,
    "products/ridge-figures.webp": 102267878,
    "products/courtyard-roof.webp": 163209603,
    "products/pan-lap.webp": 64627747,
    "hero-glazed-temple-roof.webp": 175350280,
    "products/glazed-roof-tiles.webp": 147605106,
    "products/fish-scale-and-leaf-roof-tiles.webp": 175350280,
    "products/thin-grey-brick-veneer.webp": 151703437,
    "products/asa-synthetic-resin-roof-tiles.webp": 64627745,
    "products/grey-clay-roof-tiles.webp": 163209605,
    "products/barrel-and-pan-roof-tiles.webp": 102267480,
    "products/roof-ridge-ornaments-and-beasts.webp": 187256530,
    "products/traditional-chinese-grey-bricks.webp": 151703437,
    "products/chinese-brick-carving.webp": 196522039,
    "products/chinese-screen-walls.webp": 122795708,
    "products/clay-lattice-windows.webp": 196846709,
    "products/aluminum-and-copper-antique-tiles.webp": 155080425,
    "solutions/temple-roof.webp": 64627745,
    "solutions/chinese-garden.webp": 202563367,
    "solutions/chinatown-archway.webp": 107304797,
    "solutions/courtyard-wall.webp": 185589365,
}

def get_info(page_ids):
    response = requests.get(API, params={
        "action": "query", "pageids": "|".join(map(str, page_ids)),
        "prop": "imageinfo", "iiprop": "url|size|extmetadata",
        "iiurlwidth": "1800", "format": "json",
    }, headers=HEADERS, timeout=45)
    response.raise_for_status()
    return response.json()["query"]["pages"]


def main():
    info = get_info(sorted(set(ASSETS.values())))
    manifest = []
    for relative, page_id in ASSETS.items():
        page = info[str(page_id)]
        image_info = page["imageinfo"][0]
        license_name = image_info["extmetadata"]["LicenseShortName"]["value"]
        if license_name != "CC0":
            raise ValueError(f"Unexpected license for {page_id}: {license_name}")
        if image_info["width"] < 1200 or image_info["width"] <= image_info["height"]:
            raise ValueError(f"Photo is too small or portrait: {page_id}")
        target = ROOT / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            for attempt in range(6):
                try:
                    photo = requests.get(image_info["thumburl"], headers=HEADERS, timeout=90)
                    photo.raise_for_status()
                    with Image.open(BytesIO(photo.content)) as source:
                        converted = ImageOps.exif_transpose(source).convert("RGB")
                        converted = ImageOps.fit(converted, (1600, 1000), method=Image.Resampling.LANCZOS)
                        limited = relative in {"products/fish-scale-and-leaf-roof-tiles.webp", "products/thin-grey-brick-veneer.webp", "products/asa-synthetic-resin-roof-tiles.webp"}
                        if limited:
                            converted = converted.filter(ImageFilter.GaussianBlur(0.55))
                        for quality in (range(80, -1, -5) if limited else [84]):
                            converted.save(target, format="WEBP", quality=quality, method=6)
                            if not limited or target.stat().st_size <= 180000:
                                break
                    break
                except (requests.RequestException, OSError):
                    if attempt == 5:
                        raise
                    time.sleep(min(8 * (attempt + 1), 45))
            time.sleep(2)
        manifest.append({
            "file": str(target.relative_to(ROOT)), "source": "Wikimedia Commons real photo",
            "sourcePage": image_info["descriptionurl"], "title": page["title"],
            "license": license_name, "sourceDimensions": [image_info["width"], image_info["height"]],
            "webpDimensions": [1600, 1000], "webpBytes": target.stat().st_size,
        })
        print(f"{relative}: {target.stat().st_size} bytes")
    (ROOT / "image-sources.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
