# Dikshi Tryon: Jewellery Virtual Try-On

A browser-based AR try-on for earrings, nose pins and naths, maang tikka, necklaces, rings, bangles and anklets. All tracking runs on the device with Google MediaPipe; there is no backend.

Three ways to try on (switch in the header):

| Mode | What it does |
|---|---|
| **Live** | Jewellery follows you on the live webcam. |
| **Capture** | Take a photo with the camera (optional 3-second timer); the jewellery is placed on that still photo instantly. Change pieces freely, or retake. |
| **Upload** | Drop in any photo from the device. |

In every mode the shutter / **Save image** button opens an instant preview of the finished picture with **Download** and **Share**.

## Run

```bash
npm install        # also copies the MediaPipe WASM runtime into public/mediapipe
npm run dev        # http://localhost:5173
npm run dev:phone  # HTTPS on your LAN IP, for testing on a phone (accept the self-signed cert)
npm run build
```

## Trying on your own jewellery (in the app)

Open any category and click **Upload your jewellery**, then:

1. Pick a type.
2. Drop in a photo. Use a transparent PNG, or a photo on a plain background; the app removes a plain background automatically and crops the image.
3. Click **Try it on**.

Your uploads and their fit adjustments are saved in the browser's localStorage. There's no server involved.

## Building the catalog from your product photos

The catalog is built from real product photos (currently sample pieces from Wikimedia Commons, credited in `public/CREDITS.txt` and `photos/CREDITS.txt`). To replace them with your own jewellery:

1. Put photos in `photos/<category>/` (women's collection) or `photos/men/<category>/` (men's: `necklace`, `ring`, `bracelet`, `watch`). See [`photos/README.md`](photos/README.md) for folder names and photo tips.
2. Run `npm run import`. For each photo it:
   - removes the background
   - splits earring pairs
   - crops and resizes the image
   - writes it to `public/catalog/`
   - generates `src/data/catalog.json`

   If too much or too little background is removed, use `-- --tolerance=40`. Use `-- --keep-bg` for photos that are already cut out.
   For individual photos, add an entry to `photos/settings.json` (per-photo `tolerance`, a `crop` to cut out props or reflections, `split` for pairs, and `gradient: true` for gradient or vignette backdrops).
3. Fine-tune each piece in the app. Each catalog entry has:
   - `pivot`: the point in the image that touches the body, from 0 to 1. Examples: the hook of an earring, the top centre of a necklace, the centre of a ring band.
   - `scale`: the drawn width relative to the body reference. That reference is face width for face items, shoulder width for necklaces, palm width for rings and bangles, and shin length for anklets.
   - `offset`: a nudge in image widths. A positive `x` moves the piece away from the body's centre line.
   - `hang` (optional): from 0 to 1. Higher values make dangling pieces stay vertical when the head tilts.
4. Wear the item, click **Adjust** in "Your look", move the sliders, then click **Copy catalog JSON** and paste the result over the entry. Re-running the import keeps your tuning.

**Realistic blending:** each piece is relit to match the brightness around it in the video. It also gets a soft contact shadow and a little camera softness, and the second earring or anklet of a pair is mirrored.

Turn on **Anchors** in the header to see where each body anchor is tracked.

## Layout

| Path | Purpose |
|---|---|
| `src/vision/landmarkers.ts` | Loads the face, hand and pose models only when needed (GPU first, CPU fallback) |
| `src/vision/anchors.ts` | Landmarks → position, size and rotation for each ornament type |
| `src/vision/smoothing.ts` | One-Euro filter that removes jitter |
| `src/render/drawJewellery.ts` | Draws the ornaments onto the canvas |
| `src/components/` | Camera and photo views, catalog, look bar, fit adjuster, snapshot |
| `src/lib/bgRemoval.ts` | Background removal, pair splitting and cropping (shared by the app and the import) |
| `scripts/import-photos.ts` | `npm run import`: product photos → catalog |
| `scripts/gen-assets.mjs` | Regenerates the placeholder SVG artwork |
