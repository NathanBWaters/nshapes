"""
Build all 5 NShapes Style Store 3D Handheld Props -> `assets/3d/cosmetics-props.glb`.

Authoring origin `(0, 0, 0)` sits directly at the right-paw grip point (`Arm_L` tip, viewer's right!),
with `+Z` pointing straight UP (Three.js `+Y`) and `+X` pointing gently outward away from the torso
so props read clearly in front, 3/4, side, and back views with ZERO body/face clipping!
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
    make_lathe,
    make_tube,
    make_extruded_poly,
    star_pts,
    sparkle_pts,
    export_cosmetic_pack,
)


# 1. FOAM FINGER (Giant #1 stadium foam hand + cream #1 print + gold cuff!)
def build_foam_finger():
    root = create_empty("Item_foam_finger", rot=(0.0, 0.10, 0.0))
    # Golden wrist cuff resting right around grip
    make_box("FF_Cuff", root, role="Mat_Accent", size=(0.215, 0.078, 0.054), bevel=0.014, loc=(0.015, 0, 0.015))
    # Main sculpted foam palm + tall pointing #1 index finger + curled fingers!
    hand_2d = [
        (-0.095, 0.035), (-0.102, 0.185), (-0.062, 0.215),
        (-0.056, 0.445), (0.0, 0.478), (0.046, 0.445),
        (0.046, 0.225), (0.095, 0.218), (0.115, 0.175),
        (0.145, 0.148), (0.148, 0.095), (0.112, 0.035),
    ]
    make_extruded_poly("FF_Hand", root, hand_2d, depth=0.066, role="Mat_Primary", bevel=0.018, loc=(0, 0, 0))
    # Cute foam thumb sticking out left
    make_sphere("FF_Thumb", root, role="Mat_Primary", r=0.048, scale=(1.15, 0.72, 0.78), loc=(-0.115, 0, 0.115), segs=12, rings=10)
    # Raised cream "#1" lettering on front & back of palm!
    for sign, tag in [(-1, "F"), (1, "B")]:
        y = sign * 0.038
        # "1" stroke
        make_box(f"FF_One_{tag}", root, role="Mat_Secondary", size=(0.024, 0.014, 0.096), bevel=0.003, loc=(0.048, y, 0.122), outline_weight=0.0)
        make_box(f"FF_OneBase_{tag}", root, role="Mat_Secondary", size=(0.056, 0.014, 0.018), bevel=0.003, loc=(0.048, y, 0.078), outline_weight=0.0)
        # "#" strokes
        make_box(f"FF_HashH1_{tag}", root, role="Mat_Secondary", size=(0.056, 0.014, 0.014), bevel=0.002, loc=(-0.035, y, 0.140), outline_weight=0.0)
        make_box(f"FF_HashH2_{tag}", root, role="Mat_Secondary", size=(0.056, 0.014, 0.014), bevel=0.002, loc=(-0.035, y, 0.106), outline_weight=0.0)
        make_box(f"FF_HashV1_{tag}", root, role="Mat_Secondary", size=(0.014, 0.014, 0.072), bevel=0.002, loc=(-0.048, y, 0.123), outline_weight=0.0)
        make_box(f"FF_HashV2_{tag}", root, role="Mat_Secondary", size=(0.014, 0.014, 0.072), bevel=0.002, loc=(-0.022, y, 0.123), outline_weight=0.0)


# 2. MAGIC WAND (Plum wand shaft + golden star finial + aqua center gem + floating sparkles!)
def build_magic_wand():
    root = create_empty("Item_magic_wand", rot=(0.0, 0.34, 0.0))
    # Wand handle extending gently below & above paw grip
    make_cylinder("MW_Shaft", root, role="Mat_Secondary", r_bot=0.020, r_top=0.026, depth=0.46, segs=14, loc=(0, 0, 0.145))
    # Decorative aqua ribbon spiral wrapping shaft!
    spiral_pts = []
    for i in range(18):
        t = i / 17.0
        ang = t * math.tau * 1.8
        r = 0.034
        spiral_pts.append((math.cos(ang) * r, math.sin(ang) * r, 0.02 + t * 0.28))
    make_tube("MW_Ribbon", root, spiral_pts, 0.009, role="Mat_Accent", segs=6, outline_weight=0.0)
    # Big plump 5-point golden star finial!
    make_extruded_poly("MW_Star", root, star_pts(0.145, 0.068), depth=0.052, role="Mat_Primary", bevel=0.014, loc=(0, 0, 0.405))
    # Aqua center gem cabochon on both faces
    make_sphere("MW_Gem", root, role="Mat_Accent", r=0.042, scale=(1.0, 0.82, 1.0), loc=(0, 0, 0.405), segs=14, rings=10)
    # Floating sparkles
    make_extruded_poly("MW_Sparkle1", root, sparkle_pts(0.046, 0.28), depth=0.014, role="Mat_Highlight", bevel=0.003, loc=(0.145, -0.02, 0.515))
    make_extruded_poly("MW_Sparkle2", root, sparkle_pts(0.036, 0.28), depth=0.012, role="Mat_Accent", bevel=0.003, loc=(-0.125, -0.02, 0.485))


# 3. RUBBER CHICKEN (Hilarious squawking 3D yellow rubber chicken!)
def build_rubber_chicken():
    root = create_empty("Item_rubber_chicken", rot=(0.0, 0.14, 0.0))
    # Feet gripped in paw
    for sign, tag in [(-1, "L"), (1, "R")]:
        make_cylinder(f"RCK_Leg_{tag}", root, role="Mat_Primary", r_bot=0.014, r_top=0.016, depth=0.10, segs=10, loc=(sign * 0.028, 0, -0.015), rot=(0, sign * 0.16, 0))
    # Plump rubber chicken body + cute side wings
    make_sphere("RCK_Body", root, role="Mat_Primary", r=0.105, scale=(0.95, 0.85, 1.18), loc=(0.01, 0, 0.125), segs=18, rings=14)
    for sign, tag in [(-1, "L"), (1, "R")]:
        make_sphere(f"RCK_Wing_{tag}", root, role="Mat_Primary", r=0.055, scale=(0.45, 0.85, 1.25), loc=(0.01 + sign * 0.095, 0, 0.125), segs=12, rings=8)
    # Long comical rubber neck curving slightly forward/out
    neck_pts = [(0.01, 0, 0.215), (0.045, -0.01, 0.305), (0.075, -0.015, 0.395)]
    make_tube("RCK_Neck", root, neck_pts, [0.046, 0.034, 0.042], role="Mat_Primary", segs=14)
    # Goofy chicken head
    make_sphere("RCK_Head", root, role="Mat_Primary", r=0.068, scale=(1.08, 0.92, 1.05), loc=(0.088, -0.015, 0.425), segs=16, rings=12)
    # Red comb on top of head (3 plump lobes!)
    for ci, (cx, cz) in enumerate([(0.052, 0.492), (0.086, 0.506), (0.118, 0.492)]):
        make_sphere(f"RCK_Comb_{ci}", root, role="Mat_Secondary", r=0.028, scale=(0.85, 0.55, 1.25), loc=(cx, -0.015, cz), segs=10, rings=8)
    # Screaming wide-open red beak (upper + lower + dark inner mouth!)
    make_cylinder("RCK_BeakTop", root, role="Mat_Secondary", r_bot=0.038, r_top=0.008, depth=0.125, segs=12, loc=(0.185, -0.015, 0.448), rot=(0, 1.32, 0))
    make_cylinder("RCK_BeakBot", root, role="Mat_Secondary", r_bot=0.034, r_top=0.008, depth=0.115, segs=12, loc=(0.182, -0.015, 0.388), rot=(0, 1.82, 0))
    make_sphere("RCK_MouthIn", root, role="Mat_DarkRed", r=0.034, loc=(0.145, -0.015, 0.418), segs=10, rings=8, outline_weight=0.0)
    # Red wattle under chin
    make_sphere("RCK_Wattle", root, role="Mat_Secondary", r=0.026, scale=(0.8, 0.65, 1.35), loc=(0.128, -0.015, 0.348), segs=10, rings=8)
    # Googly eyes on both sides of head!
    for sign, tag in [(-1, "F"), (1, "B")]:
        make_sphere(f"RCK_Eye_{tag}", root, role="Mat_Highlight", r=0.028, loc=(0.105, -0.015 + sign * 0.056, 0.442), segs=10, rings=8)
        make_sphere(f"RCK_Pupil_{tag}", root, role="Mat_Ink", r=0.013, loc=(0.122, -0.015 + sign * 0.072, 0.444), segs=8, rings=6, outline_weight=0.0)


# 4. CHAMPION TROPHY (Antique gold chalice cup + curved handles + walnut base + star!)
def build_champion_trophy():
    root = create_empty("Item_champion_trophy", rot=(0.0, 0.14, 0.0))
    # Walnut pedestal base gripped right in paw!
    base_prof = [(0.115, -0.035), (0.098, 0.045), (0.004, 0.048)]
    make_lathe("TR_Base", root, base_prof, role="Mat_Secondary", segs=22)
    # Golden pedestal stem + collar ring
    make_cylinder("TR_Stem", root, role="Mat_Primary", r_bot=0.034, r_top=0.030, depth=0.125, segs=16, loc=(0, 0, 0.105))
    make_sphere("TR_StemRing", root, role="Mat_Primary", r=0.046, scale=(1.0, 1.0, 0.55), loc=(0, 0, 0.115), segs=14, rings=10)
    # Sculpted golden championship chalice cup!
    cup_prof = [
        (0.035, 0.155),
        (0.088, 0.185),
        (0.132, 0.275),
        (0.146, 0.385),
        (0.160, 0.405),
        (0.155, 0.422),
        (0.128, 0.415),
        (0.105, 0.250),
        (0.004, 0.200),
    ]
    make_lathe("TR_Cup", root, cup_prof, role="Mat_Primary", segs=26)
    # Twin elegant curved championship handles!
    for sign, tag in [(-1, "L"), (1, "R")]:
        h_pts = [
            (sign * 0.135, 0, 0.375),
            (sign * 0.215, 0, 0.365),
            (sign * 0.222, 0, 0.285),
            (sign * 0.175, 0, 0.232),
            (sign * 0.095, 0, 0.225),
        ]
        make_tube(f"TR_Handle_{tag}", root, h_pts, 0.020, role="Mat_Primary", segs=10)
    # Cream star emblem front & back of cup!
    for sign, tag in [(-1, "F"), (1, "B")]:
        make_extruded_poly(f"TR_Star_{tag}", root, star_pts(0.056, 0.025), depth=0.016, role="Mat_Accent", bevel=0.004, loc=(0, sign * 0.136, 0.295))


# 5. LOLLIPOP (Vanilla stick + sage bow ribbon + giant carnival strawberry-cream swirl candy!)
def build_lollipop():
    root = create_empty("Item_lollipop", rot=(0.0, 0.28, 0.0))
    # Vanilla candy stick
    make_cylinder("LP_Stick", root, role="Mat_Secondary", r_bot=0.019, r_top=0.019, depth=0.38, segs=14, loc=(0, 0, 0.115))
    # Cute sage bow ribbon tied right below candy disc!
    make_sphere("LP_BowKnot", root, role="Mat_Accent", r=0.032, loc=(0, 0, 0.175), segs=12, rings=8)
    for sign, tag in [(-1, "L"), (1, "R")]:
        make_sphere(f"LP_BowWing_{tag}", root, role="Mat_Accent", r=0.048, scale=(1.25, 0.55, 0.72), loc=(sign * 0.062, 0, 0.175), rot=(0, sign * 0.18, 0), segs=12, rings=8)
    # Giant plump cream carnival candy disc!
    make_cylinder("LP_CandyDisc", root, role="Mat_Secondary", r_bot=0.155, r_top=0.155, depth=0.064, segs=28, loc=(0, 0, 0.395), rot=(math.pi * 0.5, 0, 0))
    # Raised 3D strawberry spiral swirl tube on BOTH front and back faces!
    for sign, tag in [(-1, "F"), (1, "B")]:
        swirl_pts = []
        for i in range(42):
            t = i / 41.0
            ang = t * math.tau * 2.35
            r = 0.012 + t * 0.128
            swirl_pts.append((math.cos(ang) * r, sign * 0.033, 0.395 + math.sin(ang) * r))
        make_tube(f"LP_Swirl_{tag}", root, swirl_pts, 0.016, role="Mat_Primary", segs=8, outline_weight=0.0)


def main():
    reset_scene()
    build_foam_finger()
    build_magic_wand()
    build_rubber_chicken()
    build_champion_trophy()
    build_lollipop()

    out_path = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", "assets", "3d", "cosmetics-props.glb"))
    export_cosmetic_pack(out_path)


if __name__ == "__main__":
    main()
