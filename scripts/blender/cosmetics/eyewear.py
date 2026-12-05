"""
Build all 7 NShapes Style Store 3D Eyewear items -> `assets/3d/cosmetics-eyewear.glb`.

Authoring origin `(0, 0, 0)` sits at the exact face eye-bridge center (`Head`-local `(0, +0.435, +0.470)`,
world `(0, 1.145, 0.490)`).
Left & right eye centers are at `X = ±0.225 m` (matching `axolotlFaceAtlas.ts` UV mapping exactly!).
Frames curve smoothly along the Mashimaro face arc (`y_b = 0.56 * x^2 - 0.036`) so lenses float
3.6 cm proud of `FaceDecal` (zero Z-fighting even during `CheekPuff`) while temple arms hug the sides.
"""
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common import (
    reset_scene,
    create_empty,
    make_sphere,
    make_box,
    make_cylinder,
    make_tube,
    make_extruded_poly,
    star_pts,
    heart_pts,
    sparkle_pts,
    export_cosmetic_pack,
)

EYE_X = 0.222


def face_arc_y(x, offset=0.0):
    """Smooth wrap-around face curvature in eyewear-local Blender space (-Y = forward)."""
    return 0.58 * (x * x) - 0.038 + offset


def add_temple_arms(parent, prefix, role="Mat_Primary", z_attach=0.022, r_arm=0.015, x_start=0.395):
    """Add symmetric left & right curved ear-arms hugging the Mashimaro cheek/temple contour."""
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [
            (sign * x_start, face_arc_y(x_start), z_attach),
            (sign * (x_start + 0.075), face_arc_y(x_start) + 0.055, z_attach + 0.004),
            (sign * 0.515, face_arc_y(x_start) + 0.165, z_attach - 0.004),
            (sign * 0.505, face_arc_y(x_start) + 0.285, z_attach - 0.025),
            (sign * 0.485, face_arc_y(x_start) + 0.345, z_attach - 0.068),
        ]
        make_tube(f"{prefix}_Arm_{tag}", parent, pts, r_arm, role=role, segs=10)


def add_nose_bridge(parent, prefix, role="Mat_Primary", x_span=0.085, z_base=0.022, arch=0.022, r=0.016):
    pts = [
        (-x_span, face_arc_y(x_span), z_base),
        (-x_span * 0.5, face_arc_y(x_span * 0.5) - 0.006, z_base + arch * 0.75),
        (0.0, face_arc_y(0.0) - 0.008, z_base + arch),
        (x_span * 0.5, face_arc_y(x_span * 0.5) - 0.006, z_base + arch * 0.75),
        (x_span, face_arc_y(x_span), z_base),
    ]
    make_tube(f"{prefix}_Bridge", parent, pts, r, role=role, segs=10)


def curve_deform(cx_center, y_extra=0.0):
    def fn(x, y, z):
        wx = x + cx_center
        return (x, y + face_arc_y(wx, y_extra) - face_arc_y(cx_center, y_extra), z)
    return fn


# 1. COOL SHADES (Classic Wayfarer acetate frames + smoked lenses + corner rivets!)
def build_cool_shades():
    root = create_empty("Item_cool_shades")
    add_temple_arms(root, "CS", role="Mat_Primary", z_attach=0.036, r_arm=0.017, x_start=0.378)
    add_nose_bridge(root, "CS", role="Mat_Primary", x_span=0.075, z_base=0.036, arch=0.014, r=0.018)

    # Wayfarer trapezoid-rounded lens shape
    frame_pts = [
        (-0.155, 0.064), (0.155, 0.064), (0.165, 0.042),
        (0.148, -0.048), (0.105, -0.082), (-0.105, -0.082),
        (-0.148, -0.048), (-0.165, 0.042),
    ]
    lens_pts = [(x * 0.84, z * 0.80) for (x, z) in frame_pts]

    for sign, tag in [(-1, "L"), (1, "R")]:
        cx = sign * EYE_X
        make_extruded_poly(
            f"CS_Frame_{tag}", root, frame_pts, depth=0.028, role="Mat_Primary", bevel=0.006,
            loc=(cx, face_arc_y(cx), 0.0), deform_fn=curve_deform(cx),
        )
        make_extruded_poly(
            f"CS_Lens_{tag}", root, lens_pts, depth=0.032, role="Mat_Secondary", bevel=0.003,
            loc=(cx, face_arc_y(cx, -0.003), 0.0), deform_fn=curve_deform(cx, -0.003), outline_weight=0.0,
        )
        # Tiny cream corner rivet stud
        rx = cx + sign * 0.132
        make_sphere(f"CS_Rivet_{tag}", root, role="Mat_Accent", r=0.012, loc=(rx, face_arc_y(rx, -0.020), 0.046), segs=8, rings=6, outline_weight=0.0)


# 2. STARBURST SHADES (Glam 5-point star frames + tinted star lenses!)
def build_starburst_shades():
    root = create_empty("Item_starburst_shades")
    add_temple_arms(root, "SS", role="Mat_Primary", z_attach=0.024, r_arm=0.015, x_start=0.390)
    add_nose_bridge(root, "SS", role="Mat_Primary", x_span=0.082, z_base=0.018, arch=0.012, r=0.016)

    outer_star = star_pts(0.188, 0.092, tips=5)
    inner_star = star_pts(0.142, 0.068, tips=5)
    for sign, tag in [(-1, "L"), (1, "R")]:
        cx = sign * EYE_X
        make_extruded_poly(
            f"SS_Frame_{tag}", root, outer_star, depth=0.026, role="Mat_Primary", bevel=0.005,
            loc=(cx, face_arc_y(cx), 0.005), deform_fn=curve_deform(cx),
        )
        make_extruded_poly(
            f"SS_Lens_{tag}", root, inner_star, depth=0.032, role="Mat_Secondary", bevel=0.003,
            loc=(cx, face_arc_y(cx, -0.003), 0.005), deform_fn=curve_deform(cx, -0.003), outline_weight=0.0,
        )
        sx = cx - sign * 0.042
        make_extruded_poly(
            f"SS_Sparkle_{tag}", root, sparkle_pts(0.032, 0.30), depth=0.012, role="Mat_Highlight", bevel=0.002,
            loc=(sx, face_arc_y(sx, -0.022), 0.032), outline_weight=0.0,
        )


# 3. HEART GLASSES (Sculpted tubular heart frames + rosy translucent lenses!)
def build_heart_glasses():
    root = create_empty("Item_heart_glasses")
    add_temple_arms(root, "HG", role="Mat_Primary", z_attach=0.034, r_arm=0.015, x_start=0.382)
    add_nose_bridge(root, "HG", role="Mat_Primary", x_span=0.075, z_base=0.028, arch=0.020, r=0.016)

    h2d = heart_pts(0.162, 0.148, segs=28)
    h_lens = heart_pts(0.142, 0.130, segs=24)
    for sign, tag in [(-1, "L"), (1, "R")]:
        cx = sign * EYE_X
        rim_pts = [(cx + x, face_arc_y(cx + x), z) for (x, z) in h2d]
        make_tube(f"HG_Rim_{tag}", root, rim_pts, 0.020, role="Mat_Primary", segs=10, closed=True)
        make_extruded_poly(
            f"HG_Lens_{tag}", root, h_lens, depth=0.014, role="Mat_Glass", bevel=0.002,
            loc=(cx, face_arc_y(cx), 0.0), deform_fn=curve_deform(cx), outline_weight=0.0,
        )


# 4. PIXEL SHADES (8-bit "Deal With It" stepped block glasses + crisp white glint squares!)
def build_pixel_shades():
    root = create_empty("Item_pixel_shades")
    p = 0.044  # 1 crisp 8-bit pixel unit!
    z_top = 0.056

    # Continuous horizontal 8-bit brow bar curved slightly across face
    for ix in range(-9, 10):
        x = ix * p
        make_box(f"PS_Brow_{ix}", root, role="Mat_Primary", size=(p * 1.03, 0.028, p * 1.05), bevel=0.003, loc=(x, face_arc_y(x), z_top))

    # Stepped temple arms curving back on both sides
    for sign, tag in [(-1, "L"), (1, "R")]:
        for step in range(1, 7):
            x = sign * (0.43 + min(0.08, step * 0.022))
            y = face_arc_y(0.42) + step * 0.048
            make_box(f"PS_Arm_{tag}_{step}", root, role="Mat_Primary", size=(0.028, 0.052, p), bevel=0.003, loc=(x, y, z_top))
        make_box(f"PS_ArmDrop_{tag}", root, role="Mat_Primary", size=(0.028, p, p * 1.6), bevel=0.003, loc=(sign * 0.505, face_arc_y(0.42) + 0.30, z_top - p * 0.8))

    # Stepped 3-row pixel lenses + white diagonal pixel sheen
    for sign, tag in [(-1, "L"), (1, "R")]:
        cx = sign * EYE_X
        rows = [
            (1, 5, 0.0),
            (2, 4, 0.0),
            (3, 3, 0.0),
        ]
        for row_i, count, _ in rows:
            z = z_top - row_i * p
            start_x = cx - (count - 1) * 0.5 * p
            for k in range(count):
                x = start_x + k * p
                make_box(f"PS_Lens_{tag}_{row_i}_{k}", root, role="Mat_Primary", size=(p * 1.03, 0.028, p * 1.03), bevel=0.003, loc=(x, face_arc_y(x), z))
        # Iconic 2 diagonal white glint pixels on each lens!
        for gi, (gx_off, gz_off) in enumerate([(-1.0, -1.0), (-0.15, -2.0)]):
            gx = cx + gx_off * p
            gz = z_top + gz_off * p
            make_box(f"PS_Glint_{tag}_{gi}", root, role="Mat_Highlight", size=(p * 0.65, 0.034, p * 0.65), bevel=0.002, loc=(gx, face_arc_y(gx, -0.005), gz), outline_weight=0.0)


# 5. SCHOLAR GLASSES (Round antique brass wire frames + translucent round lenses!)
def build_scholar_glasses():
    root = create_empty("Item_scholar_glasses")
    add_temple_arms(root, "SG", role="Mat_Primary", z_attach=0.008, r_arm=0.011, x_start=0.382)
    add_nose_bridge(root, "SG", role="Mat_Primary", x_span=0.068, z_base=0.008, arch=0.032, r=0.012)

    rad = 0.156
    segs = 28
    circle_2d = [(math.cos(math.tau * i / segs) * (rad - 0.008), math.sin(math.tau * i / segs) * (rad - 0.008)) for i in range(segs)]
    for sign, tag in [(-1, "L"), (1, "R")]:
        cx = sign * EYE_X
        rim_pts = [(cx + math.cos(math.tau * i / segs) * rad, face_arc_y(cx + math.cos(math.tau * i / segs) * rad), math.sin(math.tau * i / segs) * rad) for i in range(segs)]
        make_tube(f"SG_Rim_{tag}", root, rim_pts, 0.015, role="Mat_Primary", segs=10, closed=True)
        make_extruded_poly(
            f"SG_Lens_{tag}", root, circle_2d, depth=0.010, role="Mat_Glass", bevel=0.001,
            loc=(cx, face_arc_y(cx), 0.0), deform_fn=curve_deform(cx), outline_weight=0.0,
        )


# 6. CYBER VISOR (Wrap-around retro-futuristic translucent shield + glowing scanline + ear pods!)
def build_cyber_visor():
    root = create_empty("Item_cyber_visor")
    # Continuous curved visor shield with nose notch
    shield_2d = [
        (-0.405, 0.072), (-0.180, 0.095), (0.0, 0.098), (0.180, 0.095), (0.405, 0.072),
        (0.415, -0.048), (0.365, -0.090), (0.062, -0.090),
        (0.0, -0.032), (-0.062, -0.090),
        (-0.365, -0.090), (-0.415, -0.048),
    ]
    make_extruded_poly(
        "CV_Shield", root, shield_2d, depth=0.022, role="Mat_Glass", bevel=0.004,
        loc=(0, face_arc_y(0.0), 0.0),
        deform_fn=lambda x, y, z: (x, y + face_arc_y(x) - face_arc_y(0.0), z),
    )
    # Glowing horizontal scanline bar across center of visor
    scan_pts = [(x, face_arc_y(x, -0.014), 0.006) for x in (-0.36, -0.24, -0.12, 0.0, 0.12, 0.24, 0.36)]
    make_tube("CV_Scanline", root, scan_pts, 0.011, role="Mat_Accent", segs=8, outline_weight=0.0)

    # Sturdy titanium temple straps + circular receiver pods on both sides
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [
            (sign * 0.405, face_arc_y(0.405), 0.005),
            (sign * 0.495, face_arc_y(0.405) + 0.08, 0.005),
            (sign * 0.525, face_arc_y(0.405) + 0.22, 0.005),
        ]
        make_tube(f"CV_Strap_{tag}", root, pts, 0.024, role="Mat_Secondary", segs=10)
        make_cylinder(f"CV_Pod_{tag}", root, role="Mat_Secondary", r_bot=0.052, r_top=0.048, depth=0.038, segs=16, loc=(sign * 0.525, face_arc_y(0.405) + 0.22, 0.005), rot=(0, math.pi * 0.5, 0))
        make_sphere(f"CV_PodLED_{tag}", root, role="Mat_Accent", r=0.022, loc=(sign * 0.545, face_arc_y(0.405) + 0.22, 0.005), segs=10, rings=8, outline_weight=0.0)


# 7. MONOCLE (Dapper Victorian gold monocle on right eye + beaded hanging chain!)
def build_monocle():
    root = create_empty("Item_monocle")
    cx = EYE_X  # Viewer's right eye!
    rad = 0.158
    segs = 28
    rim_pts = [(cx + math.cos(math.tau * i / segs) * rad, face_arc_y(cx + math.cos(math.tau * i / segs) * rad), math.sin(math.tau * i / segs) * rad) for i in range(segs)]
    make_tube("MN_Rim", root, rim_pts, 0.018, role="Mat_Primary", segs=10, closed=True)
    circle_2d = [(math.cos(math.tau * i / segs) * (rad - 0.010), math.sin(math.tau * i / segs) * (rad - 0.010)) for i in range(segs)]
    make_extruded_poly(
        "MN_Lens", root, circle_2d, depth=0.010, role="Mat_Glass", bevel=0.001,
        loc=(cx, face_arc_y(cx), 0.0), deform_fn=curve_deform(cx), outline_weight=0.0,
    )
    # Clasp lug + gracefully draping beaded chain along outer right cheek
    clasp_x = cx + rad * 0.96
    make_sphere("MN_Clasp", root, role="Mat_Primary", r=0.024, loc=(clasp_x, face_arc_y(clasp_x), -0.025), segs=10, rings=8)
    chain_pts = [
        (clasp_x, face_arc_y(clasp_x), -0.025),
        (clasp_x + 0.055, face_arc_y(clasp_x + 0.04) + 0.010, -0.105),
        (clasp_x + 0.045, face_arc_y(clasp_x + 0.03) + 0.015, -0.195),
        (clasp_x - 0.010, face_arc_y(clasp_x) + 0.010, -0.275),
        (clasp_x - 0.075, face_arc_y(clasp_x - 0.04) + 0.005, -0.335),
    ]
    make_tube("MN_Chain", root, chain_pts, 0.009, role="Mat_Primary", segs=8)
    for i, pt in enumerate(chain_pts[1:]):
        make_sphere(f"MN_Bead_{i}", root, role="Mat_Primary", r=0.015, loc=pt, segs=8, rings=6, outline_weight=0.0)


def main():
    reset_scene()
    build_cool_shades()
    build_starburst_shades()
    build_heart_glasses()
    build_pixel_shades()
    build_scholar_glasses()
    build_cyber_visor()
    build_monocle()

    out_path = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", "assets", "3d", "cosmetics-eyewear.glb"))
    export_cosmetic_pack(out_path)


if __name__ == "__main__":
    main()
