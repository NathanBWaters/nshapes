#!/usr/bin/env python3
"""
Reusable Nano Banana 3 asset post-processing & QA helper for NShapes.

Supports:
  1. `pack`:   Official alpha cleanup (alpha < 16 -> 0), optional tight alpha trim,
               aspect-preserving retina downscale, and `cwebp -q 86 -alpha_q 95 -m 6`.
  2. `slice`:  Slice a 4x3 (or CxR) 2K RGBA sticker sheet into named trimmed PNGs/WebPs.
  3. `sheet`:  Render a dark-checkerboard contact sheet of PNG/WebP assets for visual QA.
  4. `audit`:  Report exact dimensions, aspect ratios, alpha extrema, and thr=8 vs thr=220
               bounding boxes (to spot asymmetric shadow margins & compute 9-slice insets).
"""
from __future__ import annotations

import argparse
import math
import pathlib
import subprocess
import sys
import tempfile
from PIL import Image, ImageDraw


def clean_alpha(im: Image.Image, threshold: int = 16) -> Image.Image:
    rgba = im.convert("RGBA")
    r, g, b, a = rgba.split()
    a = a.point(lambda v: 0 if v < threshold else v)
    return Image.merge("RGBA", (r, g, b, a))


def trim_alpha(im: Image.Image, pad: int = 4, threshold: int = 16) -> Image.Image:
    rgba = clean_alpha(im, threshold=threshold)
    bbox = rgba.getchannel("A").getbbox()
    if not bbox:
        return rgba
    x0, y0, x1, y1 = bbox
    return rgba.crop((
        max(0, x0 - pad),
        max(0, y0 - pad),
        min(rgba.width, x1 + pad),
        min(rgba.height, y1 + pad),
    ))


def downscale(im: Image.Image, max_w: int | None, max_h: int | None) -> Image.Image:
    if not max_w and not max_h:
        return im
    tw = max_w or im.width
    th = max_h or im.height
    scale = min(tw / im.width, th / im.height, 1.0)
    if scale >= 1.0:
        return im
    return im.resize(
        (max(1, round(im.width * scale)), max(1, round(im.height * scale))),
        Image.Resampling.LANCZOS,
    )


def save_webp(im: Image.Image, out_path: pathlib.Path, quality: int = 86, alpha_q: int = 95) -> float:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".png") as tmp:
        im.save(tmp.name, "PNG")
        subprocess.run(
            ["cwebp", "-quiet", "-q", str(quality), "-alpha_q", str(alpha_q), "-m", "6", "-sharp_yuv", tmp.name, "-o", str(out_path)],
            check=True,
        )
    return out_path.stat().st_size / 1024.0


def make_checkerboard(w: int, h: int, cell: int = 12) -> Image.Image:
    bg = Image.new("RGB", (w, h), (36, 38, 44))
    draw = ImageDraw.Draw(bg)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            if ((x // cell) + (y // cell)) % 2 == 0:
                draw.rectangle([x, y, x + cell - 1, y + cell - 1], fill=(54, 57, 65))
    return bg


def cmd_pack(args: argparse.Namespace) -> None:
    src = pathlib.Path(args.input)
    out = pathlib.Path(args.output)
    im = Image.open(src)
    if args.opaque:
        im = im.convert("RGB")
    else:
        im = trim_alpha(im, pad=args.pad, threshold=args.alpha_threshold) if args.trim else clean_alpha(im, threshold=args.alpha_threshold)
    im = downscale(im, args.max_w, args.max_h)
    kb = save_webp(im, out, quality=args.quality, alpha_q=args.alpha_q)
    print(f"{out.name:36s} {im.size[0]:4d}x{im.size[1]:<4d} aspect={im.size[0]/im.size[1]:.4f} {kb:6.1f} KB")


def cmd_slice(args: argparse.Namespace) -> None:
    sheet = clean_alpha(Image.open(args.sheet), threshold=args.alpha_threshold)
    names = [n.strip() for n in args.names.split(",") if n.strip()]
    cols, rows = args.cols, args.rows
    if len(names) > cols * rows:
        raise SystemExit(f"Got {len(names)} names for a {cols}x{rows} grid")
    out_dir = pathlib.Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    hd_out_dir = pathlib.Path(args.hd_out_dir) if args.hd_out_dir else None
    if hd_out_dir:
        hd_out_dir.mkdir(parents=True, exist_ok=True)
    cw = sheet.width / cols
    ch = sheet.height / rows
    total_kb = 0.0
    total_hd_kb = 0.0
    for idx, name in enumerate(names):
        r, c = divmod(idx, cols)
        x0 = round(c * cw) + args.inset
        y0 = round(r * ch) + args.inset
        x1 = round((c + 1) * cw) - args.inset
        y1 = round((r + 1) * ch) - args.inset
        trimmed = trim_alpha(sheet.crop((x0, y0, x1, y1)), pad=args.pad, threshold=args.alpha_threshold)
        sm_im = clean_alpha(downscale(trimmed, args.max_size, args.max_size), threshold=12)
        out_path = out_dir / f"{name}.webp"
        kb = save_webp(sm_im, out_path, quality=args.quality, alpha_q=args.alpha_q)
        total_kb += kb
        hd_note = ""
        if hd_out_dir:
            hd_im = clean_alpha(downscale(trimmed, args.hd_max_size, args.hd_max_size), threshold=12)
            hd_path = hd_out_dir / f"{name}.webp"
            hd_kb = save_webp(hd_im, hd_path, quality=args.hd_quality, alpha_q=args.alpha_q)
            total_hd_kb += hd_kb
            hd_note = f"  | hd {hd_im.size[0]:3d}x{hd_im.size[1]:<3d} {hd_kb:5.1f} KB"
        print(f"  [{idx+1:2d}] {out_path.name:34s} {sm_im.size[0]:3d}x{sm_im.size[1]:<3d} {kb:5.1f} KB{hd_note}")
    summary = f"Sliced {len(names)} stickers -> {total_kb:.1f} KB sm"
    if hd_out_dir:
        summary += f", {total_hd_kb:.1f} KB hd"
    print(summary)


def cmd_pack_tiers(args: argparse.Namespace) -> None:
    """Pack one or more high-res sticker PNGs into matching sm (160px) and hd (480px) WebP pairs."""
    sm_dir = pathlib.Path(args.sm_dir)
    hd_dir = pathlib.Path(args.hd_dir)
    sm_dir.mkdir(parents=True, exist_ok=True)
    hd_dir.mkdir(parents=True, exist_ok=True)
    sm_kb_total = 0.0
    hd_kb_total = 0.0
    for p_str in sorted(args.inputs):
        src = pathlib.Path(p_str)
        trimmed = trim_alpha(Image.open(src), pad=args.pad, threshold=args.alpha_threshold)
        sm_im = clean_alpha(downscale(trimmed, args.sm_max_size, args.sm_max_size), threshold=12)
        hd_im = clean_alpha(downscale(trimmed, args.hd_max_size, args.hd_max_size), threshold=12)
        sm_kb = save_webp(sm_im, sm_dir / f"{src.stem}.webp", quality=args.sm_quality, alpha_q=args.alpha_q)
        hd_kb = save_webp(hd_im, hd_dir / f"{src.stem}.webp", quality=args.hd_quality, alpha_q=args.alpha_q)
        sm_kb_total += sm_kb
        hd_kb_total += hd_kb
        print(
            f"  {src.stem:28s} sm={sm_im.size[0]:3d}x{sm_im.size[1]:<3d} ({sm_kb:4.1f}KB)  "
            f"hd={hd_im.size[0]:3d}x{hd_im.size[1]:<3d} ({hd_kb:5.1f}KB)"
        )
    print(f"Packed {len(args.inputs)} dual-tier stickers -> sm {sm_kb_total:.1f} KB, hd {hd_kb_total:.1f} KB")


def cmd_sheet(args: argparse.Namespace) -> None:
    paths = sorted(pathlib.Path(p) for p in args.inputs)
    if not paths:
        raise SystemExit("No input files provided")
    cols = min(args.cols, len(paths))
    rows = math.ceil(len(paths) / cols)
    cell = args.cell
    label_h = 24
    pad = 12
    canvas = Image.new("RGB", (cols * (cell + pad) + pad, rows * (cell + label_h + pad) + pad), (20, 21, 26))
    draw = ImageDraw.Draw(canvas)
    for idx, p in enumerate(paths):
        r, c = divmod(idx, cols)
        ox = pad + c * (cell + pad)
        oy = pad + r * (cell + label_h + pad)
        draw.text((ox + 2, oy + 4), p.stem[:28], fill=(235, 232, 224))
        bg = make_checkerboard(cell, cell)
        im = Image.open(p).convert("RGBA")
        scale = min((cell - 12) / im.width, (cell - 12) / im.height, 1.0)
        nw, nh = max(1, round(im.width * scale)), max(1, round(im.height * scale))
        im_r = im.resize((nw, nh), Image.Resampling.LANCZOS)
        bg.paste(im_r, ((cell - nw) // 2, (cell - nh) // 2), im_r)
        canvas.paste(bg, (ox, oy + label_h))
    out = pathlib.Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out, "PNG")
    print(f"Saved checkerboard sheet ({len(paths)} assets): {out}")


def cmd_audit(args: argparse.Namespace) -> None:
    for p_str in sorted(args.inputs):
        p = pathlib.Path(p_str)
        im = Image.open(p).convert("RGBA")
        w, h = im.size
        a = im.getchannel("A")
        b8 = a.point(lambda v: 255 if v > 8 else 0).getbbox()
        b220 = a.point(lambda v: 255 if v > 220 else 0).getbbox()
        kb = p.stat().st_size / 1024.0
        margins = ""
        if b8:
            margins = f"margins(l,t,r,b)=({b8[0]},{b8[1]},{w-b8[2]},{h-b8[3]})"
        print(f"{p.name:36s} {w:4d}x{h:<4d} ar={w/h:.4f} {kb:6.1f}KB  core220={b220}  {margins}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Nano Banana 3 asset post-processing & QA helper")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_pack = sub.add_parser("pack", help="Clean alpha, optionally trim & downscale, and pack WebP")
    p_pack.add_argument("input")
    p_pack.add_argument("output")
    p_pack.add_argument("--trim", action="store_true", help="Tightly trim transparent margins")
    p_pack.add_argument("--opaque", action="store_true", help="Drop alpha channel for opaque backdrops")
    p_pack.add_argument("--pad", type=int, default=4)
    p_pack.add_argument("--alpha-threshold", type=int, default=16)
    p_pack.add_argument("--max-w", type=int, default=None)
    p_pack.add_argument("--max-h", type=int, default=None)
    p_pack.add_argument("--quality", type=int, default=86)
    p_pack.add_argument("--alpha-q", type=int, default=95)
    p_pack.set_defaults(func=cmd_pack)

    p_slice = sub.add_parser("slice", help="Slice a CxR 2K RGBA sticker sheet into named WebPs")
    p_slice.add_argument("sheet")
    p_slice.add_argument("out_dir")
    p_slice.add_argument("--names", required=True, help="Comma-separated output basenames in row-major order")
    p_slice.add_argument("--cols", type=int, default=4)
    p_slice.add_argument("--rows", type=int, default=3)
    p_slice.add_argument("--inset", type=int, default=6, help="Pixels trimmed inside each grid cell boundary")
    p_slice.add_argument("--pad", type=int, default=4)
    p_slice.add_argument("--alpha-threshold", type=int, default=16)
    p_slice.add_argument("--max-size", type=int, default=160)
    p_slice.add_argument("--quality", type=int, default=86)
    p_slice.add_argument("--alpha-q", type=int, default=95)
    p_slice.add_argument("--hd-out-dir", default=None, help="Optional HD output dir (e.g. assets/papercraft/weapons-hd)")
    p_slice.add_argument("--hd-max-size", type=int, default=480)
    p_slice.add_argument("--hd-quality", type=int, default=82)
    p_slice.set_defaults(func=cmd_slice)

    p_tiers = sub.add_parser("pack-tiers", help="Pack raw weapon PNGs into matching sm (160px) and hd (480px) WebP pairs")
    p_tiers.add_argument("inputs", nargs="+")
    p_tiers.add_argument("--sm-dir", required=True)
    p_tiers.add_argument("--hd-dir", required=True)
    p_tiers.add_argument("--pad", type=int, default=2)
    p_tiers.add_argument("--alpha-threshold", type=int, default=16)
    p_tiers.add_argument("--sm-max-size", type=int, default=160)
    p_tiers.add_argument("--hd-max-size", type=int, default=480)
    p_tiers.add_argument("--sm-quality", type=int, default=86)
    p_tiers.add_argument("--hd-quality", type=int, default=82)
    p_tiers.add_argument("--alpha-q", type=int, default=95)
    p_tiers.set_defaults(func=cmd_pack_tiers)

    p_sheet = sub.add_parser("sheet", help="Build a dark-checkerboard QA contact sheet")
    p_sheet.add_argument("output")
    p_sheet.add_argument("inputs", nargs="+")
    p_sheet.add_argument("--cols", type=int, default=4)
    p_sheet.add_argument("--cell", type=int, default=220)
    p_sheet.set_defaults(func=cmd_sheet)

    p_audit = sub.add_parser("audit", help="Inspect dimensions, aspect ratios, opaque cores, and margins")
    p_audit.add_argument("inputs", nargs="+")
    p_audit.set_defaults(func=cmd_audit)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
