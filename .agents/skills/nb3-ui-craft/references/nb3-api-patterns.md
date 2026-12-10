# Nano Banana 3 (`gemini-nano-banana-3`) API & Packing Reference

Battle-tested `v1beta/interactions` request shapes and Python post-processing patterns used to build NShapes's 262-asset papercraft UI (`v0.1.341`–`v0.1.344`).

## 1. Endpoint & Headers

```python
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"
API_REVISION = "2026-05-20"
MODEL = "gemini-nano-banana-3"

headers = {
    "x-goog-api-key": api_key,  # from GEMINI_API_KEY env or .env.local — NEVER print or commit
    "Content-Type": "application/json",
    "Api-Revision": API_REVISION,
}
```

### Parsing Returned Images (All `v1beta` Variants)

```python
images: list[bytes] = []
for step in raw.get("steps") or []:
    if step.get("type") == "model_output":
        for block in step.get("content") or []:
            if block.get("type") == "image" and block.get("data"):
                images.append(base64.b64decode(block["data"]))
if not images and isinstance(raw.get("output_image"), dict) and raw["output_image"].get("data"):
    images.append(base64.b64decode(raw["output_image"]["data"]))
if not images:
    for out in raw.get("outputs") or []:
        if out.get("type") == "image" and out.get("data"):
            images.append(base64.b64decode(out["data"]))
```

---

## 2. Five Extraction Payload Patterns

### Pattern A — Full-Canvas Registered Multi-Layer Decomposition (3 Layers)

Returns 3 aligned PNGs in z-order (Layer 0 opaque/clean backdrop, Layers 1–2 transparent RGBA overlays at exact original coordinates):

```json
{
  "model": "gemini-nano-banana-3",
  "input": [
    { "type": "image", "mime_type": "image/jpeg", "data": "<BASE64_REF>" },
    {
      "type": "text",
      "text": "Decompose this scene into 3 separate full-canvas registered 9:16 layers, keeping every kept element at its EXACT original pixel coordinates and scale (do not re-center, enlarge, or crop any layer). COMPLETELY REMOVE all UI chrome, buttons, characters, and text from EVERY layer:\n(1) Layer 0: Clean, fully inpainted background sky/hills with zero UI or foreground props.\n(2) Layer 1: ONLY the floating paper clouds/sparkles at their EXACT original coordinates on a transparent background.\n(3) Layer 2: ONLY the flanking foreground trees/daisies at their EXACT original coordinates on a transparent background."
    }
  ],
  "generation_config": { "thinking_level": "high" },
  "response_format": {
    "type": "image",
    "aspect_ratio": "9:16",
    "mime_type": "image/png",
    "image_size": "2K"
  }
}
```

### Pattern B — Red-Box Visual-Markup Object Segmentation (Native Alpha RGBA)

Draw a crisp 4px `#FF0000` rectangle on a copy of the reference (`Image 2`), and pass clean `Image 1` + boxed `Image 2`:

```json
{
  "model": "gemini-nano-banana-3",
  "input": [
    { "type": "image", "mime_type": "image/jpeg", "data": "<BASE64_CLEAN_REF>" },
    { "type": "image", "mime_type": "image/png", "data": "<BASE64_RED_BOXED_REF>" },
    {
      "type": "text",
      "text": "Image 1 is the clean original game UI. Image 2 has a red box around the target card/ribbon/icon. Extract ONLY that element from Image 1 as a BLANK template (completely removing all text, numbers, and overlaid icons while keeping exact paper texture, beveled rims, stitches, corner sparkles, and soft warm drop shadow) centered cleanly with even transparent margins on a transparent background. Do not include the red box."
    }
  ],
  "generation_config": { "thinking_level": "high" },
  "response_format": {
    "type": "image",
    "background": "transparent",
    "aspect_ratio": "16:9",
    "mime_type": "image/png",
    "image_size": "2K"
  }
}
```

### Pattern C — Hard-Mask Seamless Extension & Surgical Seam Patch

Use a binary grayscale PNG mask (`0` = keep locked pixels verbatim, `255` = regenerate/inpaint seamlessly):

```json
{
  "model": "gemini-nano-banana-3",
  "input": [
    {
      "type": "image",
      "mime_type": "image/png",
      "data": "<BASE64_BASE_IMAGE>",
      "annotations": [{ "type": "image_metadata", "reference_type": "base_image" }]
    },
    {
      "type": "image",
      "mime_type": "image/png",
      "data": "<BASE64_BINARY_MASK_PNG>",
      "annotations": [{ "type": "image_metadata", "reference_type": "mask" }]
    },
    {
      "type": "text",
      "text": "Seamlessly extend the rolling stitched cut-paper meadow hills upward through the masked region, matching exact green paper grain, soft cast hill shadows, and lighting with zero seam or horizon break."
    }
  ],
  "generation_config": { "thinking_level": "medium" },
  "response_format": {
    "type": "image",
    "background": "opaque",
    "mime_type": "image/png",
    "image_size": "1K"
  }
}
```

### Pattern D — Ultra-Cost-Efficient `4×3` 2K RGBA Sticker-Sheet Batching (12 Icons / Call)

Pass 2–4 shipped NB3 stickers as multimodal style anchors and request a clean 4-column × 3-row transparent grid (`~512px`/cell, zero grid lines, zero text):

```json
{
  "model": "gemini-nano-banana-3",
  "input": [
    { "type": "image", "mime_type": "image/png", "data": "<STYLE_ANCHOR_1>" },
    { "type": "image", "mime_type": "image/png", "data": "<STYLE_ANCHOR_2>" },
    {
      "type": "text",
      "text": "Create a clean 4-column by 3-row (12 icons total) die-cut cel-shaded papercraft sticker icon sheet on a completely transparent background matching the EXACT art style, warm sepia outlines, matte paper grain, soft lighting, and thick off-white die-cut sticker border of the reference stickers. STRICT LAYOUT: center each icon cleanly inside its equal 4x3 grid cell with generous empty transparent margin around every icon so adjacent stickers NEVER touch. ZERO grid lines, ZERO frames, ZERO text or numbers.\nRow 1: [1] ..., [2] ..., [3] ..., [4] ...\nRow 2: [5] ..., [6] ..., [7] ..., [8] ...\nRow 3: [9] ..., [10] ..., [11] ..., [12] ..."
    }
  ],
  "generation_config": { "thinking_level": "high" },
  "response_format": {
    "type": "image",
    "background": "transparent",
    "aspect_ratio": "4:3",
    "mime_type": "image/png",
    "image_size": "2K"
  }
}
```

---

## 3. Measuring 9-Slice Insets & Symmetric Margins

Before finalizing `NB3_SLICES` in `nb3*Assets.ts`, inspect opaque vs. soft-shadow bounds with `scripts/nb3_pack.py --audit`:

- Compare `alpha > 8` (outer drop shadow) against `alpha > 220` (solid card rim).
- If one side has excess empty alpha margin (e.g., `30px` extra on the right vs `6px` on the left), crop it symmetrically so sibling cards (`Starfall Summit`, `Free Play`, shadowbox) line up pixel-flush.
- Set `slice` in **source pixels** cleanly past corner radii, stitches, corner sparkles, speech tails, or diagonal washi tape strips; set `edgeWidth` in **logical pixels** (~`slice / 2.5` for 2×–3× retina plates) so `top + bottom < minHeight` and `left + right < minWidth` on `320px` viewports.
