"""
Build all 9 NShapes Style Store 3D Outfits -> `assets/3d/cosmetics-outfits.glb`.

Authoring origin `(0, 0, 0)` sits at `Spine` (`world (0, 0.45, 0)`).
Every garment shell wraps the exact measured Mashimaro pear torso (`sample_torso_profile`)
with `+0.026 m` outer clearance, a real inner lining wall, and an automatic lower-back tail
arch cutout so EVERY fighter's tail emerges cleanly with zero fabric clipping!

Optional `ArmMountL` and `ArmMountR` child empties hold upper-arm sleeve caps authored along
local `+Z` (0..0.19 m); `cosmetic3DManager.ts` reparents them onto `Arm_L` / `Arm_R` so sleeves
move dynamically with EVERY animation!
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
    make_lathe,
    make_tube,
    make_extruded_poly,
    star_pts,
    finish_mesh,
    export_cosmetic_pack,
)

SPINE_WORLD_Y = 0.45


def torso_surface_pt(ang, z_local, clearance=0.028):
    """Point on inflated pear torso shell at azimuth `ang` (0=+X, -pi/2=-Y front, +pi/2=+Y back)."""
    rx, zf, zb = sample_torso_profile(SPINE_WORLD_Y + z_local)
    rx_c = rx + clearance
    yf = -(zf + clearance)
    yb = -(zb - clearance)
    yc = 0.5 * (yf + yb)
    ry_c = 0.5 * (yb - yf)
    x = math.cos(ang) * rx_c
    y = yc + math.sin(ang) * ry_c
    return (x, y, z_local)


def front_y(x, z_local, clearance=0.036):
    rx, zf, _ = sample_torso_profile(SPINE_WORLD_Y + z_local)
    rx_c = rx + clearance
    zf_c = zf + clearance
    u = max(-0.96, min(0.96, x / max(0.05, rx_c)))
    return -(zf_c * math.sqrt(max(0.04, 1.0 - u * u)))


def make_pear_shell(
    name,
    parent,
    z_bot=-0.245,
    z_top=0.258,
    role="Mat_Primary",
    clearance=0.028,
    thickness=0.018,
    segs=36,
    rings=14,
    ang_start=0.0,
    ang_end=math.tau,
    tail_arch=True,
    flare_bot=0.0,
    outline_weight=1.0,
):
    """Build a solid, double-walled pear-torso garment shell with optional open front & tail arch."""
    full_wrap = abs((ang_end - ang_start) - math.tau) < 1e-4
    nu = segs if full_wrap else segs + 1

    bm = bmesh.new()
    out_grid, in_grid = [], []
    for j in range(rings + 1):
        v = j / rings
        r_out, r_in = [], []
        for i in range(nu):
            ang = ang_start + (ang_end - ang_start) * (i / segs)
            # Lower-back tail arch lift around +Y (ang ≈ +pi/2)
            z_b_eff = z_bot
            if tail_arch:
                back_dot = math.sin(ang)  # +1 at dead back (+Y)
                if back_dot > 0.45:
                    t_arch = ((back_dot - 0.45) / 0.55) ** 1.6
                    z_b_eff = max(z_bot, z_bot + 0.165 * t_arch)
            z = z_b_eff + (z_top - z_b_eff) * v
            clr = clearance + flare_bot * ((1.0 - v) ** 1.8)
            xo, yo, zo = torso_surface_pt(ang, z, clearance=clr)
            xi, yi, zi = torso_surface_pt(ang, z, clearance=max(0.004, clr - thickness))
            r_out.append(bm.verts.new((xo, yo, zo)))
            r_in.append(bm.verts.new((xi, yi, zi)))
        out_grid.append(r_out)
        in_grid.append(r_in)

    for j in range(rings):
        for i in range(segs):
            i2 = (i + 1) % segs if full_wrap else i + 1
            bm.faces.new((out_grid[j][i], out_grid[j][i2], out_grid[j + 1][i2], out_grid[j + 1][i]))
            bm.faces.new((in_grid[j][i2], in_grid[j][i], in_grid[j + 1][i], in_grid[j + 1][i2]))

    # Cap bottom & top hems cleanly
    for i in range(segs):
        i2 = (i + 1) % segs if full_wrap else i + 1
        bm.faces.new((out_grid[0][i2], out_grid[0][i], in_grid[0][i], in_grid[0][i2]))
        bm.faces.new((out_grid[rings][i], out_grid[rings][i2], in_grid[rings][i2], in_grid[rings][i]))

    # Cap vertical open-front edges if not full wrap
    if not full_wrap:
        for j in range(rings):
            bm.faces.new((out_grid[j][0], out_grid[j + 1][0], in_grid[j + 1][0], in_grid[j][0]))
            bm.faces.new((out_grid[j + 1][segs], out_grid[j][segs], in_grid[j][segs], in_grid[j + 1][segs]))

    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0005)
    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight)


def make_belt(name, parent, z_mid=-0.13, half_h=0.042, role="Mat_Secondary", clearance=0.044):
    """Wrap a snug contoured belt/sash band around the pear waist."""
    return make_pear_shell(
        name, parent, z_bot=z_mid - half_h, z_top=z_mid + half_h,
        role=role, clearance=clearance, thickness=0.020, segs=32, rings=3, tail_arch=False,
    )


def make_collar_band(name, parent, role="Mat_Primary", z_pos=0.255, r_tube=0.036, clearance=0.034):
    pts = [torso_surface_pt(math.tau * i / 28, z_pos, clearance=clearance) for i in range(28)]
    return make_tube(name, parent, pts, r_tube, role=role, segs=10, closed=True)


def add_sleeves(parent, prefix, base_role="Mat_Primary", cuff_role="Mat_Secondary", stripe_role=None, pauldron=False, flared=False):
    """Add symmetric ArmMountL & ArmMountR upper-arm sleeves authored along local +Z (0.03..0.255 m)."""
    for tag in ("L", "R"):
        mount = create_empty(f"ArmMount{tag}", parent=parent)
        r_top = 0.124
        r_mid = 0.122 if not flared else 0.138
        r_cuff = 0.114 if not flared else 0.148
        # Plump upper-arm sleeve covering shoulder down to wrist while leaving cute paw tips uncovered!
        prof = [
            (r_top * 0.90, 0.025),
            (r_top, 0.065),
            (r_mid, 0.165),
            (r_cuff, 0.225),
        ]
        make_lathe(f"{prefix}_Sleeve_{tag}", mount, prof, role=base_role, segs=18, cap_bottom=True, cap_top=True)
        # Contrasting wrist cuff ring clearly visible in neutral & Cheer poses!
        cuff_prof = [(r_cuff + 0.010, 0.205), (r_cuff + 0.012, 0.248), (r_cuff * 0.85, 0.250)]
        make_lathe(f"{prefix}_Cuff_{tag}", mount, cuff_prof, role=cuff_role, segs=18, cap_bottom=True, cap_top=True)
        if stripe_role:
            st_prof = [(r_mid + 0.008, 0.125), (r_mid + 0.008, 0.158)]
            make_lathe(f"{prefix}_ArmStripe_{tag}", mount, st_prof, role=stripe_role, segs=18, cap_bottom=False, cap_top=False, outline_weight=0.0)
        if pauldron:
            make_sphere(f"{prefix}_Pauldron_{tag}", mount, role=cuff_role, r=0.134, scale=(1.08, 1.04, 0.72), loc=(0, 0, 0.052), segs=16, rings=10)


# 1. EXPLORER VEST (Open-front safari leather vest + hip pockets + collar yoke!)
def build_explorer_vest():
    root = create_empty("Item_explorer_vest")
    # Open front from -112° to -68° (leaves crisp open center chest V!)
    ang_start = math.radians(-64.0)
    ang_end = math.radians(244.0)  # wraps around right, back, left cleanly!
    make_pear_shell("EV_Vest", root, z_bot=-0.225, z_top=0.258, role="Mat_Primary", clearance=0.028, thickness=0.020, ang_start=ang_start, ang_end=ang_end, tail_arch=True)
    # Two lower-hip safari pockets + brass pocket snaps
    for sign, tag in [(-1, "L"), (1, "R")]:
        px = sign * 0.235
        pz = -0.145
        py = front_y(px, pz, clearance=0.044)
        make_box(f"EV_Pocket_{tag}", root, role="Mat_Secondary", size=(0.125, 0.034, 0.102), bevel=0.008, loc=(px, py, pz), rot=(0, 0, sign * 0.48))
        make_sphere(f"EV_Button_{tag}", root, role="Mat_Accent", r=0.016, loc=(px + sign * 0.006, py - 0.018, pz + 0.022), segs=8, rings=6, outline_weight=0.0)


# 2. COZY HOODIE (Fleece pullover + ribbed hem + kangaroo pocket + drawstrings + back hood + star!)
def build_cozy_hoodie():
    root = create_empty("Item_cozy_hoodie")
    make_pear_shell("CH_Body", root, z_bot=-0.230, z_top=0.258, role="Mat_Primary", clearance=0.030, thickness=0.020, tail_arch=True)
    # Ribbed bottom elastic hem
    make_pear_shell("CH_Hem", root, z_bot=-0.256, z_top=-0.195, role="Mat_PrimaryDark", clearance=0.034, thickness=0.018, segs=32, rings=3, tail_arch=True)
    # Cozy hood collar + folded fleece hood draped cleanly at back of neck!
    make_collar_band("CH_Collar", root, role="Mat_Primary", z_pos=0.246, r_tube=0.044, clearance=0.038)
    make_sphere("CH_BackHood", root, role="Mat_Primary", r=0.165, scale=(1.42, 0.72, 0.62), loc=(0.0, 0.295, 0.235), segs=18, rings=12)
    # Front kangaroo pocket hugging lower belly
    bm = bmesh.new()
    nu, nv = 10, 6
    fg, bg = [], []
    for j in range(nv + 1):
        v = j / nv
        z = -0.045 - v * 0.145
        hw = 0.155 + v * 0.045
        rf, rb = [], []
        for i in range(nu + 1):
            u = (i / nu) * 2.0 - 1.0
            x = u * hw
            yf = front_y(x, z, clearance=0.042)
            rf.append(bm.verts.new((x, yf - 0.014, z)))
            rb.append(bm.verts.new((x, yf + 0.010, z)))
        fg.append(rf)
        bg.append(rb)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((fg[j][i], fg[j][i + 1], fg[j + 1][i + 1], fg[j + 1][i]))
            bm.faces.new((bg[j][i + 1], bg[j][i], bg[j + 1][i], bg[j + 1][i + 1]))
    for i in range(nu):
        bm.faces.new((fg[0][i + 1], fg[0][i], bg[0][i], bg[0][i + 1]))
        bm.faces.new((fg[nv][i], fg[nv][i + 1], bg[nv][i + 1], bg[nv][i]))
    for j in range(nv):
        bm.faces.new((fg[j][0], fg[j + 1][0], bg[j + 1][0], bg[j][0]))
        bm.faces.new((fg[j + 1][nu], fg[j][nu], bg[j][nu], bg[j + 1][nu]))
    finish_mesh(bm, "CH_Pocket", root, role="Mat_PrimaryDark")

    # Twin cream drawstrings + gold aglet beads!
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [(sign * 0.068, front_y(sign * 0.068, z, 0.056), z) for z in (0.235, 0.175, 0.115, 0.060)]
        make_tube(f"CH_String_{tag}", root, pts, 0.013, role="Mat_Secondary", segs=8)
        make_sphere(f"CH_Aglet_{tag}", root, role="Mat_Accent", r=0.020, loc=pts[-1], segs=10, rings=8)

    # Golden star chest patch on viewer's right chest
    sx, sz = 0.145, 0.078
    make_extruded_poly("CH_Star", root, star_pts(0.048, 0.022), depth=0.014, role="Mat_Accent", bevel=0.003, loc=(sx, front_y(sx, sz, 0.044), sz), rot=(-0.22, 0, 0.34), outline_weight=0.0)
    add_sleeves(root, "CH", base_role="Mat_Primary", cuff_role="Mat_PrimaryDark")


# 3. DAPPER TUXEDO (Formal charcoal jacket + ivory V-shirtfront + satin lapels + bowtie + gold buttons!)
def build_dapper_tuxedo():
    root = create_empty("Item_dapper_tuxedo")
    make_pear_shell("DT_Jacket", root, z_bot=-0.245, z_top=0.258, role="Mat_Primary", clearance=0.030, thickness=0.020, tail_arch=True)
    # Crisp ivory V-shirtfront panel on upper chest
    v_pts = [(-0.155, 0.235), (0.155, 0.235), (0.0, -0.025)]
    bm = bmesh.new()
    for _ in range(1):
        pass
    bm.free()
    # Sculpt curved V-front shirt panel cleanly over chest!
    make_pear_shell("DT_ShirtV", root, z_bot=0.020, z_top=0.254, role="Mat_Secondary", clearance=0.036, thickness=0.014, segs=12, rings=6, ang_start=math.radians(-115.0), ang_end=math.radians(-65.0), tail_arch=False, outline_weight=0.0)
    # Satin lapels framing the V-front
    for sign, tag in [(-1, "L"), (1, "R")]:
        lapel_pts = [
            (sign * 0.155, front_y(sign * 0.155, 0.238, 0.048), 0.238),
            (sign * 0.135, front_y(sign * 0.135, 0.120, 0.052), 0.120),
            (sign * 0.022, front_y(sign * 0.022, 0.005, 0.050), 0.005),
        ]
        make_tube(f"DT_Lapel_{tag}", root, lapel_pts, [0.032, 0.042, 0.024], role="Mat_PrimaryDark", segs=10, scale_xy=(1.0, 0.45))
    # Formal crimson bowtie at collar!
    z_bt = 0.215
    y_bt = front_y(0.0, z_bt, 0.062)
    make_sphere("DT_BowKnot", root, role="Mat_Accent", r=0.034, loc=(0, y_bt, z_bt), segs=12, rings=8)
    for sign, tag in [(-1, "L"), (1, "R")]:
        make_sphere(f"DT_BowWing_{tag}", root, role="Mat_Accent", r=0.046, scale=(1.25, 0.55, 0.85), loc=(sign * 0.064, y_bt + 0.006, z_bt), rot=(0, 0, -sign * 0.22), segs=12, rings=8)
    # Pocket square + 2 antique gold tuxedo buttons
    make_box("DT_PocketSq", root, role="Mat_Accent", size=(0.070, 0.024, 0.044), bevel=0.004, loc=(0.185, front_y(0.185, 0.055, 0.046), 0.055), rot=(0, 0.22, 0.45))
    for i, bz in enumerate([-0.055, -0.135]):
        make_sphere(f"DT_Btn_{i}", root, role="Mat_Gold", r=0.022, loc=(0, front_y(0, bz, 0.048), bz), segs=10, rings=8)
    add_sleeves(root, "DT", base_role="Mat_Primary", cuff_role="Mat_Secondary")


# 4. KNIGHT TUNIC (Heraldic surcoat + pewter breastplate + gold crest + leather belt + pauldrons!)
def build_knight_tunic():
    root = create_empty("Item_knight_tunic")
    make_pear_shell("KT_Surcoat", root, z_bot=-0.252, z_top=0.258, role="Mat_Secondary", clearance=0.028, thickness=0.018, tail_arch=True, flare_bot=0.018)
    # Sculpted pewter cuirass breastplate over upper chest
    make_pear_shell("KT_Cuirass", root, z_bot=-0.045, z_top=0.255, role="Mat_Primary", clearance=0.038, thickness=0.020, tail_arch=False)
    # Pewter neck gorget collar
    make_collar_band("KT_Gorget", root, role="Mat_Primary", z_pos=0.252, r_tube=0.040, clearance=0.042)
    # Heraldic golden shield crest on center chest!
    shield_2d = [(-0.088, 0.085), (0.088, 0.085), (0.078, -0.020), (0.0, -0.095), (-0.078, -0.020)]
    make_extruded_poly("KT_Crest", root, shield_2d, depth=0.024, role="Mat_Accent", bevel=0.006, loc=(0, front_y(0, 0.095, 0.052), 0.095), rot=(-0.20, 0, 0))
    # Saddle leather waist belt + brass buckle!
    make_belt("KT_Belt", root, z_mid=-0.085, half_h=0.042, role="Mat_Brown", clearance=0.046)
    make_box("KT_Buckle", root, role="Mat_Accent", size=(0.118, 0.038, 0.095), bevel=0.008, loc=(0, front_y(0, -0.085, 0.058), -0.085))
    make_box("KT_BuckleIn", root, role="Mat_Brown", size=(0.062, 0.044, 0.048), bevel=0.004, loc=(0, front_y(0, -0.085, 0.060), -0.085), outline_weight=0.0)
    add_sleeves(root, "KT", base_role="Mat_Secondary", cuff_role="Mat_Primary", pauldron=True)


# 5. PIRATE VEST (Linen shirt + open captain waistcoat panels + 4 brass buttons + crimson sash!)
def build_pirate_vest():
    root = create_empty("Item_pirate_vest")
    # Cream linen pirate shirt base
    make_pear_shell("PV_Shirt", root, z_bot=-0.242, z_top=0.258, role="Mat_Secondary", clearance=0.027, thickness=0.016, tail_arch=True)
    # Open mahogany captain waistcoat wrapping over sides & back
    make_pear_shell("PV_Vest", root, z_bot=-0.125, z_top=0.254, role="Mat_Primary", clearance=0.037, thickness=0.018, ang_start=math.radians(-62.0), ang_end=math.radians(242.0), tail_arch=False)
    # 4 gleaming antique gold waistcoat buttons
    for sign, tag in [(-1, "L"), (1, "R")]:
        for bi, bz in enumerate([0.115, 0.005]):
            bx = sign * 0.165
            make_sphere(f"PV_Btn_{tag}_{bi}", root, role="Mat_Gold", r=0.022, loc=(bx, front_y(bx, bz, 0.052), bz), segs=10, rings=8)
    # Wide crimson captain waist sash + oversized gold buckle!
    make_belt("PV_Sash", root, z_mid=-0.145, half_h=0.056, role="Mat_Accent", clearance=0.045)
    make_box("PV_Buckle", root, role="Mat_Gold", size=(0.126, 0.038, 0.098), bevel=0.008, loc=(0, front_y(0, -0.145, 0.058), -0.145))
    add_sleeves(root, "PV", base_role="Mat_Secondary", cuff_role="Mat_Primary")


# 6. ASTRONAUT SUIT (Quilted EVA suit + orange straps + chest telemetry pack + flight belt!)
def build_astronaut_suit():
    root = create_empty("Item_astronaut_suit")
    make_pear_shell("AS_Suit", root, z_bot=-0.245, z_top=0.258, role="Mat_Primary", clearance=0.030, thickness=0.020, tail_arch=True)
    # Metallic helmet neck ring
    make_collar_band("AS_NeckRing", root, role="Mat_Steel", z_pos=0.252, r_tube=0.040, clearance=0.040)
    # Twin vertical Apollo orange flight straps
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [(sign * 0.185, front_y(sign * 0.185, z, 0.042), z) for z in (0.235, 0.125, 0.005, -0.115)]
        make_tube(f"AS_Strap_{tag}", root, pts, 0.024, role="Mat_Secondary", segs=8, scale_xy=(1.2, 0.45))
    # Retro 3D chest telemetry control pack!
    z_box = 0.055
    y_box = front_y(0.0, z_box, 0.058)
    make_box("AS_ChestPack", root, role="Mat_Steel", size=(0.265, 0.068, 0.175), bevel=0.014, loc=(0, y_box, z_box), rot=(-0.18, 0, 0))
    make_box("AS_Screen", root, role="Mat_Accent", size=(0.125, 0.020, 0.055), bevel=0.004, loc=(-0.038, y_box - 0.034, z_box + 0.032), rot=(-0.18, 0, 0), outline_weight=0.0)
    make_sphere("AS_LedRed", root, role="Mat_DarkRed", r=0.022, loc=(0.072, y_box - 0.034, z_box + 0.032), segs=10, rings=8, outline_weight=0.0)
    for bi, (bx, role) in enumerate([(-0.072, "Mat_Gold"), (0.0, "Mat_Accent"), (0.072, "Mat_Secondary")]):
        make_sphere(f"AS_Btn_{bi}", root, role=role, r=0.019, loc=(bx, y_box - 0.036, z_box - 0.038), segs=8, rings=6, outline_weight=0.0)
    # Orange flight belt
    make_belt("AS_Belt", root, z_mid=-0.165, half_h=0.044, role="Mat_Secondary", clearance=0.046)
    add_sleeves(root, "AS", base_role="Mat_Primary", cuff_role="Mat_Steel", stripe_role="Mat_Secondary")


# 7. WIZARD ROBE (Flared arcane felt robe + gold stole + gold hem + jade diamond brooch + bell sleeves!)
def build_wizard_robe():
    root = create_empty("Item_wizard_robe")
    make_pear_shell("WR_Robe", root, z_bot=-0.260, z_top=0.258, role="Mat_Primary", clearance=0.032, thickness=0.020, tail_arch=True, flare_bot=0.042)
    # Gold bottom border trim
    make_pear_shell("WR_GoldHem", root, z_bot=-0.264, z_top=-0.215, role="Mat_Secondary", clearance=0.038, thickness=0.018, segs=32, rings=3, tail_arch=True, flare_bot=0.042)
    # Vertical antique-gold front stole descending down center chest!
    make_pear_shell("WR_Stole", root, z_bot=-0.255, z_top=0.252, role="Mat_Secondary", clearance=0.042, thickness=0.016, segs=8, rings=10, ang_start=math.radians(-102.0), ang_end=math.radians(-78.0), tail_arch=False, flare_bot=0.042)
    # Gold waist cord
    make_belt("WR_Cord", root, z_mid=-0.065, half_h=0.024, role="Mat_Secondary", clearance=0.048)
    # Collar + faceted jade brooch gem!
    make_collar_band("WR_Collar", root, role="Mat_Primary", z_pos=0.248, r_tube=0.038, clearance=0.040)
    gem = [(0, 0.064), (0.048, 0), (0, -0.064), (-0.048, 0)]
    make_extruded_poly("WR_Brooch", root, gem, depth=0.024, role="Mat_Accent", bevel=0.006, loc=(0, front_y(0, 0.215, 0.066), 0.215), rot=(-0.25, 0, 0))
    # Chest stars
    for sign, tag in [(-1, "L"), (1, "R")]:
        sx, sz = sign * 0.215, 0.045
        make_extruded_poly(f"WR_Star_{tag}", root, star_pts(0.044, 0.020), depth=0.014, role="Mat_Secondary", bevel=0.003, loc=(sx, front_y(sx, sz, 0.046), sz), rot=(-0.18, 0, sign * 0.45), outline_weight=0.0)
    add_sleeves(root, "WR", base_role="Mat_Primary", cuff_role="Mat_Secondary", flared=True)


# 8. NINJA GI (Charcoal shinobi wrap + crossover crimson lapels + wide obi sash + steel shuriken!)
def build_ninja_gi():
    root = create_empty("Item_ninja_gi")
    make_pear_shell("NG_Tunic", root, z_bot=-0.245, z_top=0.258, role="Mat_Primary", clearance=0.030, thickness=0.020, tail_arch=True)
    # Crimson ninja scarf collar
    make_collar_band("NG_Collar", root, role="Mat_Secondary", z_pos=0.248, r_tube=0.038, clearance=0.040)
    # Diagonal crossover martial-arts lapel bands
    lap1 = [(-0.155, front_y(-0.155, 0.235, 0.044), 0.235), (0.0, front_y(0.0, 0.090, 0.048), 0.090), (0.145, front_y(0.145, -0.055, 0.048), -0.055)]
    lap2 = [(0.155, front_y(0.155, 0.235, 0.044), 0.235), (0.045, front_y(0.045, 0.130, 0.048), 0.130), (-0.045, front_y(-0.045, 0.045, 0.048), 0.045)]
    make_tube("NG_Lapel1", root, lap1, 0.022, role="Mat_Secondary", segs=8, scale_xy=(1.1, 0.48))
    make_tube("NG_Lapel2", root, lap2, 0.022, role="Mat_Secondary", segs=8, scale_xy=(1.1, 0.48))
    # Wide crimson obi sash + steel 4-point shuriken tucked at hip!
    make_belt("NG_Obi", root, z_mid=-0.105, half_h=0.058, role="Mat_Secondary", clearance=0.046)
    sh_x, sh_z = 0.185, -0.105
    make_extruded_poly("NG_Shuriken", root, star_pts(0.068, 0.024, tips=4), depth=0.018, role="Mat_Accent", bevel=0.004, loc=(sh_x, front_y(sh_x, sh_z, 0.066), sh_z), rot=(0, 0, 0.42))
    add_sleeves(root, "NG", base_role="Mat_Primary", cuff_role="Mat_Secondary", stripe_role="Mat_Accent")


# 9. RAINBOW SWEATER (Cozy 5-band vintage hand-knit striped pullover + turtleneck collar!)
def build_rainbow_sweater():
    root = create_empty("Item_rainbow_sweater")
    bands = [
        ("Band0", 0.155, 0.258, "Mat_Primary"),
        ("Band1", 0.052, 0.160, "Mat_Orange"),
        ("Band2", -0.050, 0.056, "Mat_Secondary"),
        ("Band3", -0.152, -0.046, "Mat_Accent"),
        ("Band4", -0.252, -0.148, "Mat_Indigo"),
    ]
    for bname, zb, zt, role in bands:
        make_pear_shell(f"RS_{bname}", root, z_bot=zb, z_top=zt, role=role, clearance=0.031, thickness=0.020, segs=34, rings=4, tail_arch=(bname == "Band4"))
    make_collar_band("RS_Turtleneck", root, role="Mat_Primary", z_pos=0.252, r_tube=0.044, clearance=0.038)
    add_sleeves(root, "RS", base_role="Mat_Primary", cuff_role="Mat_Indigo", stripe_role="Mat_Secondary")


def main():
    reset_scene()
    build_explorer_vest()
    build_cozy_hoodie()
    build_dapper_tuxedo()
    build_knight_tunic()
    build_pirate_vest()
    build_astronaut_suit()
    build_wizard_robe()
    build_ninja_gi()
    build_rainbow_sweater()

    out_path = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", "assets", "3d", "cosmetics-outfits.glb"))
    export_cosmetic_pack(out_path)


if __name__ == "__main__":
    main()
