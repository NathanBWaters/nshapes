"""
Build all 6 NShapes Style Store 3D Neckwear items -> `assets/3d/cosmetics-neck.glb`.

Authoring origin `(0, 0, 0)` sits at the neck seam (`Spine`-local `(0, +0.265, +0.02)`,
world `(0, 0.715, 0.02)`).
Every collar ring wraps cleanly around the exact measured neck cross-section (`rx=0.345, y_front=-0.325,
y_back=+0.320`) and every hanging front bandana / neckerchief / scarf tab conforms directly to
`sample_torso_profile(0.715 + z)` + `+0.045 m` clearance so neckwear layers smoothly OVER both
bare fur AND outfits with ZERO chest/belly clipping!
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
    make_tube,
    make_extruded_poly,
    star_pts,
    finish_mesh,
    export_cosmetic_pack,
)

NECK_WORLD_Y = 0.715
NECK_MOUNT_Z_THREE = 0.02  # Neck mount is shifted +0.02 forward in Three.js -> -0.02 in Blender Y!


def chest_y_at(x, z_local, clearance=0.048):
    """Exact Blender -Y front surface coordinate hugging the pear chest at `(x, z_local)`."""
    rx, zf, _ = sample_torso_profile(NECK_WORLD_Y + z_local)
    rx_p = rx + clearance
    zf_p = zf + clearance
    u = max(-0.96, min(0.96, x / max(0.05, rx_p)))
    z_three = zf_p * math.sqrt(max(0.04, 1.0 - u * u))
    return -(z_three - NECK_MOUNT_Z_THREE)


def make_collar_ring(name, parent, role="Mat_Primary", z_front=-0.022, z_back=0.015, tube_r=0.036, clearance=0.036, segs=32, scale_xy=(1.0, 1.0)):
    """Wrap a plump contoured collar ring cleanly 360° around the neck seam."""
    rx, zf, zb = sample_torso_profile(NECK_WORLD_Y)
    rx_c = rx + clearance
    yf = -(zf + clearance - NECK_MOUNT_Z_THREE)
    yb = -(zb - clearance - NECK_MOUNT_Z_THREE)
    yc = 0.5 * (yf + yb)
    ry_c = 0.5 * (yb - yf)

    pts = []
    for i in range(segs):
        ang = math.tau * i / segs
        x = math.cos(ang) * rx_c
        y = yc + math.sin(ang) * ry_c
        # Smooth dip down in front (-Y, sin = -1) so collar clears the chin cleanly!
        front_fac = 0.5 * (1.0 - math.sin(ang))
        z = z_back + (z_front - z_back) * front_fac
        pts.append((x, y, z))
    return make_tube(name, parent, pts, tube_r, role=role, segs=12, closed=True, scale_xy=scale_xy)


def make_chest_drape(name, parent, width_fn, z_top, z_bot, role="Mat_Primary", clearance=0.052, thickness=0.026, nu=14, nv=10):
    """Sculpt a thick smooth fabric drape conforming tightly over the Mashimaro chest slope."""
    bm = bmesh.new()
    front_grid, back_grid = [], []
    for j in range(nv + 1):
        v = j / nv
        z = z_top + (z_bot - z_top) * v
        hw = max(0.006, width_fn(v))
        rf, rb = [], []
        for i in range(nu + 1):
            u = (i / nu) * 2.0 - 1.0
            x = u * hw
            yf = chest_y_at(x, z, clearance=clearance)
            rf.append(bm.verts.new((x, yf - thickness * 0.5, z)))
            rb.append(bm.verts.new((x, yf + thickness * 0.5, z)))
        front_grid.append(rf)
        back_grid.append(rb)

    for j in range(nv):
        for i in range(nu):
            bm.faces.new((front_grid[j][i], front_grid[j][i + 1], front_grid[j + 1][i + 1], front_grid[j + 1][i]))
            bm.faces.new((back_grid[j][i + 1], back_grid[j][i], back_grid[j + 1][i], back_grid[j + 1][i + 1]))
    # Stitch outer borders cleanly
    for i in range(nu):
        bm.faces.new((front_grid[0][i + 1], front_grid[0][i], back_grid[0][i], back_grid[0][i + 1]))
        bm.faces.new((front_grid[nv][i], front_grid[nv][i + 1], back_grid[nv][i + 1], back_grid[nv][i]))
    for j in range(nv):
        bm.faces.new((front_grid[j][0], front_grid[j + 1][0], back_grid[j + 1][0], back_grid[j][0]))
        bm.faces.new((front_grid[j + 1][nu], front_grid[j][nu], back_grid[j][nu], back_grid[j + 1][nu]))

    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0005)
    return finish_mesh(bm, name, parent, role=role)


# 1. STAR BANDANA (Folded triangle chest bandana + cream star + fluttering side knot & tails!)
def build_star_bandana():
    root = create_empty("Item_star_bandana")
    make_collar_ring("SB_Collar", root, role="Mat_Primary", z_front=-0.015, z_back=0.018, tube_r=0.032, clearance=0.038)
    # Curved triangular bandana bib hugging chest slope down to pointed tip
    make_chest_drape(
        "SB_Triangle",
        root,
        width_fn=lambda v: 0.305 * ((1.0 - v) ** 0.85),
        z_top=-0.005,
        z_bot=-0.225,
        role="Mat_Primary",
        clearance=0.056,
        thickness=0.024,
    )
    # Raised 5-point cream star badge on bandana front!
    z_star = -0.108
    y_star = chest_y_at(0.0, z_star, clearance=0.072)
    make_extruded_poly("SB_Star", root, star_pts(0.050, 0.022), depth=0.014, role="Mat_Accent", bevel=0.003, loc=(0.0, y_star, z_star), rot=(-0.38, 0.0, 0.0), outline_weight=0.0)

    # Side tie knot & 2 fluttering tails peeking playfully off viewer's RIGHT (+X)!
    make_sphere("SB_Knot", root, role="Mat_Primary", r=0.044, loc=(0.355, -0.02, -0.004), segs=14, rings=10)
    make_tube("SB_TailTop", root, [(0.36, -0.02, 0.004), (0.45, -0.01, 0.032), (0.535, 0.01, 0.020)], [0.028, 0.032, 0.014], role="Mat_Primary", segs=10, scale_xy=(0.45, 1.2))
    make_tube("SB_TailBot", root, [(0.355, -0.02, -0.018), (0.44, -0.01, -0.055), (0.515, 0.01, -0.105)], [0.026, 0.028, 0.012], role="Mat_Secondary", segs=10, scale_xy=(0.45, 1.2))


# 2. STRIPED FRINGE SCARF (Cozy knit wrap + cream stripes + hanging front-left tab + 5 tassels!)
def build_striped_fringe_scarf():
    root = create_empty("Item_striped_fringe_scarf")
    make_collar_ring("SFS_Wrap", root, role="Mat_Primary", z_front=-0.030, z_back=0.005, tube_r=0.052, clearance=0.044, scale_xy=(1.1, 0.88))

    # Woven cream accent stripe rings hugging the scarf wrap
    for ang_d in (-132, -108, -72, -48, 35, 145):
        ang = math.radians(ang_d)
        rx, zf, zb = sample_torso_profile(NECK_WORLD_Y)
        rx_c = rx + 0.046
        yf = -(zf + 0.046 - NECK_MOUNT_Z_THREE)
        yb = -(zb - 0.046 - NECK_MOUNT_Z_THREE)
        yc = 0.5 * (yf + yb)
        ry_c = 0.5 * (yb - yf)
        x = math.cos(ang) * rx_c
        y = yc + math.sin(ang) * ry_c
        front_fac = 0.5 * (1.0 - math.sin(ang))
        z = 0.005 + (-0.030 - 0.005) * front_fac
        make_box(f"SFS_Stripe_{ang_d}", root, role="Mat_Secondary", size=(0.020, 0.112, 0.098), bevel=0.005, loc=(x, y, z), rot=(0, 0, ang), outline_weight=0.0)

    # Hanging front-left knitted scarf tab hugging the chest slope!
    tab_x = -0.145
    tab_pts = []
    for k in range(7):
        t = k / 6.0
        z = -0.035 - t * 0.210
        x = tab_x - t * 0.020
        y = chest_y_at(x, z, clearance=0.076)
        tab_pts.append((x, y, z))
    make_tube("SFS_Tab", root, tab_pts, [0.062, 0.066, 0.068, 0.070, 0.072, 0.074, 0.074], role="Mat_Primary", segs=12, scale_xy=(1.0, 0.36))

    # Cream horizontal stripe across lower hanging scarf tab
    z_st = -0.190
    x_st = tab_x - 0.016
    make_box("SFS_TabStripe", root, role="Mat_Secondary", size=(0.152, 0.056, 0.024), bevel=0.004, loc=(x_st, chest_y_at(x_st, z_st, clearance=0.078), z_st), rot=(-0.42, 0, 0.10), outline_weight=0.0)

    # 5 charming espresso fringe tassels dangling from tab hem!
    z_end = -0.246
    for ti in range(5):
        fx = tab_x - 0.020 + (ti - 2) * 0.030
        fy0 = chest_y_at(fx, z_end, clearance=0.076)
        fy1 = chest_y_at(fx, z_end - 0.058, clearance=0.078)
        make_tube(f"SFS_Fringe_{ti}", root, [(fx, fy0, z_end), (fx - 0.004, fy1, z_end - 0.056)], 0.010, role="Mat_Ink", segs=6)


# 3. EXPLORER NECKERCHIEF (Scout collar + centered knot + two leaf-shaped chest tails!)
def build_explorer_neckerchief():
    root = create_empty("Item_explorer_neckerchief")
    make_collar_ring("EN_Collar", root, role="Mat_Primary", z_front=-0.032, z_back=0.008, tube_r=0.034, clearance=0.044)
    # Centered crisp scout knot
    z_k = -0.058
    y_k = chest_y_at(0.0, z_k, clearance=0.064)
    make_sphere("EN_Knot", root, role="Mat_Accent", r=0.048, scale=(1.15, 0.82, 0.90), loc=(0.0, y_k, z_k), segs=14, rings=10)
    # Two pointed leaf-shaped scout tails draping smoothly down the open chest V
    for sign, tag, role in [(-1, "L", "Mat_Accent"), (1, "R", "Mat_Primary")]:
        pts = []
        rads = [0.026, 0.042, 0.046, 0.036, 0.014]
        for k in range(5):
            t = k / 4.0
            z = z_k - 0.015 - t * 0.175
            x = sign * (0.012 + t * 0.082)
            y = chest_y_at(x, z, clearance=0.062)
            pts.append((x, y, z))
        make_tube(f"EN_Tail_{tag}", root, pts, rads, role=role, segs=10, scale_xy=(1.0, 0.42))


# 4. RED BELL COLLAR (Sleek leather collar strap + brass ring + gleaming golden jingle bell!)
def build_red_bell_collar():
    root = create_empty("Item_red_bell_collar")
    make_collar_ring("RBC_Strap", root, role="Mat_Primary", z_front=-0.024, z_back=0.006, tube_r=0.028, clearance=0.036, scale_xy=(0.85, 1.0))
    # Tiny brass loop ring
    z_ring = -0.056
    y_ring = chest_y_at(0.0, z_ring, clearance=0.062)
    make_sphere("RBC_Loop", root, role="Mat_Secondary", r=0.022, loc=(0.0, y_ring, z_ring), segs=12, rings=8)
    # Gleaming golden jingle bell dead-center
    z_bell = -0.118
    y_bell = chest_y_at(0.0, z_bell, clearance=0.088)
    make_sphere("RBC_Bell", root, role="Mat_Secondary", r=0.068, loc=(0.0, y_bell, z_bell), segs=20, rings=14)
    # Equatorial bell ridge ring
    eq_pts = [(math.cos(math.tau * i / 20) * 0.070, y_bell + math.sin(math.tau * i / 20) * 0.070, z_bell - 0.004) for i in range(20)]
    make_tube("RBC_BellRidge", root, eq_pts, 0.008, role="Mat_Ink", segs=6, closed=True, outline_weight=0.0)
    # Espresso keyhole jingle slot on front bottom of bell
    make_sphere("RBC_Keyhole", root, role="Mat_Ink", r=0.018, loc=(0.0, y_bell - 0.064, z_bell - 0.020), segs=10, rings=8, outline_weight=0.0)
    make_box("RBC_Keyslot", root, role="Mat_Ink", size=(0.014, 0.024, 0.040), bevel=0.002, loc=(0.0, y_bell - 0.058, z_bell - 0.044), outline_weight=0.0)


# 5. DAPPER BOWTIE (Snug satin collar band + plump pleated silk bowtie wings + center knot!)
def build_dapper_bowtie():
    root = create_empty("Item_dapper_bowtie")
    make_collar_ring("DB_Ribbon", root, role="Mat_Secondary", z_front=-0.020, z_back=0.006, tube_r=0.022, clearance=0.036)
    z_b = -0.052
    y_b = chest_y_at(0.0, z_b, clearance=0.068)
    # Center satin knot
    make_box("DB_Knot", root, role="Mat_Primary", size=(0.072, 0.054, 0.082), bevel=0.018, loc=(0.0, y_b, z_b))
    # Plump pleated left & right bowtie wings curving gently around chest!
    wing_2d = [(0.0, 0.024), (0.142, 0.078), (0.156, 0.0), (0.142, -0.078), (0.0, -0.024)]
    for sign, tag in [(-1, "L"), (1, "R")]:
        pts = [(sign * x, z) for (x, z) in wing_2d]
        if sign < 0:
            pts = list(reversed(pts))
        make_extruded_poly(
            f"DB_Wing_{tag}", root, pts, depth=0.044, role="Mat_Primary", bevel=0.012,
            loc=(sign * 0.026, y_b + 0.006, z_b),
            rot=(0.0, 0.0, -sign * 0.24),
        )


# 6. CHUNKY KNIT MUFFLER (Billowy plush infinity cowl + vertical cable-knit ribs + button pin!)
def build_chunky_knit_muffler():
    root = create_empty("Item_chunky_knit_muffler")
    # Plush thick infinity cowl wrapping generously under chin
    rx, zf, zb = sample_torso_profile(NECK_WORLD_Y - 0.03)
    rx_c = rx + 0.062
    yf = -(zf + 0.062 - NECK_MOUNT_Z_THREE)
    yb = -(zb - 0.056 - NECK_MOUNT_Z_THREE)
    yc = 0.5 * (yf + yb)
    ry_c = 0.5 * (yb - yf)

    segs = 36
    pts = []
    rads = []
    for i in range(segs):
        ang = math.tau * i / segs
        x = math.cos(ang) * rx_c
        y = yc + math.sin(ang) * ry_c
        front_fac = 0.5 * (1.0 - math.sin(ang))
        z = -0.010 - 0.055 * front_fac
        pts.append((x, y, z))
        # Subtle knit-rib fullness modulation
        rads.append(0.088 + 0.010 * math.cos(14 * ang))
    make_tube("CKM_Cowl", root, pts, rads, role="Mat_Primary", segs=14, closed=True, scale_xy=(0.88, 1.15))

    # Cute stitched corner accent button pin on front-right of cowl!
    z_btn = -0.072
    x_btn = 0.175
    y_btn = chest_y_at(x_btn, z_btn, clearance=0.145)
    make_sphere("CKM_Button", root, role="Mat_Accent", r=0.038, scale=(1.0, 0.62, 1.0), loc=(x_btn, y_btn, z_btn), rot=(0, 0, 0.35), segs=14, rings=10)


def main():
    reset_scene()
    build_star_bandana()
    build_striped_fringe_scarf()
    build_explorer_neckerchief()
    build_red_bell_collar()
    build_dapper_bowtie()
    build_chunky_knit_muffler()

    out_path = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", "assets", "3d", "cosmetics-neck.glb"))
    export_cosmetic_pack(out_path)


if __name__ == "__main__":
    main()
