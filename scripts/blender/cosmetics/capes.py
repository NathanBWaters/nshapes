"""
Build all 6 NShapes Style Store 3D Capes & Back items -> `assets/3d/cosmetics-capes.glb`.

Authoring origin `(0, 0, 0)` sits flush against the upper back (`Spine`-local `(0, +0.16, -0.34)`,
world `(0, 0.61, -0.34)`). Blender `+Y` = BACK away from torso, `+Z` = UP, `+X` = viewer's right.

Optional child empty `FrontMount` is authored in Neck-mount local coordinates (`world (0, 0.715, 0.02)`)
and reparented cleanly by `cosmetic3DManager.ts` so front clasps, backpack straps, jetpack harnesses,
and front scarf wraps hug every character's front chest cleanly while back pieces shift outward
automatically on `cairn_turtle` (shell) via `CHARACTER_3D_COSMETIC_FITS`!
"""
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bmesh
from common import (
    reset_scene,
    create_empty,
    sample_torso_profile,
    make_sphere,
    make_box,
    make_cylinder,
    make_tube,
    make_extruded_poly,
    star_pts,
    sparkle_pts,
    finish_mesh,
    export_cosmetic_pack,
)

NECK_WORLD_Y = 0.715
NECK_MOUNT_Z_THREE = 0.02


def chest_y_at(x, z_local, clearance=0.050):
    rx, zf, _ = sample_torso_profile(NECK_WORLD_Y + z_local)
    rx_p = rx + clearance
    zf_p = zf + clearance
    u = max(-0.96, min(0.96, x / max(0.05, rx_p)))
    return -(zf_p * math.sqrt(max(0.04, 1.0 - u * u)) - NECK_MOUNT_Z_THREE)


# 1. HERO CAPE (Broad billowing hero mantle arching gracefully behind body + gold trim & front clasp!)
def build_hero_cape():
    root = create_empty("Item_hero_cape")
    # Billowing cloth surface flaring cleanly outward & backward to clear tails!
    bm = bmesh.new()
    nu, nv = 18, 12
    fg, bg = [], []
    for j in range(nv + 1):
        v = j / nv  # 0 = top shoulder attach, 1 = billowing lower hem
        z = 0.095 - v * 0.565
        hw = 0.295 + 0.345 * (v ** 0.85)
        y_billow = 0.020 + 0.320 * (v ** 1.15)
        th = 0.024
        rf, rb = [], []
        for i in range(nu + 1):
            u = (i / nu) * 2.0 - 1.0  # -1..+1
            x = u * hw
            # Soft pleated drape ripple + slight wrap forward at top shoulders
            pleat = 0.028 * math.cos(u * math.pi * 2.5) * v
            wrap = -0.115 * (u * u) * (1.0 - 0.65 * v)
            y = y_billow + pleat + wrap
            z_scallop = z + 0.028 * (1.0 - u * u) * v  # Gentle arch clearing tail!
            rf.append(bm.verts.new((x, y - th * 0.5, z_scallop)))
            rb.append(bm.verts.new((x, y + th * 0.5, z_scallop)))
        fg.append(rf)
        bg.append(rb)

    for j in range(nv):
        for i in range(nu):
            bm.faces.new((bg[j][i], bg[j][i + 1], bg[j + 1][i + 1], bg[j + 1][i]))
            bm.faces.new((fg[j][i + 1], fg[j][i], fg[j + 1][i], fg[j + 1][i + 1]))
    for i in range(nu):
        bm.faces.new((bg[0][i + 1], bg[0][i], fg[0][i], fg[0][i + 1]))
        bm.faces.new((bg[nv][i], bg[nv][i + 1], fg[nv][i + 1], fg[nv][i]))
    for j in range(nv):
        bm.faces.new((bg[j][0], bg[j + 1][0], fg[j + 1][0], fg[j][0]))
        bm.faces.new((bg[j + 1][nu], bg[j][nu], fg[j][nu], fg[j + 1][nu]))
    finish_mesh(bm, "HC_Mantle", root, role="Mat_Primary")

    # Gleaming gold trim tube along bottom billowing hem!
    hem_pts = []
    for i in range(19):
        u = (i / 18.0) * 2.0 - 1.0
        x = u * 0.635
        y = 0.340 + 0.028 * math.cos(u * math.pi * 2.5) - 0.040 * (u * u)
        z = -0.468 + 0.028 * (1.0 - u * u)
        hem_pts.append((x, y, z))
    make_tube("HC_GoldTrim", root, hem_pts, 0.018, role="Mat_Accent", segs=8)

    # Front minimal collar cord & golden clasp medallion
    front = create_empty("FrontMount", parent=root)
    cord_pts = [(x, chest_y_at(x, -0.015, 0.042), -0.015 - 0.015 * (1.0 - (x / 0.25) ** 2)) for x in (-0.24, -0.14, 0.0, 0.14, 0.24)]
    make_tube("HC_Cord", front, cord_pts, 0.012, role="Mat_Ink", segs=8)
    make_sphere("HC_Clasp", front, role="Mat_Accent", r=0.036, scale=(1.0, 0.60, 1.0), loc=(0, chest_y_at(0, -0.030, 0.056), -0.030), segs=12, rings=8)


# 2. FAIRY WINGS (Pastel sculpted upper + lower butterfly wings fanning past shoulders!)
def build_fairy_wings():
    root = create_empty("Item_fairy_wings")
    upper_2d = [
        (0.0, 0.02), (0.14, 0.22), (0.34, 0.34), (0.52, 0.32),
        (0.58, 0.16), (0.48, -0.02), (0.26, -0.08), (0.0, -0.05),
    ]
    lower_2d = [
        (0.0, -0.04), (0.26, -0.06), (0.46, -0.14), (0.44, -0.32),
        (0.28, -0.38), (0.12, -0.26), (0.0, -0.14),
    ]
    for sign, tag in [(-1, "L"), (1, "R")]:
        up = [(sign * x, z) for (x, z) in upper_2d]
        lo = [(sign * x, z) for (x, z) in lower_2d]
        if sign < 0:
            up = list(reversed(up))
            lo = list(reversed(lo))
        yaw = -sign * 0.56  # sweep gracefully backward at ~32°!
        make_extruded_poly(f"FW_Upper_{tag}", root, up, depth=0.024, role="Mat_Primary", bevel=0.008, loc=(sign * 0.095, 0.035, 0.02), rot=(0, 0, yaw))
        make_extruded_poly(f"FW_Lower_{tag}", root, lo, depth=0.022, role="Mat_Secondary", bevel=0.007, loc=(sign * 0.095, 0.045, 0.01), rot=(0, 0, yaw))
        # Cute golden pixie dot & floating corner sparkle
        make_sphere(f"FW_Dot_{tag}", root, role="Mat_Accent", r=0.036, loc=(sign * 0.44, 0.24, 0.18), segs=10, rings=8, outline_weight=0.0)
        make_extruded_poly(f"FW_Sparkle_{tag}", root, sparkle_pts(0.046, 0.28), depth=0.014, role="Mat_Accent", bevel=0.003, loc=(sign * 0.54, 0.26, 0.34))


# 3. JET PACK (Twin retro brushed-tin rocket thrusters + cones + fins + glowing plumes + harness!)
def build_jet_pack():
    root = create_empty("Item_jet_pack")
    # Center mounting cross-brace
    make_box("JP_Bridge", root, role="Mat_Steel", size=(0.34, 0.08, 0.14), bevel=0.012, loc=(0, 0.075, -0.02))
    for sign, tag in [(-1, "L"), (1, "R")]:
        bx = sign * 0.215
        by = 0.135
        # Main retro tin booster cylinder
        make_cylinder(f"JP_Tank_{tag}", root, role="Mat_Primary", r_bot=0.108, r_top=0.108, depth=0.34, segs=20, loc=(bx, by, -0.045))
        # Dome rocket nose cone
        make_sphere(f"JP_Cone_{tag}", root, role="Mat_Secondary", r=0.108, scale=(1.0, 1.0, 1.15), loc=(bx, by, 0.125), segs=18, rings=12)
        # Decorative accent stripe band
        make_cylinder(f"JP_Band_{tag}", root, role="Mat_Secondary", r_bot=0.114, r_top=0.114, depth=0.058, segs=20, loc=(bx, by, -0.045))
        # Outer stabilizer fin
        fin_2d = [(0.0, 0.05), (sign * 0.14, -0.10), (sign * 0.14, -0.15), (0.0, -0.14)]
        if sign < 0:
            fin_2d = list(reversed(fin_2d))
        make_extruded_poly(f"JP_Fin_{tag}", root, fin_2d, depth=0.022, role="Mat_Secondary", bevel=0.005, loc=(bx + sign * 0.095, by, -0.045))
        # Steel exhaust nozzle
        make_cylinder(f"JP_Nozzle_{tag}", root, role="Mat_Steel", r_bot=0.095, r_top=0.068, depth=0.072, segs=16, loc=(bx, by, -0.245))
        # Stylized storybook flame plume + glowing inner honey core!
        make_cylinder(f"JP_FlameOut_{tag}", root, role="Mat_Orange", r_bot=0.008, r_top=0.076, depth=0.185, segs=14, loc=(bx, by, -0.365))
        make_cylinder(f"JP_FlameIn_{tag}", root, role="Mat_Accent", r_bot=0.006, r_top=0.046, depth=0.125, segs=12, loc=(bx, by - 0.015, -0.338), outline_weight=0.0)

    # Front chest harness straps + buckle
    front = create_empty("FrontMount", parent=root)
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [(sign * 0.195, chest_y_at(sign * 0.195, z, 0.052), z) for z in (-0.01, -0.08, -0.16)]
        make_tube(f"JP_Strap_{tag}", front, pts, 0.020, role="Mat_Steel", segs=8, scale_xy=(1.2, 0.5))
    cross = [(x, chest_y_at(x, -0.115, 0.056), -0.115) for x in (-0.19, -0.09, 0.0, 0.09, 0.19)]
    make_tube("JP_ChestBar", front, cross, 0.018, role="Mat_Steel", segs=8)
    make_box("JP_ChestBuckle", front, role="Mat_Secondary", size=(0.085, 0.036, 0.070), bevel=0.008, loc=(0, chest_y_at(0, -0.115, 0.066), -0.115))


# 4. ANGEL WINGS (Plush scalloped multi-feather celestial wings + gold upper rim!)
def build_angel_wings():
    root = create_empty("Item_angel_wings")
    wing_2d = [
        (0.0, 0.04), (0.18, 0.24), (0.42, 0.36), (0.62, 0.28),
        (0.54, 0.16), (0.60, 0.08), (0.50, 0.00), (0.54, -0.09),
        (0.42, -0.15), (0.38, -0.24), (0.24, -0.25), (0.10, -0.16), (0.0, -0.08),
    ]
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [(sign * x, z) for (x, z) in wing_2d]
        if sign < 0:
            pts = list(reversed(pts))
        yaw = -sign * 0.50
        make_extruded_poly(f"AW_Wing_{tag}", root, pts, depth=0.042, role="Mat_Primary", bevel=0.014, loc=(sign * 0.095, 0.035, 0.035), rot=(0, 0, yaw))
        # Gold upper rim sweep
        rim = [
            (sign * 0.16, 0.07, 0.10),
            (sign * 0.30, 0.14, 0.24),
            (sign * 0.46, 0.22, 0.34),
            (sign * 0.56, 0.28, 0.30),
        ]
        make_tube(f"AW_GoldRim_{tag}", root, rim, 0.018, role="Mat_Accent", segs=8)
        make_extruded_poly(f"AW_Sparkle_{tag}", root, sparkle_pts(0.044, 0.28), depth=0.014, role="Mat_Accent", bevel=0.003, loc=(sign * 0.58, 0.26, 0.38))


# 5. STAR BACKPACK (Plump hiker rucksack + rolled top sleeping bag + side pouches + gold star + straps!)
def build_star_backpack():
    root = create_empty("Item_star_backpack")
    # Main plump rucksack body
    make_box("SBP_Pack", root, role="Mat_Primary", size=(0.52, 0.24, 0.44), bevel=0.065, loc=(0, 0.145, -0.075))
    # Top flap lid
    make_box("SBP_Flap", root, role="Mat_PrimaryDark", size=(0.53, 0.245, 0.12), bevel=0.040, loc=(0, 0.150, 0.105))
    # Rolled ochre sleeping bag strapped across top of rucksack!
    make_cylinder("SBP_Bedroll", root, role="Mat_Secondary", r_bot=0.088, r_top=0.088, depth=0.66, segs=18, loc=(0, 0.135, 0.195), rot=(0, math.pi * 0.5, 0))
    # Bedroll straps
    for sign, tag in [(-1, "L"), (1, "R")]:
        make_cylinder(f"SBP_RollStrap_{tag}", root, role="Mat_Brown", r_bot=0.094, r_top=0.094, depth=0.032, segs=16, loc=(sign * 0.165, 0.135, 0.195), rot=(0, math.pi * 0.5, 0))
        # Cute side pouches peeking cleanly past torso!
        make_box(f"SBP_Pouch_{tag}", root, role="Mat_Secondary", size=(0.115, 0.155, 0.205), bevel=0.032, loc=(sign * 0.305, 0.135, -0.125))
    # Big gold star badge on back & mini star charm peeking on left pocket!
    make_extruded_poly("SBP_BackStar", root, star_pts(0.088, 0.040), depth=0.022, role="Mat_Accent", bevel=0.005, loc=(0, 0.275, -0.055))
    make_extruded_poly("SBP_SideStar", root, star_pts(0.058, 0.026), depth=0.018, role="Mat_Accent", bevel=0.004, loc=(-0.365, 0.075, -0.115))

    # Front backpack shoulder straps hugging front shoulders!
    front = create_empty("FrontMount", parent=root)
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [
            (sign * 0.225, chest_y_at(sign * 0.225, 0.01, 0.048), 0.01),
            (sign * 0.245, chest_y_at(sign * 0.245, -0.08, 0.054), -0.08),
            (sign * 0.205, chest_y_at(sign * 0.205, -0.18, 0.054), -0.18),
        ]
        make_tube(f"SBP_FrontStrap_{tag}", front, pts, 0.026, role="Mat_Secondary", segs=8, scale_xy=(1.25, 0.48))


# 6. COZY SCARF TAILS (Fluttering striped wool tails off both shoulders + warm front collar wrap!)
def build_cozy_scarf_tails():
    root = create_empty("Item_cozy_scarf_tails")
    # Longer tail sweeping playfully off viewer's LEFT (-X) & slightly back
    pts_l = [(-0.18, 0.02, 0.06), (-0.36, 0.06, 0.04), (-0.54, 0.12, -0.04), (-0.68, 0.16, -0.16)]
    make_tube("CST_TailL", root, pts_l, [0.068, 0.076, 0.082, 0.086], role="Mat_Primary", segs=12, scale_xy=(0.35, 1.0))
    for i, p in enumerate([(-0.40, 0.07, 0.02), (-0.56, 0.13, -0.06)]):
        make_box(f"CST_StripeL_{i}", root, role="Mat_Secondary", size=(0.032, 0.072, 0.172), bevel=0.005, loc=p, rot=(0, 0.45, -0.22), outline_weight=0.0)
    for fi, dz in enumerate([-0.05, 0.0, 0.05]):
        make_tube(f"CST_FringeL_{fi}", root, [(-0.68, 0.16, -0.16 + dz), (-0.76, 0.19, -0.21 + dz)], 0.013, role="Mat_Accent", segs=6)

    # Secondary shorter tail peeking off viewer's RIGHT (+X)
    pts_r = [(0.18, 0.02, 0.04), (0.35, 0.08, -0.01), (0.50, 0.15, -0.12), (0.60, 0.20, -0.24)]
    make_tube("CST_TailR", root, pts_r, [0.062, 0.070, 0.074, 0.078], role="Mat_PrimaryDark", segs=12, scale_xy=(0.35, 1.0))
    make_box("CST_StripeR", root, role="Mat_Secondary", size=(0.032, 0.068, 0.154), bevel=0.005, loc=(0.45, 0.13, -0.08), rot=(0, -0.58, 0.28), outline_weight=0.0)
    for fi, dz in enumerate([-0.045, 0.0, 0.045]):
        make_tube(f"CST_FringeR_{fi}", root, [(0.60, 0.20, -0.24 + dz), (0.67, 0.23, -0.29 + dz)], 0.013, role="Mat_Accent", segs=6)

    # Cozy front neck scarf band
    front = create_empty("FrontMount", parent=root)
    f_pts = [(x, chest_y_at(x, -0.025, 0.048), -0.025 - 0.032 * (1.0 - (x / 0.34) ** 2)) for x in (-0.31, -0.22, -0.11, 0.0, 0.11, 0.22, 0.31)]
    make_tube("CST_FrontBand", front, f_pts, 0.048, role="Mat_Primary", segs=12)
    for sign, tag in [(-1, "L"), (1, "R")]:
        sx = sign * 0.145
        make_box(f"CST_FrontStripe_{tag}", front, role="Mat_Secondary", size=(0.026, 0.106, 0.098), bevel=0.005, loc=(sx, chest_y_at(sx, -0.045, 0.048), -0.045), rot=(0, 0, sign * 0.32), outline_weight=0.0)


def main():
    reset_scene()
    build_hero_cape()
    build_fairy_wings()
    build_jet_pack()
    build_angel_wings()
    build_star_backpack()
    build_cozy_scarf_tails()

    out_path = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", "assets", "3d", "cosmetics-capes.glb"))
    export_cosmetic_pack(out_path)


if __name__ == "__main__":
    main()
