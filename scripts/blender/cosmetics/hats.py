"""
Build all 17 NShapes Style Store 3D Hats -> `assets/3d/cosmetics-hats.glb`.

Authoring origin `(0, 0, 0)` sits flush at the character's crown top-center (`world (0, 1.47, 0.06)`).
Blender `-Y` = front toward camera, `+Z` = up, `+X` = viewer's right.
All hats are proportioned cleanly (dome width nestled inside ear roots ±0.24m, total height <= 0.34m)
so they fit across ALL 14 fighters without ugly ear/horn clipping or viewport top-cropping.
"""
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy
import bmesh
from mathutils import Vector
from common import (
    reset_scene,
    create_empty,
    make_sphere,
    make_box,
    make_cylinder,
    make_lathe,
    make_tube,
    make_extruded_poly,
    make_leaf,
    star_pts,
    sparkle_pts,
    finish_mesh,
    export_cosmetic_pack,
)


def skull_drop(r):
    """Gentle downward curve matching the Mashimaro skull top so hat hems hug cleanly."""
    return -0.34 * (r * r)


# 1. PROPELLER BEANIE (3-color retro dome + spinning sky blades!)
def build_propeller_beanie():
    root = create_empty("Item_propeller_beanie", rot=(0.0, -0.07, 0.0))

    # 3 colorful wedged dome panels covering 360° seamlessly
    prof = [(0.235, -0.032), (0.242, 0.005), (0.215, 0.072), (0.145, 0.128), (0.062, 0.156), (0.004, 0.164)]
    # Front-center mustard Accent wedge (-55° to -125° in Blender XY where -Y = -90° front!)
    # Left Primary wedge (-125° to +90°), Right Secondary wedge (-55° to +90°)
    a_fl = math.radians(-130.0)
    a_fr = math.radians(-50.0)
    a_back = math.radians(90.0)

    make_lathe("PB_Panel_Accent", root, prof, role="Mat_Accent", segs=12, sy=0.92, angle_start=a_fl, angle_end=a_fr, cap_bottom=False, cap_top=False)
    make_lathe("PB_Panel_Secondary", root, prof, role="Mat_Secondary", segs=14, sy=0.92, angle_start=a_fr, angle_end=a_back, cap_bottom=False, cap_top=False)
    make_lathe("PB_Panel_Primary", root, prof, role="Mat_Primary", segs=14, sy=0.92, angle_start=a_back, angle_end=a_fl + math.tau, cap_bottom=False, cap_top=False)

    # Cozy bottom rim piping sealing all 3 wedges cleanly
    rim_pts = []
    for i in range(28):
        ang = math.tau * i / 28
        rim_pts.append((math.cos(ang) * 0.236, math.sin(ang) * 0.217, -0.024))
    make_tube("PB_Rim", root, rim_pts, 0.014, role="Mat_PrimaryDark", segs=10, closed=True)

    # Brass shaft + top spherical button
    make_cylinder("PB_Shaft", root, role="Mat_Accent", r_bot=0.018, r_top=0.016, depth=0.068, segs=14, loc=(0, 0, 0.188))
    make_sphere("PB_SpinnerCap", root, role="Mat_Accent", r=0.034, loc=(0, 0, 0.228), segs=16, rings=12)

    # Spinning propeller sub-group (Three.js spins `Spin_*` smoothly around Y!)
    spin = create_empty("Spin_Propeller", parent=root, loc=(0, 0, 0.214))
    make_sphere("PB_Blade_L", spin, role="Mat_Sky", r=1.0, scale=(0.125, 0.032, 0.011), loc=(-0.128, 0, 0), rot=(0.18, 0, 0), segs=16, rings=10)
    make_sphere("PB_Blade_R", spin, role="Mat_Sky", r=1.0, scale=(0.125, 0.032, 0.011), loc=(0.128, 0, 0), rot=(-0.18, 0, 0), segs=16, rings=10)


# 2. RIBBED KNIT BEANIE (Cozy slouchy dome + chunky folded vertical-rib cuff)
def build_ribbed_knit_beanie():
    root = create_empty("Item_ribbed_knit_beanie")
    # Slouchy knit dome curving slightly back
    prof = [
        (0.255, -0.025),
        (0.268, 0.035),
        (0.242, 0.115),
        (0.175, 0.185),
        (0.088, 0.222),
        (0.005, 0.232),
    ]
    make_lathe(
        "RKB_Crown",
        root,
        prof,
        role="Mat_Primary",
        segs=28,
        sy=0.96,
        deform_fn=lambda x, y, z, a: (x, y + max(0.0, z) * 0.14, z),
    )
    # Chunky folded brim cuff with cozy ribbed scalloping around circumference
    cuff_prof = [
        (0.268, -0.068),
        (0.292, -0.042),
        (0.294, 0.006),
        (0.278, 0.044),
        (0.252, 0.052),
    ]
    make_lathe(
        "RKB_Cuff",
        root,
        cuff_prof,
        role="Mat_Secondary",
        segs=40,
        sy=0.96,
        deform_fn=lambda x, y, z, a: (
            x * (1.0 + 0.028 * math.cos(16 * a)),
            y * (1.0 + 0.028 * math.cos(16 * a)),
            z + 0.016 * math.cos(a + math.pi * 0.5) * 0.4,
        ),
    )


# 3. EXPLORER CAP (Snug 4-panel safari dome + button + front curved visor!)
def build_explorer_cap():
    root = create_empty("Item_explorer_cap")
    prof = [
        (0.238, -0.035),
        (0.245, 0.008),
        (0.222, 0.075),
        (0.155, 0.138),
        (0.068, 0.172),
        (0.004, 0.180),
    ]
    make_lathe("EC_Dome", root, prof, role="Mat_Primary", segs=28, sy=0.96)
    make_sphere("EC_TopButton", root, role="Mat_Secondary", r=0.028, scale=(1.1, 1.1, 0.65), loc=(0, 0, 0.186), segs=14, rings=10)

    # Curved front safari duckbill visor projecting cleanly forward (-Y)
    bm = bmesh.new()
    nu, nv = 16, 6
    grid_top, grid_bot = [], []
    for j in range(nv + 1):
        v = j / nv  # 0 = cap base, 1 = bill tip
        row_t, row_b = [], []
        for i in range(nu + 1):
            u = (i / nu) * 2.0 - 1.0  # -1..+1
            ang = -math.pi * 0.5 + u * math.radians(66.0)
            r_base = 0.238
            proj = 0.185 * (1.0 - 0.55 * (u * u)) * v
            r = r_base + proj
            x = math.cos(ang) * r
            y = math.sin(ang) * r * 0.96 - 0.035 * v * (1.0 - u * u)
            z_curve = -0.028 - 0.022 * v + 0.028 * (1.0 - u * u) * (0.4 + 0.6 * v)
            th = 0.016 * (1.0 - 0.45 * v)
            row_t.append(bm.verts.new((x, y, z_curve + th)))
            row_b.append(bm.verts.new((x, y, z_curve - th)))
        grid_top.append(row_t)
        grid_bot.append(row_b)

    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid_top[j][i], grid_top[j][i + 1], grid_top[j + 1][i + 1], grid_top[j + 1][i]))
            bm.faces.new((grid_bot[j][i + 1], grid_bot[j][i], grid_bot[j + 1][i], grid_bot[j + 1][i + 1]))
    # Rim stitches along front tip & sides
    for i in range(nu):
        bm.faces.new((grid_top[nv][i], grid_top[nv][i + 1], grid_bot[nv][i + 1], grid_bot[nv][i]))
        bm.faces.new((grid_top[0][i + 1], grid_top[0][i], grid_bot[0][i], grid_bot[0][i + 1]))
    for j in range(nv):
        bm.faces.new((grid_top[j][0], grid_top[j + 1][0], grid_bot[j + 1][0], grid_bot[j][0]))
        bm.faces.new((grid_top[j + 1][nu], grid_top[j][nu], grid_bot[j][nu], grid_bot[j + 1][nu]))
    finish_mesh(bm, "EC_Visor", root, role="Mat_Secondary")


# 4. SLEEPY NIGHTCAP (Plush rolled cream cuff + drooping curved tail + big pom-pom!)
def build_sleepy_nightcap():
    root = create_empty("Item_sleepy_nightcap", rot=(0.0, -0.10, 0.0))
    # Plush rolled fleece torus cuff
    cuff_pts = []
    for i in range(28):
        ang = math.tau * i / 28
        cuff_pts.append((math.cos(ang) * 0.250, math.sin(ang) * 0.232, -0.012))
    make_tube("SN_Cuff", root, cuff_pts, 0.044, role="Mat_Secondary", segs=12, closed=True)

    # Graceful drooping pointed cap curving up then over to viewer's right (+X) and gently down!
    cone_pts = [
        (0.00, 0.00, 0.00),
        (0.02, 0.01, 0.09),
        (0.08, 0.02, 0.18),
        (0.17, 0.03, 0.22),
        (0.27, 0.04, 0.18),
        (0.35, 0.04, 0.10),
        (0.40, 0.03, 0.01),
    ]
    cone_rads = [0.235, 0.210, 0.160, 0.112, 0.072, 0.040, 0.016]
    make_tube("SN_Cone", root, cone_pts, cone_rads, role="Mat_Primary", segs=18)

    # Fluffy cream pom-pom dangling at tip
    make_sphere("SN_PomPom", root, role="Mat_Secondary", r=0.068, loc=(0.415, 0.03, -0.022), segs=18, rings=14)


# 5. TINY GREEN FEDORA (Miniature agent fedora with pinched crown, band & curled brim!)
def build_tiny_green_fedora():
    root = create_empty("Item_tiny_green_fedora", rot=(0.03, -0.06, 0.0))
    # Curled mini fedora brim
    brim_prof = [
        (0.145, -0.010),
        (0.215, -0.012),
        (0.272, 0.012),
        (0.276, 0.024),
        (0.210, 0.006),
        (0.145, 0.006),
    ]
    make_lathe(
        "TGF_Brim",
        root,
        brim_prof,
        role="Mat_Primary",
        segs=30,
        sy=0.95,
        deform_fn=lambda x, y, z, a: (x, y, z + 0.018 * (x * x) / 0.07 - 0.014 * max(0.0, -y)),
    )
    # Pinched double-peak fedora crown
    crown_prof = [
        (0.168, 0.002),
        (0.158, 0.075),
        (0.140, 0.155),
        (0.118, 0.195),
        (0.060, 0.205),
        (0.004, 0.192),
    ]
    make_lathe(
        "TGF_Crown",
        root,
        crown_prof,
        role="Mat_Primary",
        segs=28,
        sy=1.08,
        deform_fn=lambda x, y, z, a: (
            x * (1.0 - 0.18 * max(0.0, (z - 0.08) / 0.12) * max(0.0, -y / 0.16)),
            y,
            z - 0.030 * math.exp(-((x / 0.055) ** 2)) * max(0.0, (z - 0.14) / 0.06),
        ),
    )
    # Darker hatband ribbon
    band_prof = [(0.172, 0.004), (0.174, 0.044), (0.160, 0.048)]
    make_lathe("TGF_Band", root, band_prof, role="Mat_Secondary", segs=28, sy=1.08, cap_bottom=False, cap_top=False)


# 6. PERCHED TANGERINE (Capybara zen citrus + woody stem + sculpted sage leaf!)
def build_perched_tangerine():
    root = create_empty("Item_perched_tangerine")
    # Plump squashed mandarin orange perched right on crown
    make_sphere("PT_Orange", root, role="Mat_Primary", r=0.145, scale=(1.08, 1.04, 0.85), loc=(0, 0, 0.105), segs=24, rings=18)
    # Recessed green calyx star at top
    make_cylinder("PT_Calyx", root, role="Mat_Secondary", r_bot=0.032, r_top=0.018, depth=0.014, segs=12, loc=(0, 0, 0.228))
    # Curved woody stem
    make_tube("PT_Stem", root, [(0, 0, 0.225), (-0.008, 0, 0.265), (-0.025, 0, 0.295)], [0.015, 0.012, 0.010], role="Mat_Brown", segs=10)
    # Expressive sage leaf angled upper-right
    make_leaf("PT_Leaf", root, length=0.195, width=0.076, thickness=0.024, role="Mat_Secondary", loc=(0.006, 0, 0.244), rot=(0.18, -0.45, 0.12), arch=0.028)


# 7. TINY TOP HAT (Jaunty miniature dapper top hat with ribbon & brass buckle!)
def build_tiny_top_hat():
    root = create_empty("Item_tiny_top_hat", loc=(0.02, 0.0, 0.0), rot=(0.02, -0.14, 0.0))
    # Curled oval brim
    brim_prof = [(0.125, -0.010), (0.215, 0.008), (0.222, 0.020), (0.140, 0.005)]
    make_lathe("TTH_Brim", root, brim_prof, role="Mat_Primary", segs=28, sy=0.94, deform_fn=lambda x, y, z, a: (x, y, z + 0.022 * (x * x) / 0.048))
    # Flaring top cylinder
    cyl_prof = [(0.134, 0.0), (0.142, 0.075), (0.164, 0.240), (0.152, 0.255), (0.004, 0.256)]
    make_lathe("TTH_Crown", root, cyl_prof, role="Mat_Primary", segs=28, sy=0.94)
    # Contrasting ribbon band
    band_prof = [(0.140, 0.005), (0.148, 0.064), (0.138, 0.066)]
    make_lathe("TTH_Band", root, band_prof, role="Mat_Secondary", segs=28, sy=0.94, cap_bottom=False, cap_top=False)
    # Raised brass front buckle
    make_box("TTH_Buckle", root, role="Mat_Accent", size=(0.068, 0.022, 0.064), bevel=0.006, loc=(0, -0.136, 0.036))
    make_box("TTH_BuckleHole", root, role="Mat_Secondary", size=(0.032, 0.026, 0.030), bevel=0.003, loc=(0, -0.138, 0.036), outline_weight=0.0)


# 8. ROYAL CROWN (5-peak golden crown + plush velvet cushion + peak pearls + cabochons!)
def build_royal_crown():
    root = create_empty("Item_royal_crown")
    # Plush crimson velvet cushion domed inside crown
    make_sphere("RC_Velvet", root, role="Mat_Secondary", r=0.175, scale=(1.0, 0.96, 0.78), loc=(0, 0, 0.085), segs=22, rings=14)

    # Scalloped 5-peak golden band built as custom bmesh cylinder ring!
    bm = bmesh.new()
    segs = 40
    n_peaks = 5
    r_bot_o, r_bot_i = 0.205, 0.172
    r_top_o, r_top_i = 0.242, 0.208
    z_bot = -0.015

    outer_bot, outer_top, inner_bot, inner_top = [], [], [], []
    for i in range(segs):
        ang = -math.pi * 0.5 + math.tau * i / segs  # peak 0 at dead front (-Y)!
        wave = 0.5 + 0.5 * math.cos(n_peaks * (ang + math.pi * 0.5))
        z_top = 0.115 + 0.125 * (wave ** 1.35)
        ca, sa = math.cos(ang), math.sin(ang)
        outer_bot.append(bm.verts.new((ca * r_bot_o, sa * r_bot_o * 0.96, z_bot)))
        outer_top.append(bm.verts.new((ca * r_top_o, sa * r_top_o * 0.96, z_top)))
        inner_bot.append(bm.verts.new((ca * r_bot_i, sa * r_bot_i * 0.96, z_bot)))
        inner_top.append(bm.verts.new((ca * r_top_i, sa * r_top_i * 0.96, z_top)))

    for i in range(segs):
        i2 = (i + 1) % segs
        bm.faces.new((outer_bot[i], outer_bot[i2], outer_top[i2], outer_top[i]))
        bm.faces.new((inner_bot[i2], inner_bot[i], inner_top[i], inner_top[i2]))
        bm.faces.new((outer_top[i], outer_top[i2], inner_top[i2], inner_top[i]))
        bm.faces.new((outer_bot[i2], outer_bot[i], inner_bot[i], inner_bot[i2]))
    finish_mesh(bm, "RC_Band", root, role="Mat_Primary")

    # 5 spherical golden orbs crowning every peak!
    for k in range(n_peaks):
        ang = -math.pi * 0.5 + math.tau * k / n_peaks
        r_orb = 0.228
        make_sphere(f"RC_Orb_{k}", root, role="Mat_Primary", r=0.034 if k == 0 else 0.028, loc=(math.cos(ang) * r_orb, math.sin(ang) * r_orb * 0.96, 0.252), segs=14, rings=10)

    # Front center diamond cabochon + two flanking ruby studs
    diamond = [(0, 0.052), (0.036, 0), (0, -0.052), (-0.036, 0)]
    make_extruded_poly("RC_FrontGem", root, diamond, depth=0.024, role="Mat_Accent", bevel=0.006, loc=(0, -0.212, 0.088))
    for sign, tag in [(-1, "L"), (1, "R")]:
        ang = -math.pi * 0.5 + sign * math.radians(34.0)
        make_sphere(f"RC_SideGem_{tag}", root, role="Mat_Secondary", r=0.026, loc=(math.cos(ang) * 0.212, math.sin(ang) * 0.204, 0.068), segs=12, rings=10)


# 9. PARTY CONE (Festive tilted cone + middle stripe + scalloped pom collar + top pom!)
def build_party_cone():
    root = create_empty("Item_party_cone", loc=(0.01, 0.0, 0.0), rot=(0.0, -0.09, 0.0))
    # Main festive cone
    prof = [(0.185, -0.012), (0.140, 0.085), (0.090, 0.185), (0.036, 0.275), (0.005, 0.310)]
    make_lathe("PC_Cone", root, prof, role="Mat_Primary", segs=26)
    # Contrasting middle festive ribbon ring
    stripe_prof = [(0.145, 0.088), (0.114, 0.152)]
    make_lathe("PC_Stripe", root, stripe_prof, role="Mat_Accent", segs=26, cap_bottom=False, cap_top=False)
    # Fluffy scalloped pom-pom trim collar around base
    for i in range(12):
        ang = math.tau * i / 12
        make_sphere(f"PC_Ruffle_{i}", root, role="Mat_Secondary", r=0.036, loc=(math.cos(ang) * 0.184, math.sin(ang) * 0.184, -0.004), segs=12, rings=8)
    # Big fluffy top pom-pom
    make_sphere("PC_TopPom", root, role="Mat_Secondary", r=0.058, loc=(0, 0, 0.322), segs=16, rings=12)
    # Confetti dots around cone
    for idx, (ang_d, z_d, r_d) in enumerate([(-65, 0.045, 0.165), (-115, 0.045, 0.165), (-90, 0.215, 0.078), (30, 0.055, 0.158), (150, 0.055, 0.158)]):
        ang = math.radians(ang_d)
        make_sphere(f"PC_Dot_{idx}", root, role="Mat_Secondary", r=0.022, loc=(math.cos(ang) * r_d, math.sin(ang) * r_d, z_d), segs=10, rings=8, outline_weight=0.0)


# 10. RUBBER DUCK PERCH (Adorable 3D yellow bath duck + orange bill + bubbles!)
def build_rubber_duck_perch():
    root = create_empty("Item_rubber_duck_perch", loc=(0.0, 0.0, 0.008))
    root.scale = (1.12, 1.12, 1.12)
    # Cozy pale-blue bath water puddle disc under duck
    make_cylinder("RD_Water", root, role="Mat_Accent", r_bot=0.195, r_top=0.188, depth=0.022, segs=22, loc=(0, 0, -0.002), scale=(1.05, 0.92, 1.0))
    # Plump duck body + upturned tail!
    make_sphere("RD_Body", root, role="Mat_Primary", r=0.135, scale=(1.22, 0.92, 0.72), loc=(-0.015, 0, 0.088), segs=22, rings=16)
    make_cylinder("RD_Tail", root, role="Mat_Primary", r_bot=0.058, r_top=0.012, depth=0.11, segs=14, loc=(-0.165, 0, 0.135), rot=(0, -0.78, 0))
    # Cute tucked side wings
    for sign, tag in [(-1, "L"), (1, "R")]:
        make_sphere(f"RD_Wing_{tag}", root, role="Mat_Primary", r=0.072, scale=(1.25, 0.42, 0.72), loc=(-0.02, sign * 0.118, 0.095), rot=(0, -0.18, 0), segs=14, rings=10)
    # Round duck head facing viewer's right (+X, matching Ref 2D duck!)
    make_sphere("RD_Head", root, role="Mat_Primary", r=0.096, loc=(0.085, 0, 0.215), segs=20, rings=14)
    # Cute head feather tuft
    make_sphere("RD_Tuft1", root, role="Mat_Primary", r=0.030, scale=(0.8, 0.6, 1.35), loc=(0.072, 0, 0.312), rot=(0, 0.22, 0), segs=10, rings=8)
    make_sphere("RD_Tuft2", root, role="Mat_Primary", r=0.024, scale=(0.8, 0.6, 1.25), loc=(0.102, 0, 0.305), rot=(0, -0.25, 0), segs=10, rings=8)
    # Plump tangerine duck bill
    make_sphere("RD_Bill", root, role="Mat_Secondary", r=0.056, scale=(1.32, 0.88, 0.56), loc=(0.192, 0, 0.198), segs=16, rings=12)
    # Expressive ink eyes + blush cheeks on both sides of head
    for sign, tag in [(-1, "F"), (1, "B")]:
        make_sphere(f"RD_Eye_{tag}", root, role="Mat_Ink", r=0.020, loc=(0.125, sign * 0.078, 0.232), segs=10, rings=8, outline_weight=0.0)
        make_sphere(f"RD_EyeGlint_{tag}", root, role="Mat_Highlight", r=0.008, loc=(0.135, sign * 0.089, 0.239), segs=8, rings=6, outline_weight=0.0)
        make_sphere(f"RD_Blush_{tag}", root, role="Mat_Blush", r=0.022, scale=(1.1, 0.45, 0.72), loc=(0.112, sign * 0.084, 0.194), segs=10, rings=8, outline_weight=0.0)
    # Floating bath soap bubbles around duck base
    make_sphere("RD_Bubble1", root, role="Mat_Highlight", r=0.036, loc=(-0.155, -0.065, 0.022), segs=12, rings=10)
    make_sphere("RD_Bubble2", root, role="Mat_Highlight", r=0.030, loc=(0.155, -0.070, 0.018), segs=12, rings=10)
    make_sphere("RD_Bubble3", root, role="Mat_Highlight", r=0.024, loc=(0.045, -0.145, 0.015), segs=10, rings=8)


# 11. WIZARD HAT (Wide gentle wavy brim + bent storytelling wizard cone + sash + gem + stars!)
def build_wizard_hat():
    root = create_empty("Item_wizard_hat")
    # Wide slightly wavy storybook brim curving cleanly ABOVE ear roots
    brim_prof = [
        (0.180, -0.016),
        (0.285, -0.026),
        (0.365, -0.012),
        (0.372, 0.004),
        (0.280, -0.008),
        (0.180, 0.004),
    ]
    make_lathe(
        "WH_Brim",
        root,
        brim_prof,
        role="Mat_Primary",
        segs=32,
        sy=0.95,
        deform_fn=lambda x, y, z, a: (x, y, z + 0.018 * math.sin(2.0 * a + 0.6) * min(1.0, math.hypot(x, y) / 0.30)),
    )
    # Bent pointed arcane cone sweeping gracefully up and slightly left-back!
    cone_pts = [
        (0.00, 0.00, -0.004),
        (-0.01, 0.01, 0.085),
        (-0.04, 0.02, 0.175),
        (-0.10, 0.03, 0.255),
        (-0.18, 0.04, 0.312),
        (-0.23, 0.05, 0.295),
    ]
    cone_rads = [0.205, 0.165, 0.118, 0.072, 0.032, 0.012]
    make_tube("WH_Cone", root, cone_pts, cone_rads, role="Mat_Primary", segs=22)

    # Golden sash band around crown base
    band_prof = [(0.206, -0.002), (0.194, 0.052)]
    make_lathe("WH_Band", root, band_prof, role="Mat_Secondary", segs=28, cap_bottom=False, cap_top=False)

    # Front faceted jade arcane gem on band
    gem_pts = [(0, 0.050), (0.038, 0), (0, -0.050), (-0.038, 0)]
    make_extruded_poly("WH_Gem", root, gem_pts, depth=0.026, role="Mat_Accent", bevel=0.007, loc=(0, -0.204, 0.028))

    # Golden star charm embossed on front of cone + dangling star at curved tip!
    make_extruded_poly("WH_StarFront", root, star_pts(0.044, 0.020), depth=0.016, role="Mat_Secondary", bevel=0.004, loc=(-0.055, -0.132, 0.155), rot=(0.35, 0.0, 0.18))
    make_extruded_poly("WH_StarTip", root, star_pts(0.042, 0.018), depth=0.018, role="Mat_Secondary", bevel=0.004, loc=(-0.245, 0.045, 0.235))
    make_tube("WH_TipCord", root, [(-0.23, 0.05, 0.295), (-0.245, 0.045, 0.255)], 0.009, role="Mat_Secondary", segs=8)


# 12. CHEF TOQUE (Crisp bakery headband + bistro stripe + gold star + cloud chef puff!)
def build_chef_toque():
    root = create_empty("Item_chef_toque")
    # Cylindrical headband
    band_prof = [(0.205, -0.018), (0.212, 0.095), (0.190, 0.105)]
    make_lathe("CT_Band", root, band_prof, role="Mat_Primary", segs=28, sy=0.95)
    # Terracotta bistro bottom stripe
    stripe_prof = [(0.210, -0.016), (0.213, 0.026)]
    make_lathe("CT_Stripe", root, stripe_prof, role="Mat_Secondary", segs=28, sy=0.95, cap_bottom=False, cap_top=False)
    # Gold star pin front-center
    make_extruded_poly("CT_StarPin", root, star_pts(0.040, 0.018), depth=0.016, role="Mat_Accent", bevel=0.004, loc=(0, -0.204, 0.024))
    # Fluffy multi-lobe bakery chef cloud puff crown!
    make_sphere("CT_PuffCenter", root, role="Mat_Primary", r=0.145, scale=(1.05, 0.98, 0.92), loc=(0, 0, 0.215), segs=20, rings=14)
    for i in range(6):
        ang = math.tau * i / 6 + math.pi / 6
        make_sphere(f"CT_Puff_{i}", root, role="Mat_Primary", r=0.118, scale=(1.0, 1.0, 0.92), loc=(math.cos(ang) * 0.142, math.sin(ang) * 0.132, 0.175), segs=16, rings=12)


# 13. FROG BUCKET HAT (Sloped floppy bucket brim + tapered crown + two 3D frog eyes!)
def build_frog_bucket_hat():
    root = create_empty("Item_frog_bucket_hat")
    # Sloped floppy bucket hat body + brim
    prof = [
        (0.328, -0.068),
        (0.334, -0.056),
        (0.245, 0.005),
        (0.218, 0.135),
        (0.175, 0.178),
        (0.004, 0.186),
    ]
    make_lathe("FBH_Hat", root, prof, role="Mat_Primary", segs=30, sy=0.96)
    # Two big perched 3D frog eye domes on top!
    for sign, tag in [(-1, "L"), (1, "R")]:
        ex = sign * 0.118
        make_sphere(f"FBH_EyeDome_{tag}", root, role="Mat_Primary", r=0.082, loc=(ex, -0.032, 0.198), segs=18, rings=14)
        make_sphere(f"FBH_Sclera_{tag}", root, role="Mat_Secondary", r=0.052, scale=(1.0, 0.55, 1.0), loc=(ex, -0.095, 0.200), segs=14, rings=10)
        make_sphere(f"FBH_Pupil_{tag}", root, role="Mat_Ink", r=0.026, scale=(1.0, 0.55, 1.0), loc=(ex, -0.118, 0.200), segs=12, rings=8, outline_weight=0.0)
        make_sphere(f"FBH_Glint_{tag}", root, role="Mat_Highlight", r=0.010, loc=(ex + 0.012, -0.130, 0.212), segs=8, rings=6, outline_weight=0.0)
        # Cute rosy blush pads on front of crown
        make_sphere(f"FBH_Blush_{tag}", root, role="Mat_Accent", r=0.032, scale=(1.25, 0.45, 0.72), loc=(sign * 0.115, -0.214, 0.088), segs=12, rings=8, outline_weight=0.0)
    # Cute frog smile curve across front of crown
    smile_pts = [(-0.068, -0.222, 0.096), (-0.032, -0.230, 0.080), (0.0, -0.232, 0.076), (0.032, -0.230, 0.080), (0.068, -0.222, 0.096)]
    make_tube("FBH_Smile", root, smile_pts, 0.010, role="Mat_Ink", segs=8, outline_weight=0.0)


# 14. COWBOY HAT (Sweeping upturned western brim + pinched crown + band + sheriff star!)
def build_cowboy_hat():
    root = create_empty("Item_cowboy_hat")
    # Classic sweeping saddle-curved cowboy brim (sides sweep UP, front/back dip subtly!)
    brim_prof = [
        (0.185, -0.014),
        (0.285, -0.018),
        (0.378, 0.012),
        (0.382, 0.028),
        (0.285, 0.000),
        (0.185, 0.004),
    ]
    make_lathe(
        "CH_Brim",
        root,
        brim_prof,
        role="Mat_Primary",
        segs=32,
        sy=0.96,
        deform_fn=lambda x, y, z, a: (
            x,
            y,
            z + 0.082 * ((x / 0.36) ** 2) - 0.032 * ((y / 0.36) ** 2),
        ),
    )
    # Center-creased pinched cowboy crown
    crown_prof = [
        (0.205, -0.002),
        (0.195, 0.095),
        (0.172, 0.185),
        (0.130, 0.235),
        (0.068, 0.242),
        (0.004, 0.220),
    ]
    make_lathe(
        "CH_Crown",
        root,
        crown_prof,
        role="Mat_Primary",
        segs=28,
        sy=1.06,
        deform_fn=lambda x, y, z, a: (
            x,
            y,
            z - 0.048 * math.exp(-((x / 0.068) ** 2)) * max(0.0, (z - 0.14) / 0.10),
        ),
    )
    # Espresso hatband + golden sheriff star front-center!
    band_prof = [(0.208, 0.002), (0.202, 0.056)]
    make_lathe("CH_Band", root, band_prof, role="Mat_Secondary", segs=28, sy=1.06, cap_bottom=False, cap_top=False)
    make_extruded_poly("CH_SheriffStar", root, star_pts(0.055, 0.025), depth=0.022, role="Mat_Accent", bevel=0.005, loc=(0, -0.214, 0.035))


# 15. GOLDEN HALO (Floating golden torus hovering above crown + 2 sparkles!)
def build_golden_halo():
    root = create_empty("Item_golden_halo")
    flt = create_empty("Float_Halo", parent=root, loc=(0, 0, 0.182), rot=(0.18, 0.0, 0.0))
    halo_pts = []
    for i in range(36):
        ang = math.tau * i / 36
        halo_pts.append((math.cos(ang) * 0.255, math.sin(ang) * 0.215, 0.0))
    make_tube("GH_Ring", flt, halo_pts, 0.032, role="Mat_Primary", segs=14, closed=True)
    # Two cute floating 4-point sparkles beside halo
    make_extruded_poly("GH_SparkleL", flt, sparkle_pts(0.048, 0.28), depth=0.016, role="Mat_Highlight", bevel=0.004, loc=(-0.295, -0.05, 0.045))
    make_extruded_poly("GH_SparkleR", flt, sparkle_pts(0.038, 0.28), depth=0.014, role="Mat_Highlight", bevel=0.004, loc=(0.290, -0.04, -0.035))


# 16. VIKING HELM (Riveted pewter dome + brass crest & brow bands + sweeping ivory horns!)
def build_viking_helm():
    root = create_empty("Item_viking_helm")
    # Riveted pewter dome
    prof = [
        (0.242, -0.036),
        (0.248, 0.015),
        (0.228, 0.095),
        (0.168, 0.172),
        (0.082, 0.218),
        (0.004, 0.228),
    ]
    make_lathe("VH_Dome", root, prof, role="Mat_Primary", segs=28, sy=0.95)
    # Brass brow band
    brow_prof = [(0.250, -0.038), (0.254, 0.016)]
    make_lathe("VH_BrowBand", root, brow_prof, role="Mat_Accent", segs=28, sy=0.95, cap_bottom=False, cap_top=False)
    # Brass center crest arch running front-to-back over dome
    crest_pts = []
    for i in range(17):
        ang = math.radians(-85.0 + 170.0 * i / 16.0)
        y = math.sin(ang) * 0.238
        z = math.cos(ang) * 0.236 - 0.002
        crest_pts.append((0.0, y, z))
    make_tube("VH_Crest", root, crest_pts, 0.022, role="Mat_Accent", segs=10)
    # Rivets along front brow band
    for ang_d in (-122, -90, -58):
        ang = math.radians(ang_d)
        make_sphere(f"VH_Rivet_{ang_d}", root, role="Mat_Ink", r=0.015, loc=(math.cos(ang) * 0.258, math.sin(ang) * 0.245, -0.012), segs=8, rings=6, outline_weight=0.0)
    # Two sweeping curved ivory Viking horns + brass collars!
    for sign, tag in [(-1, "L"), (1, "R")]:
        make_cylinder(f"VH_Collar_{tag}", root, role="Mat_Accent", r_bot=0.056, r_top=0.050, depth=0.044, segs=14, loc=(sign * 0.215, 0.0, 0.105), rot=(0, sign * 1.15, 0))
        horn_pts = [
            (sign * 0.210, 0.00, 0.102),
            (sign * 0.285, -0.01, 0.118),
            (sign * 0.348, -0.02, 0.168),
            (sign * 0.372, -0.03, 0.245),
            (sign * 0.342, -0.04, 0.315),
        ]
        horn_rads = [0.050, 0.044, 0.035, 0.023, 0.008]
        make_tube(f"VH_Horn_{tag}", root, horn_pts, horn_rads, role="Mat_Secondary", segs=14)


# 17. SPROUT LEAF (Curved green stem + two sculpted plump botanical leaves + dewdrop!)
def build_sprout_leaf():
    root = create_empty("Item_sprout_leaf")
    # Small mossy collar bud where stem meets head
    make_sphere("SL_Base", root, role="Mat_Secondary", r=0.046, scale=(1.1, 1.0, 0.45), loc=(0, 0, -0.002), segs=14, rings=10)
    # Organic gently-curved botanical stem
    stem_pts = [(0, 0, -0.004), (-0.010, 0, 0.075), (0.006, 0, 0.155), (0.018, 0, 0.220)]
    make_tube("SL_Stem", root, stem_pts, [0.024, 0.021, 0.018, 0.015], role="Mat_Secondary", segs=12)
    # Right bigger plump botanical leaf
    make_leaf("SL_LeafR", root, length=0.275, width=0.108, thickness=0.030, role="Mat_Primary", loc=(0.016, 0, 0.212), rot=(0.24, -0.34, 0.08), arch=0.048)
    # Left playful leaf curving opposite direction
    make_leaf("SL_LeafL", root, length=0.240, width=0.096, thickness=0.028, role="Mat_Primary", loc=(0.010, 0, 0.204), rot=(0.24, -0.26, math.pi - 0.12), arch=0.042)
    # Tiny golden morning dewdrop resting on right leaf
    make_sphere("SL_Dewdrop", root, role="Mat_Accent", r=0.028, loc=(0.172, -0.020, 0.295), segs=12, rings=10)


def main():
    reset_scene()
    build_propeller_beanie()
    build_ribbed_knit_beanie()
    build_explorer_cap()
    build_sleepy_nightcap()
    build_tiny_green_fedora()
    build_perched_tangerine()
    build_tiny_top_hat()
    build_royal_crown()
    build_party_cone()
    build_rubber_duck_perch()
    build_wizard_hat()
    build_chef_toque()
    build_frog_bucket_hat()
    build_cowboy_hat()
    build_golden_halo()
    build_viking_helm()
    build_sprout_leaf()

    out_path = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", "assets", "3d", "cosmetics-hats.glb"))
    export_cosmetic_pack(out_path)


if __name__ == "__main__":
    main()
