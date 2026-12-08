#!/usr/bin/env python3
"""
Unified Headless Blender 5.3+ CLI Runner for All NShapes 3D 2D-Cel Enemies.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/enemies/build_enemy_3d.py -- --family smoke
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/enemies/build_enemy_3d.py -- --family rodents
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/enemies/build_enemy_3d.py -- --family bosses --only ancient-dragon,the-hydra
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/enemies/build_enemy_3d.py -- --family all

Family Module Contract (`scripts/blender/enemies/<family>.py`):
  Each family module MUST expose a top-level dict:
      BUILDERS: dict[str, Callable[[str], dict]]
  mapping kebab-case GLB slugs (e.g. "stalking-wolf") to `build_fn(out_path)` that constructs,
  rigs, bakes all 6 NLA clips, and calls `export_enemy_glb(out_path, arm_obj)`.
"""

import argparse
import importlib
import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from mathutils import Euler, Vector

from enemy_3d_core import (
    bake_enemy_animations,
    bind_chain,
    bind_rigid,
    build_enemy_armature,
    clear_scene,
    export_enemy_glb,
    make_box,
    make_cylinder,
    make_ellipsoid,
    make_extruded_poly,
    make_horn_or_fang,
    make_lathe,
    make_palette,
    make_tube,
    make_uv_sphere,
    make_eye_set,
    mirror_x,
    root_fade_weight,
)


KNOWN_FAMILIES = ("rodents", "beasts", "winged", "reptiles", "bosses")


# ============================================================================
# BUILT-IN SMOKE TEST BUILDER: TRAINING DUMMY (`training-dummy.glb`)
# Matches `TrainingDummyRig` in `BossArcaneAquaticRigs.tsx`!
# ============================================================================

def build_training_dummy(out_path):
    """
    Build the iconic stitched burlap & timber Training Dummy with bursting straw tufts,
    red martial headband (with fluttering back tails), stitched grin, and bullseye target shield!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#D6B483",       # Burlap sack & head
        "Mat_PrimaryDark": "#B8925A",   # Stitched burlap chest patch
        "Mat_Secondary": "#78350F",     # Timber vertical post, crossbar & base stand
        "Mat_Accent": "#EF4444",        # Martial headband & bullseye red rings
        "Mat_Belly": "#FAF6EE",         # Bullseye crisp white ring
        "Mat_Detail": "#FACC15",        # Bursting golden straw tufts
        "Mat_Detail2": "#F59E0B",       # Bullseye center gold & rope trim
        "Mat_Dark": "#4A2A14",          # Dark rope sash & base iron brackets
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#231A16",
        "Mat_EyePupil": "#1A120E",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Grounded wooden X-base stand (planted firmly at z = 0.002)
    base_parts = [
        make_box(
            "Dummy_BaseX",
            mats["Mat_Secondary"],
            loc=(0.0, 0.0, 0.044),
            size=(0.64, 0.13, 0.084),
            bevel=0.014,
        ),
        make_box(
            "Dummy_BaseY",
            mats["Mat_Secondary"],
            loc=(0.0, 0.0, 0.044),
            size=(0.13, 0.56, 0.084),
            bevel=0.014,
        ),
        make_cylinder(
            "Dummy_BaseCollar",
            mats["Mat_Dark"],
            loc=(0.0, 0.0, 0.105),
            r_bot=0.115,
            r_top=0.095,
            depth=0.075,
            segs=16,
            bevel=0.008,
        ),
    ]

    # 2. Vertical timber post (running cleanly from base up past the top of the burlap head!)
    post_lower = make_box(
        "Dummy_PostLower",
        mats["Mat_Secondary"],
        loc=(0.0, 0.015, 0.25),
        size=(0.115, 0.115, 0.36),
        bevel=0.014,
    )
    post_upper = make_box(
        "Dummy_PostUpper",
        mats["Mat_Secondary"],
        loc=(0.0, 0.015, 0.90),
        size=(0.110, 0.110, 0.96),
        bevel=0.014,
    )
    post_cap = make_box(
        "Dummy_PostCap",
        mats["Mat_Secondary"],
        loc=(0.0, 0.015, 1.355),
        size=(0.118, 0.118, 0.065),
        bevel=0.012,
    )

    # Horizontal timber crossbar (split cleanly into central + L/R arm spans)
    crossbar_mid = make_box(
        "Dummy_CrossbarMid",
        mats["Mat_Secondary"],
        loc=(0.0, 0.015, 0.65),
        size=(0.56, 0.092, 0.092),
        bevel=0.012,
    )
    crossbar_l = make_box(
        "Dummy_Crossbar_L",
        mats["Mat_Secondary"],
        loc=(+0.40, 0.015, 0.65),
        size=(0.28, 0.088, 0.088),
        bevel=0.012,
        outline_weight=root_fade_weight((+0.26, 0.015, 0.65), inner_r=0.02, outer_r=0.08),
    )
    crossbar_r = mirror_x(crossbar_l, "Dummy_Crossbar_R")

    # 3. Plump stitched burlap sack torso (`make_lathe`, cinched near bottom by dark rope)
    sack_profile = [
        (0.08, 0.255),
        (0.165, 0.275),
        (0.245, 0.325),
        (0.282, 0.420),
        (0.278, 0.540),
        (0.256, 0.655),
        (0.215, 0.745),
        (0.145, 0.790),
        (0.08, 0.805),
    ]
    torso = make_lathe(
        "Dummy_Torso",
        mats["Mat_Primary"],
        sack_profile,
        loc=(0.0, -0.005, 0.0),
        segs=18,
        sx=1.02,
        sy=0.88,
    )

    # Cinched rope belt around lower sack waist (closed tube)
    rope_pts = []
    for k in range(18):
        ang = (k / 18.0) * math.tau
        rope_pts.append((math.cos(ang) * 0.258, -0.005 + math.sin(ang) * 0.228, 0.340))
    rope_belt = make_tube(
        "Dummy_RopeBelt",
        mats["Mat_Dark"],
        rope_pts,
        0.024,
        segs=8,
        closed=True,
    )

    # Stitched burlap patch on viewer's left chest (`-X`) + crisp corner ink stitches
    patch_objs = [
        make_box(
            "Dummy_Patch",
            mats["Mat_PrimaryDark"],
            loc=(-0.135, -0.225, 0.515),
            size=(0.135, 0.032, 0.135),
            rot=(0.04, 0.0, -0.34),
            bevel=0.006,
            outline_weight=0.55,
        )
    ]
    for idx, (dx, dz) in enumerate([(-0.052, 0.052), (0.052, 0.052), (-0.052, -0.052), (0.052, -0.052)]):
        patch_objs.append(
            make_box(
                f"Dummy_PatchStitch_{idx}",
                mats["Mat_Ink"],
                loc=(-0.135 + dx * 0.94, -0.242 - dx * 0.32, 0.515 + dz),
                size=(0.032, 0.012, 0.011),
                rot=(0.04, 0.45 * (1 if idx % 2 == 0 else -1), -0.34),
                bevel=0.0,
                outline_weight=0.0,
            )
        )

    # 4. Bursting golden straw tufts on L & R crossbar sleeves!
    straw_pts = [
        (0.00, 0.04),
        (0.14, 0.13),
        (0.08, 0.03),
        (0.17, 0.00),
        (0.08, -0.04),
        (0.14, -0.12),
        (0.00, -0.05),
    ]
    straw_l = [
        make_extruded_poly(
            "Dummy_StrawArm_L",
            mats["Mat_Detail"],
            straw_pts,
            depth=0.052,
            plane="XZ",
            loc=(+0.51, 0.015, 0.65),
            bevel=0.008,
            outline_weight=root_fade_weight((+0.51, 0.015, 0.65), inner_r=0.015, outer_r=0.06),
        ),
        make_horn_or_fang(
            "Dummy_StrawSprig_L1",
            mats["Mat_Detail"],
            (+0.50, -0.01, 0.68),
            (+0.13, -0.05, +0.09),
            base_r=0.026,
            tip_r=0.004,
            curve_mid=(0.0, -0.01, 0.03),
            segs=8,
        ),
        make_horn_or_fang(
            "Dummy_StrawSprig_L2",
            mats["Mat_Detail"],
            (+0.50, +0.03, 0.63),
            (+0.12, +0.05, -0.06),
            base_r=0.024,
            tip_r=0.004,
            curve_mid=(0.0, 0.01, -0.02),
            segs=8,
        ),
    ]
    straw_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in straw_l]

    # 5. Painted red-and-white archery bullseye target shield on viewer's right (+X) arm!
    shield_center = Vector((+0.245, -0.255, 0.500))
    shield_rot = (math.radians(90.0), 0.0, math.radians(-14.0))
    # Exact outward normal derived from Euler rotation of cylinder +Z axis!
    shield_normal = (Euler(shield_rot, "XYZ").to_matrix() @ Vector((0.0, 0.0, 1.0))).normalized()

    shield_objs = [
        # Outer red wooden shield body (bold outline!)
        make_cylinder(
            "Dummy_TargetRedOuter",
            mats["Mat_Accent"],
            loc=shield_center,
            r_bot=0.205,
            r_top=0.205,
            depth=0.052,
            rot=shield_rot,
            segs=20,
            bevel=0.008,
            outline_weight=1.0,
        ),
        # Wooden back boss & grip (nice 180° back-view detail!)
        make_cylinder(
            "Dummy_TargetWoodBack",
            mats["Mat_Secondary"],
            loc=shield_center - shield_normal * 0.024,
            r_bot=0.145,
            r_top=0.145,
            depth=0.022,
            rot=shield_rot,
            segs=16,
            bevel=0.004,
            outline_weight=0.75,
        ),
        # Crisp concentric painted target rings (clearly stepped proud along shield_normal, outline_weight=0.0!)
        make_cylinder(
            "Dummy_TargetWhite",
            mats["Mat_Belly"],
            loc=shield_center + shield_normal * 0.026,
            r_bot=0.148,
            r_top=0.148,
            depth=0.014,
            rot=shield_rot,
            segs=20,
            outline_weight=0.0,
        ),
        make_cylinder(
            "Dummy_TargetRedInner",
            mats["Mat_Accent"],
            loc=shield_center + shield_normal * 0.034,
            r_bot=0.090,
            r_top=0.090,
            depth=0.012,
            rot=shield_rot,
            segs=18,
            outline_weight=0.0,
        ),
        make_cylinder(
            "Dummy_TargetBullseye",
            mats["Mat_Detail2"],
            loc=shield_center + shield_normal * 0.041,
            r_bot=0.038,
            r_top=0.038,
            depth=0.010,
            rot=shield_rot,
            segs=14,
            outline_weight=0.0,
        ),
    ]

    # 6. Plump stitched burlap head + martial headband + straw tufts + expressive eyes & stitched grin!
    head_center = Vector((0.0, -0.010, 1.035))
    head = make_ellipsoid(
        "Dummy_Head",
        mats["Mat_Primary"],
        loc=head_center,
        radii=(0.258, 0.238, 0.244),
        cuts=3,
    )

    # Red martial headband hugging forehead cleanly (lathe band slightly larger than head)
    hb_profile = [
        (0.246, 1.090),
        (0.264, 1.115),
        (0.262, 1.158),
        (0.242, 1.182),
    ]
    headband = make_lathe(
        "Dummy_Headband",
        mats["Mat_Accent"],
        hb_profile,
        loc=(0.0, -0.010, 0.0),
        segs=20,
        sx=1.01,
        sy=0.94,
        cap_bottom=False,
        cap_top=False,
        outline_weight=0.95,
    )
    # Martial headband knot & two fluttering back tails (pushed cleanly clear of back of head!)
    hb_knot = make_uv_sphere(
        "Dummy_HeadbandKnot",
        mats["Mat_Accent"],
        loc=(0.0, +0.244, 1.135),
        r=0.052,
        scale=(1.2, 0.85, 0.95),
        segs=14,
        rings=10,
    )
    hb_tail_l = make_tube(
        "Dummy_HeadbandTail_L",
        mats["Mat_Accent"],
        [(+0.028, +0.262, 1.125), (+0.125, +0.345, 1.035), (+0.185, +0.395, 0.910)],
        [0.032, 0.036, 0.022],
        segs=10,
        scale_xy=(1.25, 0.42),
        smooth_subdivs=2,
    )
    hb_tail_r = make_tube(
        "Dummy_HeadbandTail_R",
        mats["Mat_Accent"],
        [(-0.028, +0.262, 1.125), (-0.115, +0.355, 1.010), (-0.165, +0.410, 0.875)],
        [0.030, 0.034, 0.020],
        segs=10,
        scale_xy=(1.25, 0.42),
        smooth_subdivs=2,
    )

    # Diagonal burlap forehead stitch seam (above right brow, outline_weight=0.0)
    head_stitches = [
        make_box(
            "Dummy_HeadSeam",
            mats["Mat_Ink"],
            loc=(-0.115, -0.185, 1.215),
            size=(0.105, 0.014, 0.014),
            rot=(0.42, -0.58, -0.35),
            bevel=0.0,
            outline_weight=0.0,
        ),
        make_box(
            "Dummy_HeadSeamTick1",
            mats["Mat_Ink"],
            loc=(-0.130, -0.178, 1.225),
            size=(0.012, 0.014, 0.038),
            rot=(0.42, -0.58, -0.35),
            bevel=0.0,
            outline_weight=0.0,
        ),
        make_box(
            "Dummy_HeadSeamTick2",
            mats["Mat_Ink"],
            loc=(-0.098, -0.194, 1.202),
            size=(0.012, 0.014, 0.038),
            rot=(0.42, -0.58, -0.35),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ]

    # Cheeky straw sprigs poking out above the headband on both sides!
    head_straw_l = make_horn_or_fang(
        "Dummy_HeadStraw_L",
        mats["Mat_Detail"],
        (+0.185, -0.02, 1.205),
        (+0.105, +0.02, +0.135),
        base_r=0.034,
        tip_r=0.005,
        curve_mid=(0.02, 0.0, 0.03),
        segs=8,
    )
    head_straw_r = mirror_x(head_straw_l, "Dummy_HeadStraw_R")

    # Crisp 2D-cel cartoon eyes (bold white sclera, dark iris/pupil, bright catchlight, determined brows!)
    eye_objs = make_eye_set(
        "Dummy_Eye",
        mats,
        left_loc=(+0.105, -0.228, 1.018),
        right_loc=(-0.105, -0.228, 1.018),
        radius=0.056,
        style="standard",
        brow=True,
        brow_angle_deg=11.0,
        highlight=True,
        sclera_outline=0.45,
    )

    # Stitched dummy mouth (horizontal ink line + 3 vertical stitch ticks, outline_weight=0.0!)
    mouth_objs = [
        make_box(
            "Dummy_MouthBar",
            mats["Mat_Ink"],
            loc=(0.0, -0.242, 0.915),
            size=(0.175, 0.016, 0.017),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ]
    for idx, mx in enumerate((-0.052, 0.0, +0.052)):
        mouth_objs.append(
            make_box(
                f"Dummy_MouthStitch_{idx}",
                mats["Mat_Ink"],
                loc=(mx, -0.244, 0.915),
                size=(0.015, 0.016, 0.048),
                bevel=0.0,
                outline_weight=0.0,
            )
        )

    # 7. Modular `biped_chibi` armature with Training Dummy joint pivots
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="TrainingDummy_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Pelvis": ((0.0, 0.0, 0.12), (0.0, 0.0, 0.36)),
            "Spine": ((0.0, 0.0, 0.36), (0.0, 0.0, 0.78)),
            "Head": ((0.0, 0.0, 0.78), (0.0, 0.0, 1.32)),
            "Arm_L": ((+0.24, 0.015, 0.65), (+0.52, -0.10, 0.56)),
            "Arm_R": ((-0.24, 0.015, 0.65), (-0.52, 0.015, 0.65)),
            "Ear_L": ((+0.19, -0.02, 1.21), (+0.29, 0.0, 1.34)),
            "Ear_R": ((-0.19, -0.02, 1.21), (-0.29, 0.0, 1.34)),
        },
        hover=False,
    )

    # 8. Bind every mesh cleanly to its anatomical bone (wooden stand planted on Root!)
    bind_rigid(base_parts, arm_obj, "Root")
    bind_rigid([post_lower], arm_obj, "Pelvis")
    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.22)
    bind_rigid([rope_belt], arm_obj, "Pelvis")
    bind_rigid([post_upper, post_cap, crossbar_mid, *patch_objs], arm_obj, "Spine")
    bind_rigid([crossbar_l, *straw_l, *shield_objs], arm_obj, "Arm_L")
    bind_rigid([crossbar_r, *straw_r], arm_obj, "Arm_R")
    bind_rigid(
        [head, headband, hb_knot, hb_tail_l, hb_tail_r, *head_stitches, *eye_objs, *mouth_objs],
        arm_obj,
        "Head",
    )
    bind_rigid(head_straw_l, arm_obj, "Ear_L")
    bind_rigid(head_straw_r, arm_obj, "Ear_R")

    # 9. Bake all 6 required NLA clips (with grounded timber-post kinematics!)
    bake_enemy_animations(
        arm_obj,
        body_plan="biped_chibi",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 0.95, "rigid_post": True},
    )

    return export_enemy_glb(out_path, arm_obj)


SMOKE_BUILDERS = {
    "training-dummy": build_training_dummy,
}


def load_family_builders(family_name):
    """Load `BUILDERS` dict from `scripts/blender/enemies/<family>.py` (or built-in `smoke`)."""
    if family_name == "smoke":
        return dict(SMOKE_BUILDERS)

    if family_name == "all":
        combined = dict(SMOKE_BUILDERS)
        for fam in KNOWN_FAMILIES:
            fam_path = os.path.join(SCRIPT_DIR, f"{fam}.py")
            if os.path.exists(fam_path):
                mod = importlib.import_module(fam)
                combined.update(getattr(mod, "BUILDERS", {}))
        return combined

    fam_path = os.path.join(SCRIPT_DIR, f"{family_name}.py")
    if not os.path.exists(fam_path):
        raise FileNotFoundError(
            f"Enemy family module not found: {fam_path}. "
            f"Use --family smoke or create scripts/blender/enemies/{family_name}.py exporting BUILDERS."
        )
    mod = importlib.import_module(family_name)
    builders = getattr(mod, "BUILDERS", None)
    if not isinstance(builders, dict) or not builders:
        raise ValueError(f"Module '{family_name}.py' must export a non-empty BUILDERS dict.")
    return dict(builders)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build 3D 2D-cel enemy GLBs in headless Blender 5.3.")
    parser.add_argument("--family", required=True, help="Family module name (smoke|rodents|beasts|winged|reptiles|bosses|all)")
    parser.add_argument("--only", default="", help="Optional comma-separated GLB slugs to build")
    parser.add_argument("--out-dir", default="assets/3d/enemies", help="Output directory for GLB files")
    args = parser.parse_args(argv)

    builders = load_family_builders(args.family)
    if args.only.strip():
        requested = [s.strip() for s in args.only.split(",") if s.strip()]
        unknown = [s for s in requested if s not in builders]
        if unknown:
            raise ValueError(
                f"Unknown slug(s) {unknown} for family '{args.family}'. Available: {sorted(builders.keys())}"
            )
        targets = requested
    else:
        targets = list(builders.keys())

    os.makedirs(args.out_dir, exist_ok=True)
    results = []
    for slug in targets:
        out_path = os.path.join(args.out_dir, f"{slug}.glb")
        print(f"\n========== [Enemy3D] Building '{slug}' ({args.family}) -> {out_path} ==========")
        tel = builders[slug](out_path)
        if not os.path.exists(out_path) or os.path.getsize(out_path) < 128:
            raise RuntimeError(f"[Enemy3D] Export produced empty/missing file: {out_path}")
        results.append((slug, tel))

    total_kb = sum((r[1].get("kb", 0.0) if isinstance(r[1], dict) else 0.0) for r in results)
    print(f"\n[Enemy3D] SUCCESS: Built {len(results)} enemy GLB(s) cleanly ({total_kb:.1f} KB total).")


if __name__ == "__main__":
    main()
