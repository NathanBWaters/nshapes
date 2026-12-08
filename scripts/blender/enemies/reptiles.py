#!/usr/bin/env python3
"""
Reptiles & Bugs 3D 2D-Cel Enemy Builders for NShapes (14 Bespoke GLBs -> 17 Enemies).

Coordinate Convention (`enemy_3d_core.py`):
  - Blender `+X` -> Three.js `+X` (viewer's right)
  - Blender `-Y` -> Three.js `+Z` (FRONT toward camera)
  - Blender `+Y` -> Three.js `-Z` (BACK)
  - Blender `+Z` -> Three.js `+Y` (UP, ground plane `z = 0.0`)

Bespoke GLBs (14) + Palette-Override Siblings (3):
  Quadrupeds (5 GLBs + 2 siblings):
    1. `foggy-frog`         (shared by `Cinder Toad`)
    2. `clover-frog`        (matches `clover-frog.webp`; shared by `Bramble Frog`)
    3. `sunny-gecko`        (matches `sunny-gecko.webp`)
    4. `shifting-chameleon`
    5. `iron-shell`         (CHAPTER BOSS; matches `iron-shell.webp`)
  Serpents (3 GLBs):
    6. `ticking-viper`
    7. `venomous-cobra`
    8. `snake`
  Pincer Bugs / Arachnids & 4 Ant Castes (6 GLBs + 1 sibling):
    9. `stinging-scorpion`
   10. `trap-weaver`        (shared by `Thicket Spider`)
   11. `swarming-ants`
   12. `scout-ant`
   13. `soldier-ant`
   14. `queen-ant`
"""

import math
from mathutils import Euler, Quaternion, Vector

from enemy_3d_core import (
    _set_world_rot,
    bake_enemy_animations,
    bind_chain,
    bind_rigid,
    build_enemy_armature,
    clear_scene,
    diamond_pts,
    export_enemy_glb,
    make_box,
    make_cylinder,
    make_ellipsoid,
    make_extruded_poly,
    make_eye_set,
    make_horn_or_fang,
    make_lathe,
    make_palette,
    make_tube,
    make_uv_sphere,
    mirror_x,
    root_fade_weight,
    star_pts,
)


# ============================================================================
# SHARED SCULPTING HELPERS FOR REPTILES & BUGS
# ============================================================================

def _orient_disc(center, normal, r_xy, thickness=0.014, mat=None, name="Disc", segs=12, outline_weight=0.0):
    """Place a flattened ellipsoid/disc flush on a curved surface along outward `normal`."""
    n = Vector(normal).normalized()
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(n)
    sx, sy = (r_xy, r_xy) if isinstance(r_xy, (int, float)) else (r_xy[0], r_xy[1])
    return make_uv_sphere(
        name,
        mat,
        loc=Vector(center),
        r=1.0,
        scale=(sx, sy, thickness),
        rot=q.to_euler("XYZ"),
        segs=segs,
        rings=6,
        outline_weight=outline_weight,
    )


def _surface_spot(name, mat, ell_center, ell_radii, dir_vec, spot_r=0.048, depth=0.012, proud=0.005):
    """Snap a crisp flat 2D spot (`outline_weight=0.0`) onto an ellipsoid surface along `dir_vec`."""
    d = Vector(dir_vec).normalized()
    rx, ry, rz = ell_radii
    # Point on ellipsoid surface along unit direction d
    inv_len = math.sqrt((d.x / rx) ** 2 + (d.y / ry) ** 2 + (d.z / rz) ** 2)
    t = 1.0 / max(1e-5, inv_len)
    surf_p = Vector(ell_center) + d * t
    # Outward ellipsoid normal at surf_p
    rel = surf_p - Vector(ell_center)
    norm = Vector((rel.x / (rx * rx), rel.y / (ry * ry), rel.z / (rz * rz))).normalized()
    return _orient_disc(
        surf_p + norm * proud,
        norm,
        spot_r,
        thickness=depth,
        mat=mat,
        name=name,
        segs=12,
        outline_weight=0.0,
    )


def _make_smile_arc(name, mat_ink, center_yz, width=0.22, arch_z=-0.032, depth_y=0.048, radius=0.012, segs=8):
    """Build a crisp 2D-cel curved smile/mouth line (`outline_weight=0.0`) wrapping around a face."""
    cy, cz = center_yz
    pts = []
    steps = 10
    for i in range(steps + 1):
        u = -1.0 + 2.0 * (i / float(steps))
        x = u * (width * 0.5)
        y = cy + depth_y * (u * u)
        z = cz + arch_z * (1.0 - u * u)
        pts.append((x, y, z))
    return make_tube(name, mat_ink, pts, radius, segs=segs, cap_ends=True, outline_weight=0.0)


def _make_spark_star(name, mat_glow, loc, outer_r=0.088, inner_r=0.032, tips=6, depth=0.032, rot=(0.0, 0.0, 0.0)):
    """Build a crisp 3D double-crossed storybook star-spark (`Mat_Glow`) readable from all 360°!"""
    pts = star_pts(outer_r, inner_r, tips=tips)
    s1 = make_extruded_poly(
        f"{name}_A",
        mat_glow,
        pts,
        depth=depth,
        plane="XZ",
        loc=loc,
        rot=rot,
        bevel=0.004,
        outline_weight=0.75,
    )
    rot2 = (rot[0], rot[1], rot[2] + math.radians(60.0))
    s2 = make_extruded_poly(
        f"{name}_B",
        mat_glow,
        pts,
        depth=depth,
        plane="XZ",
        loc=loc,
        rot=rot2,
        bevel=0.004,
        outline_weight=0.0,
    )
    return [s1, s2]


def _make_jointed_bug_leg(prefix, mat_leg, mat_joint, hip, knee, foot, r_upper=0.030, r_lower=0.022, segs=8):
    """Build an articulated spiny insect/arachnid leg (hip -> high arched knee -> grounded foot at z=0.002)."""
    h, k, f = Vector(hip), Vector(knee), Vector(foot)
    mid_uk = (h + k) * 0.5 + Vector((0.0, 0.0, 0.025))
    mid_kf = (k + f) * 0.5 + Vector(((k.x - h.x) * 0.08, (k.y - h.y) * 0.06, 0.015))
    tube = make_tube(
        f"{prefix}_Tube",
        mat_leg,
        [h, mid_uk, k, mid_kf, f],
        [r_upper, r_upper * 0.96, r_upper * 0.85, r_lower * 0.92, r_lower * 0.72],
        segs=segs,
        smooth_subdivs=1,
        outline_weight=root_fade_weight(h, inner_r=0.02, outer_r=0.08),
    )
    knee_cap = make_uv_sphere(
        f"{prefix}_Knee",
        mat_joint,
        loc=k,
        r=r_upper * 1.05,
        segs=10,
        rings=6,
        outline_weight=0.65,
    )
    foot_pad = make_uv_sphere(
        f"{prefix}_Foot",
        mat_joint,
        loc=(f.x, f.y, max(0.014, f.z + 0.012)),
        r=r_lower * 1.15,
        scale=(1.1, 1.2, 0.65),
        segs=10,
        rings=6,
        outline_weight=0.75,
    )
    return [tube, knee_cap, foot_pad]


def _dampen_pincer_tail(arm_obj, clip_name, t, factor=0.22):
    """Gently dampen `Tail_0..3` curl on ants/spiders so gasters bob nicely without folding through thorax."""
    if clip_name in ("windup", "attack", "defeat", "idle", "neutral"):
        for bn in ("Tail_1", "Tail_2", "Tail_3"):
            if bn in arm_obj.pose.bones:
                arm_obj.pose.bones[bn].rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        if "Tail_0" in arm_obj.pose.bones:
            q = arm_obj.pose.bones["Tail_0"].rotation_quaternion
            ident = Quaternion((1.0, 0.0, 0.0, 0.0))
            arm_obj.pose.bones["Tail_0"].rotation_quaternion = ident.slerp(q, factor)


# ============================================================================
# 1. FOGGY FROG (`foggy-frog.glb`) — Shared by `Cinder Toad`
# ============================================================================

def build_foggy_frog(out_path):
    """
    Squat plump misty-teal toad (`#0F766E`) with raised dome eye-sockets, bulging sky-blue eyes,
    wide frog grin, inflated pale-mint vocal throat sac, splayed webbed feet, and swirling mist clouds!
    Recolors cleanly to `Cinder Toad` (basalt skin, magma-gold sac, orange bonfire cinder clouds, red eyes).
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#0F766E",       # Slate-teal amphibian skin (-> Cinder #44403C)
        "Mat_PrimaryDark": "#115E59",   # Flank warts & spots (-> Cinder #1C1917)
        "Mat_Belly": "#CCFBF1",         # Pale-mint vocal throat sac & toe pads (-> Cinder #FDE047)
        "Mat_Accent": "#E2E8F0",        # Swirling pale mist cloud puffs (-> Cinder #EA580C)
        "Mat_Glow": "#99F6E4",          # Luminous mist swirl wisps (-> Cinder #FF9538)
        "Mat_Blush": "#FB7185",         # Cheek blush / curled tongue accent
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#38BDF8",       # Bright sky-blue eyes (-> Cinder #EF4444)
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Plump squat toad torso (broad, weighty, seated low)
    body_c = Vector((0.0, +0.06, 0.36))
    body_r = (0.37, 0.35, 0.28)
    torso = make_ellipsoid(
        "FogFrog_Torso",
        mats["Mat_Primary"],
        loc=body_c,
        radii=body_r,
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.08 - 0.14 * max(0.0, d.z)),
            p.y,
            p.z * (0.86 if d.z < -0.25 else 1.04),
        )),
    )

    # Big inflated vocal throat / belly sac puffing boldly forward!
    throat_sac = make_ellipsoid(
        "FogFrog_ThroatSac",
        mats["Mat_Belly"],
        loc=(0.0, -0.22, 0.36),
        radii=(0.245, 0.175, 0.205),
        cuts=3,
        outline_weight=0.88,
    )
    belly_under = make_ellipsoid(
        "FogFrog_BellyUnder",
        mats["Mat_Belly"],
        loc=(0.0, +0.02, 0.18),
        radii=(0.24, 0.25, 0.12),
        cuts=2,
        outline_weight=0.0,
    )

    # Textured amphibian flank & back warts (`outline_weight=0.0`, `Mat_PrimaryDark`)
    warts = []
    wart_dirs = [
        (0.72, 0.18, 0.42, 0.056),
        (-0.72, 0.18, 0.42, 0.056),
        (0.55, 0.56, 0.48, 0.052),
        (-0.55, 0.56, 0.48, 0.052),
        (0.0, 0.72, 0.58, 0.064),
        (0.32, 0.76, 0.22, 0.045),
        (-0.32, 0.76, 0.22, 0.045),
        (0.84, -0.10, 0.12, 0.044),
        (-0.84, -0.10, 0.12, 0.044),
    ]
    for idx, (dx, dy, dz, wr) in enumerate(wart_dirs):
        warts.append(
            _surface_spot(
                f"FogFrog_Wart_{idx}",
                mats["Mat_PrimaryDark"],
                body_c,
                body_r,
                (dx, dy, dz),
                spot_r=wr,
                depth=0.018,
                proud=0.008,
            )
        )

    # 2. Wide frog head with signature raised dome eye-sockets!
    head_c = Vector((0.0, -0.11, 0.72))
    head = make_ellipsoid(
        "FogFrog_Head",
        mats["Mat_Primary"],
        loc=head_c,
        radii=(0.355, 0.295, 0.235),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.06 if d.z < 0.0 else 0.96),
            p.y * (1.12 if d.y < 0.0 else 0.94),
            p.z * (0.88 if d.z < -0.2 else 1.0),
        )),
    )
    # Raised bulging eye-domes perched proudly on top-sides of head!
    eye_dome_l = make_ellipsoid(
        "FogFrog_EyeDome_L",
        mats["Mat_Primary"],
        loc=(+0.195, -0.195, 0.955),
        radii=(0.132, 0.128, 0.138),
        cuts=3,
        outline_weight=root_fade_weight((+0.175, -0.185, 0.855), inner_r=0.03, outer_r=0.10),
    )
    eye_dome_r = mirror_x(eye_dome_l, "FogFrog_EyeDome_R")

    # Expressive bright frog eyes sitting cleanly on front of eye domes
    eye_objs = make_eye_set(
        "FogFrog_Eye",
        mats,
        left_loc=(+0.200, -0.312, 0.965),
        right_loc=(-0.200, -0.312, 0.965),
        radius=0.088,
        style="standard",
        brow=True,
        brow_angle_deg=12.0,
        highlight=True,
        sclera_outline=0.40,
    )

    # Cute twin nostrils, rosy cheeks, wide frog grin & subtle tongue peek
    nostril_l = make_uv_sphere(
        "FogFrog_Nostril_L", mats["Mat_Ink"], loc=(+0.056, -0.422, 0.775), r=0.015, scale=(1.0, 0.55, 1.0), segs=10, rings=6, outline_weight=0.0
    )
    nostril_r = mirror_x(nostril_l, "FogFrog_Nostril_R")
    grin = _make_smile_arc("FogFrog_Grin", mats["Mat_Ink"], (-0.438, 0.676), width=0.42, arch_z=-0.048, depth_y=0.098, radius=0.016)
    tongue_peek = make_ellipsoid(
        "FogFrog_TonguePeek",
        mats["Mat_Blush"],
        loc=(+0.058, -0.438, 0.625),
        radii=(0.046, 0.026, 0.030),
        rot=(0.35, 0.0, -0.18),
        cuts=2,
        outline_weight=0.0,
    )
    cheek_blush_l = _orient_disc((+0.275, -0.320, 0.720), (+0.52, -0.82, 0.05), (0.048, 0.032), thickness=0.012, mat=mats["Mat_Blush"], name="FogFrog_Blush_L")
    cheek_blush_r = mirror_x(cheek_blush_l, "FogFrog_Blush_R")

    # 3. Crouched muscular frog legs with splayed webbed feet + pale toe pads on z=0.002!
    def _build_frog_foot(prefix, x_sign, base_xy, toe_dirs, scale_f=1.0):
        bx, by = base_xy
        parts = []
        palm = make_ellipsoid(
            f"{prefix}_Palm",
            mats["Mat_Primary"],
            loc=(bx, by, 0.042 * scale_f),
            radii=(0.085 * scale_f, 0.092 * scale_f, 0.040 * scale_f),
            cuts=2,
            outline_weight=0.92,
        )
        parts.append(palm)
        for ti, (tx, ty) in enumerate(toe_dirs):
            p0 = Vector((bx, by, 0.038 * scale_f))
            p1 = Vector((bx + tx * x_sign, by + ty, 0.026 * scale_f))
            parts.append(
                make_tube(
                    f"{prefix}_Toe_{ti}",
                    mats["Mat_Primary"],
                    [p0, p1],
                    [0.028 * scale_f, 0.022 * scale_f],
                    segs=8,
                    outline_weight=0.85,
                )
            )
            parts.append(
                make_uv_sphere(
                    f"{prefix}_Pad_{ti}",
                    mats["Mat_Belly"],
                    loc=(p1.x, p1.y, 0.026 * scale_f),
                    r=0.030 * scale_f,
                    scale=(1.0, 1.0, 0.80),
                    segs=10,
                    rings=6,
                    outline_weight=0.82,
                )
            )
        return parts

    # Front legs
    leg_fl_arm = make_tube(
        "FogFrog_Arm_FL",
        mats["Mat_Primary"],
        [(+0.25, -0.12, 0.36), (+0.32, -0.22, 0.22), (+0.26, -0.27, 0.05)],
        [0.088, 0.068, 0.056],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.24, -0.12, 0.36), inner_r=0.03, outer_r=0.10),
    )
    foot_fl = _build_frog_foot("FogFrog_FootFL", +1.0, (+0.26, -0.29), [(-0.08, -0.12), (+0.02, -0.14), (+0.11, -0.10)], scale_f=0.92)
    leg_fl_objs = [leg_fl_arm, *foot_fl]
    leg_fr_objs = [mirror_x(o, o.name.replace("FL", "FR")) for o in leg_fl_objs]

    # Folded muscular hind thighs + shins + webbed hind feet
    thigh_bl = make_ellipsoid(
        "FogFrog_Thigh_BL",
        mats["Mat_Primary"],
        loc=(+0.34, +0.16, 0.25),
        radii=(0.135, 0.205, 0.145),
        rot=(0.35, -0.22, -0.32),
        cuts=3,
        outline_weight=root_fade_weight((+0.24, +0.14, 0.28), inner_r=0.04, outer_r=0.14),
    )
    shin_bl = make_tube(
        "FogFrog_Shin_BL",
        mats["Mat_Primary"],
        [(+0.39, +0.06, 0.22), (+0.41, +0.20, 0.10), (+0.37, +0.09, 0.045)],
        [0.075, 0.058, 0.048],
        segs=10,
        smooth_subdivs=1,
        outline_weight=0.92,
    )
    foot_bl = _build_frog_foot("FogFrog_FootBL", +1.0, (+0.38, +0.05), [(+0.02, -0.12), (+0.12, -0.10), (+0.15, -0.01)], scale_f=0.95)
    leg_bl_objs = [thigh_bl, shin_bl, *foot_bl]
    leg_br_objs = [mirror_x(o, o.name.replace("BL", "BR")) for o in leg_bl_objs]

    # 4. Signature sculpted swirling mist cloud puffs hugging cheeks & haunches!
    # (`Mat_Accent` puffy billowy clouds curling softly outward + `Mat_Glow` trailing wisps -> Cinder Toad ember clouds!)
    mist_head_l = [
        make_ellipsoid("FogFrog_MistCheek_L1", mats["Mat_Accent"], loc=(+0.39, -0.04, 0.67), radii=(0.110, 0.092, 0.075), cuts=2, outline_weight=0.84),
        make_ellipsoid("FogFrog_MistCheek_L2", mats["Mat_Accent"], loc=(+0.47, +0.04, 0.70), radii=(0.082, 0.074, 0.062), cuts=2, outline_weight=0.84),
        make_ellipsoid("FogFrog_MistCheek_L3", mats["Mat_Glow"], loc=(+0.44, +0.09, 0.76), radii=(0.056, 0.052, 0.046), cuts=2, outline_weight=0.68),
    ]
    mist_head_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in mist_head_l]

    mist_rear = [
        # Back-right & back-left billowing mist collar hugging lower haunches (above z=0.14 so feet ground cleanly!)
        make_ellipsoid("FogFrog_MistRear_1", mats["Mat_Accent"], loc=(+0.36, +0.34, 0.25), radii=(0.135, 0.120, 0.105), cuts=2, outline_weight=0.85),
        make_ellipsoid("FogFrog_MistRear_2", mats["Mat_Accent"], loc=(+0.20, +0.43, 0.28), radii=(0.125, 0.115, 0.095), cuts=2, outline_weight=0.85),
        make_ellipsoid("FogFrog_MistRear_3", mats["Mat_Accent"], loc=(-0.24, +0.40, 0.24), radii=(0.140, 0.115, 0.095), cuts=2, outline_weight=0.85),
        make_ellipsoid("FogFrog_MistRear_4", mats["Mat_Accent"], loc=(-0.40, +0.28, 0.26), radii=(0.110, 0.105, 0.088), cuts=2, outline_weight=0.85),
        make_ellipsoid("FogFrog_MistRear_5", mats["Mat_Glow"], loc=(+0.02, +0.44, 0.34), radii=(0.115, 0.095, 0.085), cuts=2, outline_weight=0.72),
        make_tube(
            "FogFrog_MistTailCurl",
            mats["Mat_Glow"],
            [(+0.26, +0.42, 0.36), (+0.38, +0.48, 0.48), (+0.30, +0.46, 0.58)],
            [0.032, 0.028, 0.014],
            segs=8,
            smooth_subdivs=1,
            outline_weight=0.65,
        ),
    ]

    # 5. Armature & Clean Skinning (`quadruped`)
    arm_obj = build_enemy_armature(
        "quadruped",
        name="FoggyFrog_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Pelvis": ((0.0, +0.18, 0.32), (0.0, +0.02, 0.36)),
            "Spine": ((0.0, +0.02, 0.36), (0.0, -0.06, 0.46)),
            "Chest": ((0.0, -0.06, 0.46), (0.0, -0.10, 0.60)),
            "Neck": ((0.0, -0.10, 0.60), (0.0, -0.11, 0.72)),
            "Head": ((0.0, -0.11, 0.72), (0.0, -0.34, 0.80)),
            "Leg_FL": ((+0.25, -0.12, 0.34), (+0.26, -0.28, 0.02)),
            "Leg_FR": ((-0.25, -0.12, 0.34), (-0.26, -0.28, 0.02)),
            "Leg_BL": ((+0.32, +0.16, 0.28), (+0.38, +0.05, 0.02)),
            "Leg_BR": ((-0.32, +0.16, 0.28), (-0.38, +0.05, 0.02)),
            "Tail_0": ((0.0, +0.34, 0.28), (+0.18, +0.45, 0.40)),
        },
        hover=False,
    )

    bind_rigid([torso, throat_sac, belly_under, *warts], arm_obj, "Spine")
    bind_rigid(
        [head, eye_dome_l, eye_dome_r, *eye_objs, nostril_l, nostril_r, grin, tongue_peek, cheek_blush_l, cheek_blush_r, *mist_head_l, *mist_head_r],
        arm_obj,
        "Head",
    )
    bind_rigid(leg_fl_objs, arm_obj, "Leg_FL")
    bind_rigid(leg_fr_objs, arm_obj, "Leg_FR")
    bind_rigid(leg_bl_objs, arm_obj, "Leg_BL")
    bind_rigid(leg_br_objs, arm_obj, "Leg_BR")
    bind_rigid(mist_rear, arm_obj, "Pelvis")

    bake_enemy_animations(arm_obj, body_plan="quadruped", hover=False, anim_cfg={"amp": 0.85})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 2. CLOVER FROG (`clover-frog.glb`) — Matches `clover-frog.webp`, Shared by `Bramble Frog`
# ============================================================================

def build_clover_frog(out_path):
    """
    Cheerful seated meadow-green frog matching `clover-frog.webp`:
      - Lush meadow-green skin (`#3F8E3D`) dotted with lime-yellow spots (`#A3E635`)
      - Big plush warm-cream vocal throat & chest (`#FEF3C7`)
      - Expressive golden-amber eyes on raised eye domes + happy frog grin
      - Iconic sprouting 3-leaf clover crown on top of head (`Mat_Detail` stem/leaves + `Mat_Accent` buds/berries!)
      - Recolors cleanly into `Bramble Frog` (mossy olive, thorny vine crown, ruby-red bramble berries!).
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#3F8E3D",       # Lush meadow green (-> Bramble #4D7C0F)
        "Mat_PrimaryDark": "#2E6F31",   # Deep frog green accents (-> Bramble #365314)
        "Mat_Secondary": "#A3E635",     # Bright lime back/thigh spots (-> Bramble #BEF264)
        "Mat_Belly": "#FEF3C7",         # Warm cream vocal sac & belly (-> Bramble #ECFCCB)
        "Mat_Detail": "#65A30D",        # 3-leaf clover stem & leaves (-> Bramble #365314 thorny vine)
        "Mat_Accent": "#22C55E",        # Clover hub buds / berries (-> Bramble #E11D48 ruby berries!)
        "Mat_Blush": "#FB7185",         # Cheek blush
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#F59E0B",       # Golden-amber eyes
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Plump upright-seated meadow frog body (matching clover-frog.webp posture!)
    body_c = Vector((0.0, +0.06, 0.39))
    body_r = (0.33, 0.32, 0.31)
    torso = make_ellipsoid(
        "CloverFrog_Torso",
        mats["Mat_Primary"],
        loc=body_c,
        radii=body_r,
        rot=(0.24, 0.0, 0.0),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.06 - 0.14 * max(0.0, d.z)),
            p.y,
            p.z * (0.88 if d.z < -0.3 else 1.04),
        )),
    )

    # Big warm-cream chest & inflatable vocal throat pouch!
    throat_pouch = make_ellipsoid(
        "CloverFrog_ThroatPouch",
        mats["Mat_Belly"],
        loc=(0.0, -0.19, 0.42),
        radii=(0.245, 0.175, 0.240),
        rot=(-0.12, 0.0, 0.0),
        cuts=3,
        outline_weight=0.88,
    )

    # Bright lime meadow spots scattered cleanly across back & shoulders (`outline_weight=0.0`)
    spots = []
    spot_dirs = [
        (0.0, 0.72, 0.65, 0.062),
        (0.50, 0.56, 0.52, 0.054),
        (-0.50, 0.56, 0.52, 0.054),
        (0.75, 0.16, 0.45, 0.048),
        (-0.75, 0.16, 0.45, 0.048),
        (0.28, 0.85, 0.16, 0.048),
        (-0.28, 0.85, 0.16, 0.048),
        (0.0, 0.90, -0.10, 0.042),
    ]
    for idx, (dx, dy, dz, sr) in enumerate(spot_dirs):
        spots.append(
            _surface_spot(
                f"CloverFrog_Spot_{idx}",
                mats["Mat_Secondary"],
                body_c,
                body_r,
                (dx, dy, dz),
                spot_r=sr,
                depth=0.012,
                proud=0.004,
            )
        )

    # 2. Cute broad meadow-frog head + raised eye bumps
    head_c = Vector((0.0, -0.09, 0.74))
    head = make_ellipsoid(
        "CloverFrog_Head",
        mats["Mat_Primary"],
        loc=head_c,
        radii=(0.315, 0.285, 0.215),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.04 if d.z < 0.0 else 0.95),
            p.y * (1.14 if d.y < 0.0 else 0.94),
            p.z,
        )),
    )
    eye_dome_l = make_ellipsoid(
        "CloverFrog_EyeDome_L",
        mats["Mat_Primary"],
        loc=(+0.170, -0.170, 0.925),
        radii=(0.118, 0.115, 0.122),
        cuts=3,
        outline_weight=root_fade_weight((+0.155, -0.160, 0.840), inner_r=0.025, outer_r=0.085),
    )
    eye_dome_r = mirror_x(eye_dome_l, "CloverFrog_EyeDome_R")

    eye_objs = make_eye_set(
        "CloverFrog_Eye",
        mats,
        left_loc=(+0.175, -0.278, 0.935),
        right_loc=(-0.175, -0.278, 0.935),
        radius=0.082,
        style="standard",
        brow=True,
        brow_angle_deg=6.0,
        highlight=True,
        sclera_outline=0.40,
    )

    # Cheerful wide meadow-frog smile, nostrils, cheeks
    nostril_l = make_uv_sphere(
        "CloverFrog_Nostril_L", mats["Mat_Ink"], loc=(+0.048, -0.402, 0.785), r=0.014, scale=(1.0, 0.55, 1.0), segs=10, rings=6, outline_weight=0.0
    )
    nostril_r = mirror_x(nostril_l, "CloverFrog_Nostril_R")
    smile = _make_smile_arc("CloverFrog_Smile", mats["Mat_Ink"], (-0.415, 0.696), width=0.40, arch_z=-0.050, depth_y=0.098, radius=0.015)
    blush_l = _orient_disc((+0.252, -0.292, 0.735), (+0.52, -0.82, 0.04), (0.045, 0.030), thickness=0.011, mat=mats["Mat_Blush"], name="CloverFrog_Blush_L")
    blush_r = mirror_x(blush_l, "CloverFrog_Blush_R")

    # 3. ICONIC 3-LEAF CLOVER SPROUT CROWN perched right on top of head (`z = 0.93 .. 1.24`, matching `clover-frog.webp`!)
    # (`Mat_Detail` stem & 3 crisply separated heart-leaves fanned open + `Mat_Accent` 3 central buds/berries!)
    clover_parts = []
    clover_stem = make_tube(
        "CloverFrog_Stem",
        mats["Mat_Detail"],
        [(0.0, -0.06, 0.92), (+0.012, -0.05, 1.04), (0.0, -0.04, 1.125)],
        [0.022, 0.018, 0.016],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, -0.06, 0.92), inner_r=0.01, outer_r=0.04),
    )
    clover_parts.append(clover_stem)

    # 3 crisply separated plump heart-shaped shamrock leaflets angled gently forward so FRONT 0° & PROFILE +90° both read unmistakably!
    leaf_hub = Vector((0.0, -0.04, 1.125))
    leaf_configs = [
        # (pitch_deg, roll_deg, yaw_deg, offset)
        (-34.0, 0.0, 0.0, Vector((0.0, +0.025, +0.105))),         # Top-back center shamrock leaf!
        (+34.0, -68.0, +16.0, Vector((+0.112, -0.018, +0.030))),  # Viewer's right shamrock leaf!
        (+34.0, +68.0, -16.0, Vector((-0.112, -0.018, +0.030))),  # Viewer's left shamrock leaf!
    ]
    heart_2d = [
        (0.0, -0.080),
        (+0.052, -0.028),
        (+0.072, +0.028),
        (+0.048, +0.072),
        (+0.016, +0.064),
        (0.0, +0.034),
        (-0.016, +0.064),
        (-0.048, +0.072),
        (-0.072, +0.028),
        (-0.052, -0.028),
    ]
    for li, (pitch_d, roll_d, yaw_d, off) in enumerate(leaf_configs):
        clover_parts.append(
            make_extruded_poly(
                f"CloverFrog_Leaf_{li}",
                mats["Mat_Detail"],
                heart_2d,
                depth=0.032,
                plane="XZ",
                loc=leaf_hub + off,
                rot=(math.radians(pitch_d), math.radians(roll_d), math.radians(yaw_d)),
                bevel=0.008,
                outline_weight=0.92,
            )
        )

    # 3 charming crown buds / berries nestled neatly at clover hub (`Mat_Accent` -> ruby berries on Bramble Frog!)
    berry_locs = [
        (0.0, -0.072, 1.125, 0.036),
        (+0.046, -0.068, 1.090, 0.028),
        (-0.046, -0.068, 1.090, 0.028),
    ]
    for bi, (bx, by, bz, br) in enumerate(berry_locs):
        clover_parts.append(
            make_uv_sphere(
                f"CloverFrog_Berry_{bi}",
                mats["Mat_Accent"],
                loc=(bx, by, bz),
                r=br,
                segs=10,
                rings=6,
                outline_weight=0.80,
            )
        )
    # Tiny decorative bract sprigs at stem base (`Mat_Detail`)
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        clover_parts.append(
            make_horn_or_fang(
                f"CloverFrog_Sprig_{tag}",
                mats["Mat_Detail"],
                (side * 0.028, -0.06, 0.965),
                (side * 0.095, -0.02, 0.040),
                base_r=0.018,
                tip_r=0.004,
                curve_mid=(0.0, -0.01, 0.016),
                segs=7,
                steps=4,
                outline_weight=0.82,
            )
        )

    # 4. Seated athletic meadow-frog front & hind legs (all feet planted cleanly on z=0.002!)
    def _frog_web_foot(prefix, x_sign, base_xy, toes):
        bx, by = base_xy
        out = [
            make_ellipsoid(
                f"{prefix}_Palm", mats["Mat_Primary"], loc=(bx, by, 0.036), radii=(0.072, 0.078, 0.034), cuts=2, outline_weight=0.90
            )
        ]
        for ti, (tx, ty) in enumerate(toes):
            p0 = Vector((bx, by, 0.034))
            p1 = Vector((bx + tx * x_sign, by + ty, 0.024))
            out.append(make_tube(f"{prefix}_Toe_{ti}", mats["Mat_Primary"], [p0, p1], [0.025, 0.019], segs=8, outline_weight=0.85))
            out.append(make_uv_sphere(f"{prefix}_Pad_{ti}", mats["Mat_Secondary"], loc=(p1.x, p1.y, 0.024), r=0.024, scale=(1.0, 1.0, 0.78), segs=8, rings=6, outline_weight=0.75))
        return out

    # Front legs planted forward supporting chest
    arm_fl = make_tube(
        "CloverFrog_Arm_FL",
        mats["Mat_Primary"],
        [(+0.21, -0.10, 0.44), (+0.24, -0.22, 0.24), (+0.17, -0.26, 0.045)],
        [0.076, 0.058, 0.048],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.21, -0.10, 0.44), inner_r=0.03, outer_r=0.09),
    )
    leg_fl_objs = [arm_fl, *_frog_web_foot("CloverFrog_FootFL", +1.0, (+0.17, -0.28), [(-0.07, -0.10), (+0.01, -0.12), (+0.09, -0.09)])]
    leg_fr_objs = [mirror_x(o, o.name.replace("FL", "FR")) for o in leg_fl_objs]

    # Folded muscular hind legs with lime spots
    thigh_bl = make_ellipsoid(
        "CloverFrog_Thigh_BL",
        mats["Mat_Primary"],
        loc=(+0.32, +0.14, 0.27),
        radii=(0.130, 0.210, 0.155),
        rot=(0.45, -0.18, -0.26),
        cuts=3,
        outline_weight=root_fade_weight((+0.22, +0.14, 0.29), inner_r=0.04, outer_r=0.12),
    )
    thigh_spot_bl = make_uv_sphere(
        "CloverFrog_ThighSpot_BL", mats["Mat_Secondary"], loc=(+0.445, +0.12, 0.31), r=0.046, scale=(0.45, 1.0, 0.90), segs=10, rings=6, outline_weight=0.0
    )
    shin_bl = make_tube(
        "CloverFrog_Shin_BL",
        mats["Mat_Primary"],
        [(+0.36, +0.02, 0.24), (+0.38, +0.18, 0.10), (+0.34, +0.05, 0.04)],
        [0.068, 0.052, 0.044],
        segs=10,
        smooth_subdivs=1,
        outline_weight=0.90,
    )
    leg_bl_objs = [thigh_bl, thigh_spot_bl, shin_bl, *_frog_web_foot("CloverFrog_FootBL", +1.0, (+0.35, +0.01), [(+0.02, -0.11), (+0.11, -0.09), (+0.13, +0.01)])]
    leg_br_objs = [mirror_x(o, o.name.replace("BL", "BR")) for o in leg_bl_objs]

    # 5. Armature & Skinning (`quadruped`)
    arm_obj = build_enemy_armature(
        "quadruped",
        name="CloverFrog_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Pelvis": ((0.0, +0.16, 0.34), (0.0, +0.02, 0.40)),
            "Spine": ((0.0, +0.02, 0.40), (0.0, -0.05, 0.52)),
            "Chest": ((0.0, -0.05, 0.52), (0.0, -0.09, 0.64)),
            "Neck": ((0.0, -0.09, 0.64), (0.0, -0.09, 0.74)),
            "Head": ((0.0, -0.09, 0.74), (0.0, -0.32, 0.82)),
            "Leg_FL": ((+0.21, -0.10, 0.42), (+0.17, -0.28, 0.02)),
            "Leg_FR": ((-0.21, -0.10, 0.42), (-0.17, -0.28, 0.02)),
            "Leg_BL": ((+0.30, +0.14, 0.28), (+0.35, +0.01, 0.02)),
            "Leg_BR": ((-0.30, +0.14, 0.28), (-0.35, +0.01, 0.02)),
        },
        hover=False,
    )

    bind_rigid([torso, throat_pouch, *spots], arm_obj, "Spine")
    bind_rigid([head, eye_dome_l, eye_dome_r, *eye_objs, nostril_l, nostril_r, smile, blush_l, blush_r, *clover_parts], arm_obj, "Head")
    bind_rigid(leg_fl_objs, arm_obj, "Leg_FL")
    bind_rigid(leg_fr_objs, arm_obj, "Leg_FR")
    bind_rigid(leg_bl_objs, arm_obj, "Leg_BL")
    bind_rigid(leg_br_objs, arm_obj, "Leg_BR")

    bake_enemy_animations(arm_obj, body_plan="quadruped", hover=False, anim_cfg={"amp": 0.90})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 3. SUNNY GECKO (`sunny-gecko.glb`) — Matches `sunny-gecko.webp`!
# ============================================================================

def build_sunny_gecko(out_path):
    """
    Lively sunny golden-yellow meadow gecko matching `sunny-gecko.webp`:
      - Vibrant golden-yellow skin (`#EAB308`) with warm sunset-orange dorsal spots (`#EA580C` / `#FB923C`)
      - Pale lemon-cream belly & chin (`#FEF9C3`)
      - Broad cheerful gecko head with HUGE expressive amber eyes & happy grin
      - Nimble splayed sticky toe-pad feet planted cleanly on `z = 0.002`
      - Sleek upward-curling spiral-tip cheerful gecko tail!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#EAB308",       # Bright sunlit golden yellow
        "Mat_PrimaryDark": "#CA8A04",   # Deeper gold shadow accent
        "Mat_Secondary": "#EA580C",     # Sunset-orange dorsal spots & tail bands
        "Mat_Accent": "#FACC15",        # Bright sticky toe pads & brow highlight
        "Mat_Belly": "#FEF9C3",         # Pale lemon belly & chin
        "Mat_Detail": "#FB923C",        # Secondary tangerine dorsal flecks
        "Mat_Blush": "#FB7185",         # Cute rosy cheeks & cheerful smile tongue
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#D97706",       # Big expressive warm amber eyes
        "Mat_EyePupil": "#1A120E",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Plump, lively crouched gecko torso (matching `sunny-gecko.webp` charming storybook silhouette!)
    body_c = Vector((0.0, +0.06, 0.44))
    body_r = (0.245, 0.305, 0.235)
    torso = make_ellipsoid(
        "Gecko_Torso",
        mats["Mat_Primary"],
        loc=body_c,
        radii=body_r,
        rot=(0.42, 0.0, 0.0),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (0.94 if d.z > 0.2 else 1.05),
            p.y,
            p.z,
        )),
    )
    belly = make_ellipsoid(
        "Gecko_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.10, 0.41),
        radii=(0.175, 0.170, 0.195),
        rot=(0.28, 0.0, 0.0),
        cuts=2,
        outline_weight=0.0,
    )

    # VIBRANT SUNSET-ORANGE DORSAL & FLANK SPOTS proud on outer torso surface (`outline_weight=0.0`)!
    back_spots = []
    spot_specs = [
        (0.0, 0.55, 0.82, 0.068, "Mat_Secondary"),
        (0.55, 0.50, 0.65, 0.054, "Mat_Detail"),
        (-0.55, 0.50, 0.65, 0.054, "Mat_Detail"),
        (0.0, 0.88, 0.35, 0.066, "Mat_Secondary"),
        (0.75, 0.30, 0.25, 0.052, "Mat_Secondary"),
        (-0.75, 0.30, 0.25, 0.052, "Mat_Secondary"),
        (0.42, 0.82, -0.18, 0.048, "Mat_Detail"),
        (-0.42, 0.82, -0.18, 0.048, "Mat_Detail"),
    ]
    for idx, (dx, dy, dz, sr, role) in enumerate(spot_specs):
        back_spots.append(
            _surface_spot(
                f"Gecko_BackSpot_{idx}",
                mats[role],
                body_c,
                (0.252, 0.312, 0.242),
                (dx, dy, dz),
                spot_r=sr,
                depth=0.015,
                proud=0.008,
            )
        )

    # 2. BIG ADORABLE WIDE-EYED GECKO HEAD (`z ~ 0.68 .. 1.14`, big cheerful storybook proportion!)
    head_c = Vector((0.0, -0.19, 0.88))
    head_r = (0.305, 0.305, 0.235)
    head = make_ellipsoid(
        "Gecko_Head",
        mats["Mat_Primary"],
        loc=head_c,
        radii=head_r,
        rot=(-0.08, 0.0, 0.0),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.08 if d.y > -0.15 else (0.78 if d.y < -0.58 else 0.98)),
            p.y * (1.12 if d.y < 0.0 else 0.94),
            p.z * (0.86 if d.z < -0.25 else 1.04),
        )),
    )
    chin = make_ellipsoid(
        "Gecko_Chin",
        mats["Mat_Belly"],
        loc=(0.0, -0.27, 0.74),
        radii=(0.205, 0.205, 0.095),
        cuts=2,
        outline_weight=0.0,
    )
    # Bright sunset-orange crown spots clearly visible from top, 3/4, profile & back!
    head_spots = [
        _surface_spot("Gecko_HeadSpot_C", mats["Mat_Secondary"], head_c, head_r, (0.0, 0.30, 0.95), spot_r=0.068, depth=0.014, proud=0.007),
        _surface_spot("Gecko_HeadSpot_L", mats["Mat_Detail"], head_c, head_r, (0.54, 0.52, 0.68), spot_r=0.052, depth=0.013, proud=0.006),
        _surface_spot("Gecko_HeadSpot_R", mats["Mat_Detail"], head_c, head_r, (-0.54, 0.52, 0.68), spot_r=0.052, depth=0.013, proud=0.006),
    ]

    # Raised adorable gecko eye-bumps + HUGE expressive warm-amber gecko eyes!
    lid_l = make_ellipsoid(
        "Gecko_EyeLid_L",
        mats["Mat_Primary"],
        loc=(+0.180, -0.305, 0.990),
        radii=(0.118, 0.112, 0.116),
        cuts=2,
        outline_weight=root_fade_weight((+0.155, -0.285, 0.915), inner_r=0.025, outer_r=0.085),
    )
    lid_r = mirror_x(lid_l, "Gecko_EyeLid_R")

    eye_objs = make_eye_set(
        "Gecko_Eye",
        mats,
        left_loc=(+0.192, -0.402, 0.978),
        right_loc=(-0.192, -0.402, 0.978),
        radius=0.102,
        style="standard",
        brow=False,
        highlight=True,
        sclera_outline=0.40,
    )

    nostril_l = make_uv_sphere(
        "Gecko_Nostril_L", mats["Mat_Ink"], loc=(+0.060, -0.525, 0.885), r=0.014, scale=(1.0, 0.6, 1.0), segs=8, rings=6, outline_weight=0.0
    )
    nostril_r = mirror_x(nostril_l, "Gecko_Nostril_R")
    smile = _make_smile_arc("Gecko_Smile", mats["Mat_Ink"], (-0.528, 0.822), width=0.38, arch_z=-0.052, depth_y=0.120, radius=0.015)
    tongue = make_ellipsoid(
        "Gecko_SmileTongue", mats["Mat_Blush"], loc=(+0.035, -0.525, 0.782), radii=(0.048, 0.026, 0.030), rot=(0.3, 0.0, 0.0), cuts=2, outline_weight=0.0
    )
    blush_l = _orient_disc((+0.240, -0.395, 0.835), (+0.58, -0.80, 0.0), (0.050, 0.034), thickness=0.011, mat=mats["Mat_Blush"], name="Gecko_Blush_L")
    blush_r = mirror_x(blush_l, "Gecko_Blush_R")

    # 3. Four agile bent-elbow gecko legs with iconic FANNED STICKY TOE-PAD FEET planted flat on z=0.002!
    def _gecko_sticky_foot(prefix, x_sign, ankle_xy):
        ax, ay = ankle_xy
        parts = [
            make_ellipsoid(f"{prefix}_Palm", mats["Mat_Primary"], loc=(ax, ay, 0.032), radii=(0.060, 0.066, 0.030), cuts=2, outline_weight=0.88)
        ]
        toe_offsets = [(-0.080, -0.078), (-0.015, -0.112), (+0.058, -0.098), (+0.105, -0.035)]
        for ti, (tx, ty) in enumerate(toe_offsets):
            p0 = Vector((ax, ay, 0.030))
            p1 = Vector((ax + tx * x_sign, ay + ty, 0.020))
            parts.append(make_tube(f"{prefix}_Toe_{ti}", mats["Mat_Primary"], [p0, p1], [0.022, 0.016], segs=7, outline_weight=0.82))
            parts.append(
                make_uv_sphere(
                    f"{prefix}_StickyPad_{ti}",
                    mats["Mat_Accent"],
                    loc=(p1.x, p1.y, 0.020),
                    r=0.028,
                    scale=(1.1, 1.1, 0.65),
                    segs=8,
                    rings=6,
                    outline_weight=0.78,
                )
            )
        return parts

    # Front legs with cute bent gecko elbows planted solidly forward!
    arm_fl = make_tube(
        "Gecko_Arm_FL",
        mats["Mat_Primary"],
        [(+0.19, -0.10, 0.46), (+0.31, -0.17, 0.28), (+0.26, -0.28, 0.042)],
        [0.068, 0.054, 0.044],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.19, -0.10, 0.46), inner_r=0.025, outer_r=0.08),
    )
    leg_fl_objs = [arm_fl, *_gecko_sticky_foot("Gecko_FootFL", +1.0, (+0.26, -0.30))]
    leg_fr_objs = [mirror_x(o, o.name.replace("FL", "FR")) for o in leg_fl_objs]

    # Hind legs crouching energetically at rear hips with orange thigh spot!
    leg_bl_tube = make_tube(
        "Gecko_Leg_BL",
        mats["Mat_Primary"],
        [(+0.20, +0.20, 0.30), (+0.34, +0.16, 0.24), (+0.31, +0.10, 0.042)],
        [0.080, 0.062, 0.046],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.20, +0.20, 0.30), inner_r=0.025, outer_r=0.08),
    )
    thigh_spot_bl = make_uv_sphere("Gecko_ThighSpot_BL", mats["Mat_Secondary"], loc=(+0.365, +0.16, 0.26), r=0.038, scale=(0.45, 1.0, 0.90), segs=8, rings=6, outline_weight=0.0)
    leg_bl_objs = [leg_bl_tube, thigh_spot_bl, *_gecko_sticky_foot("Gecko_FootBL", +1.0, (+0.31, +0.07))]
    leg_br_objs = [mirror_x(o, o.name.replace("BL", "BR")) for o in leg_bl_objs]

    # 4. Plump upward-curling cheerful gecko tail banded with bold sunset-orange rings!
    tail_pts = [
        (0.0, +0.28, 0.30),
        (+0.03, +0.46, 0.27),
        (+0.08, +0.62, 0.39),
        (+0.10, +0.66, 0.60),
        (+0.08, +0.58, 0.80),
        (+0.05, +0.44, 0.86),
        (+0.04, +0.36, 0.77),
        (+0.06, +0.42, 0.69),
    ]
    tail_rads = [0.125, 0.104, 0.086, 0.070, 0.056, 0.044, 0.032, 0.020]
    tail = make_tube(
        "Gecko_Tail",
        mats["Mat_Primary"],
        tail_pts,
        tail_rads,
        segs=12,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.28, 0.30), inner_r=0.04, outer_r=0.14),
    )
    # Crisp sunset-orange dorsal/side rings clearly proud along the curled tail (`outline_weight=0.0`)!
    tail_rings = []
    for ti in range(1, 6):
        pt = Vector(tail_pts[ti])
        tr = tail_rads[ti]
        t_mat = mats["Mat_Secondary"] if ti % 2 == 1 else mats["Mat_Detail"]
        # Wrap a sleek snug band ring around the tail at pt!
        tangent = (Vector(tail_pts[ti + 1]) - Vector(tail_pts[ti - 1])).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(tangent)
        tail_rings.append(
            make_cylinder(
                f"Gecko_TailBand_{ti}",
                t_mat,
                loc=pt,
                r_bot=tr * 1.06,
                r_top=tr * 1.06,
                depth=0.042,
                rot=q.to_euler("XYZ"),
                segs=12,
                cap=False,
                outline_weight=0.0,
            )
        )

    # 5. Armature & Skinning (`quadruped`)
    arm_obj = build_enemy_armature(
        "quadruped",
        name="SunnyGecko_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Pelvis": ((0.0, +0.22, 0.32), (0.0, +0.06, 0.42)),
            "Spine": ((0.0, +0.06, 0.42), (0.0, -0.06, 0.56)),
            "Chest": ((0.0, -0.06, 0.56), (0.0, -0.14, 0.68)),
            "Neck": ((0.0, -0.14, 0.68), (0.0, -0.18, 0.80)),
            "Head": ((0.0, -0.18, 0.80), (0.0, -0.48, 0.88)),
            "Leg_FL": ((+0.19, -0.10, 0.46), (+0.26, -0.30, 0.02)),
            "Leg_FR": ((-0.19, -0.10, 0.46), (-0.26, -0.30, 0.02)),
            "Leg_BL": ((+0.20, +0.20, 0.30), (+0.31, +0.07, 0.02)),
            "Leg_BR": ((-0.20, +0.20, 0.30), (-0.31, +0.07, 0.02)),
            "Tail_0": ((0.0, +0.28, 0.30), (+0.08, +0.60, 0.40)),
            "Tail_1": ((+0.08, +0.60, 0.40), (+0.08, +0.62, 0.74)),
            "Tail_2": ((+0.08, +0.62, 0.74), (+0.05, +0.38, 0.76)),
        },
        hover=False,
    )

    bind_rigid([torso, belly, *back_spots], arm_obj, "Spine")
    bind_rigid([head, chin, *head_spots, lid_l, lid_r, *eye_objs, nostril_l, nostril_r, smile, tongue, blush_l, blush_r], arm_obj, "Head")
    bind_rigid(leg_fl_objs, arm_obj, "Leg_FL")
    bind_rigid(leg_fr_objs, arm_obj, "Leg_FR")
    bind_rigid(leg_bl_objs, arm_obj, "Leg_BL")
    bind_rigid(leg_br_objs, arm_obj, "Leg_BR")
    bind_chain(tail, arm_obj, ["Pelvis", "Tail_0", "Tail_1", "Tail_2"], softness=0.20)
    for idx, tr_obj in enumerate(tail_rings):
        bind_rigid(tr_obj, arm_obj, "Tail_0" if idx < 2 else ("Tail_1" if idx < 4 else "Tail_2"))

    bake_enemy_animations(arm_obj, body_plan="quadruped", hover=False, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 4. SHIFTING CHAMELEON (`shifting-chameleon.glb`)
# ============================================================================

def build_shifting_chameleon(out_path):
    """
    Vibrant rainbow chameleon (`ChameleonRig`):
      - Arched laterally compressed teal body (`#14B8A6`) with magenta/gold/violet shifting vertical flank bands
      - Tall angled triangular casque head-crest (`#14B8A6` + `#FACC15` center) + magenta swept cheek fins
      - HUGE protruding scaly magenta turret eye-cones framing golden swiveling eyes
      - Serrated golden dorsal ridge crest + split-mitten golden zygodactyl feet
      - Tightly wound violet spiral-curled tail!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#14B8A6",       # Vibrant tropical teal body & casque
        "Mat_PrimaryDark": "#0F766E",   # Deep teal throat / jaw shadow
        "Mat_Secondary": "#EC4899",     # Magenta turret eye-cones, cheek fins & stripe 1
        "Mat_Accent": "#FACC15",        # Gold casque center, dorsal crest, stripe 2 & mitten feet
        "Mat_Detail": "#8B5CF6",        # Electric violet spiral tail & stripe 3
        "Mat_Blush": "#F43F5E",         # Curled pink sticky tongue tip
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#FACC15",       # Swiveling golden eyes
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Arched laterally compressed chameleon torso
    body_c = Vector((0.0, +0.06, 0.48))
    body_r = (0.245, 0.365, 0.255)
    torso = make_ellipsoid(
        "Cham_Torso",
        mats["Mat_Primary"],
        loc=body_c,
        radii=body_r,
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (0.92 if d.z > 0.2 else 1.06),
            p.y,
            p.z + 0.055 * (1.0 - min(1.0, d.y * d.y * 1.4)),
        )),
    )

    # 3 crisp color-shifting vertical rainbow stripes wrapping over the arched back (`outline_weight=0.0`)
    stripe_specs = [
        ("Magenta", mats["Mat_Secondary"], -0.14, 0.228),
        ("Gold", mats["Mat_Accent"], +0.04, 0.248),
        ("Violet", mats["Mat_Detail"], +0.22, 0.224),
    ]
    stripes = []
    for s_tag, s_mat, sy, s_rx in stripe_specs:
        # Arching band from left belly -> over spine -> right belly
        band_pts = []
        for k in range(13):
            ang = math.radians(-145.0 + 290.0 * (k / 12.0))  # 0 = top (+Z)
            x = math.sin(ang) * (s_rx * 1.01)
            z = 0.50 + math.cos(ang) * (0.252 * (1.0 - 0.15 * abs(sy)))
            band_pts.append((x, sy, z))
        stripes.append(
            make_tube(
                f"Cham_Stripe_{s_tag}",
                s_mat,
                band_pts,
                0.042,
                segs=8,
                scale_xy=(0.45, 1.15),
                smooth_subdivs=1,
                outline_weight=0.0,
            )
        )

    # Serrated golden dorsal spine ridge running down the arched back (`Mat_Accent`)
    dorsal_spines = []
    for si in range(6):
        u = si / 5.0
        sy = -0.20 + u * 0.48
        sz = 0.72 + 0.06 * math.sin(u * math.pi) - 0.05 * u
        dorsal_spines.append(
            make_horn_or_fang(
                f"Cham_Dorsal_{si}",
                mats["Mat_Accent"],
                (0.0, sy, sz - 0.02),
                (0.0, +0.03, +0.105 - 0.02 * abs(u - 0.45)),
                base_r=0.038,
                tip_r=0.005,
                curve_mid=(0.0, +0.015, 0.02),
                segs=7,
                steps=4,
                outline_weight=0.88,
            )
        )

    # 2. Iconic Chameleon head: tall triangular casque crest + magenta cheek fins + protruding turret eyes!
    head_c = Vector((0.0, -0.32, 0.76))
    head = make_ellipsoid(
        "Cham_Head",
        mats["Mat_Primary"],
        loc=head_c,
        radii=(0.245, 0.255, 0.205),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (0.85 if d.y < -0.35 else 1.04),
            p.y * (1.14 if d.y < 0.0 else 0.94),
            p.z,
        )),
    )

    # Tall angled triangular casque head-crest rising proudly to `z ~ 1.32`!
    casque_pts = [
        (-0.14, 0.0),
        (0.0, +0.44),
        (+0.14, 0.0),
        (0.0, -0.06),
    ]
    casque_outer = make_extruded_poly(
        "Cham_Casque",
        mats["Mat_Primary"],
        casque_pts,
        depth=0.22,
        plane="XZ",
        loc=(0.0, -0.24, 0.90),
        rot=(math.radians(-22.0), 0.0, 0.0),
        bevel=0.024,
        deform_fn=lambda x, y, z: (x * max(0.32, 1.0 - max(0.0, z) * 1.45), y * max(0.35, 1.0 - max(0.0, z) * 1.3), z),
        outline_weight=root_fade_weight((0.0, -0.24, 0.90), inner_r=0.03, outer_r=0.10),
    )
    # Crisp gold center inset triangle on front & sides of casque (`outline_weight=0.0`)
    casque_gold = make_extruded_poly(
        "Cham_CasqueGold",
        mats["Mat_Accent"],
        [(-0.075, 0.04), (0.0, +0.32), (+0.075, 0.04)],
        depth=0.024,
        plane="XZ",
        loc=(0.0, -0.34, 0.92),
        rot=(math.radians(-22.0), 0.0, 0.0),
        bevel=0.004,
        outline_weight=0.0,
    )

    # Swept magenta cheek crest fins (matching `leftEar`/`rightEar` in ChameleonRig!)
    cheek_fin_l = make_extruded_poly(
        "Cham_CheekFin_L",
        mats["Mat_Secondary"],
        [(0.0, 0.04), (+0.18, +0.16), (+0.09, -0.08)],
        depth=0.042,
        plane="XZ",
        loc=(+0.20, -0.26, 0.84),
        rot=(0.0, 0.0, math.radians(-22.0)),
        bevel=0.008,
        outline_weight=root_fade_weight((+0.20, -0.26, 0.84), inner_r=0.02, outer_r=0.07),
    )
    cheek_fin_r = mirror_x(cheek_fin_l, "Cham_CheekFin_R")

    # HUGE protruding scaly magenta turret eye-cones!
    turret_l = make_cylinder(
        "Cham_Turret_L",
        mats["Mat_Secondary"],
        loc=(+0.232, -0.432, 0.805),
        r_bot=0.125,
        r_top=0.095,
        depth=0.130,
        rot=(math.radians(90.0), 0.0, math.radians(+20.0)),
        segs=14,
        bevel=0.015,
        outline_weight=root_fade_weight((+0.185, -0.375, 0.805), inner_r=0.02, outer_r=0.07),
    )
    turret_r = mirror_x(turret_l, "Cham_Turret_R")

    # Swiveling golden eyes perched right at the front tips of the magenta turrets!
    eye_objs = make_eye_set(
        "Cham_Eye",
        mats,
        left_loc=(+0.258, -0.494, 0.805),
        right_loc=(-0.258, -0.494, 0.805),
        radius=0.082,
        style="standard",
        brow=False,
        highlight=True,
        sclera_outline=0.38,
    )

    # Chameleon mouth seam + playful curled pink tongue tip peeking out!
    mouth = _make_smile_arc("Cham_Mouth", mats["Mat_Ink"], (-0.585, 0.685), width=0.28, arch_z=+0.018, depth_y=0.085, radius=0.012)
    tongue_tip = make_tube(
        "Cham_Tongue",
        mats["Mat_Blush"],
        [(0.0, -0.585, 0.675), (+0.03, -0.635, 0.635), (+0.075, -0.640, 0.655)],
        [0.020, 0.020, 0.032],
        segs=8,
        smooth_subdivs=1,
        outline_weight=0.72,
    )

    # 3. Four legs ending in iconic golden split-mitten zygodactyl feet planted flat on z=0.002!
    def _build_cham_leg(prefix, hip, knee, foot_xy, x_sign):
        fx, fy = foot_xy
        leg = make_tube(
            f"{prefix}_Limb",
            mats["Mat_Primary"],
            [hip, knee, (fx, fy, 0.055)],
            [0.068, 0.052, 0.044],
            segs=10,
            smooth_subdivs=1,
            outline_weight=root_fade_weight(hip, inner_r=0.025, outer_r=0.085),
        )
        # Split-mitten golden zygodactyl claws gripping ground cleanly at z=0.002
        mitten_out = make_ellipsoid(
            f"{prefix}_MittenOut",
            mats["Mat_Accent"],
            loc=(fx + x_sign * 0.042, fy - 0.032, 0.036),
            radii=(0.044, 0.068, 0.034),
            rot=(0.0, 0.0, x_sign * -0.35),
            cuts=2,
            outline_weight=0.88,
        )
        mitten_in = make_ellipsoid(
            f"{prefix}_MittenIn",
            mats["Mat_Accent"],
            loc=(fx - x_sign * 0.040, fy - 0.032, 0.036),
            radii=(0.040, 0.062, 0.034),
            rot=(0.0, 0.0, x_sign * +0.35),
            cuts=2,
            outline_weight=0.88,
        )
        return [leg, mitten_out, mitten_in]

    leg_fl_objs = _build_cham_leg("Cham_FL", (+0.20, -0.16, 0.42), (+0.29, -0.22, 0.24), (+0.24, -0.24), +1.0)
    leg_fr_objs = [mirror_x(o, o.name.replace("_FL", "_FR")) for o in leg_fl_objs]
    leg_bl_objs = _build_cham_leg("Cham_BL", (+0.20, +0.22, 0.40), (+0.29, +0.26, 0.22), (+0.25, +0.24), +1.0)
    leg_br_objs = [mirror_x(o, o.name.replace("_BL", "_BR")) for o in leg_bl_objs]

    # 4. Tightly wound electric-violet SPIRAL CURLED TAIL (`Mat_Detail`) + gold/magenta spots!
    # Curled gracefully in a proud vertical spiral behind the haunches (`y = +0.36..+0.78`, `z = 0.28..0.82`)
    tail_pts = []
    tail_rads = []
    # Smooth transition out from rump into a 1.6-turn Archimedean spiral!
    tail_pts.append((0.0, +0.34, 0.44))
    tail_rads.append(0.105)
    spiral_center_y = +0.58
    spiral_center_z = 0.56
    n_sp = 22
    for i in range(n_sp):
        u = i / float(n_sp - 1)
        ang = -math.pi * 0.72 + u * math.tau * 1.48
        rad_sp = 0.24 * (1.0 - 0.72 * u)
        tx = 0.025 * math.sin(u * math.pi)  # subtle 3D offset so inner coil never self-intersects!
        ty = spiral_center_y + math.cos(ang) * rad_sp
        tz = spiral_center_z + math.sin(ang) * rad_sp
        tail_pts.append((tx, ty, tz))
        tail_rads.append(0.088 * ((1.0 - u) ** 0.75) + 0.020 * u)

    tail = make_tube(
        "Cham_SpiralTail",
        mats["Mat_Detail"],
        tail_pts,
        tail_rads,
        segs=10,
        smooth_subdivs=0,
        outline_weight=root_fade_weight((0.0, +0.34, 0.44), inner_r=0.04, outer_r=0.14),
    )
    tail_spots = [
        make_uv_sphere("Cham_TailSpot_1", mats["Mat_Accent"], loc=(+0.06, +0.76, 0.48), r=0.032, segs=8, rings=6, outline_weight=0.0),
        make_uv_sphere("Cham_TailSpot_2", mats["Mat_Secondary"], loc=(-0.06, +0.76, 0.48), r=0.032, segs=8, rings=6, outline_weight=0.0),
        make_uv_sphere("Cham_TailSpot_3", mats["Mat_Secondary"], loc=(+0.05, +0.62, 0.72), r=0.028, segs=8, rings=6, outline_weight=0.0),
        make_uv_sphere("Cham_TailSpot_4", mats["Mat_Accent"], loc=(-0.05, +0.62, 0.72), r=0.028, segs=8, rings=6, outline_weight=0.0),
    ]

    # 5. Armature & Skinning (`quadruped`)
    arm_obj = build_enemy_armature(
        "quadruped",
        name="ShiftingChameleon_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Pelvis": ((0.0, +0.24, 0.44), (0.0, +0.06, 0.48)),
            "Spine": ((0.0, +0.06, 0.48), (0.0, -0.10, 0.54)),
            "Chest": ((0.0, -0.10, 0.54), (0.0, -0.22, 0.64)),
            "Neck": ((0.0, -0.22, 0.64), (0.0, -0.28, 0.74)),
            "Head": ((0.0, -0.28, 0.74), (0.0, -0.54, 0.80)),
            "Leg_FL": ((+0.20, -0.16, 0.42), (+0.24, -0.24, 0.02)),
            "Leg_FR": ((-0.20, -0.16, 0.42), (-0.24, -0.24, 0.02)),
            "Leg_BL": ((+0.20, +0.22, 0.40), (+0.25, +0.24, 0.02)),
            "Leg_BR": ((-0.20, +0.22, 0.40), (-0.25, +0.24, 0.02)),
            "Tail_0": ((0.0, +0.34, 0.44), (0.0, +0.58, 0.44)),
            "Tail_1": ((0.0, +0.58, 0.44), (0.0, +0.66, 0.64)),
            "Tail_2": ((0.0, +0.66, 0.64), (0.0, +0.54, 0.58)),
        },
        hover=False,
    )

    bind_rigid([torso, *stripes, *dorsal_spines], arm_obj, "Spine")
    bind_rigid([head, casque_outer, casque_gold, cheek_fin_l, cheek_fin_r, turret_l, turret_r, *eye_objs, mouth, tongue_tip], arm_obj, "Head")
    bind_rigid(leg_fl_objs, arm_obj, "Leg_FL")
    bind_rigid(leg_fr_objs, arm_obj, "Leg_FR")
    bind_rigid(leg_bl_objs, arm_obj, "Leg_BL")
    bind_rigid(leg_br_objs, arm_obj, "Leg_BR")
    # Bind spiral tail cleanly as a cohesive bouncing coil on Tail_0 so the spiral stays crisp & never tangles!
    bind_rigid([tail, *tail_spots], arm_obj, "Tail_0")

    bake_enemy_animations(arm_obj, body_plan="quadruped", hover=False, anim_cfg={"amp": 0.88})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 5. CHAPTER BOSS: IRON SHELL (`iron-shell.glb`) — Matches `iron-shell.webp`!
# ============================================================================

def build_iron_shell(out_path):
    """
    CHAPTER BOSS Centerpiece (`iron-shell.webp` + `IronShellRig`):
      - Massive bolted slate-steel domed fortress carapace (`#475569`) divided by recessed dark-iron
        octagonal armor seams (`#1E293B`) and studded with gleaming steel rivets (`#CBD5E1`)
      - Thick segmented pale-steel lower fortress shell rim (`#94A3B8`) wrapping all 360° + sturdy plastron
      - 9 razor-crisp radial bright-steel fortress spikes with bolted base collars (1 crown + 8 radial!)
      - Heavy wrinkled grumpy olive-moss snapping-tortoise head (`#5A7830` / `#84A94C`) extending boldly forward
        with heavy scowling brows, amber eyes & snapping beak
      - Four thick armored clawed pillar legs planted squarely on `z = 0.002` + stubby armored tail!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Armor": "#475569",         # Bolted dark slate-steel domed carapace
        "Mat_PrimaryDark": "#1E293B",   # Deep iron octagonal seam ribs & plate borders
        "Mat_Secondary": "#94A3B8",     # Thick segmented pale-steel lower rim & spike washers
        "Mat_Detail2": "#CBD5E1",       # Gleaming bright steel spikes & steel rivets
        "Mat_Primary": "#5A7830",       # Grumpy olive-moss tortoise head, neck, legs & tail
        "Mat_Detail": "#84A94C",        # Lighter olive throat/chin/knee-scale highlights
        "Mat_Bone": "#E5E7EB",          # Chunky pale tortoise claws
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#F59E0B",       # Fierce scowling amber eyes
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Colossal Domed Steel Fortress Carapace (`z = 0.34 .. 1.18`, wide & tank-like!)
    dome_profile = [
        (0.555, 0.40),
        (0.585, 0.47),
        (0.578, 0.58),
        (0.540, 0.72),
        (0.468, 0.87),
        (0.362, 1.01),
        (0.228, 1.11),
        (0.092, 1.165),
        (0.001, 1.18),
    ]
    shell_dome = make_lathe(
        "IronShell_Dome",
        mats["Mat_Armor"],
        dome_profile,
        loc=(0.0, +0.06, 0.0),
        segs=16,  # crisp octagonal/16-gon iron plate silhouette!
        sx=0.96,
        sy=1.08,
        cap_bottom=True,
        cap_top=True,
        outline_weight=1.0,
    )

    # Thick segmented bolted pale-steel lower rim wrapping all 360° around base of dome!
    rim_profile = [
        (0.520, 0.315),
        (0.605, 0.340),
        (0.620, 0.405),
        (0.595, 0.465),
        (0.545, 0.475),
    ]
    shell_rim = make_lathe(
        "IronShell_Rim",
        mats["Mat_Secondary"],
        rim_profile,
        loc=(0.0, +0.06, 0.0),
        segs=16,
        sx=0.97,
        sy=1.09,
        cap_bottom=True,
        cap_top=True,
        outline_weight=0.98,
    )

    # Sturdy underside armored plastron plate (`Mat_Secondary`)
    plastron = make_ellipsoid(
        "IronShell_Plastron",
        mats["Mat_Secondary"],
        loc=(0.0, +0.05, 0.33),
        radii=(0.45, 0.52, 0.095),
        cuts=2,
        outline_weight=0.85,
    )

    # Bolted octagonal iron plate seam bands (horizontal mid-belt + 8 radial meridian ribs, `outline_weight=0.0`!)
    shell_details = []
    # Horizontal mid-dome armor seam ring
    belt_pts = []
    for k in range(16):
        ang = (k / 16.0) * math.tau
        belt_pts.append((math.cos(ang) * 0.530 * 0.96, +0.06 + math.sin(ang) * 0.530 * 1.08, 0.745))
    shell_details.append(
        make_tube("IronShell_SeamBelt", mats["Mat_PrimaryDark"], belt_pts, 0.018, segs=6, closed=True, outline_weight=0.0)
    )
    # Upper crown octagonal ring
    crown_ring_pts = []
    for k in range(16):
        ang = (k / 16.0) * math.tau
        crown_ring_pts.append((math.cos(ang) * 0.330 * 0.96, +0.06 + math.sin(ang) * 0.330 * 1.08, 1.028))
    shell_details.append(
        make_tube("IronShell_SeamCrown", mats["Mat_PrimaryDark"], crown_ring_pts, 0.016, segs=6, closed=True, outline_weight=0.0)
    )
    # 8 radial meridian seam ribs running down the dome + lower rim segment divider notches!
    for k in range(8):
        ang = (k / 8.0) * math.tau + math.pi / 8.0
        ca, sa = math.cos(ang), math.sin(ang)
        rib_pts = [
            (ca * 0.21 * 0.96, +0.06 + sa * 0.21 * 1.08, 1.115),
            (ca * 0.38 * 0.96, +0.06 + sa * 0.38 * 1.08, 0.985),
            (ca * 0.52 * 0.96, +0.06 + sa * 0.52 * 1.08, 0.765),
            (ca * 0.58 * 0.96, +0.06 + sa * 0.58 * 1.08, 0.485),
        ]
        shell_details.append(
            make_tube(f"IronShell_SeamRib_{k}", mats["Mat_PrimaryDark"], rib_pts, 0.015, segs=6, outline_weight=0.0)
        )
        # Rim segment divider notch
        notch_pts = [
            (ca * 0.618 * 0.97, +0.06 + sa * 0.618 * 1.09, 0.455),
            (ca * 0.625 * 0.97, +0.06 + sa * 0.625 * 1.09, 0.345),
        ]
        shell_details.append(
            make_tube(f"IronShell_RimNotch_{k}", mats["Mat_PrimaryDark"], notch_pts, 0.013, segs=6, outline_weight=0.0)
        )

    # 9 Prominent Metallic Steel Fortress Spikes with bolted collars!
    def _add_shell_spike(tag, base_pos, direction, length=0.26, base_r=0.088):
        bp = Vector(base_pos)
        d = Vector(direction).normalized()
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(d)
        # Bolted steel base washer collar
        washer = make_cylinder(
            f"IronShell_Washer_{tag}",
            mats["Mat_Secondary"],
            loc=bp + d * 0.015,
            r_bot=base_r * 1.24,
            r_top=base_r * 1.10,
            depth=0.042,
            rot=q.to_euler("XYZ"),
            segs=10,
            bevel=0.006,
            outline_weight=0.65,
        )
        # Tapered metallic steel spike cone!
        spike = make_cylinder(
            f"IronShell_Spike_{tag}",
            mats["Mat_Detail2"],
            loc=bp + d * (length * 0.5 + 0.015),
            r_bot=base_r,
            r_top=0.008,
            depth=length,
            rot=q.to_euler("XYZ"),
            segs=10,
            outline_weight=root_fade_weight(bp, inner_r=0.02, outer_r=0.09),
        )
        return [washer, spike]

    spikes = []
    # Top crown centerpiece spike (reaches z ~ 1.44 matching targetHeight!)
    spikes.extend(_add_shell_spike("Crown", (0.0, +0.06, 1.15), (0.0, 0.0, 1.0), length=0.28, base_r=0.098))

    # Ring of 8 radial armored spikes (4 upper-diagonal + 4 mid-cardinal/flank!)
    upper_spike_angles = [45.0, 135.0, 225.0, 315.0]
    for idx, deg in enumerate(upper_spike_angles):
        ang = math.radians(deg)
        ca, sa = math.cos(ang), math.sin(ang)
        bp = (ca * 0.37 * 0.96, +0.06 + sa * 0.37 * 1.08, 0.96)
        dv = (ca * 0.68, sa * 0.68, 0.74)
        spikes.extend(_add_shell_spike(f"Upper_{idx}", bp, dv, length=0.23, base_r=0.080))

    lower_spike_angles = [0.0, 90.0, 180.0, 270.0]  # Right(+X), Back(+Y), Left(-X), Front-brow(-Y)
    for idx, deg in enumerate(lower_spike_angles):
        ang = math.radians(deg)
        ca, sa = math.cos(ang), math.sin(ang)
        bp = (ca * 0.52 * 0.96, +0.06 + sa * 0.52 * 1.08, 0.64)
        dv = (ca * 0.88, sa * 0.88, 0.38 if deg != 270.0 else 0.52)
        spikes.extend(_add_shell_spike(f"Mid_{idx}", bp, dv, length=0.20, base_r=0.072))

    # Crisp steel rivets studded around upper & lower armor plates (`outline_weight=0.0`)
    for k in range(8):
        ang = (k / 8.0) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        for rz_r, rz_h, rtag in ((0.44, 0.87, "U"), (0.565, 0.55, "L")):
            rp = Vector((ca * rz_r * 0.96, +0.06 + sa * rz_r * 1.08, rz_h))
            rn = Vector((ca * 0.82, sa * 0.82, 0.45 if rtag == "U" else 0.18)).normalized()
            shell_details.append(
                _orient_disc(rp + rn * 0.012, rn, 0.026, thickness=0.016, mat=mats["Mat_Detail2"], name=f"IronShell_Rivet_{rtag}_{k}", segs=8)
            )

    # 2. Sturdy wrinkled grumpy olive-moss tortoise head & thick neck extending forward (`-Y`)!
    neck = make_tube(
        "IronShell_Neck",
        mats["Mat_Primary"],
        [(0.0, -0.34, 0.46), (0.0, -0.52, 0.47), (0.0, -0.66, 0.51)],
        [0.185, 0.165, 0.150],
        segs=12,
        scale_xy=(1.05, 0.92),
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, -0.36, 0.46), inner_r=0.04, outer_r=0.14),
    )
    # Chunky wrinkled neck skin fold collars (`Mat_Detail`)
    neck_fold = make_ellipsoid(
        "IronShell_NeckFold",
        mats["Mat_Detail"],
        loc=(0.0, -0.56, 0.43),
        radii=(0.155, 0.125, 0.115),
        cuts=2,
        outline_weight=0.0,
    )
    # Grumpy heavy-jawed snapping tortoise head (`y ~ -0.56 .. -0.98, z ~ 0.40 .. 0.76`)
    head_c = Vector((0.0, -0.73, 0.57))
    head = make_ellipsoid(
        "IronShell_Head",
        mats["Mat_Primary"],
        loc=head_c,
        radii=(0.225, 0.245, 0.185),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.08 if d.z < -0.1 else 0.92),
            p.y * (1.10 if d.y < 0.0 else 0.92),
            p.z * (0.86 if d.z < -0.3 else 1.05),
        )),
    )
    # Heavy furrowed olive brow ridge overhang
    brow_ridge = make_ellipsoid(
        "IronShell_BrowRidge",
        mats["Mat_Detail"],
        loc=(0.0, -0.84, 0.685),
        radii=(0.192, 0.115, 0.060),
        rot=(0.15, 0.0, 0.0),
        cuts=2,
        outline_weight=0.55,
    )
    # Chunky lower tortoise jaw
    jaw = make_ellipsoid(
        "IronShell_Jaw",
        mats["Mat_Detail"],
        loc=(0.0, -0.79, 0.455),
        radii=(0.175, 0.180, 0.078),
        cuts=2,
        outline_weight=0.88,
    )
    # Fierce scowling amber eyes sitting cleanly on front-sides of tortoise head
    eye_objs = make_eye_set(
        "IronShell_Eye",
        mats,
        left_loc=(+0.142, -0.925, 0.620),
        right_loc=(-0.142, -0.925, 0.620),
        radius=0.064,
        style="angry",
        brow=True,
        brow_angle_deg=20.0,
        highlight=True,
        sclera_outline=0.40,
    )
    # Grumpy jagged snapping-turtle beak line + nostrils
    beak_pts = [
        (-0.155, -0.880, 0.500),
        (-0.080, -0.958, 0.520),
        (0.0, -0.992, 0.484),
        (+0.080, -0.958, 0.520),
        (+0.155, -0.880, 0.500),
    ]
    beak_line = make_tube("IronShell_BeakLine", mats["Mat_Ink"], beak_pts, 0.015, segs=6, outline_weight=0.0)
    nostril_l = make_uv_sphere(
        "IronShell_Nostril_L", mats["Mat_Ink"], loc=(+0.046, -0.978, 0.578), r=0.014, scale=(1.0, 0.6, 1.0), segs=8, rings=6, outline_weight=0.0
    )
    nostril_r = mirror_x(nostril_l, "IronShell_Nostril_R")

    # 3. Four MASSIVE sturdy clawed pillar tortoise legs planted squarely on z = 0.002!
    def _build_tortoise_leg(prefix, top_pos, bot_pos, x_sign, forward_yaw=0.0):
        tp, bp = Vector(top_pos), Vector(bot_pos)
        pillar = make_tube(
            f"{prefix}_Pillar",
            mats["Mat_Primary"],
            [tp, (tp + bp) * 0.5 + Vector((x_sign * 0.03, -0.02, 0.0)), (bp.x, bp.y, 0.06)],
            [0.142, 0.128, 0.132],
            segs=12,
            smooth_subdivs=1,
            outline_weight=root_fade_weight(tp, inner_r=0.04, outer_r=0.14),
        )
        foot_base = make_ellipsoid(
            f"{prefix}_Foot",
            mats["Mat_Primary"],
            loc=(bp.x, bp.y, 0.068),
            radii=(0.135, 0.142, 0.066),
            cuts=2,
            outline_weight=0.95,
        )
        # Armored knee scale plates (`Mat_Detail`, `outline_weight=0.0`)
        knee_scale = make_ellipsoid(
            f"{prefix}_KneeScale",
            mats["Mat_Detail"],
            loc=(bp.x + x_sign * 0.045, bp.y - 0.105, 0.185),
            radii=(0.068, 0.042, 0.056),
            cuts=2,
            outline_weight=0.0,
        )
        parts = [pillar, foot_base, knee_scale]
        # 3 chunky pale tortoise toe-claws jutting cleanly forward at ground level!
        for ci, c_deg in enumerate((-28.0, 0.0, +28.0)):
            ang = math.radians(c_deg + forward_yaw)
            cx = bp.x + math.sin(ang) * 0.125
            cy = bp.y - math.cos(ang) * 0.125
            parts.append(
                make_horn_or_fang(
                    f"{prefix}_Claw_{ci}",
                    mats["Mat_Bone"],
                    (cx, cy, 0.052),
                    (math.sin(ang) * 0.072, -math.cos(ang) * 0.072, -0.026),
                    base_r=0.034,
                    tip_r=0.008,
                    curve_mid=(0.0, 0.0, 0.015),
                    segs=8,
                    steps=4,
                    outline_weight=0.88,
                )
            )
        return parts

    leg_fl_objs = _build_tortoise_leg("IronShell_FL", (+0.36, -0.26, 0.36), (+0.41, -0.34, 0.0), +1.0, forward_yaw=10.0)
    leg_fr_objs = [mirror_x(o, o.name.replace("_FL", "_FR")) for o in leg_fl_objs]
    leg_bl_objs = _build_tortoise_leg("IronShell_BL", (+0.36, +0.34, 0.36), (+0.42, +0.40, 0.0), +1.0, forward_yaw=16.0)
    leg_br_objs = [mirror_x(o, o.name.replace("_BL", "_BR")) for o in leg_bl_objs]

    # 4. Stubby armored olive tortoise tail poking cleanly out rear shell opening!
    tail = make_tube(
        "IronShell_Tail",
        mats["Mat_Primary"],
        [(0.0, +0.54, 0.38), (0.0, +0.72, 0.33), (0.0, +0.85, 0.36)],
        [0.105, 0.068, 0.018],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.54, 0.38), inner_r=0.03, outer_r=0.10),
    )

    # 5. Armature & Rigid Fortress Skinning (`quadruped`)
    arm_obj = build_enemy_armature(
        "quadruped",
        name="IronShell_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            "Pelvis": ((0.0, +0.26, 0.44), (0.0, +0.06, 0.48)),
            "Spine": ((0.0, +0.06, 0.48), (0.0, -0.18, 0.50)),
            "Chest": ((0.0, -0.18, 0.50), (0.0, -0.38, 0.50)),
            "Neck": ((0.0, -0.38, 0.50), (0.0, -0.60, 0.52)),
            "Head": ((0.0, -0.60, 0.52), (0.0, -0.92, 0.54)),
            "Jaw": ((0.0, -0.68, 0.45), (0.0, -0.90, 0.43)),
            "Leg_FL": ((+0.36, -0.26, 0.36), (+0.41, -0.34, 0.02)),
            "Leg_FR": ((-0.36, -0.26, 0.36), (-0.41, -0.34, 0.02)),
            "Leg_BL": ((+0.36, +0.34, 0.36), (+0.42, +0.40, 0.02)),
            "Leg_BR": ((-0.36, +0.34, 0.36), (-0.42, +0.40, 0.02)),
            "Tail_0": ((0.0, +0.54, 0.38), (0.0, +0.84, 0.36)),
        },
        hover=False,
    )

    # Keep the entire fortress iron shell 100% rigid on Spine so metal armor never rubber-warps!
    bind_rigid([shell_dome, shell_rim, plastron, *shell_details, *spikes], arm_obj, "Spine")
    bind_rigid([neck, neck_fold], arm_obj, "Neck")
    bind_rigid([head, brow_ridge, *eye_objs, beak_line, nostril_l, nostril_r], arm_obj, "Head")
    bind_rigid([jaw], arm_obj, "Jaw")
    bind_rigid(leg_fl_objs, arm_obj, "Leg_FL")
    bind_rigid(leg_fr_objs, arm_obj, "Leg_FR")
    bind_rigid(leg_bl_objs, arm_obj, "Leg_BL")
    bind_rigid(leg_br_objs, arm_obj, "Leg_BR")
    bind_rigid([tail], arm_obj, "Tail_0")

    # Heavy weighted boss animations (keep iron fortress shell solid & head snapping proudly forward!)
    def _iron_shell_pose(arm, clip_name, t):
        if clip_name in ("attack", "windup"):
            for bn, damp in (("Pelvis", 0.30), ("Spine", 0.32), ("Chest", 0.28), ("Neck", 0.25), ("Head", 0.30), ("Leg_FL", 0.62), ("Leg_FR", 0.62)):
                if bn in arm.pose.bones:
                    q = arm.pose.bones[bn].rotation_quaternion
                    arm.pose.bones[bn].rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q, damp)

    bake_enemy_animations(arm_obj, body_plan="quadruped", hover=False, anim_cfg={"amp": 0.78}, custom_pose_fn=_iron_shell_pose)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# SHARED COILED SERPENT BUILDER HELPERS
# ============================================================================

def _build_serpent_coils_and_neck(
    prefix,
    mats,
    coil_rx=0.39,
    coil_ry=0.34,
    coil_r=0.115,
    neck_pts=None,
    neck_rads=None,
):
    """
    Build grounded 2-tier stacked serpent coils (resting cleanly on z=0.002) seamlessly transitioning
    into a reared S-curved neck, complete with golden ventral belly ribs and dorsal scale diamonds!
    Returns `(coil_bottom, coil_upper, neck_tube, belly_ribs, scale_diamonds)`.
    """
    # Lower ground coil loop (planted firmly on z = 0.002 -> center z = coil_r * 0.85)
    z_bot = coil_r * 0.82
    bot_pts = []
    n_c = 24
    for i in range(n_c):
        ang = (i / float(n_c)) * math.tau
        bot_pts.append((math.cos(ang) * coil_rx, math.sin(ang) * coil_ry, z_bot))
    coil_bot = make_tube(
        f"{prefix}_CoilBot",
        mats["Mat_Primary"],
        bot_pts,
        coil_r,
        segs=12,
        closed=True,
        scale_xy=(1.0, 0.80),
        outline_weight=1.0,
    )

    # Upper stacked inner coil loop cradling the neck rise
    z_mid = z_bot + coil_r * 1.15
    mid_pts = []
    for i in range(n_c):
        ang = (i / float(n_c)) * math.tau
        mid_pts.append((math.cos(ang) * (coil_rx * 0.78), +0.02 + math.sin(ang) * (coil_ry * 0.76), z_mid))
    coil_mid = make_tube(
        f"{prefix}_CoilMid",
        mats["Mat_Primary"],
        mid_pts,
        coil_r * 0.88,
        segs=12,
        closed=True,
        scale_xy=(1.0, 0.84),
        outline_weight=0.95,
    )

    # Front golden belly stripe wrapping along the lower coil (`outline_weight=0.0`)
    belly_ribs = []
    front_arc = []
    for k in range(11):
        ang = math.radians(-148.0 + 116.0 * (k / 10.0))  # Front (-Y) arc of bottom coil!
        front_arc.append((
            math.cos(ang) * (coil_rx + coil_r * 0.82),
            math.sin(ang) * (coil_ry + coil_r * 0.82),
            z_bot - 0.010,
        ))
    belly_ribs.append(
        make_tube(
            f"{prefix}_CoilBelly",
            mats["Mat_Belly"],
            front_arc,
            coil_r * 0.42,
            segs=8,
            scale_xy=(0.55, 0.95),
            outline_weight=0.0,
        )
    )

    # Reared S-curved neck tube rising cleanly out of upper coil
    neck_tube = make_tube(
        f"{prefix}_Neck",
        mats["Mat_Primary"],
        neck_pts,
        neck_rads,
        segs=12,
        scale_xy=(1.08, 0.92),
        smooth_subdivs=2,
        outline_weight=root_fade_weight(neck_pts[0], inner_r=0.04, outer_r=0.14),
    )

    # Ribbed golden ventral belly scute bars down the front of the reared neck (`outline_weight=0.0`)
    neck_belly_pts = [(p[0], p[1] - r * 0.62, p[2]) for p, r in zip(neck_pts, neck_rads)]
    neck_belly_rads = [r * 0.66 for r in neck_rads]
    belly_ribs.append(
        make_tube(
            f"{prefix}_NeckBelly",
            mats["Mat_Belly"],
            neck_belly_pts,
            neck_belly_rads,
            segs=10,
            scale_xy=(1.15, 0.48),
            smooth_subdivs=2,
            outline_weight=0.0,
        )
    )

    # Crisp horizontal dark rib lines across the golden belly scutes (`outline_weight=0.0`)
    n_ribs = 6
    for ri in range(n_ribs):
        u = 0.14 + 0.72 * (ri / float(n_ribs - 1))
        idx_f = u * (len(neck_pts) - 1)
        i0 = min(len(neck_pts) - 2, int(idx_f))
        frac = idx_f - i0
        p = Vector(neck_pts[i0]).lerp(Vector(neck_pts[i0 + 1]), frac)
        r = neck_rads[i0] * (1.0 - frac) + neck_rads[i0 + 1] * frac
        rib_arc = [
            (-r * 0.68, p.y - r * 0.80, p.z),
            (0.0, p.y - r * 0.98, p.z - 0.008),
            (+r * 0.68, p.y - r * 0.80, p.z),
        ]
        belly_ribs.append(
            make_tube(f"{prefix}_BellyLine_{ri}", mats["Mat_PrimaryDark"], rib_arc, 0.011, segs=6, outline_weight=0.0)
        )

    # Dorsal diamond markings along the back & sides of coils + reared neck (`outline_weight=0.0`)
    scale_diamonds = []
    # Coil diamonds all 360° around upper coil
    for di in range(8):
        ang = (di / 8.0) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        dp = Vector((ca * (coil_rx * 0.78 + coil_r * 0.78), +0.02 + sa * (coil_ry * 0.76 + coil_r * 0.78), z_mid + 0.015))
        dn = Vector((ca, sa, 0.35)).normalized()
        d_mat = mats["Mat_Belly"] if di % 2 == 0 else mats["Mat_PrimaryDark"]
        scale_diamonds.append(_orient_disc(dp, dn, (0.048, 0.036), thickness=0.014, mat=d_mat, name=f"{prefix}_CoilMark_{di}", segs=6))

    # Dorsal diamonds down back of neck
    for ni in range(4):
        u = 0.22 + 0.60 * (ni / 3.0)
        idx_f = u * (len(neck_pts) - 1)
        i0 = min(len(neck_pts) - 2, int(idx_f))
        frac = idx_f - i0
        p = Vector(neck_pts[i0]).lerp(Vector(neck_pts[i0 + 1]), frac)
        r = neck_rads[i0] * (1.0 - frac) + neck_rads[i0 + 1] * frac
        d_mat = mats["Mat_PrimaryDark"] if ni % 2 == 0 else mats["Mat_Secondary"]
        scale_diamonds.append(
            _orient_disc((0.0, p.y + r * 0.92, p.z), (0.0, 1.0, 0.15), (0.056, 0.044), thickness=0.015, mat=d_mat, name=f"{prefix}_NeckMark_{ni}", segs=6)
        )

    return coil_bot, coil_mid, neck_tube, belly_ribs, scale_diamonds


def _build_serpent_head(prefix, mats, head_loc, head_radii, eye_radius=0.062, fang_len=0.095, tongue_len=0.145, venom_drops=False):
    """Build an angular triangular serpent head with forehead diamond, slit eyes, twin fangs, jaw, and forked tongue."""
    hc = Vector(head_loc)
    rx, ry, rz = head_radii

    skull = make_ellipsoid(
        f"{prefix}_Skull",
        mats["Mat_Primary"],
        loc=hc,
        radii=(rx, ry, rz),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.16 if d.y > 0.05 else (0.72 if d.y < -0.55 else 0.98)),
            p.y * (1.15 if d.y < 0.0 else 0.92),
            p.z * (0.76 if d.z < -0.2 else 1.02),
        )),
    )
    # Iconic forehead diamond scale crest (`outline_weight=0.0`)
    forehead_gem = make_extruded_poly(
        f"{prefix}_ForeheadGem",
        mats["Mat_Belly"],
        diamond_pts(rx * 0.24, ry * 0.28),
        depth=0.018,
        plane="XY",
        loc=(0.0, hc.y - ry * 0.12, hc.z + rz * 0.94),
        rot=(math.radians(16.0), 0.0, 0.0),
        bevel=0.003,
        outline_weight=0.0,
    )
    # Lower jaw
    jaw = make_ellipsoid(
        f"{prefix}_Jaw",
        mats["Mat_Belly"],
        loc=(0.0, hc.y - ry * 0.16, hc.z - rz * 0.62),
        radii=(rx * 0.72, ry * 0.76, rz * 0.38),
        cuts=2,
        outline_weight=0.88,
    )
    # Fierce vertical-slit serpent eyes!
    eyes = make_eye_set(
        f"{prefix}_Eye",
        mats,
        left_loc=(+rx * 0.56, hc.y - ry * 0.78, hc.z + rz * 0.14),
        right_loc=(-rx * 0.56, hc.y - ry * 0.78, hc.z + rz * 0.14),
        radius=eye_radius,
        style="slit",
        brow=True,
        brow_angle_deg=18.0,
        highlight=True,
        sclera_outline=0.38,
    )
    # Twin sharp curved white fangs jutting cleanly from upper jaw!
    fang_l = make_horn_or_fang(
        f"{prefix}_Fang_L",
        mats["Mat_Bone"],
        (+rx * 0.34, hc.y - ry * 0.96, hc.z - rz * 0.38),
        (-0.006, -0.025, -fang_len),
        base_r=0.022,
        tip_r=0.003,
        curve_mid=(0.0, -0.018, -0.01),
        segs=7,
        steps=5,
        outline_weight=0.72,
    )
    fang_r = mirror_x(fang_l, f"{prefix}_Fang_R")
    fangs = [fang_l, fang_r]

    # Optional glowing neon-green venom droplets hanging right at fang tips (Venomous Cobra!)
    if venom_drops and "Mat_Glow" in mats:
        for side, tag in ((+1.0, "L"), (-1.0, "R")):
            fangs.append(
                make_ellipsoid(
                    f"{prefix}_VenomDrop_{tag}",
                    mats["Mat_Glow"],
                    loc=(side * (rx * 0.32), hc.y - ry * 1.00, hc.z - rz * 0.38 - fang_len - 0.025),
                    radii=(0.026, 0.026, 0.036),
                    cuts=2,
                    outline_weight=0.65,
                )
            )

    # Flickering forked crimson tongue!
    t_root = Vector((0.0, hc.y - ry * 1.02, hc.z - rz * 0.44))
    t_mid = t_root + Vector((0.0, -tongue_len * 0.52, -tongue_len * 0.32))
    t_tip_l = t_mid + Vector((+0.044, -tongue_len * 0.46, -tongue_len * 0.28))
    t_tip_r = t_mid + Vector((-0.044, -tongue_len * 0.46, -tongue_len * 0.28))
    tongue_stem = make_tube(f"{prefix}_TongueStem", mats["Mat_Accent"], [t_root, t_mid], [0.016, 0.013], segs=6, outline_weight=0.0)
    tongue_l = make_tube(f"{prefix}_TongueL", mats["Mat_Accent"], [t_mid, t_tip_l], [0.012, 0.005], segs=6, outline_weight=0.0)
    tongue_r = make_tube(f"{prefix}_TongueR", mats["Mat_Accent"], [t_mid, t_tip_r], [0.012, 0.005], segs=6, outline_weight=0.0)

    head_objs = [skull, forehead_gem, *eyes, *fangs, tongue_stem, tongue_l, tongue_r]
    return head_objs, [jaw]


def _serpent_strike_pose(arm, clip_name, t):
    """Keep reared serpents lunging menacingly FORWARD on attack instead of nose-diving into their own ground coil!"""
    if clip_name in ("attack", "windup"):
        for bn, fac in (("Spine_1", 0.48), ("Spine_2", 0.45), ("Spine_3", 0.65), ("Head", 0.55)):
            if bn in arm.pose.bones:
                q = arm.pose.bones[bn].rotation_quaternion
                arm.pose.bones[bn].rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q, fac)


# ============================================================================
# 6. TICKING VIPER (`ticking-viper.glb`)
# ============================================================================

def build_ticking_viper(out_path):
    """
    Coiled olive-lime horned viper (`#65A30D` / `#365314`) with twin upward-angled supraorbital horns,
    gold vertical-slit eyes, twin fangs, forked red tongue, AND raised rattling tail tipped with
    a brass ticking stopwatch-bomb & blazing 3D star-spark fuse!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#65A30D",       # Olive-lime viper scales
        "Mat_PrimaryDark": "#365314",   # Deep forest diamond markings
        "Mat_Belly": "#FEF08A",         # Pale-gold ventral scutes & viper horns
        "Mat_Secondary": "#F59E0B",     # Brass stopwatch-bomb casing
        "Mat_Detail": "#FFFBEB",        # Cream clock dial face
        "Mat_Accent": "#EF4444",        # Forked crimson tongue & red clock hands
        "Mat_Glow": "#FFDE00",          # Blazing sizzling star-spark fuse
        "Mat_Bone": "#FFFFFF",          # Twin razor fangs
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#FACC15",       # Gold vertical-slit eyes
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    neck_pts = [
        (0.0, +0.16, 0.24),
        (0.0, +0.22, 0.44),
        (0.0, +0.12, 0.68),
        (0.0, -0.05, 0.90),
        (0.0, -0.18, 1.07),
    ]
    neck_rads = [0.118, 0.114, 0.105, 0.098, 0.092]

    coil_bot, coil_mid, neck_tube, belly_ribs, scale_diamonds = _build_serpent_coils_and_neck(
        "Viper",
        mats,
        coil_rx=0.38,
        coil_ry=0.33,
        coil_r=0.112,
        neck_pts=neck_pts,
        neck_rads=neck_rads,
    )

    head_c = Vector((0.0, -0.25, 1.12))
    head_objs, jaw_objs = _build_serpent_head(
        "Viper",
        mats,
        head_loc=head_c,
        head_radii=(0.225, 0.235, 0.150),
        eye_radius=0.064,
        fang_len=0.095,
        tongue_len=0.145,
        venom_drops=False,
    )

    # Signature twin upward-curved golden supraorbital viper horns! (reaches z ~ 1.38!)
    horn_l = make_horn_or_fang(
        "Viper_Horn_L",
        mats["Mat_Belly"],
        (+0.135, -0.28, 1.22),
        (+0.125, +0.06, +0.175),
        base_r=0.044,
        tip_r=0.006,
        curve_mid=(+0.02, +0.04, 0.04),
        segs=8,
        steps=6,
        outline_weight=root_fade_weight((+0.135, -0.28, 1.22), inner_r=0.02, outer_r=0.07),
    )
    horn_r = mirror_x(horn_l, "Viper_Horn_R")
    head_objs.extend([horn_l, horn_r])

    # ICONIC TAIL: Rising coiled tail on viewer's right (+X) tipped with brass ticking stopwatch-bomb & spark!
    tail_pts = [
        (+0.26, +0.08, 0.16),
        (+0.45, +0.06, 0.24),
        (+0.52, +0.04, 0.44),
        (+0.47, +0.02, 0.64),
    ]
    tail_tube = make_tube(
        "Viper_Tail",
        mats["Mat_Primary"],
        tail_pts,
        [0.088, 0.075, 0.062, 0.052],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.26, +0.08, 0.16), inner_r=0.03, outer_r=0.10),
    )

    # Brass stopwatch-bomb perched atop the raised tail (`(+0.47, +0.02, 0.77)`)
    watch_c = Vector((+0.47, +0.02, 0.76))
    watch_body = make_cylinder(
        "Viper_WatchCase",
        mats["Mat_Secondary"],
        loc=watch_c,
        r_bot=0.135,
        r_top=0.135,
        depth=0.088,
        rot=(math.radians(90.0), 0.0, math.radians(-14.0)),
        segs=18,
        bevel=0.018,
        outline_weight=0.98,
    )
    # Stopwatch top brass crown knob
    watch_crown = make_cylinder(
        "Viper_WatchCrown",
        mats["Mat_Secondary"],
        loc=watch_c + Vector((0.0, 0.0, 0.145)),
        r_bot=0.034,
        r_top=0.042,
        depth=0.052,
        segs=10,
        bevel=0.006,
        outline_weight=0.88,
    )
    # Cream clock dial on BOTH front (-Y) AND back (+Y) faces (`outline_weight=0.0`) so readable from 360°!
    w_rot = (math.radians(90.0), 0.0, math.radians(-14.0))
    w_nrm = (Euler(w_rot, "XYZ").to_matrix() @ Vector((0.0, 0.0, 1.0))).normalized()
    watch_parts = [watch_body, watch_crown]
    for sgn, ftag in ((+1.0, "Front"), (-1.0, "Back")):
        dial_pos = watch_c + w_nrm * (0.044 * sgn)
        watch_parts.append(
            make_cylinder(
                f"Viper_Dial_{ftag}",
                mats["Mat_Detail"],
                loc=dial_pos,
                r_bot=0.098,
                r_top=0.098,
                depth=0.012,
                rot=w_rot,
                segs=16,
                outline_weight=0.0,
            )
        )
        # Red ticking clock hands (12-o'clock + 4-o'clock)
        hand_pos = watch_c + w_nrm * (0.051 * sgn)
        watch_parts.append(
            make_box(
                f"Viper_HandMin_{ftag}",
                mats["Mat_Accent"],
                loc=hand_pos + Vector((0.0, 0.0, 0.028)),
                size=(0.015, 0.012, 0.062),
                rot=(0.0, 0.0, math.radians(-14.0)),
                bevel=0.0,
                outline_weight=0.0,
            )
        )
        watch_parts.append(
            make_box(
                f"Viper_HandHr_{ftag}",
                mats["Mat_Accent"],
                loc=hand_pos + Vector((+0.022 * sgn, 0.0, -0.010)),
                size=(0.052, 0.012, 0.015),
                rot=(0.0, math.radians(28.0 * sgn), math.radians(-14.0)),
                bevel=0.0,
                outline_weight=0.0,
            )
        )

    # Sizzling fuse cord curving out top of stopwatch + blazing 3D yellow star-spark!
    fuse_cord = make_tube(
        "Viper_Fuse",
        mats["Mat_Ink"],
        [
            watch_c + Vector((0.0, 0.0, 0.165)),
            watch_c + Vector((+0.04, -0.02, 0.245)),
            watch_c + Vector((+0.08, -0.01, 0.305)),
        ],
        [0.016, 0.014, 0.012],
        segs=7,
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    spark_objs = _make_spark_star(
        "Viper_Spark",
        mats["Mat_Glow"],
        loc=watch_c + Vector((+0.085, -0.01, 0.330)),
        outer_r=0.095,
        inner_r=0.035,
        tips=6,
        depth=0.028,
    )
    watch_parts.extend([fuse_cord, *spark_objs])

    # Armature & Skinning (`serpent`)
    arm_obj = build_enemy_armature(
        "serpent",
        name="TickingViper_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Spine_0": ((0.0, +0.10, 0.14), (0.0, +0.20, 0.38)),
            "Spine_1": ((0.0, +0.20, 0.38), (0.0, +0.14, 0.66)),
            "Spine_2": ((0.0, +0.14, 0.66), (0.0, -0.04, 0.90)),
            "Spine_3": ((0.0, -0.04, 0.90), (0.0, -0.18, 1.07)),
            "Head": ((0.0, -0.18, 1.07), (0.0, -0.46, 1.12)),
            "Jaw": ((0.0, -0.22, 1.03), (0.0, -0.42, 1.00)),
            "Tail_0": ((+0.26, +0.08, 0.16), (+0.50, +0.05, 0.42)),
            "Tail_1": ((+0.50, +0.05, 0.42), (+0.48, +0.02, 0.90)),
        },
        hover=False,
    )

    bind_rigid([coil_bot], arm_obj, "Root")
    bind_rigid([coil_mid], arm_obj, "Spine_0")
    bind_chain(neck_tube, arm_obj, ["Spine_0", "Spine_1", "Spine_2", "Spine_3"], softness=0.22)
    for b_obj in belly_ribs:
        if "Coil" in b_obj.name:
            bind_rigid(b_obj, arm_obj, "Root")
        else:
            bind_chain(b_obj, arm_obj, ["Spine_0", "Spine_1", "Spine_2", "Spine_3"], softness=0.22)
    for d_obj in scale_diamonds:
        if "Coil" in d_obj.name:
            bind_rigid(d_obj, arm_obj, "Spine_0")
        else:
            bind_chain(d_obj, arm_obj, ["Spine_1", "Spine_2", "Spine_3"], softness=0.20)
    bind_rigid(head_objs, arm_obj, "Head")
    bind_rigid(jaw_objs, arm_obj, "Jaw")
    bind_chain(tail_tube, arm_obj, ["Root", "Tail_0", "Tail_1"], softness=0.22)
    bind_rigid(watch_parts, arm_obj, "Tail_1")

    bake_enemy_animations(arm_obj, body_plan="serpent", hover=False, anim_cfg={"amp": 0.90}, custom_pose_fn=_serpent_strike_pose)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 7. VENOMOUS COBRA (`venomous-cobra.glb`)
# ============================================================================

def build_venomous_cobra(out_path):
    """
    Towering regal royal-purple King Cobra (`#6B21A8` / `#FACC15` gold):
      - Broad stacked royal-purple & gold ground coils + towering reared arched neck (`height ~ 1.44`!)
      - HUGE wide-flared 3D cobra hood (`Hood_L` & `Hood_R`) displaying iconic golden spectacle-ring
        eye-markings on BOTH front AND back!
      - Toxic-lime vertical-slit eyes, forked crimson tongue, twin long white fangs dripping
        glowing neon-green venom droplets (`Mat_Glow`), and venom-tipped coiled whip tail!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#6B21A8",       # Regal royal purple cobra scales
        "Mat_PrimaryDark": "#3B0764",   # Deep plum scale accents & spectacle centers
        "Mat_Belly": "#FACC15",         # Golden ribbed cobra ventral scutes
        "Mat_Secondary": "#FACC15",     # Golden hood spectacle rings & dorsal markings
        "Mat_Glow": "#4ADE80",          # Glowing neon-emerald venom drops!
        "Mat_Accent": "#EF4444",        # Forked crimson tongue
        "Mat_Bone": "#FFFFFF",          # Long curved fangs
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#84CC16",       # Toxic-lime vertical-slit eyes
        "Mat_EyePupil": "#121012",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    neck_pts = [
        (0.0, +0.16, 0.25),
        (0.0, +0.20, 0.48),
        (0.0, +0.10, 0.78),
        (0.0, -0.02, 1.06),
        (0.0, -0.14, 1.24),
    ]
    neck_rads = [0.126, 0.118, 0.112, 0.110, 0.098]

    coil_bot, coil_mid, neck_tube, belly_ribs, scale_diamonds = _build_serpent_coils_and_neck(
        "Cobra",
        mats,
        coil_rx=0.41,
        coil_ry=0.35,
        coil_r=0.118,
        neck_pts=neck_pts,
        neck_rads=neck_rads,
    )

    head_c = Vector((0.0, -0.22, 1.29))
    head_objs, jaw_objs = _build_serpent_head(
        "Cobra",
        mats,
        head_loc=head_c,
        head_radii=(0.215, 0.245, 0.145),
        eye_radius=0.062,
        fang_len=0.105,
        tongue_len=0.155,
        venom_drops=True,
    )

    # MASSIVE WIDE-FLARED 3D KING COBRA HOOD (`Hood_L` and `Hood_R`)!
    # Sweeping curved cobra wing-flaps spanning x = ±0.08..±0.49, z = 0.68..1.29 with crisp spectacles on FRONT & BACK!
    hood_2d = [
        (0.0, +0.25),
        (+0.16, +0.29),
        (+0.33, +0.23),
        (+0.43, +0.06),
        (+0.40, -0.15),
        (+0.26, -0.29),
        (+0.08, -0.35),
        (0.0, -0.32),
    ]

    def _hood_deform(x, y, z):
        u = max(0.0, min(1.0, abs(x) / 0.43))
        y_bend = y + 0.060 * (u * u) - 0.018 * math.sin(u * math.pi)
        return (x, y_bend, z)

    hood_loc_l = Vector((+0.075, -0.01, 1.00))
    hood_rot_l = (math.radians(-6.0), 0.0, math.radians(-10.0))
    hood_l = make_extruded_poly(
        "Cobra_Hood_L",
        mats["Mat_Primary"],
        hood_2d,
        depth=0.064,
        plane="XZ",
        loc=hood_loc_l,
        rot=hood_rot_l,
        bevel=0.016,
        deform_fn=_hood_deform,
        outline_weight=root_fade_weight((+0.075, -0.01, 1.00), inner_r=0.03, outer_r=0.10),
    )

    # Exact transformed surface coordinates for iconic golden spectacle rings on BOTH Front AND Back of Hood_L (`outline_weight=0.0`)!
    hood_rot_m = Euler(hood_rot_l, "XYZ").to_matrix()
    hood_marks_l = []
    for sgn, ftag in ((-1.0, "F"), (+1.0, "B")):
        local_y = 0.036 * sgn  # Proud just outside ±0.032 half-thickness!
        ring_pts = []
        for k in range(14):
            ang = (k / 14.0) * math.tau
            lx = 0.22 + math.cos(ang) * 0.088
            lz = 0.03 + math.sin(ang) * 0.102
            dx, dy, dz = _hood_deform(lx, local_y, lz)
            ring_pts.append(hood_loc_l + (hood_rot_m @ Vector((dx, dy, dz))))
        hood_marks_l.append(
            make_tube(f"Cobra_HoodRing_L_{ftag}", mats["Mat_Secondary"], ring_pts, 0.020, segs=6, closed=True, outline_weight=0.0)
        )
        cx, cy, cz = _hood_deform(0.22, local_y + 0.004 * sgn, 0.03)
        c_world = hood_loc_l + (hood_rot_m @ Vector((cx, cy, cz)))
        n_world = (hood_rot_m @ Vector((0.0, sgn, 0.0))).normalized()
        hood_marks_l.append(
            _orient_disc(
                c_world,
                n_world,
                (0.048, 0.056),
                thickness=0.014,
                mat=mats["Mat_PrimaryDark"],
                name=f"Cobra_HoodDot_L_{ftag}",
                segs=10,
            )
        )
        if sgn < 0.0:
            trim_pts = []
            for tk in range(8):
                tu = tk / 7.0
                lx = 0.06 + 0.22 * math.sin(tu * math.pi)
                lz = -0.26 + 0.44 * tu
                dx, dy, dz = _hood_deform(lx, local_y - 0.002, lz)
                trim_pts.append(hood_loc_l + (hood_rot_m @ Vector((dx, dy, dz))))
            hood_marks_l.append(
                make_tube("Cobra_HoodTrim_L", mats["Mat_Secondary"], trim_pts, 0.014, segs=6, outline_weight=0.0)
            )

    hood_l_group = [hood_l, *hood_marks_l]
    hood_r_group = [mirror_x(o, o.name.replace("_L", "_R")) for o in hood_l_group]

    # Whipping curled cobra tail tipped with glowing neon-green venom bead!
    tail_pts = [
        (+0.30, +0.10, 0.16),
        (+0.48, +0.14, 0.24),
        (+0.56, +0.06, 0.44),
        (+0.48, -0.02, 0.64),
        (+0.53, -0.04, 0.78),
    ]
    tail_tube = make_tube(
        "Cobra_Tail",
        mats["Mat_Primary"],
        tail_pts,
        [0.092, 0.072, 0.052, 0.036, 0.016],
        segs=10,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((+0.30, +0.10, 0.16), inner_r=0.03, outer_r=0.10),
    )
    tail_venom = make_uv_sphere(
        "Cobra_TailVenom",
        mats["Mat_Glow"],
        loc=(+0.535, -0.04, 0.81),
        r=0.038,
        segs=10,
        rings=8,
        outline_weight=0.72,
    )

    # Armature & Skinning (`serpent`)
    arm_obj = build_enemy_armature(
        "serpent",
        name="VenomousCobra_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Spine_0": ((0.0, +0.10, 0.14), (0.0, +0.20, 0.42)),
            "Spine_1": ((0.0, +0.20, 0.42), (0.0, +0.12, 0.74)),
            "Spine_2": ((0.0, +0.12, 0.74), (0.0, -0.02, 1.04)),
            "Spine_3": ((0.0, -0.02, 1.04), (0.0, -0.14, 1.24)),
            "Head": ((0.0, -0.14, 1.24), (0.0, -0.44, 1.29)),
            "Jaw": ((0.0, -0.18, 1.20), (0.0, -0.38, 1.16)),
            "Hood_L": ((+0.08, -0.01, 1.04), (+0.42, +0.05, 1.04)),
            "Hood_R": ((-0.08, -0.01, 1.04), (-0.42, +0.05, 1.04)),
            "Tail_0": ((+0.30, +0.10, 0.16), (+0.52, +0.08, 0.40)),
            "Tail_1": ((+0.52, +0.08, 0.40), (+0.53, -0.04, 0.80)),
        },
        hover=False,
    )

    bind_rigid([coil_bot], arm_obj, "Root")
    bind_rigid([coil_mid], arm_obj, "Spine_0")
    bind_chain(neck_tube, arm_obj, ["Spine_0", "Spine_1", "Spine_2", "Spine_3"], softness=0.22)
    for b_obj in belly_ribs:
        if "Coil" in b_obj.name:
            bind_rigid(b_obj, arm_obj, "Root")
        else:
            bind_chain(b_obj, arm_obj, ["Spine_0", "Spine_1", "Spine_2", "Spine_3"], softness=0.22)
    for d_obj in scale_diamonds:
        if "Coil" in d_obj.name:
            bind_rigid(d_obj, arm_obj, "Spine_0")
        else:
            bind_chain(d_obj, arm_obj, ["Spine_1", "Spine_2", "Spine_3"], softness=0.20)
    bind_rigid(head_objs, arm_obj, "Head")
    bind_rigid(jaw_objs, arm_obj, "Jaw")
    bind_rigid(hood_l_group, arm_obj, "Hood_L")
    bind_rigid(hood_r_group, arm_obj, "Hood_R")
    bind_chain(tail_tube, arm_obj, ["Root", "Tail_0", "Tail_1"], softness=0.22)
    bind_rigid([tail_venom], arm_obj, "Tail_1")

    bake_enemy_animations(arm_obj, body_plan="serpent", hover=False, anim_cfg={"amp": 0.90}, custom_pose_fn=_serpent_strike_pose)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 8. SNAKE (`snake.glb`) — Classic Sleek Emerald Woodland Serpent
# ============================================================================

def build_snake(out_path):
    """
    Classic sleek coiled emerald-and-gold woodland serpent (`#059669` / `#FDE047`),
    distinct from Viper (horned + bomb tail) and Cobra (massive royal purple hood):
      - Graceful wider S-curve emerald coils with sunlit golden ribbed belly scutes
      - Streamlined woodland emerald head with golden forehead diamond & subtle golden cheek fins
      - Bright amber vertical-slit eyes, twin crisp white fangs, forked red tongue
      - Long clean tapered emerald whip tail curling playfully upward!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#059669",       # Classic woodland emerald green
        "Mat_PrimaryDark": "#064E3B",   # Deep forest green scale diamonds
        "Mat_Belly": "#FDE047",         # Sunny golden-yellow ventral belly scutes
        "Mat_Secondary": "#FDE047",     # Sleek golden cheek-flares & dorsal diamonds
        "Mat_Accent": "#EF4444",        # Forked crimson tongue
        "Mat_Bone": "#FFFFFF",          # Twin sharp fangs
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#F59E0B",       # Bright amber vertical-slit eyes
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # Sinuous forward-swept classic serpent S-curve (more agile & sinuous than upright Cobra!)
    neck_pts = [
        (0.0, +0.18, 0.22),
        (-0.04, +0.26, 0.42),
        (+0.03, +0.14, 0.66),
        (0.0, -0.06, 0.90),
        (0.0, -0.22, 1.07),
    ]
    neck_rads = [0.114, 0.106, 0.098, 0.090, 0.084]

    coil_bot, coil_mid, neck_tube, belly_ribs, scale_diamonds = _build_serpent_coils_and_neck(
        "Snake",
        mats,
        coil_rx=0.40,
        coil_ry=0.33,
        coil_r=0.108,
        neck_pts=neck_pts,
        neck_rads=neck_rads,
    )

    head_c = Vector((0.0, -0.30, 1.12))
    head_objs, jaw_objs = _build_serpent_head(
        "Snake",
        mats,
        head_loc=head_c,
        head_radii=(0.212, 0.242, 0.156),
        eye_radius=0.064,
        fang_len=0.085,
        tongue_len=0.145,
        venom_drops=False,
    )

    # Subtle sleek golden neck-cheek flare fins (matching `SerpentRig` default variant — sleek, NOT a cobra hood!)
    cheek_fin_l = make_extruded_poly(
        "Snake_CheekFin_L",
        mats["Mat_Secondary"],
        [(0.0, +0.08), (+0.11, +0.05), (+0.12, -0.06), (0.0, -0.09)],
        depth=0.036,
        plane="XZ",
        loc=(+0.095, -0.15, 0.98),
        rot=(0.0, 0.0, math.radians(-18.0)),
        bevel=0.008,
        outline_weight=root_fade_weight((+0.095, -0.15, 0.98), inner_r=0.02, outer_r=0.07),
    )
    cheek_fin_r = mirror_x(cheek_fin_l, "Snake_CheekFin_R")

    # Long sleek tapered emerald whip tail curling gracefully upward (clean woodland snake silhouette!)
    tail_pts = [
        (+0.30, +0.08, 0.14),
        (+0.49, +0.10, 0.22),
        (+0.57, +0.04, 0.42),
        (+0.51, -0.04, 0.65),
        (+0.45, -0.06, 0.84),
        (+0.52, -0.03, 0.95),
    ]
    tail_tube = make_tube(
        "Snake_Tail",
        mats["Mat_Primary"],
        tail_pts,
        [0.084, 0.068, 0.052, 0.038, 0.024, 0.008],
        segs=10,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((+0.30, +0.08, 0.14), inner_r=0.03, outer_r=0.10),
    )

    # Armature & Skinning (`serpent`)
    arm_obj = build_enemy_armature(
        "serpent",
        name="Snake_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Spine_0": ((0.0, +0.10, 0.14), (0.0, +0.24, 0.40)),
            "Spine_1": ((0.0, +0.24, 0.40), (0.0, +0.14, 0.66)),
            "Spine_2": ((0.0, +0.14, 0.66), (0.0, -0.06, 0.90)),
            "Spine_3": ((0.0, -0.06, 0.90), (0.0, -0.22, 1.07)),
            "Head": ((0.0, -0.22, 1.07), (0.0, -0.52, 1.12)),
            "Jaw": ((0.0, -0.26, 1.03), (0.0, -0.46, 1.00)),
            "Hood_L": ((+0.09, -0.15, 0.98), (+0.21, -0.14, 0.98)),
            "Hood_R": ((-0.09, -0.15, 0.98), (-0.21, -0.14, 0.98)),
            "Tail_0": ((+0.30, +0.08, 0.14), (+0.54, +0.06, 0.40)),
            "Tail_1": ((+0.54, +0.06, 0.40), (+0.50, -0.04, 0.94)),
        },
        hover=False,
    )

    bind_rigid([coil_bot], arm_obj, "Root")
    bind_rigid([coil_mid], arm_obj, "Spine_0")
    bind_chain(neck_tube, arm_obj, ["Spine_0", "Spine_1", "Spine_2", "Spine_3"], softness=0.22)
    for b_obj in belly_ribs:
        if "Coil" in b_obj.name:
            bind_rigid(b_obj, arm_obj, "Root")
        else:
            bind_chain(b_obj, arm_obj, ["Spine_0", "Spine_1", "Spine_2", "Spine_3"], softness=0.22)
    for d_obj in scale_diamonds:
        if "Coil" in d_obj.name:
            bind_rigid(d_obj, arm_obj, "Spine_0")
        else:
            bind_chain(d_obj, arm_obj, ["Spine_1", "Spine_2", "Spine_3"], softness=0.20)
    bind_rigid(head_objs, arm_obj, "Head")
    bind_rigid(jaw_objs, arm_obj, "Jaw")
    bind_rigid([cheek_fin_l], arm_obj, "Hood_L")
    bind_rigid([cheek_fin_r], arm_obj, "Hood_R")
    bind_chain(tail_tube, arm_obj, ["Root", "Tail_0", "Tail_1"], softness=0.22)

    bake_enemy_animations(arm_obj, body_plan="serpent", hover=False, anim_cfg={"amp": 0.92}, custom_pose_fn=_serpent_strike_pose)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 9. STINGING SCORPION (`stinging-scorpion.glb`)
# ============================================================================

def build_stinging_scorpion(out_path):
    """
    Armored segmented crimson-and-obsidian scorpion (`ScorpionRig`):
      - Segmented dark-crimson & maroon chitin carapace with overlapping armor ridges
      - 6 spiny jointed obsidian walking legs planted cleanly on z = 0.002
      - Armored head shield with glowing emerald eyes + lateral eye beads + dark chelicerae
      - TWO HUGE articulated snapping crimson pincer claws (`Pincer_L_0/1`, `Pincer_R_0/1`)
      - DRAMATIC HIGH-ARCHED 5-SEGMENT TAIL (`Tail_0..3`) arching overhead up to `z ~ 1.36`
        tipped with a glowing toxic-emerald venom bulb, sharp curved stinger & acid-lime drop!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#991B1B",       # Armored crimson chitin (head, pincers, alternating tail)
        "Mat_PrimaryDark": "#450A0A",   # Dark maroon carapace segments & alternating tail beads
        "Mat_Dark": "#1E293B",          # Obsidian jointed legs, pincer arms & chelicerae
        "Mat_Glow": "#4ADE80",          # Glowing toxic-emerald venom bulb & stinger barb!
        "Mat_Glow2": "#A3E635",         # Acid-lime dripping venom droplet
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#4ADE80",       # Glowing toxic-green eyes & lateral eye dots
        "Mat_EyePupil": "#101812",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Segmented Armored Arachnid Carapace Body (`z = 0.22 .. 0.56`)
    body_core = make_ellipsoid(
        "Scorp_BodyCore",
        mats["Mat_PrimaryDark"],
        loc=(0.0, +0.06, 0.36),
        radii=(0.285, 0.345, 0.165),
        cuts=3,
    )
    # Overlapping armored crimson dorsal carapace plates!
    carapace_plates = []
    plate_specs = [
        (-0.08, 0.455, 0.275, 0.115),
        (+0.07, 0.468, 0.285, 0.120),
        (+0.22, 0.445, 0.255, 0.110),
    ]
    for pi, (py, pz, rx, ry) in enumerate(plate_specs):
        carapace_plates.append(
            make_ellipsoid(
                f"Scorp_Plate_{pi}",
                mats["Mat_Primary"],
                loc=(0.0, py, pz),
                radii=(rx, ry, 0.088),
                rot=(0.14, 0.0, 0.0),
                cuts=2,
                outline_weight=0.88,
            )
        )

    # 2. Armored Crimson Cephalothorax Head Shield (`y = -0.26, z = 0.44`)
    head = make_ellipsoid(
        "Scorp_Head",
        mats["Mat_Primary"],
        loc=(0.0, -0.24, 0.44),
        radii=(0.245, 0.195, 0.155),
        cuts=3,
        deform_fn=lambda p, d: Vector((p.x * (1.06 if d.y > 0 else 0.90), p.y, p.z * (0.85 if d.z < 0 else 1.05))),
    )
    # Glowing emerald main eyes + secondary lateral arachnid eye dots!
    eyes = make_eye_set(
        "Scorp_Eye",
        mats,
        left_loc=(+0.112, -0.415, 0.490),
        right_loc=(-0.112, -0.415, 0.490),
        radius=0.056,
        style="angry",
        brow=True,
        brow_angle_deg=18.0,
        highlight=True,
        sclera_outline=0.38,
    )
    lat_eye_l = make_uv_sphere(
        "Scorp_LatEye_L", mats["Mat_EyeIris"], loc=(+0.195, -0.355, 0.478), r=0.025, scale=(0.75, 0.75, 0.75), segs=8, rings=6, outline_weight=0.0
    )
    lat_eye_r = mirror_x(lat_eye_l, "Scorp_LatEye_R")
    # Snapping front obsidian chelicerae mouth-fangs!
    chel_l = make_horn_or_fang(
        "Scorp_Chel_L",
        mats["Mat_Dark"],
        (+0.075, -0.410, 0.365),
        (-0.025, -0.095, -0.055),
        base_r=0.036,
        tip_r=0.006,
        curve_mid=(+0.02, -0.02, 0.0),
        segs=8,
        steps=4,
        outline_weight=0.88,
    )
    chel_r = mirror_x(chel_l, "Scorp_Chel_R")
    mouth_drop = make_uv_sphere(
        "Scorp_MouthVenom", mats["Mat_Glow"], loc=(0.0, -0.465, 0.345), r=0.024, segs=8, rings=6, outline_weight=0.0
    )
    head_objs = [head, *eyes, lat_eye_l, lat_eye_r, chel_l, chel_r, mouth_drop]

    # 3. TWO HUGE ARTICULATED SNAPPING CRIMSON PINCER CLAWS (`Pincer_L_0/1`, `Pincer_R_0/1`)!
    pincer_arm_l = make_tube(
        "Scorp_PincerArm_L",
        mats["Mat_Dark"],
        [(+0.21, -0.20, 0.40), (+0.39, -0.30, 0.48), (+0.48, -0.42, 0.56)],
        [0.058, 0.050, 0.054],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.21, -0.20, 0.40), inner_r=0.025, outer_r=0.085),
    )
    pincer_arm_r = mirror_x(pincer_arm_l, "Scorp_PincerArm_R")

    # Massive bulbous crimson claw palm + twin curved snapping pincer blades!
    claw_palm_l = make_ellipsoid(
        "Scorp_ClawPalm_L",
        mats["Mat_Primary"],
        loc=(+0.49, -0.50, 0.62),
        radii=(0.130, 0.150, 0.112),
        rot=(0.35, -0.22, -0.28),
        cuts=3,
        outline_weight=0.98,
    )
    claw_outer_l = make_horn_or_fang(
        "Scorp_ClawOuter_L",
        mats["Mat_Primary"],
        (+0.56, -0.54, 0.66),
        (-0.115, -0.22, +0.18),
        base_r=0.072,
        tip_r=0.011,
        curve_mid=(+0.092, -0.05, +0.05),
        segs=9,
        steps=6,
        outline_weight=0.95,
    )
    claw_inner_l = make_horn_or_fang(
        "Scorp_ClawInner_L",
        mats["Mat_Primary"],
        (+0.42, -0.56, 0.63),
        (+0.018, -0.20, +0.16),
        base_r=0.056,
        tip_r=0.009,
        curve_mid=(-0.068, -0.04, +0.04),
        segs=9,
        steps=6,
        outline_weight=0.95,
    )
    pincer_claw_l = [claw_palm_l, claw_outer_l, claw_inner_l]
    pincer_claw_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in pincer_claw_l]

    # 4. Six Spiny Jointed Obsidian Walking Legs grounded cleanly on z = 0.002!
    leg_l0 = _make_jointed_bug_leg("Scorp_Leg_L0", mats["Mat_Dark"], mats["Mat_PrimaryDark"], (+0.23, -0.10, 0.34), (+0.45, -0.16, 0.38), (+0.52, -0.22, 0.002), 0.036, 0.025)
    leg_l1 = _make_jointed_bug_leg("Scorp_Leg_L1", mats["Mat_Dark"], mats["Mat_PrimaryDark"], (+0.25, +0.06, 0.34), (+0.49, +0.07, 0.38), (+0.55, +0.08, 0.002), 0.036, 0.025)
    leg_l2 = _make_jointed_bug_leg("Scorp_Leg_L2", mats["Mat_Dark"], mats["Mat_PrimaryDark"], (+0.22, +0.22, 0.34), (+0.44, +0.30, 0.36), (+0.48, +0.38, 0.002), 0.036, 0.025)
    leg_r0 = [mirror_x(o, o.name.replace("_L0", "_R0")) for o in leg_l0]
    leg_r1 = [mirror_x(o, o.name.replace("_L1", "_R1")) for o in leg_l1]
    leg_r2 = [mirror_x(o, o.name.replace("_L2", "_R2")) for o in leg_l2]

    # 5. DRAMATIC HIGH-ARCHED 5-SEGMENT METASOMA TAIL (`Tail_0..3`) + GLOWING EMERALD STINGER!
    t_seg0 = make_ellipsoid("Scorp_TailSeg0", mats["Mat_Primary"], loc=(0.0, +0.39, 0.50), radii=(0.115, 0.125, 0.108), rot=(0.55, 0.0, 0.0), cuts=2, outline_weight=0.95)
    t_seg1 = make_ellipsoid("Scorp_TailSeg1", mats["Mat_PrimaryDark"], loc=(0.0, +0.47, 0.70), radii=(0.102, 0.115, 0.105), rot=(1.15, 0.0, 0.0), cuts=2, outline_weight=0.95)
    t_seg2 = make_ellipsoid("Scorp_TailSeg2", mats["Mat_Primary"], loc=(0.0, +0.43, 0.92), radii=(0.095, 0.108, 0.098), rot=(1.85, 0.0, 0.0), cuts=2, outline_weight=0.95)
    t_seg3 = make_ellipsoid("Scorp_TailSeg3", mats["Mat_PrimaryDark"], loc=(0.0, +0.28, 1.12), radii=(0.088, 0.102, 0.092), rot=(2.45, 0.0, 0.0), cuts=2, outline_weight=0.95)
    t_seg4 = make_ellipsoid("Scorp_TailSeg4", mats["Mat_Primary"], loc=(0.0, +0.08, 1.24), radii=(0.082, 0.098, 0.084), rot=(2.95, 0.0, 0.0), cuts=2, outline_weight=0.95)

    # Plump glowing toxic-emerald venom ampulla bulb + dramatic curved forward stinger barb!
    stinger_bulb = make_ellipsoid(
        "Scorp_VenomBulb",
        mats["Mat_Glow"],
        loc=(0.0, -0.11, 1.24),
        radii=(0.092, 0.118, 0.095),
        rot=(-0.35, 0.0, 0.0),
        cuts=3,
        outline_weight=0.95,
    )
    stinger_barb = make_horn_or_fang(
        "Scorp_StingerBarb",
        mats["Mat_Glow"],
        (0.0, -0.19, 1.22),
        (0.0, -0.19, -0.17),
        base_r=0.052,
        tip_r=0.006,
        curve_mid=(0.0, -0.09, +0.04),
        segs=10,
        steps=7,
        outline_weight=0.95,
    )
    stinger_drop = make_ellipsoid(
        "Scorp_VenomDrop",
        mats["Mat_Glow2"],
        loc=(0.0, -0.39, 0.99),
        radii=(0.028, 0.028, 0.040),
        cuts=2,
        outline_weight=0.65,
    )

    # 6. Armature & Skinning (`pincer_bug`)
    arm_obj = build_enemy_armature(
        "pincer_bug",
        name="StingingScorpion_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Body": ((0.0, +0.06, 0.36), (0.0, -0.22, 0.42)),
            "Head": ((0.0, -0.22, 0.42), (0.0, -0.46, 0.46)),
            "Pincer_L_0": ((+0.21, -0.20, 0.40), (+0.48, -0.44, 0.56)),
            "Pincer_L_1": ((+0.48, -0.44, 0.56), (+0.52, -0.72, 0.78)),
            "Pincer_R_0": ((-0.21, -0.20, 0.40), (-0.48, -0.44, 0.56)),
            "Pincer_R_1": ((-0.48, -0.44, 0.56), (-0.52, -0.72, 0.78)),
            "Leg_L0": ((+0.23, -0.10, 0.34), (+0.52, -0.22, 0.02)),
            "Leg_L1": ((+0.25, +0.06, 0.34), (+0.55, +0.08, 0.02)),
            "Leg_L2": ((+0.22, +0.22, 0.34), (+0.48, +0.38, 0.02)),
            "Leg_R0": ((-0.23, -0.10, 0.34), (-0.52, -0.22, 0.02)),
            "Leg_R1": ((-0.25, +0.06, 0.34), (-0.55, +0.08, 0.02)),
            "Leg_R2": ((-0.22, +0.22, 0.34), (-0.48, +0.38, 0.02)),
            "Tail_0": ((0.0, +0.34, 0.42), (0.0, +0.47, 0.70)),
            "Tail_1": ((0.0, +0.47, 0.70), (0.0, +0.40, 0.96)),
            "Tail_2": ((0.0, +0.40, 0.96), (0.0, +0.16, 1.20)),
            "Tail_3": ((0.0, +0.16, 1.20), (0.0, -0.24, 1.18)),
        },
        hover=False,
    )

    bind_rigid([body_core, *carapace_plates], arm_obj, "Body")
    bind_rigid(head_objs, arm_obj, "Head")
    bind_rigid([pincer_arm_l], arm_obj, "Pincer_L_0")
    bind_rigid(pincer_claw_l, arm_obj, "Pincer_L_1")
    bind_rigid([pincer_arm_r], arm_obj, "Pincer_R_0")
    bind_rigid(pincer_claw_r, arm_obj, "Pincer_R_1")
    bind_rigid(leg_l0, arm_obj, "Leg_L0")
    bind_rigid(leg_l1, arm_obj, "Leg_L1")
    bind_rigid(leg_l2, arm_obj, "Leg_L2")
    bind_rigid(leg_r0, arm_obj, "Leg_R0")
    bind_rigid(leg_r1, arm_obj, "Leg_R1")
    bind_rigid(leg_r2, arm_obj, "Leg_R2")
    bind_rigid([t_seg0, t_seg1], arm_obj, "Tail_0")
    bind_rigid([t_seg2], arm_obj, "Tail_1")
    bind_rigid([t_seg3, t_seg4], arm_obj, "Tail_2")
    bind_rigid([stinger_bulb, stinger_barb, stinger_drop], arm_obj, "Tail_3")

    # Tune overhead stinger whip arc so attack strikes dramatically forward high ABOVE the head!
    def _scorp_pose(arm, clip_name, t):
        if clip_name == "attack":
            for bn, fac in (("Tail_0", 0.25), ("Tail_1", 0.28), ("Tail_2", 0.26), ("Tail_3", 0.34)):
                if bn in arm.pose.bones:
                    q = arm.pose.bones[bn].rotation_quaternion
                    arm.pose.bones[bn].rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q, fac)

    bake_enemy_animations(arm_obj, body_plan="pincer_bug", hover=False, anim_cfg={"amp": 0.90}, custom_pose_fn=_scorp_pose)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 10. TRAP WEAVER (`trap-weaver.glb`) — Shared by `Thicket Spider`
# ============================================================================

def build_trap_weaver(out_path):
    """
    Velvet-black orb-weaver spider (`TrapWeaverRig`), shared cleanly by `Thicket Spider`:
      - Plump high-set orb-weaver abdomen (`#0F172A`) displaying a bold crimson hourglass emblem
        (`Mat_Accent`) on BOTH upper-front dome AND back!
      - 8 dramatic high-arched spiny jointed spider legs (`Leg_L0..3`, `Leg_R0..3`) grounded at `z = 0.002`
      - Iconic 8-eye crimson spider eye cluster (2 large central + 6 flanking gleaming beads) + curved white fangs
      - Rear silk spinneret & sculpted silk line carrying a dangling round trap-bomb orb (`Mat_Detail` + `Mat_Glow` spark)!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#0F172A",       # Velvet midnight-black body, head & 8 legs (-> Thicket #292524)
        "Mat_PrimaryDark": "#09090B",   # Deep charcoal leg joints & spinneret (-> Thicket #1C1917)
        "Mat_Secondary": "#334155",     # Glossy carapace sheen & bomb collar (-> Thicket #365314)
        "Mat_Accent": "#EF4444",        # Iconic crimson hourglass & bomb band (-> Thicket #65A30D)
        "Mat_Detail": "#1E293B",        # Dangling round trap-bomb orb (-> Thicket #365314 briar pod)
        "Mat_Glow": "#FFDE00",          # Blazing spark star on trap-bomb (-> Thicket #A3E635 snare glow)
        "Mat_Bone": "#F8FAFC",          # Gleaming curved white chelicerae fangs
        "Mat_Detail2": "#CBD5E1",       # Crisp silver-white silk thread & spinneret tip
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#EF4444",       # Crimson 8-eye spider cluster (-> Thicket #A3E635 chartreuse!)
        "Mat_EyePupil": "#140808",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Plump High-Set Glossy Orb-Weaver Abdomen (`y = +0.24, z = 0.75`, top z ~ 1.09!)
    abd_c = Vector((0.0, +0.24, 0.75))
    abd_r = (0.335, 0.360, 0.325)
    abdomen = make_ellipsoid(
        "Spider_Abdomen",
        mats["Mat_Primary"],
        loc=abd_c,
        radii=abd_r,
        rot=(0.18, 0.0, 0.0),
        cuts=3,
    )
    # Glossy sheen oval patch on upper-left abdomen (`Mat_Secondary`, `outline_weight=0.0`)
    abd_sheen = _surface_spot("Spider_AbdSheen", mats["Mat_Secondary"], abd_c, abd_r, (-0.52, -0.30, 0.80), spot_r=0.088, depth=0.012, proud=0.005)

    # RAZOR-SHARP TWO-TRIANGLE HOURGLASS EMBLEM (`Mat_Accent`, `outline_weight=0.0`) on BOTH Front-Crown AND Back!
    def _make_hourglass_pair(tag, center, rot_xyz, scale_hg=1.0):
        rot_m = Euler(rot_xyz, "XYZ").to_matrix()
        c_vec = Vector(center)
        # Top triangle pointing down + bottom triangle pointing up, cleanly curved onto sphere!
        tri_top = [(-0.115 * scale_hg, +0.135 * scale_hg), (+0.115 * scale_hg, +0.135 * scale_hg), (0.0, -0.006)]
        tri_bot = [(0.0, +0.006), (+0.115 * scale_hg, -0.135 * scale_hg), (-0.115 * scale_hg, -0.135 * scale_hg)]
        out = []
        for sub, tpts in (("Top", tri_top), ("Bot", tri_bot)):
            out.append(
                make_extruded_poly(
                    f"Spider_HG_{tag}_{sub}",
                    mats["Mat_Accent"],
                    tpts,
                    depth=0.022,
                    plane="XZ",
                    loc=c_vec,
                    rot=rot_xyz,
                    bevel=0.0,
                    deform_fn=lambda x, y, z: (x, y - 0.14 * (x * x + z * z) * (1.0 if tag == "Back" else -1.0), z),
                    outline_weight=0.0,
                )
            )
        return out

    # Front-crown visible hourglass (clearly visible in FRONT 0° and 3/4 +30° right above the spider's head!)
    hg_front = _make_hourglass_pair("Front", (0.0, -0.035, 0.965), (math.radians(42.0), 0.0, 0.0), scale_hg=1.05)
    # Crisp rear-facing hourglass so BACK 180° displays the unmistakable black-widow hourglass!
    hg_back = _make_hourglass_pair("Back", (0.0, +0.602, 0.765), (math.radians(-6.0), 0.0, 0.0), scale_hg=1.12)
    # Rear silk spinneret nozzle cone (`Mat_Secondary`)
    spinneret = make_cylinder(
        "Spider_Spinneret",
        mats["Mat_Secondary"],
        loc=(0.0, +0.585, 0.59),
        r_bot=0.068,
        r_top=0.036,
        depth=0.085,
        rot=(math.radians(-68.0), 0.0, 0.0),
        segs=10,
        bevel=0.006,
        outline_weight=0.82,
    )

    # 2. Rounded Spider Cephalothorax Head (`y = -0.19, z = 0.46`) + 8-EYE SPIDER CLUSTER + WHITE FANGS!
    head_c = Vector((0.0, -0.19, 0.45))
    head = make_ellipsoid(
        "Spider_Head",
        mats["Mat_Primary"],
        loc=head_c,
        radii=(0.245, 0.215, 0.175),
        cuts=3,
    )
    # 2 Large Main Central Arachnid Eyes (vivid sclera + crimson/chartreuse iris + pupil + highlight!)
    main_eyes = make_eye_set(
        "Spider_MainEye",
        mats,
        left_loc=(+0.088, -0.392, 0.495),
        right_loc=(-0.088, -0.392, 0.495),
        radius=0.064,
        style="standard",
        brow=False,
        highlight=True,
        sclera_outline=0.0,
    )
    # 6 Additional Gleaming Arachnid Cluster Eye Beads (4 lateral + 2 upper-brow!) -> iconic 8-eye spider look!
    extra_spider_eyes = []
    cluster_specs = [
        # (x, y, z, r) — mirrored across X!
        (+0.172, -0.348, 0.515, 0.038),   # Mid-outer upper eye
        (+0.196, -0.312, 0.445, 0.030),   # Outer-lower eye
        (+0.056, -0.365, 0.578, 0.026),   # Upper-brow crown eye
    ]
    for ei, (ex, ey, ez, er) in enumerate(cluster_specs):
        for side, stag in ((+1.0, "L"), (-1.0, "R")):
            ep = Vector((side * ex, ey, ez))
            extra_spider_eyes.append(
                make_uv_sphere(
                    f"Spider_SubEye_{ei}_{stag}",
                    mats["Mat_EyeIris"],
                    loc=ep,
                    r=er,
                    scale=(1.0, 0.72, 1.0),
                    segs=10,
                    rings=6,
                    outline_weight=0.0,
                )
            )
            extra_spider_eyes.append(
                make_uv_sphere(
                    f"Spider_SubHi_{ei}_{stag}",
                    mats["Mat_EyeHighlight"],
                    loc=ep + Vector((-side * er * 0.25, -er * 0.62, +er * 0.25)),
                    r=er * 0.34,
                    segs=8,
                    rings=6,
                    outline_weight=0.0,
                )
            )

    # Gleaming curved white chelicerae fangs (`Mat_Bone`)!
    fang_l = make_horn_or_fang(
        "Spider_Fang_L",
        mats["Mat_Bone"],
        (+0.082, -0.388, 0.378),
        (-0.025, -0.055, -0.140),
        base_r=0.042,
        tip_r=0.006,
        curve_mid=(+0.028, -0.030, -0.020),
        segs=9,
        steps=6,
        outline_weight=0.88,
    )
    fang_r = mirror_x(fang_l, "Spider_Fang_R")

    # Front pedipalp feelers (`Pincer_L_0` / `Pincer_R_0`) flanking the fangs!
    palp_l = make_tube(
        "Spider_Palp_L",
        mats["Mat_Primary"],
        [(+0.17, -0.30, 0.40), (+0.29, -0.44, 0.46), (+0.25, -0.53, 0.32)],
        [0.034, 0.028, 0.022],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.17, -0.30, 0.40), inner_r=0.02, outer_r=0.07),
    )
    palp_r = mirror_x(palp_l, "Spider_Palp_R")

    # 3. ALL 8 DRAMATIC HIGH-ARCHED SPINY SPIDER LEGS (4 per side, arching up to z ~ 0.78 then plunging to z=0.002!)
    leg_l0 = _make_jointed_bug_leg("Spider_Leg_L0", mats["Mat_Primary"], mats["Mat_Secondary"], (+0.18, -0.22, 0.44), (+0.48, -0.44, 0.74), (+0.58, -0.48, 0.002), 0.036, 0.024)
    leg_l1 = _make_jointed_bug_leg("Spider_Leg_L1", mats["Mat_Primary"], mats["Mat_Secondary"], (+0.22, -0.06, 0.44), (+0.58, -0.14, 0.80), (+0.68, -0.14, 0.002), 0.036, 0.024)
    leg_l2 = _make_jointed_bug_leg("Spider_Leg_L2", mats["Mat_Primary"], mats["Mat_Secondary"], (+0.22, +0.10, 0.46), (+0.56, +0.18, 0.78), (+0.65, +0.24, 0.002), 0.036, 0.024)
    leg_l3 = _make_jointed_bug_leg("Spider_Leg_L3", mats["Mat_Primary"], mats["Mat_Secondary"], (+0.18, +0.26, 0.48), (+0.46, +0.48, 0.72), (+0.52, +0.56, 0.002), 0.036, 0.024)
    leg_r0 = [mirror_x(o, o.name.replace("_L0", "_R0")) for o in leg_l0]
    leg_r1 = [mirror_x(o, o.name.replace("_L1", "_R1")) for o in leg_l1]
    leg_r2 = [mirror_x(o, o.name.replace("_L2", "_R2")) for o in leg_l2]
    leg_r3 = [mirror_x(o, o.name.replace("_L3", "_R3")) for o in leg_l3]

    # 4. Sculpted Silk Strand & Dangling Trap-Bomb Orb (poised cleanly off viewer's right-flank so visible from ALL angles!)
    bomb_c = Vector((+0.56, +0.14, 0.86))
    silk_line = make_tube(
        "Spider_SilkLine",
        mats["Mat_Detail2"],
        [(+0.04, +0.58, 0.60), (+0.34, +0.44, 0.82), (+0.54, +0.16, 0.96)],
        [0.015, 0.013, 0.013],
        segs=7,
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    bomb_orb = make_uv_sphere("Spider_BombOrb", mats["Mat_Detail"], loc=bomb_c, r=0.118, segs=14, rings=10, outline_weight=0.95)
    bomb_band_pts = [(bomb_c.x + math.cos(a) * 0.122, bomb_c.y + math.sin(a) * 0.122, bomb_c.z) for a in (k * math.tau / 16.0 for k in range(16))]
    bomb_band = make_tube("Spider_BombBand", mats["Mat_Accent"], bomb_band_pts, 0.018, segs=6, closed=True, outline_weight=0.0)
    bomb_cap = make_cylinder("Spider_BombCap", mats["Mat_Secondary"], loc=bomb_c + Vector((0.0, 0.0, 0.122)), r_bot=0.042, r_top=0.038, depth=0.040, segs=10, bevel=0.006, outline_weight=0.85)
    bomb_fuse = make_tube(
        "Spider_BombFuse",
        mats["Mat_Ink"],
        [bomb_c + Vector((0.0, 0.0, 0.138)), bomb_c + Vector((+0.04, -0.02, 0.20)), bomb_c + Vector((+0.07, -0.01, 0.24))],
        [0.014, 0.012, 0.010],
        segs=6,
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    bomb_sparks = _make_spark_star("Spider_BombSpark", mats["Mat_Glow"], loc=bomb_c + Vector((+0.08, -0.01, 0.265)), outer_r=0.080, inner_r=0.030, tips=6, depth=0.024)
    bomb_objs = [silk_line, bomb_orb, bomb_band, bomb_cap, bomb_fuse, *bomb_sparks]

    # 5. Armature & Skinning (`pincer_bug` + extra Leg_L3/Leg_R3!)
    arm_obj = build_enemy_armature(
        "pincer_bug",
        name="TrapWeaver_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Body": ((0.0, +0.08, 0.48), (0.0, -0.18, 0.45)),
            "Head": ((0.0, -0.18, 0.45), (0.0, -0.44, 0.45)),
            "Pincer_L_0": ((+0.17, -0.30, 0.40), (+0.26, -0.52, 0.34)),
            "Pincer_R_0": ((-0.17, -0.30, 0.40), (-0.26, -0.52, 0.34)),
            "Leg_L0": ((+0.18, -0.22, 0.44), (+0.58, -0.48, 0.02)),
            "Leg_L1": ((+0.22, -0.06, 0.44), (+0.68, -0.14, 0.02)),
            "Leg_L2": ((+0.22, +0.10, 0.46), (+0.65, +0.24, 0.02)),
            "Leg_R0": ((-0.18, -0.22, 0.44), (-0.58, -0.48, 0.02)),
            "Leg_R1": ((-0.22, -0.06, 0.44), (-0.68, -0.14, 0.02)),
            "Leg_R2": ((-0.22, +0.10, 0.46), (-0.65, +0.24, 0.02)),
            "Tail_0": ((+0.04, +0.58, 0.60), (+0.56, +0.14, 0.86)),
        },
        extra_bones=[
            ("Leg_L3", "Body", (+0.18, +0.26, 0.48), (+0.52, +0.56, 0.02)),
            ("Leg_R3", "Body", (-0.18, +0.26, 0.48), (-0.52, +0.56, 0.02)),
        ],
        hover=False,
    )

    bind_rigid([abdomen, abd_sheen, *hg_front, *hg_back, spinneret], arm_obj, "Body")
    bind_rigid([head, *main_eyes, *extra_spider_eyes, fang_l, fang_r], arm_obj, "Head")
    bind_rigid([palp_l], arm_obj, "Pincer_L_0")
    bind_rigid([palp_r], arm_obj, "Pincer_R_0")
    bind_rigid(leg_l0, arm_obj, "Leg_L0")
    bind_rigid(leg_l1, arm_obj, "Leg_L1")
    bind_rigid(leg_l2, arm_obj, "Leg_L2")
    bind_rigid(leg_l3, arm_obj, "Leg_L3")
    bind_rigid(leg_r0, arm_obj, "Leg_R0")
    bind_rigid(leg_r1, arm_obj, "Leg_R1")
    bind_rigid(leg_r2, arm_obj, "Leg_R2")
    bind_rigid(leg_r3, arm_obj, "Leg_R3")
    bind_rigid(bomb_objs, arm_obj, "Tail_0")

    bake_enemy_animations(
        arm_obj,
        body_plan="pincer_bug",
        hover=False,
        anim_cfg={"amp": 0.85},
        custom_pose_fn=lambda a, c, t: _dampen_pincer_tail(a, c, t, factor=0.28),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# SHARED 3-SEGMENT ANT CHASSIS HELPER (4 DISTINCT CASTES!)
# ============================================================================

def _build_ant_anatomy(
    prefix,
    mats,
    head_c=(0.0, -0.18, 0.88),
    head_r=(0.24, 0.22, 0.21),
    thorax_c=(0.0, -0.02, 0.50),
    thorax_r=(0.185, 0.205, 0.195),
    gaster_c=(0.0, +0.34, 0.42),
    gaster_r=(0.215, 0.255, 0.205),
    eye_r=0.064,
    brow_deg=14.0,
    ant_height=0.28,
    ant_tip_mat=None,
    leg_mat=None,
    mandible_mat=None,
    mandible_scale=1.0,
    mandible_serrated=False,
    leg_spread=1.0,
):
    """
    Build crisp, unmistakable 3-segment ant anatomy (Head + Thorax + Gaster + 6 agile jointed legs
    planted on z=0.002 + elbowed antennae + snapping pincer mandibles!).
    Returns dict of mesh lists ready for caste-specific armor/props/wings and `pincer_bug` skinning!
    """
    hc, tc, gc = Vector(head_c), Vector(thorax_c), Vector(gaster_c)
    leg_m = leg_mat or mats.get("Mat_Dark") or mats["Mat_PrimaryDark"]
    tip_m = ant_tip_mat or mats["Mat_Primary"]
    mand_m = mandible_mat or mats["Mat_PrimaryDark"]

    # 1. Head
    head = make_ellipsoid(
        f"{prefix}_Head",
        mats["Mat_Primary"],
        loc=hc,
        radii=head_r,
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.06 if d.z > 0.1 else 0.90),
            p.y * (1.06 if d.y < 0 else 0.96),
            p.z,
        )),
    )
    # Expressive ant eyes
    eyes = make_eye_set(
        f"{prefix}_Eye",
        mats,
        left_loc=(+head_r[0] * 0.50, hc.y - head_r[1] * 0.90, hc.z + head_r[2] * 0.06),
        right_loc=(-head_r[0] * 0.50, hc.y - head_r[1] * 0.90, hc.z + head_r[2] * 0.06),
        radius=eye_r,
        style="angry" if brow_deg >= 14.0 else "standard",
        brow=(brow_deg > 0.0),
        brow_angle_deg=brow_deg,
        highlight=True,
        sclera_outline=0.40,
    )

    # Bent elbowed insect antennae with rounded club tips!
    ant_root_l = Vector((+head_r[0] * 0.42, hc.y - head_r[1] * 0.35, hc.z + head_r[2] * 0.86))
    ant_elbow_l = ant_root_l + Vector((+0.13, -0.06, +ant_height * 0.78))
    ant_tip_l = ant_elbow_l + Vector((+0.16, -0.14, -ant_height * 0.18))
    ant_tube_l = make_tube(
        f"{prefix}_Antenna_L",
        leg_m,
        [ant_root_l, ant_elbow_l, ant_tip_l],
        [0.022, 0.018, 0.015],
        segs=8,
        outline_weight=root_fade_weight(ant_root_l, inner_r=0.015, outer_r=0.05),
    )
    ant_bulb_l = make_uv_sphere(f"{prefix}_AntTip_L", tip_m, loc=ant_tip_l, r=0.032, segs=10, rings=6, outline_weight=0.82)
    ant_l = [ant_tube_l, ant_bulb_l]
    ant_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in ant_l]

    # Snapping Mandibles curving naturally INWARD like fierce insect pincer jaws (never sticking out like a bird beak!)
    m_base_l = Vector((+head_r[0] * 0.56, hc.y - head_r[1] * 0.62, hc.z - head_r[2] * 0.56))
    mand_l_parts = [
        make_horn_or_fang(
            f"{prefix}_Mandible_L",
            mand_m,
            m_base_l,
            (-0.105 * mandible_scale, -0.095 * mandible_scale, -0.135 * mandible_scale),
            base_r=0.044 * mandible_scale,
            tip_r=0.008 * mandible_scale,
            curve_mid=(+0.088 * mandible_scale, -0.042 * mandible_scale, -0.025 * mandible_scale),
            segs=9,
            steps=6,
            outline_weight=0.95,
        )
    ]
    if mandible_serrated:
        # Fierce inner serrated steel jaw teeth for Soldier Ant's massive crushing mandibles!
        for ti, (tx, ty, tz) in enumerate(((+0.012, -0.045, -0.055), (-0.016, -0.070, -0.095))):
            mand_l_parts.append(
                make_horn_or_fang(
                    f"{prefix}_MandTooth_{ti}_L",
                    mand_m,
                    m_base_l + Vector((tx * mandible_scale, ty * mandible_scale, tz * mandible_scale)),
                    (-0.068 * mandible_scale, -0.010, -0.008),
                    base_r=0.022 * mandible_scale,
                    tip_r=0.005,
                    curve_mid=(0.0, 0.0, 0.006),
                    segs=7,
                    steps=3,
                    outline_weight=0.85,
                )
            )
    mand_r_parts = [mirror_x(o, o.name.replace("_L", "_R")) for o in mand_l_parts]

    # 2. Thorax + slender waist petiole + plump segmented Gaster!
    thorax = make_ellipsoid(
        f"{prefix}_Thorax",
        mats["Mat_Primary"],
        loc=tc,
        radii=thorax_r,
        rot=(0.32, 0.0, 0.0),
        cuts=3,
    )
    neck_join = make_cylinder(
        f"{prefix}_Neck",
        mats["Mat_PrimaryDark"],
        loc=(0.0, (tc.y + hc.y) * 0.5, (tc.z + hc.z) * 0.5),
        r_bot=thorax_r[0] * 0.52,
        r_top=head_r[0] * 0.42,
        depth=max(0.12, (hc - tc).length * 0.55),
        rot=(math.radians(22.0), 0.0, 0.0),
        segs=10,
        outline_weight=0.75,
    )
    petiole = make_ellipsoid(
        f"{prefix}_Petiole",
        mats["Mat_PrimaryDark"],
        loc=(0.0, (tc.y + gc.y) * 0.5, (tc.z + gc.z) * 0.5),
        radii=(0.072, 0.095, 0.068),
        cuts=2,
        outline_weight=0.82,
    )
    gaster = make_ellipsoid(
        f"{prefix}_Gaster",
        mats["Mat_PrimaryDark"],
        loc=gc,
        radii=gaster_r,
        rot=(-0.22, 0.0, 0.0),
        cuts=3,
        deform_fn=lambda p, d: Vector((p.x * (0.85 if d.y > 0.5 else 1.04), p.y * (1.12 if d.y > 0 else 0.94), p.z)),
    )

    # 3. Six agile jointed ant legs (front, middle, hind — all planted squarely on z = 0.002!)
    ls = leg_spread
    leg_l0 = _make_jointed_bug_leg(
        f"{prefix}_Leg_L0", leg_m, mats["Mat_PrimaryDark"],
        (+thorax_r[0] * 0.78, tc.y - 0.10, tc.z - 0.08),
        (+0.34 * ls, tc.y - 0.24, 0.34),
        (+0.30 * ls, tc.y - 0.34, 0.002),
        0.028, 0.021,
    )
    leg_l1 = _make_jointed_bug_leg(
        f"{prefix}_Leg_L1", leg_m, mats["Mat_PrimaryDark"],
        (+thorax_r[0] * 0.88, tc.y + 0.02, tc.z - 0.08),
        (+0.42 * ls, tc.y + 0.04, 0.36),
        (+0.46 * ls, tc.y + 0.04, 0.002),
        0.028, 0.021,
    )
    leg_l2 = _make_jointed_bug_leg(
        f"{prefix}_Leg_L2", leg_m, mats["Mat_PrimaryDark"],
        (+thorax_r[0] * 0.75, tc.y + 0.14, tc.z - 0.08),
        (+0.40 * ls, tc.y + 0.30, 0.36),
        (+0.44 * ls, tc.y + 0.42, 0.002),
        0.028, 0.021,
    )
    leg_r0 = [mirror_x(o, o.name.replace("_L0", "_R0")) for o in leg_l0]
    leg_r1 = [mirror_x(o, o.name.replace("_L1", "_R1")) for o in leg_l1]
    leg_r2 = [mirror_x(o, o.name.replace("_L2", "_R2")) for o in leg_l2]

    return {
        "head": [head, *eyes, *ant_l, *ant_r],
        "thorax": [thorax, neck_join, petiole],
        "gaster": [gaster],
        "mand_l": mand_l_parts,
        "mand_r": mand_r_parts,
        "m_base_l": m_base_l,
        "legs": (leg_l0, leg_l1, leg_l2, leg_r0, leg_r1, leg_r2),
    }


def _skin_and_bake_ant(name, parts, extra_head, extra_thorax, extra_gaster, extra_wing_l=None, extra_wing_r=None, head_c=(0.0, -0.18, 0.88), thorax_c=(0.0, -0.02, 0.50), gaster_c=(0.0, +0.34, 0.42)):
    """Shared `pincer_bug` armature builder, binder, and damped-gaster NLA baker for all 4 ant castes."""
    mbl = parts["m_base_l"]
    arm_obj = build_enemy_armature(
        "pincer_bug",
        name=f"{name}_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Body": ((0.0, thorax_c[1] + 0.06, thorax_c[2] - 0.04), (0.0, thorax_c[1] - 0.10, thorax_c[2] + 0.18)),
            "Head": ((0.0, head_c[1] + 0.06, head_c[2] - 0.14), (0.0, head_c[1] - 0.22, head_c[2] + 0.14)),
            "Pincer_L_0": ((+mbl.x, mbl.y, mbl.z), (+mbl.x * 0.7, mbl.y - 0.18, mbl.z - 0.12)),
            "Pincer_R_0": ((-mbl.x, mbl.y, mbl.z), (-mbl.x * 0.7, mbl.y - 0.18, mbl.z - 0.12)),
            "Leg_L0": ((+0.15, thorax_c[1] - 0.10, thorax_c[2] - 0.08), (+0.30, thorax_c[1] - 0.34, 0.02)),
            "Leg_L1": ((+0.16, thorax_c[1] + 0.02, thorax_c[2] - 0.08), (+0.46, thorax_c[1] + 0.04, 0.02)),
            "Leg_L2": ((+0.14, thorax_c[1] + 0.14, thorax_c[2] - 0.08), (+0.44, thorax_c[1] + 0.42, 0.02)),
            "Leg_R0": ((-0.15, thorax_c[1] - 0.10, thorax_c[2] - 0.08), (-0.30, thorax_c[1] - 0.34, 0.02)),
            "Leg_R1": ((-0.16, thorax_c[1] + 0.02, thorax_c[2] - 0.08), (-0.46, thorax_c[1] + 0.04, 0.02)),
            "Leg_R2": ((-0.14, thorax_c[1] + 0.14, thorax_c[2] - 0.08), (-0.44, thorax_c[1] + 0.42, 0.02)),
            "Tail_0": ((0.0, (thorax_c[1] + gaster_c[1]) * 0.5, (thorax_c[2] + gaster_c[2]) * 0.5), (0.0, gaster_c[1] + 0.24, gaster_c[2] + 0.05)),
            "Wing_L": ((+0.12, thorax_c[1] + 0.04, thorax_c[2] + 0.16), (+0.52, thorax_c[1] + 0.26, thorax_c[2] + 0.38)),
            "Wing_R": ((-0.12, thorax_c[1] + 0.04, thorax_c[2] + 0.16), (-0.52, thorax_c[1] + 0.26, thorax_c[2] + 0.38)),
        },
        hover=False,
    )

    bind_rigid([*parts["head"], *extra_head], arm_obj, "Head")
    bind_rigid([*parts["thorax"], *extra_thorax], arm_obj, "Body")
    bind_rigid([*parts["gaster"], *extra_gaster], arm_obj, "Tail_0")
    bind_rigid(parts["mand_l"], arm_obj, "Pincer_L_0")
    bind_rigid(parts["mand_r"], arm_obj, "Pincer_R_0")
    leg_l0, leg_l1, leg_l2, leg_r0, leg_r1, leg_r2 = parts["legs"]
    bind_rigid(leg_l0, arm_obj, "Leg_L0")
    bind_rigid(leg_l1, arm_obj, "Leg_L1")
    bind_rigid(leg_l2, arm_obj, "Leg_L2")
    bind_rigid(leg_r0, arm_obj, "Leg_R0")
    bind_rigid(leg_r1, arm_obj, "Leg_R1")
    bind_rigid(leg_r2, arm_obj, "Leg_R2")
    if extra_wing_l:
        bind_rigid(extra_wing_l, arm_obj, "Wing_L")
    if extra_wing_r:
        bind_rigid(extra_wing_r, arm_obj, "Wing_R")

    # Dampen jaw swing & gaster pitch nicely so mandibles snap crisply inward without detaching from the face!
    def _ant_pose(arm, clip_name, t):
        _dampen_pincer_tail(arm, clip_name, t, factor=0.22)
        for bn in ("Pincer_L_0", "Pincer_R_0"):
            if bn in arm.pose.bones:
                q = arm.pose.bones[bn].rotation_quaternion
                arm.pose.bones[bn].rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q, 0.48)

    bake_enemy_animations(arm_obj, body_plan="pincer_bug", hover=False, anim_cfg={"amp": 0.90}, custom_pose_fn=_ant_pose)
    return arm_obj


# ============================================================================
# 11. SWARMING ANTS (`swarming-ants.glb`) — Crimson Fire-Ant Commando + TNT Pack!
# ============================================================================

def build_swarming_ants(out_path):
    """
    Fierce crimson fire-ant demolition commando (`AntRig variant='swarm'`):
      - Crimson-red fire-ant chitin (`#B91C1C` / `#7F1D1D`) with dark charcoal commando headband & back ties
      - Crossed black commando X-harness with golden center buckle
      - Bundled red TNT dynamite sticks strapped across its raised gaster with ticking cream stopwatch dial
        and blazing 3D yellow star-spark fuse (`Mat_Glow`)!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#B91C1C",       # Fierce crimson fire-ant head & thorax
        "Mat_PrimaryDark": "#7F1D1D",   # Deep crimson gaster & mandibles
        "Mat_Dark": "#1E293B",          # Charcoal commando headband, X-harness, tape & legs
        "Mat_Accent": "#EF4444",        # Bright red TNT dynamite sticks & red clock hands
        "Mat_Secondary": "#FACC15",     # Gold harness buckle & stopwatch bezel
        "Mat_Detail": "#FFFBEB",        # Cream ticking clock dial
        "Mat_Glow": "#FFDE00",          # Blazing yellow TNT fuse spark!
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#FACC15",       # Fierce yellow fire-ant eyes
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    head_c = (0.0, -0.18, 0.88)
    thorax_c = (0.0, -0.02, 0.50)
    gaster_c = (0.0, +0.34, 0.44)

    parts = _build_ant_anatomy(
        "SwarmAnt",
        mats,
        head_c=head_c,
        head_r=(0.24, 0.22, 0.205),
        thorax_c=thorax_c,
        thorax_r=(0.185, 0.200, 0.195),
        gaster_c=gaster_c,
        gaster_r=(0.215, 0.255, 0.205),
        eye_r=0.064,
        brow_deg=18.0,
        ant_height=0.25,
        ant_tip_mat=mats["Mat_Primary"],
        leg_mat=mats["Mat_Dark"],
        mandible_mat=mats["Mat_PrimaryDark"],
        mandible_scale=1.05,
    )

    # 1. Dark Charcoal Commando Headband + Fluttering Back Ribbon Ties!
    hb_profile = [(0.238, 0.942), (0.250, 0.960), (0.246, 0.998), (0.230, 1.016)]
    headband = make_lathe(
        "SwarmAnt_Headband",
        mats["Mat_Dark"],
        hb_profile,
        loc=(0.0, -0.18, 0.0),
        segs=18,
        sx=1.02,
        sy=0.95,
        cap_bottom=False,
        cap_top=False,
        outline_weight=0.92,
    )
    hb_knot = make_uv_sphere("SwarmAnt_HBKnot", mats["Mat_Dark"], loc=(0.0, +0.055, 0.975), r=0.044, segs=10, rings=8, outline_weight=0.88)
    hb_tie_l = make_tube(
        "SwarmAnt_HBTie_L",
        mats["Mat_Dark"],
        [(+0.02, +0.075, 0.975), (+0.13, +0.165, 0.935), (+0.21, +0.235, 0.855)],
        [0.026, 0.028, 0.016],
        segs=8,
        scale_xy=(1.2, 0.45),
        smooth_subdivs=1,
        outline_weight=0.85,
    )
    hb_tie_r = make_tube(
        "SwarmAnt_HBTie_R",
        mats["Mat_Dark"],
        [(-0.02, +0.075, 0.975), (-0.11, +0.175, 0.905), (-0.17, +0.255, 0.815)],
        [0.024, 0.026, 0.015],
        segs=8,
        scale_xy=(1.2, 0.45),
        smooth_subdivs=1,
        outline_weight=0.85,
    )
    extra_head = [headband, hb_knot, hb_tie_l, hb_tie_r]

    # 2. Crossed Black Commando X-Harness + Gleaming Gold Center Buckle on Chest!
    strap_1 = make_tube(
        "SwarmAnt_Strap1",
        mats["Mat_Dark"],
        [(-0.14, -0.14, 0.62), (0.0, -0.225, 0.50), (+0.14, -0.14, 0.38)],
        0.022,
        segs=8,
        scale_xy=(0.65, 1.0),
        outline_weight=0.0,
    )
    strap_2 = make_tube(
        "SwarmAnt_Strap2",
        mats["Mat_Dark"],
        [(+0.14, -0.14, 0.62), (0.0, -0.225, 0.50), (-0.14, -0.14, 0.38)],
        0.022,
        segs=8,
        scale_xy=(0.65, 1.0),
        outline_weight=0.0,
    )
    buckle = make_box(
        "SwarmAnt_Buckle",
        mats["Mat_Secondary"],
        loc=(0.0, -0.232, 0.50),
        size=(0.095, 0.032, 0.082),
        bevel=0.008,
        outline_weight=0.72,
    )
    extra_thorax = [strap_1, strap_2, buckle]

    # 3. ICONIC BUNDLED RED TNT DYNAMITE PACK + TICKING CLOCK DIAL + BLAZING SPARK FUSE ON GASTER!
    # Angled slightly high & right (+X) so sizzling red TNT + yellow star-spark peek dramatically even in FRONT 0°!
    tnt_base = Vector((+0.12, +0.30, 0.72))
    extra_gaster = []
    # 3 bundled bright red cylindrical TNT sticks strapped across the gaster!
    stick_offsets = [(-0.052, +0.02, -0.02), (+0.052, +0.02, -0.02), (0.0, +0.02, +0.062)]
    for si, (ox, oy, oz) in enumerate(stick_offsets):
        extra_gaster.append(
            make_cylinder(
                f"SwarmAnt_TNT_{si}",
                mats["Mat_Accent"],
                loc=tnt_base + Vector((ox, oy, oz)),
                r_bot=0.052,
                r_top=0.052,
                depth=0.34,
                rot=(math.radians(90.0), 0.0, 0.0),
                segs=12,
                bevel=0.008,
                outline_weight=0.95,
            )
        )
    # 2 black commando binding tape rings clamping the TNT bundle!
    for ti, ty in enumerate((-0.075, +0.095)):
        tape_pts = []
        for k in range(14):
            ang = (k / 14.0) * math.tau
            tape_pts.append((tnt_base.x + math.cos(ang) * 0.118, tnt_base.y + ty, tnt_base.z + 0.02 + math.sin(ang) * 0.098))
        extra_gaster.append(
            make_tube(f"SwarmAnt_TNTTape_{ti}", mats["Mat_Dark"], tape_pts, 0.016, segs=6, closed=True, outline_weight=0.0)
        )
    # Ticking stopwatch clock dial mounted on viewer-right side (+X) AND top of TNT pack!
    for dtag, dloc, drot in (
        ("Side", tnt_base + Vector((+0.115, +0.02, +0.02)), (0.0, math.radians(90.0), 0.0)),
        ("Top", tnt_base + Vector((0.0, -0.02, +0.120)), (math.radians(-18.0), 0.0, 0.0)),
    ):
        extra_gaster.append(
            make_cylinder(f"SwarmAnt_ClockCase_{dtag}", mats["Mat_Secondary"], loc=dloc, r_bot=0.074, r_top=0.074, depth=0.026, rot=drot, segs=14, bevel=0.005, outline_weight=0.82)
        )
        nrm = (Euler(drot, "XYZ").to_matrix() @ Vector((0.0, 0.0, 1.0))).normalized()
        extra_gaster.append(
            make_cylinder(f"SwarmAnt_ClockFace_{dtag}", mats["Mat_Detail"], loc=dloc + nrm * 0.013, r_bot=0.056, r_top=0.056, depth=0.008, rot=drot, segs=14, outline_weight=0.0)
        )
        extra_gaster.append(
            make_box(f"SwarmAnt_ClockHand_{dtag}", mats["Mat_Accent"], loc=dloc + nrm * 0.019, size=(0.012, 0.044, 0.010), rot=drot, bevel=0.0, outline_weight=0.0)
        )

    # Sizzling TNT fuse arching high above the pack + blazing 3D yellow star-spark peeking proudly over shoulder!
    tnt_fuse = make_tube(
        "SwarmAnt_Fuse",
        mats["Mat_Ink"],
        [tnt_base + Vector((+0.04, +0.14, +0.08)), tnt_base + Vector((+0.13, +0.18, +0.24)), tnt_base + Vector((+0.16, +0.12, +0.36))],
        [0.016, 0.014, 0.012],
        segs=7,
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    tnt_sparks = _make_spark_star("SwarmAnt_Spark", mats["Mat_Glow"], loc=tnt_base + Vector((+0.16, +0.12, +0.395)), outer_r=0.102, inner_r=0.038, tips=6, depth=0.028)
    extra_gaster.extend([tnt_fuse, *tnt_sparks])

    arm_obj = _skin_and_bake_ant("SwarmingAnts", parts, extra_head, extra_thorax, extra_gaster, head_c=head_c, thorax_c=thorax_c, gaster_c=gaster_c)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 12. SCOUT ANT (`scout-ant.glb`) — Nimble Russet Scout + Emerald Neckerchief!
# ============================================================================

def build_scout_ant(out_path):
    """
    Nimble russet-orange woodland scout ant (`AntRig variant='scout'`):
      - Sleek lightweight russet 3-segment ant silhouette (`#C2410C` / `#7C2D12`)
      - Tall inquisitive bent elbowed antennae sweeping high & alert (`z ~ 1.24`)
      - Big bright alert amber eyes, nimble slender legs, snappy dark mandibles
      - Jaunty knotted emerald-green scout neckerchief (`#16A34A`) fastened with a bright yellow slide-ring (`#FFDE00`)!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#C2410C",       # Warm russet-orange woodland scout ant
        "Mat_PrimaryDark": "#7C2D12",   # Deep burnt-umber gaster & mandibles
        "Mat_Secondary": "#16A34A",     # Jaunty emerald-green scout neckerchief!
        "Mat_Accent": "#FFDE00",        # Bright yellow scout neckerchief toggle ring!
        "Mat_Dark": "#431407",          # Slender dark scout legs & antennae
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#F59E0B",       # Alert warm amber eyes
        "Mat_EyePupil": "#161210",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    head_c = (0.0, -0.19, 0.85)
    thorax_c = (0.0, -0.02, 0.48)
    gaster_c = (0.0, +0.34, 0.40)

    parts = _build_ant_anatomy(
        "ScoutAnt",
        mats,
        head_c=head_c,
        head_r=(0.215, 0.205, 0.190),
        thorax_c=thorax_c,
        thorax_r=(0.165, 0.195, 0.175),
        gaster_c=gaster_c,
        gaster_r=(0.190, 0.245, 0.175),
        eye_r=0.068,
        brow_deg=6.0,
        ant_height=0.34,  # Tall expressive inquisitive scout antennae!
        ant_tip_mat=mats["Mat_Primary"],
        leg_mat=mats["Mat_Dark"],
        mandible_mat=mats["Mat_PrimaryDark"],
        mandible_scale=0.90,
        leg_spread=1.06,
    )

    # Jaunty Knotted Emerald-Green Scout Neckerchief draped cleanly around neck + yellow toggle slide ring!
    scarf_pts = []
    for k in range(16):
        ang = (k / 16.0) * math.tau
        scarf_pts.append((math.cos(ang) * 0.178, -0.10 + math.sin(ang) * 0.175, 0.655 - 0.025 * math.sin(ang)))
    scarf_collar = make_tube(
        "ScoutAnt_ScarfCollar",
        mats["Mat_Secondary"],
        scarf_pts,
        0.042,
        segs=10,
        closed=True,
        outline_weight=0.95,
    )
    # Crisp triangular front scout neckerchief V-bib hanging proudly down chest!
    bib_2d = [(-0.165, +0.065), (+0.165, +0.065), (0.0, -0.195)]
    scarf_bib = make_extruded_poly(
        "ScoutAnt_ScarfBib",
        mats["Mat_Secondary"],
        bib_2d,
        depth=0.046,
        plane="XZ",
        loc=(0.0, -0.235, 0.585),
        rot=(math.radians(-16.0), 0.0, 0.0),
        bevel=0.012,
        outline_weight=0.95,
    )
    # Bright yellow scout neckerchief toggle ring right on the front collar knot!
    scarf_ring = make_uv_sphere(
        "ScoutAnt_ScarfRing",
        mats["Mat_Accent"],
        loc=(0.0, -0.268, 0.625),
        r=0.046,
        scale=(1.1, 0.72, 1.1),
        segs=12,
        rings=8,
        outline_weight=0.85,
    )
    # Rear folded emerald neckerchief triangle drape on back of shoulders (`BACK 180°` charm!)
    scarf_back = make_extruded_poly(
        "ScoutAnt_ScarfBack",
        mats["Mat_Secondary"],
        [(-0.145, +0.055), (+0.145, +0.055), (0.0, -0.165)],
        depth=0.040,
        plane="XZ",
        loc=(0.0, +0.105, 0.615),
        rot=(math.radians(+26.0), 0.0, 0.0),
        bevel=0.010,
        outline_weight=0.92,
    )
    extra_thorax = [scarf_collar, scarf_bib, scarf_ring, scarf_back]

    # Subtle glossy sheen highlight stripe on scout's gaster (`outline_weight=0.0`)
    extra_gaster = [
        _surface_spot("ScoutAnt_GasterSheen", mats["Mat_Primary"], Vector(gaster_c), (0.190, 0.245, 0.175), (0.0, 0.25, 0.96), spot_r=0.065, depth=0.012, proud=0.005)
    ]

    arm_obj = _skin_and_bake_ant("ScoutAnt", parts, [], extra_thorax, extra_gaster, head_c=head_c, thorax_c=thorax_c, gaster_c=gaster_c)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 13. SOLDIER ANT (`soldier-ant.glb`) — Legionnaire Helmet + MASSIVE Mandibles!
# ============================================================================

def build_soldier_ant(out_path):
    """
    Heavy armored dark-bronze legionnaire ant (`AntRig variant='soldier'`):
      - Broad armored warrior body & OVERSIZED heavy ant head (`#78350F` / `#451A03`)
      - Riveted steel Roman legionnaire helmet (`#64748B` + `#CBD5E1` V-brow guard) crowned with
        a bold crimson horsehair Roman crest brush (`#DC2626`)!
      - Steel chest X-harness (`#94A3B8`) with gleaming gold boss (`#F59E0B`), fierce red soldier eyes
      - MASSIVE oversized serrated steel pincer mandibles (`#CBD5E1`) ready to crush!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#78350F",       # Dark bronze armored soldier chitin
        "Mat_PrimaryDark": "#451A03",   # Deep umber gaster & legs
        "Mat_Armor": "#64748B",         # Riveted steel Roman legionnaire helmet dome
        "Mat_Secondary": "#94A3B8",     # Steel chest X-harness & shoulder plates
        "Mat_Detail": "#CBD5E1",        # Polished steel brow visor & MASSIVE serrated mandibles!
        "Mat_Accent": "#DC2626",        # Crimson Roman horsehair helmet crest plume!
        "Mat_Detail2": "#F59E0B",       # Gold legionnaire chest medallion boss
        "Mat_Dark": "#291810",          # Heavy armored legs & stubby war antennae
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#EF4444",       # Fierce crimson soldier eyes
        "Mat_EyePupil": "#160C0C",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    head_c = (0.0, -0.19, 0.89)
    thorax_c = (0.0, -0.02, 0.50)
    gaster_c = (0.0, +0.34, 0.43)

    parts = _build_ant_anatomy(
        "SoldierAnt",
        mats,
        head_c=head_c,
        head_r=(0.275, 0.255, 0.225),   # Oversized broad soldier head!
        thorax_c=thorax_c,
        thorax_r=(0.210, 0.215, 0.205),
        gaster_c=gaster_c,
        gaster_r=(0.210, 0.245, 0.195),
        eye_r=0.062,
        brow_deg=22.0,
        ant_height=0.22,
        ant_tip_mat=mats["Mat_Detail"],
        leg_mat=mats["Mat_Dark"],
        mandible_mat=mats["Mat_Detail"],  # Gleaming steel-plated jaws!
        mandible_scale=1.48,              # MASSIVE snapping warrior mandibles!
        mandible_serrated=True,
        leg_spread=1.08,
    )

    # 1. RIVETED STEEL ROMAN LEGIONNAIRE HELMET + V-BROW VISOR + CRIMSON HORSEHAIR CREST PLUME!
    helm_profile = [
        (0.285, 0.935),
        (0.296, 0.990),
        (0.278, 1.065),
        (0.225, 1.125),
        (0.135, 1.162),
        (0.001, 1.175),
    ]
    helm_dome = make_lathe(
        "SoldierAnt_Helm",
        mats["Mat_Armor"],
        helm_profile,
        loc=(0.0, -0.19, 0.0),
        segs=18,
        sx=1.02,
        sy=0.98,
        cap_bottom=False,
        cap_top=True,
        outline_weight=0.98,
    )
    # Sculpted gleaming steel V-brow visor rim wrapping cleanly around front of helmet!
    brow_pts = [
        (-0.295, -0.16, 0.955),
        (-0.220, -0.37, 0.950),
        (0.0, -0.455, 0.905),
        (+0.220, -0.37, 0.950),
        (+0.295, -0.16, 0.955),
    ]
    helm_visor = make_tube("SoldierAnt_Visor", mats["Mat_Detail"], brow_pts, 0.032, segs=8, smooth_subdivs=1, outline_weight=0.90)

    # Steel cheek guards flanking sides of face (`Mat_Armor`)
    cheek_guard_l = make_extruded_poly(
        "SoldierAnt_CheekGuard_L",
        mats["Mat_Armor"],
        [(-0.06, +0.08), (+0.07, +0.08), (+0.06, -0.11), (-0.04, -0.09)],
        depth=0.042,
        plane="YZ",
        loc=(+0.278, -0.22, 0.855),
        rot=(0.0, math.radians(-10.0), 0.0),
        bevel=0.008,
        outline_weight=0.88,
    )
    cheek_guard_r = mirror_x(cheek_guard_l, "SoldierAnt_CheekGuard_R")

    # Steel rivets along helmet brow (`outline_weight=0.0`)
    helm_rivets = []
    for ri, deg in enumerate((-62.0, -30.0, +30.0, +62.0)):
        ang = math.radians(deg)
        rp = Vector((math.sin(ang) * 0.292, -0.19 - math.cos(ang) * 0.280, 1.005))
        rn = Vector((math.sin(ang), -math.cos(ang), 0.28)).normalized()
        helm_rivets.append(_orient_disc(rp, rn, 0.022, thickness=0.014, mat=mats["Mat_Detail"], name=f"SoldierAnt_Rivet_{ri}", segs=8))

    # BOLD CRIMSON ROMAN HORSEHAIR CREST PLUME arching front-to-back across crown (reaches z ~ 1.33!)
    crest_base = make_box(
        "SoldierAnt_CrestMount",
        mats["Mat_Detail2"],
        loc=(0.0, -0.19, 1.175),
        size=(0.056, 0.26, 0.055),
        bevel=0.008,
        outline_weight=0.85,
    )
    crest_2d = [
        (-0.22, -0.02),
        (-0.27, +0.06),
        (-0.20, +0.16),
        (-0.04, +0.19),
        (+0.14, +0.17),
        (+0.28, +0.09),
        (+0.30, -0.04),
        (+0.22, -0.08),
        (+0.16, +0.02),
        (-0.14, +0.02),
    ]
    crest_plume = make_extruded_poly(
        "SoldierAnt_CrestPlume",
        mats["Mat_Accent"],
        crest_2d,
        depth=0.118,
        plane="YZ",
        loc=(0.0, -0.19, 1.215),
        bevel=0.022,
        outline_weight=0.96,
    )
    extra_head = [helm_dome, helm_visor, cheek_guard_l, cheek_guard_r, *helm_rivets, crest_base, crest_plume]

    # 2. Steel Chest X-Harness + Gold Legionnaire Medallion Boss + Armored Shoulder Pads!
    h_strap1 = make_tube("SoldierAnt_Strap1", mats["Mat_Secondary"], [(-0.16, -0.14, 0.63), (0.0, -0.235, 0.50), (+0.16, -0.14, 0.37)], 0.028, segs=8, scale_xy=(0.65, 1.0), outline_weight=0.0)
    h_strap2 = make_tube("SoldierAnt_Strap2", mats["Mat_Secondary"], [(+0.16, -0.14, 0.63), (0.0, -0.235, 0.50), (-0.16, -0.14, 0.37)], 0.028, segs=8, scale_xy=(0.65, 1.0), outline_weight=0.0)
    chest_boss = make_cylinder(
        "SoldierAnt_ChestBoss",
        mats["Mat_Detail2"],
        loc=(0.0, -0.242, 0.505),
        r_bot=0.062,
        r_top=0.054,
        depth=0.032,
        rot=(math.radians(90.0), 0.0, 0.0),
        segs=12,
        bevel=0.006,
        outline_weight=0.80,
    )
    pauldron_l = make_ellipsoid("SoldierAnt_Pauldron_L", mats["Mat_Armor"], loc=(+0.205, -0.04, 0.58), radii=(0.095, 0.125, 0.088), rot=(0.0, 0.35, 0.0), cuts=2, outline_weight=0.90)
    pauldron_r = mirror_x(pauldron_l, "SoldierAnt_Pauldron_R")
    extra_thorax = [h_strap1, h_strap2, chest_boss, pauldron_l, pauldron_r]

    # Steel rear armor strip on gaster (`outline_weight=0.0`)
    extra_gaster = [
        _surface_spot("SoldierAnt_GasterPlate", mats["Mat_Armor"], Vector(gaster_c), (0.210, 0.245, 0.195), (0.0, 0.35, 0.92), spot_r=0.085, depth=0.015, proud=0.006)
    ]

    arm_obj = _skin_and_bake_ant("SoldierAnt", parts, extra_head, extra_thorax, extra_gaster, head_c=head_c, thorax_c=thorax_c, gaster_c=gaster_c)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 14. QUEEN ANT (`queen-ant.glb`) — Royal Crown, Striped Gaster & Pastel Wings!
# ============================================================================

def build_queen_ant(out_path):
    """
    Regal royal-purple Queen Ant (`AntRig variant='queen'`):
      - Tallest, grandest ant caste (`targetHeight: 1.42`) in regal royal purple (`#6B21A8` / `#3B0764`)
      - Gleaming 3-point golden royal crown (`#FFDE00`) inlaid with teal jewel (`#16AA98`), plus gold-tipped antennae
      - Scalloped warm-cream royal Elizabethan collar ruff (`#FEF3C7`) with golden diamond brooch
      - Enlarged regal plump gaster banded with gleaming golden royal stripes (`#FFDE00`)
      - Delicate OPAQUE pastel-lavender royal thorax wings (`Wing_L` & `Wing_R`, `#F3E8FF`) with sculpted
        lilac veins (`#A855F7`) — zero alpha z-sorting issues!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#6B21A8",       # Regal royal purple head & thorax
        "Mat_PrimaryDark": "#3B0764",   # Deep plum enlarged royal gaster & joints
        "Mat_Secondary": "#FFDE00",     # Gleaming golden royal crown & gaster royal stripes
        "Mat_Accent": "#FACC15",        # Gold brooch diamond & gold antenna orb tips
        "Mat_Wing": "#F3E8FF",          # Opaque pastel-lavender royal wings!
        "Mat_Detail2": "#A855F7",       # Sculpted lilac wing veins!
        "Mat_Belly": "#FEF3C7",         # Warm-cream scalloped royal collar ruff
        "Mat_Detail": "#16AA98",        # Teal crown centerpiece jewel
        "Mat_Dark": "#2E1065",          # Sleek royal violet legs & antennae
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#E879F9",       # Luminous royal-orchid eyes
        "Mat_EyePupil": "#160A1E",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    head_c = (0.0, -0.20, 0.94)
    thorax_c = (0.0, -0.02, 0.54)
    gaster_c = (0.0, +0.40, 0.46)

    parts = _build_ant_anatomy(
        "QueenAnt",
        mats,
        head_c=head_c,
        head_r=(0.240, 0.225, 0.210),
        thorax_c=thorax_c,
        thorax_r=(0.195, 0.220, 0.205),
        gaster_c=gaster_c,
        gaster_r=(0.275, 0.345, 0.265),  # Enlarged regal striped queen gaster!
        eye_r=0.066,
        brow_deg=12.0,
        ant_height=0.28,
        ant_tip_mat=mats["Mat_Accent"],  # Golden-orb tipped queen antennae!
        leg_mat=mats["Mat_Dark"],
        mandible_mat=mats["Mat_PrimaryDark"],
        mandible_scale=0.95,
        leg_spread=1.08,
    )

    # 1. GLEAMING 3-POINT GOLDEN ROYAL CROWN + TEAL CENTERPIECE GEM (`z = 1.12 .. 1.42`)!
    crown_ring = make_cylinder(
        "QueenAnt_CrownBand",
        mats["Mat_Secondary"],
        loc=(0.0, -0.20, 1.165),
        r_bot=0.145,
        r_top=0.165,
        depth=0.075,
        segs=16,
        bevel=0.008,
        outline_weight=0.95,
    )
    crown_points = []
    # 5 regal golden crown spires (tallest center front + flanking front L/R + rear L/R for 360° royalty!)
    spire_specs = [
        (0.0, -0.34, 1.185, (0.0, -0.02, +0.235), 0.056),      # Center tall front spire (z ~ 1.42!)
        (+0.135, -0.26, 1.185, (+0.045, -0.01, +0.185), 0.046), # Front-left spire
        (-0.135, -0.26, 1.185, (-0.045, -0.01, +0.185), 0.046), # Front-right spire
        (+0.115, -0.10, 1.185, (+0.035, +0.03, +0.165), 0.042), # Back-left spire
        (-0.115, -0.10, 1.185, (-0.035, +0.03, +0.165), 0.042), # Back-right spire
    ]
    for si, (sx, sy, sz, tip_off, br) in enumerate(spire_specs):
        crown_points.append(
            make_horn_or_fang(
                f"QueenAnt_CrownSpire_{si}",
                mats["Mat_Secondary"],
                (sx, sy, sz),
                tip_off,
                base_r=br,
                tip_r=0.012,
                curve_mid=(0.0, 0.0, 0.01),
                segs=8,
                steps=4,
                outline_weight=0.92,
            )
        )
        # Tiny golden orb finial atop each spire!
        tip_p = Vector((sx, sy, sz)) + Vector(tip_off)
        crown_points.append(
            make_uv_sphere(f"QueenAnt_CrownOrb_{si}", mats["Mat_Accent"], loc=tip_p, r=0.024, segs=8, rings=6, outline_weight=0.75)
        )
    # Gleaming teal crown jewel inlaid prominently at front center of crown!
    crown_gem = make_uv_sphere(
        "QueenAnt_CrownGem",
        mats["Mat_Detail"],
        loc=(0.0, -0.358, 1.215),
        r=0.048,
        scale=(0.88, 0.55, 1.15),
        segs=12,
        rings=8,
        outline_weight=0.55,
    )
    extra_head = [crown_ring, *crown_points, crown_gem]

    # 2. Scalloped Warm-Cream Elizabethan Royal Neck Collar Ruff + Golden Diamond Brooch!
    ruff_objs = []
    n_ruff = 10
    for ri in range(n_ruff):
        ang = (ri / float(n_ruff)) * math.tau
        rx_p = math.cos(ang) * 0.215
        ry_p = -0.10 + math.sin(ang) * 0.195
        ruff_objs.append(
            make_ellipsoid(
                f"QueenAnt_Ruff_{ri}",
                mats["Mat_Belly"],
                loc=(rx_p, ry_p, 0.725 - 0.025 * math.sin(ang)),
                radii=(0.072, 0.072, 0.056),
                cuts=2,
                outline_weight=0.88,
            )
        )
    brooch = make_extruded_poly(
        "QueenAnt_Brooch",
        mats["Mat_Accent"],
        diamond_pts(0.058, 0.082),
        depth=0.032,
        plane="XZ",
        loc=(0.0, -0.295, 0.695),
        bevel=0.006,
        outline_weight=0.82,
    )
    extra_thorax = [*ruff_objs, brooch]

    # 3. Gleaming Golden Regal Dorsal Saddle-Stripes arching smoothly across top & flanks of the enlarged gaster (`outline_weight=0.0`)!
    # (Clean open arches so BACK 180° reads as regal golden bands rather than concentric bullseye rings!)
    extra_gaster = []
    for bi, (by, brx, brz) in enumerate(((+0.26, 0.252, 0.242), (+0.42, 0.278, 0.268), (+0.56, 0.242, 0.232))):
        stripe_pts = []
        for k in range(13):
            ang = math.radians(-118.0 + 236.0 * (k / 12.0))  # 0 = top (+Z), curving down both flanks!
            sx_p = math.sin(ang) * (brx + 0.005)
            sz_p = gaster_c[2] + math.cos(ang) * (brz + 0.005)
            sy_p = by - 0.045 * (1.0 - math.cos(ang))  # swept slightly forward on flanks like royal insect terga!
            stripe_pts.append((sx_p, sy_p, sz_p))
        extra_gaster.append(
            make_tube(f"QueenAnt_GasterBand_{bi}", mats["Mat_Secondary"], stripe_pts, 0.028, segs=8, scale_xy=(0.45, 1.15), outline_weight=0.0)
        )

    # 4. DELICATE OPAQUE PASTEL-LAVENDER ROYAL THORAX WINGS (`Wing_L` & `Wing_R`) + SCULPTED LILAC VEINS!
    wing_2d = [
        (0.0, 0.02),
        (+0.20, +0.26),
        (+0.48, +0.33),
        (+0.64, +0.18),
        (+0.56, -0.03),
        (+0.34, -0.16),
        (+0.09, -0.11),
        (0.0, -0.04),
    ]
    w_loc_l = Vector((+0.13, +0.02, 0.70))
    w_rot_l = (math.radians(-14.0), math.radians(-22.0), math.radians(-24.0))
    wing_l_mesh = make_extruded_poly(
        "QueenAnt_Wing_L",
        mats["Mat_Wing"],
        wing_2d,
        depth=0.026,
        plane="XZ",
        loc=w_loc_l,
        rot=w_rot_l,
        bevel=0.006,
        outline_weight=root_fade_weight(w_loc_l, inner_r=0.03, outer_r=0.11),
    )
    # Sculpted lilac wing veins running cleanly on BOTH front & back faces of Wing_L (`outline_weight=0.0`)!
    w_mat_rot = Euler(w_rot_l, "XYZ").to_matrix()
    vein_l_objs = []
    vein_local_paths = [
        [(0.04, 0.0, 0.02), (0.30, 0.0, 0.16), (0.55, 0.0, 0.18)],
        [(0.06, 0.0, -0.01), (0.30, 0.0, 0.02), (0.50, 0.0, -0.02)],
        [(0.26, 0.0, 0.10), (0.40, 0.0, 0.25)],
    ]
    for vi, vpath in enumerate(vein_local_paths):
        for sgn, ftag in ((-1.0, "F"), (+1.0, "B")):
            w_pts = [w_loc_l + (w_mat_rot @ Vector((px, 0.014 * sgn, pz))) for (px, _, pz) in vpath]
            vein_l_objs.append(make_tube(f"QueenAnt_Vein_{vi}_{ftag}_L", mats["Mat_Detail2"], w_pts, 0.011, segs=6, outline_weight=0.0))

    wing_l_group = [wing_l_mesh, *vein_l_objs]
    wing_r_group = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_group]

    arm_obj = _skin_and_bake_ant(
        "QueenAnt",
        parts,
        extra_head,
        extra_thorax,
        extra_gaster,
        extra_wing_l=wing_l_group,
        extra_wing_r=wing_r_group,
        head_c=head_c,
        thorax_c=thorax_c,
        gaster_c=gaster_c,
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# FAMILY BUILDER REGISTRY (ALL 14 BESPOKE REPTILES & BUGS GLBs)
# ============================================================================

BUILDERS = {
    "foggy-frog": build_foggy_frog,
    "clover-frog": build_clover_frog,
    "sunny-gecko": build_sunny_gecko,
    "shifting-chameleon": build_shifting_chameleon,
    "iron-shell": build_iron_shell,
    "ticking-viper": build_ticking_viper,
    "venomous-cobra": build_venomous_cobra,
    "snake": build_snake,
    "stinging-scorpion": build_stinging_scorpion,
    "trap-weaver": build_trap_weaver,
    "swarming-ants": build_swarming_ants,
    "scout-ant": build_scout_ant,
    "soldier-ant": build_soldier_ant,
    "queen-ant": build_queen_ant,
}
