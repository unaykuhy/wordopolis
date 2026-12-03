"""Verify the static Blender handoff and write its inventory/report.

This checks deliverable images and metadata; it is not game code.
"""

import hashlib
import json
import string
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "game" / "assets"
EXPECTED = {"board": (1280, 720)}
EXPECTED.update({"tile-"+c: (256, 224) for c in ["blank"]+list(string.ascii_lowercase)})
EXPECTED.update({"token-"+p: (320, 384) for p in ["you", "lex", "vera", "milo"]})
EXPECTED.update({"house-green": (320, 320), "hotel-red": (320, 320), "fate-card-back": (384, 320)})
DESCRIPTIONS = {
    "board": "Honey walnut rim, brass inlay, green woven felt, 28 ivory track cells; soft table shadow",
    "tile-blank": "Blank ivory ceramic tile with fine grain, bevel and glazed reflection",
    "token-you": "Blue glossy plastic Y character, eyes and smile; player",
    "token-lex": "Red glossy plastic L character, eyes and smile; Lex",
    "token-vera": "Yellow glossy plastic V character, eyes and smile; Vera",
    "token-milo": "Green glossy plastic M character, eyes and smile; Milo",
    "house-green": "Green painted wood house, visible siding, gable roof, chimney and brass knob",
    "hotel-red": "Red painted wood hotel, visible siding, gable roof, four windows and H badge",
    "fate-card-back": "Cream paper fibre card with green/gold letterpress border and radial seal",
}


def main():
    files = {p.stem: p for p in ASSETS.glob("*.png")}
    assert set(files) == set(EXPECTED), f"PNG set mismatch: missing={set(EXPECTED)-set(files)}, extra={set(files)-set(EXPECTED)}"
    inventory = []
    for name, size in EXPECTED.items():
        path = files[name]
        data = path.read_bytes()
        assert len(data) < 1024**2, f"{path.name} exceeds 1 MiB"
        with Image.open(path) as image:
            assert image.format == "PNG"
            image.verify()
        with Image.open(path) as image:
            assert image.size == size, f"{path.name}: unexpected dimensions {image.size}"
            if name == "board":
                assert image.mode in ("RGB", "RGBA", "P")
                alpha_bbox = None
            else:
                assert image.mode == "RGBA", f"{path.name}: expected RGBA"
                alpha = image.getchannel("A")
                assert alpha.getextrema() == (0, 255), f"{path.name}: missing transparent or opaque pixels"
                alpha_bbox = alpha.getbbox()
                assert alpha_bbox and all([alpha_bbox[0] > 0, alpha_bbox[1] > 0, alpha_bbox[2] < size[0], alpha_bbox[3] < size[1]]), f"{path.name}: silhouette touches/crosses image edge: {alpha_bbox}"
            description = DESCRIPTIONS.get(name, "Ivory ceramic %s tile; embossed forest green glyph, standard letter value %s" % (name[-1:].upper(), {"q": 10, "z": 10, "j": 8, "x": 8, "k": 5, "f": 4, "h": 4, "v": 4, "w": 4, "y": 4, "b": 3, "c": 3, "m": 3, "p": 3, "d": 2, "g": 2}.get(name[-1:], 1)))
            inventory.append({"file": path.name, "width": size[0], "height": size[1], "bytes": len(data), "mode": image.mode, "alpha_bbox": alpha_bbox, "sha256": hashlib.sha256(data).hexdigest(), "description": description})
    total = sum(i["bytes"] for i in inventory)
    assert total < 5*1024**2, "Total PNG size should remain well below 10 MiB"
    layout = json.loads((ASSETS/"board-layout.json").read_text())
    assert len(layout["slots"]) == 28
    kinds = Counter(s["kind"] for s in layout["slots"])
    assert kinds == Counter({"START": 1, "CAT": 4, "MOON": 4, "STAR": 4, "WIND": 4, "LIGHT": 4, "Fate Card": 2, "Word Tax": 2, "Word Jail": 1, "Free Parking Jackpot": 1, "Go To Jail": 1}), kinds
    for slot in layout["slots"]:
        x, y = slot["center_px"]
        assert 0 < x < 1280 and 0 < y < 720
        for x, y in slot["corners_px"]:
            assert 0 < x < 1280 and 0 < y < 720
    manifest = {"generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"), "renderer": "Blender 4.5.0 / Cycles CPU", "camera_elevation_degrees": 35, "textures": "procedural only; no image textures or downloads", "total_png_bytes": total, "png_count": len(inventory), "assets": inventory}
    (ASSETS/"asset-manifest.json").write_text(json.dumps(manifest, indent=2)+"\n")
    rows = ["| File | Dimensions | Bytes | KiB |", "| --- | --- | ---: | ---: |"]
    for item in inventory:
        rows.append(f"| `{item['file']}` | {item['width']} × {item['height']} | {item['bytes']:,} | {item['bytes']/1024:.2f} |")
    report = """# WORDOPOLIS — Blender static render report

All 35 requested static assets are under `game/assets/`: one board, 27 letter tiles (A–Z plus blank), four player characters, one house, one hotel, and one Fate card back. No game code, HTML, screenshots, git operations, network images, or other project assets were used.

## Render method

- Blender **4.5.0**, offline **Cycles CPU**, four threads, denoised; 48 samples for the board and 32 for sprites. Orthographic cameras look at the subject centre from **35° above the horizontal tabletop** (55° from vertical).
- All materials use shader nodes, procedural noise, waves and geometric detail. Lighting uses three large area lights and a neutral world; the board receives a broad, soft ground shadow. Sprites preserve transparent RGBA backgrounds and modeled self shadows.
- The only external resource is the system DejaVu Sans Bold font, used for physical embossed lettering. No bitmap textures or internet assets were read.
- `tools/render_wordopolis.py` contains the reproducible scene construction. `tools/verify_assets.py` verifies the deliverables and refreshes this report and `asset-manifest.json`.

## Materials and objects

- **Board, 1280 × 720:** warm honey walnut rim with longitudinal fine grain, rounded raised edges, darker wooden base, brass keylines and pins. Recessed forest green felt has crossing procedural thread relief, fine nap and a stitched inner border. Twenty-eight ceramic track cells have five property set colors and dark green special bands. Labels are left for session 2; the centre stays clear for its HUD.
- **Letter tiles:** thick ivory ceramic, fine surface grain, rounded bevels, restrained glaze reflection, raised dark forest green A–Z and standard letter values. Includes a blank tile. Q/Z score 10, J/X score 8. All tiles share one camera and canvas.
- **Player tokens:** blue **Y / you**, red **L / Lex**, yellow **V / Vera**, green **M / Milo**. Rounded glossy plastic characters on matching feet, thick warm white letters, friendly eyes with highlights, cheeks and a curved smile. Each has its own transparent PNG.
- **Buildings:** small green painted wood house and red painted wood hotel. Procedural grain, miniature siding joints, bevelled wood edges, darker gabled roofs, cream joinery and brass details. House has a chimney; hotel has an H badge and four windows.
- **Fate card back:** thick rounded cream paper with procedural fibre relief. Forest green and muted gold letterpress-style border, corner diamonds, radial seal, question mark, FATE and WORDOPOLIS markings.

## Verification and handoff

- All PNGs decode and verify with Pillow, have the expected dimensions, and are individually **below 1 MiB**. All 34 sprites have both fully transparent and fully opaque pixels, with nonempty silhouettes entirely inside the canvas.
- Board layout metadata verifies exactly **28 cells**, **20 properties**, and the eight locked special cells. `board-layout.json` supplies centres and four top-face corners in 1280 × 720 image coordinates, ordered clockwise from the near-left START corner. Scale these coordinates with the image when placing session 2 labels and pieces.
- `asset-manifest.json` records every file, dimensions, exact byte size, alpha bounds, description and SHA-256. Transparent sprites retain consistent canvas sizes; do not trim them individually without adjusting their anchors.
- Full-size images were visually inspected before final verification. The report records the final results below.

## Exact PNG inventory

""" + "\n".join(rows) + f"\n\n**Total: {len(inventory)} PNGs, {total:,} bytes ({total/1024**2:.3f} MiB).** Largest: {max(i['bytes'] for i in inventory):,} bytes.\n\nReproduce from the repository root:\n\n```sh\n/home/hatch/workspace/tools/blender/blender-4.5.0-linux-x64/blender -b --threads 4 --python tools/render_wordopolis.py\npython3 tools/verify_assets.py\n```\n\nVerification completed {manifest['generated_utc']}. No Blender process needs to remain running for these assets.\n"
    (ROOT/"BLENDER-REPORT.md").write_text(report)
    print(f"PASS: {len(inventory)} PNGs; {total:,} bytes / {total/1024**2:.3f} MiB; largest {max(i['bytes'] for i in inventory):,} bytes; 28 board cells; transparent sprite bounds valid.")
    for i in inventory:
        print(f"{i['file']:24s} {i['bytes']:7,d} bytes  {i['width']}x{i['height']}")


if __name__ == "__main__":
    main()
