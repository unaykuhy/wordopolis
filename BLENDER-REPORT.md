# WORDOPOLIS — Blender static render report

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

| File | Dimensions | Bytes | KiB |
| --- | --- | ---: | ---: |
| `board.png` | 1280 × 720 | 808,981 | 790.02 |
| `tile-blank.png` | 256 × 224 | 28,898 | 28.22 |
| `tile-a.png` | 256 × 224 | 31,368 | 30.63 |
| `tile-b.png` | 256 × 224 | 31,533 | 30.79 |
| `tile-c.png` | 256 × 224 | 31,292 | 30.56 |
| `tile-d.png` | 256 × 224 | 31,420 | 30.68 |
| `tile-e.png` | 256 × 224 | 31,321 | 30.59 |
| `tile-f.png` | 256 × 224 | 30,858 | 30.13 |
| `tile-g.png` | 256 × 224 | 31,751 | 31.01 |
| `tile-h.png` | 256 × 224 | 31,479 | 30.74 |
| `tile-i.png` | 256 × 224 | 30,308 | 29.60 |
| `tile-j.png` | 256 × 224 | 30,634 | 29.92 |
| `tile-k.png` | 256 × 224 | 31,655 | 30.91 |
| `tile-l.png` | 256 × 224 | 30,688 | 29.97 |
| `tile-m.png` | 256 × 224 | 32,032 | 31.28 |
| `tile-n.png` | 256 × 224 | 31,575 | 30.83 |
| `tile-o.png` | 256 × 224 | 31,485 | 30.75 |
| `tile-p.png` | 256 × 224 | 31,274 | 30.54 |
| `tile-q.png` | 256 × 224 | 32,130 | 31.38 |
| `tile-r.png` | 256 × 224 | 31,574 | 30.83 |
| `tile-s.png` | 256 × 224 | 31,798 | 31.05 |
| `tile-t.png` | 256 × 224 | 30,807 | 30.08 |
| `tile-u.png` | 256 × 224 | 31,075 | 30.35 |
| `tile-v.png` | 256 × 224 | 31,273 | 30.54 |
| `tile-w.png` | 256 × 224 | 31,855 | 31.11 |
| `tile-x.png` | 256 × 224 | 31,939 | 31.19 |
| `tile-y.png` | 256 × 224 | 31,210 | 30.48 |
| `tile-z.png` | 256 × 224 | 31,843 | 31.10 |
| `token-you.png` | 320 × 384 | 73,239 | 71.52 |
| `token-lex.png` | 320 × 384 | 73,046 | 71.33 |
| `token-vera.png` | 320 × 384 | 71,583 | 69.91 |
| `token-milo.png` | 320 × 384 | 74,083 | 72.35 |
| `house-green.png` | 320 × 320 | 67,577 | 65.99 |
| `hotel-red.png` | 320 × 320 | 80,757 | 78.86 |
| `fate-card-back.png` | 384 × 320 | 67,613 | 66.03 |

**Total: 35 PNGs, 2,161,954 bytes (2.062 MiB).** Largest: 808,981 bytes.

Reproduce from the repository root:

```sh
/home/hatch/workspace/tools/blender/blender-4.5.0-linux-x64/blender -b --threads 4 --python tools/render_wordopolis.py
python3 tools/verify_assets.py
```

Verification completed 2026-12-03T11:17:32+00:00. No Blender process needs to remain running for these assets.
