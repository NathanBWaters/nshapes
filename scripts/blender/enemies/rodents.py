#!/usr/bin/env python3
"""
Rodents & Woodland 3D 2D-Cel Enemy Builders (14 Bespoke GLBs covering 20 Enemies).

Bespoke GLBs & Palette-Override Siblings:
  1.  junk-rat          -> Junk Rat
  2.  sneaky-mouse      -> Sneaky Mouse (+ Whisker Trickster)
  3.  greedy-squirrel   -> Greedy Squirrel (+ Nutkin)
  4.  dozy-bunny        -> Dozy Bunny (naturallySleepy)
  5.  rabbit            -> Rabbit (+ Snow Hare)
  6.  spiny-hedgehog    -> Spiny Hedgehog
  7.  prickle           -> Prickle (quadruped)
  8.  old-quillback     -> Old Quillback (+ Merciless Porcupine) (quadruped)
  9.  burrowing-mole    -> Burrowing Mole (+ Golden Mole)
  10. hoarding-beaver   -> Hoarding Beaver (+ Busy Beaver)
  11. punishing-ermine  -> Punishing Ermine
  12. masked-bandit     -> Masked Bandit
  13. lazy-sloth        -> Lazy Sloth (naturallySleepy)
  14. chihuahua         -> Chihuahua (quadruped)

Coordinate Convention:
  +X = viewer right (character left, _L)
  -X = viewer left  (character right, _R)
  -Y = FRONT (facing camera)
  +Y = BACK
  +Z = UP (floor z = 0.0)
"""

import math
from mathutils import Euler, Quaternion, Vector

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
# SHARED WOODLAND SCULPTING & POSING HELPERS
# ============================================================================

def _ell_front_y(cx, cy, cz, rx, ry, rz, x, z, push=0.0):
    """Exact front (-Y) surface coordinate on an ellipsoid for flush face/belly details."""
    u = ((x - cx) / max(1e-4, rx)) ** 2 + ((z - cz) / max(1e-4, rz)) ** 2
    s = math.sqrt(max(0.0, 1.0 - min(0.98, u)))
    return cy - ry * s - push


def _ell_back_y(cx, cy, cz, rx, ry, rz, x, z, push=0.0):
    """Exact back (+Y) surface coordinate on an ellipsoid."""
    u = ((x - cx) / max(1e-4, rx)) ** 2 + ((z - cz) / max(1e-4, rz)) ** 2
    s = math.sqrt(max(0.0, 1.0 - min(0.98, u)))
    return cy + ry * s + push


def _set_bone_world_rot(arm_obj, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Set a pose bone's world-axis Euler rotation cleanly."""
    if bone_name not in arm_obj.pose.bones:
        return
    pb = arm_obj.pose.bones[bone_name]
    pb.rotation_mode = "QUATERNION"
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    r_world = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
    pb.rotation_quaternion = (m_rest.inverted() @ r_world @ m_rest).to_quaternion()


def _attack_envelope(t):
    """Match enemy_3d_core.py attack coil & strike envelopes (peaks at t=0.42..0.64)."""
    u_c = (t - 0.16) / 0.16
    coil = 0.0 if abs(u_c) >= 1.0 else 0.5 * (1.0 + math.cos(u_c * math.pi))
    if t < 0.24:
        strike = 0.0
    elif t < 0.42:
        s = (t - 0.24) / 0.18
        strike = 1.0 - (1.0 - s) ** 3
    elif t < 0.64:
        strike = 1.0
    else:
        u = max(0.0, min(1.0, (t - 0.64) / 0.36))
        strike = 1.0 - u * u * (3.0 - 2.0 * u)
    return coil, strike


def _windup_envelope(t):
    u1 = max(0.0, min(1.0, t / 0.55))
    u2 = max(0.0, min(1.0, (t - 0.78) / 0.22))
    return (u1 * u1 * (3.0 - 2.0 * u1)) * (1.0 - 0.15 * (u2 * u2 * (3.0 - 2.0 * u2)))


def _make_hug_prop_pose_fn(arm_l_lift=16.0, prop_pitch=18.0):
    """Keep both paws symmetrically hugging a central prop during windup & attack!"""
    def _fn(arm_obj, clip, t):
        ph = t * math.tau
        b = math.sin(ph)
        if clip == "idle":
            _set_bone_world_rot(arm_obj, "Arm_L", rx_deg=-4.0 * b, ry_deg=-3.0 * b)
            _set_bone_world_rot(arm_obj, "Arm_R", rx_deg=-4.0 * b, ry_deg=+3.0 * b)
            _set_bone_world_rot(arm_obj, "Prop", rx_deg=-4.0 * b)
        elif clip == "windup":
            wu = _windup_envelope(t)
            _set_bone_world_rot(arm_obj, "Spine", rx_deg=-12.0 * wu, rz_deg=+8.0 * wu)
            _set_bone_world_rot(arm_obj, "Arm_L", rx_deg=-18.0 * wu, ry_deg=-10.0 * wu, rz_deg=+6.0 * wu)
            _set_bone_world_rot(arm_obj, "Arm_R", rx_deg=-18.0 * wu, ry_deg=+10.0 * wu, rz_deg=-6.0 * wu)
            _set_bone_world_rot(arm_obj, "Prop", rx_deg=-14.0 * wu)
        elif clip == "attack":
            coil, strike = _attack_envelope(t)
            _set_bone_world_rot(arm_obj, "Spine", rx_deg=-10.0 * coil + 18.0 * strike, rz_deg=+6.0 * coil - 8.0 * strike)
            _set_bone_world_rot(arm_obj, "Head", rx_deg=+8.0 * coil - 14.0 * strike, rz_deg=+8.0 * strike)
            _set_bone_world_rot(
                arm_obj,
                "Arm_L",
                rx_deg=-16.0 * coil - arm_l_lift * strike,
                ry_deg=-8.0 * coil - 8.0 * strike,
                rz_deg=+6.0 * coil - 10.0 * strike,
            )
            _set_bone_world_rot(
                arm_obj,
                "Arm_R",
                rx_deg=-16.0 * coil - arm_l_lift * strike,
                ry_deg=+8.0 * coil + 8.0 * strike,
                rz_deg=-6.0 * coil + 10.0 * strike,
            )
            _set_bone_world_rot(arm_obj, "Prop", rx_deg=-12.0 * coil - prop_pitch * strike)
    return _fn


def _make_quad_pose_fn(neck_atk=8.0, head_counter=-22.0, leg_fl_atk=-32.0, leg_fr_atk=-18.0):
    """Counter-pitch quadruped head on attack so eyes/snout lunge forward cleanly instead of staring at the floor!"""
    def _fn(arm_obj, clip, t):
        if clip == "attack":
            coil, strike = _attack_envelope(t)
            _set_bone_world_rot(arm_obj, "Pelvis", rx_deg=8.0 * coil - 10.0 * strike)
            _set_bone_world_rot(arm_obj, "Spine", rx_deg=-6.0 * coil + 10.0 * strike)
            _set_bone_world_rot(arm_obj, "Chest", rx_deg=-8.0 * coil + 12.0 * strike)
            _set_bone_world_rot(arm_obj, "Neck", rx_deg=-10.0 * coil + neck_atk * strike)
            _set_bone_world_rot(arm_obj, "Head", rx_deg=+8.0 * coil + head_counter * strike, rz_deg=8.0 * strike)
            _set_bone_world_rot(arm_obj, "Leg_FL", rx_deg=+12.0 * coil + leg_fl_atk * strike)
            _set_bone_world_rot(arm_obj, "Leg_FR", rx_deg=+12.0 * coil + leg_fr_atk * strike)
            _set_bone_world_rot(arm_obj, "Leg_BL", rx_deg=+16.0 * strike)
            _set_bone_world_rot(arm_obj, "Leg_BR", rx_deg=+16.0 * strike)
        elif clip == "windup":
            wu = _windup_envelope(t)
            _set_bone_world_rot(arm_obj, "Neck", rx_deg=-8.0 * wu)
            _set_bone_world_rot(arm_obj, "Head", rx_deg=+8.0 * wu)
    return _fn


def _make_half_lidded_eyes(
    prefix,
    mats,
    left_loc,
    lid_mat,
    radius=0.056,
    lid_drop=0.38,
    lid_tilt_deg=-8.0,
    look_dir=(0.0, -1.0, 0.0),
    sclera_outline=0.42,
):
    """Build adorable drowsy half-lidded eyes with visible iris/pupil/catchlight beneath heavy curved lids."""
    objs = make_eye_set(
        prefix,
        mats,
        left_loc=left_loc,
        radius=radius,
        style="standard",
        brow=False,
        highlight=True,
        look_dir=look_dir,
        sclera_outline=sclera_outline,
    )
    l_vec = Vector(left_loc)
    r_vec = Vector((-l_vec.x, l_vec.y, l_vec.z))
    fwd = Vector(look_dir).normalized()
    mat_ink = mats["Mat_Ink"]

    for tag, center, side in (("L", l_vec, +1.0), ("R", r_vec, -1.0)):
        eye_fwd = (fwd + Vector((side * 0.16, 0.0, 0.0))).normalized()
        eq = Vector((0.0, 0.0, 1.0)).rotation_difference(eye_fwd)
        eu = (eq @ Vector((0.0, 1.0, 0.0))).normalized()
        tilt_q = eq @ Quaternion((0.0, 0.0, 1.0), math.radians(lid_tilt_deg * side))
        tilt_e = tilt_q.to_euler("XYZ")

        # Curved fur upper eyelid hood covering upper portion of sclera/iris
        hood_loc = center + eu * (radius * (0.72 - lid_drop * 0.55)) + eye_fwd * (radius * 0.34)
        objs.append(
            make_uv_sphere(
                f"{prefix}_LidHood_{tag}",
                lid_mat,
                loc=hood_loc,
                r=radius * 1.06,
                scale=(1.06, 0.52, 0.42),
                rot=tilt_e,
                segs=12,
                rings=6,
                outline_weight=0.0,
            )
        )
        # Crisp dark upper lash/eyelid edge bar
        bar_loc = center + eu * (radius * (0.48 - lid_drop * 0.65)) + eye_fwd * (radius * 0.54)
        objs.append(
            make_box(
                f"{prefix}_LidLine_{tag}",
                mat_ink,
                loc=bar_loc,
                size=(radius * 2.18, radius * 0.24, radius * 0.18),
                rot=tilt_e,
                bevel=0.0,
                outline_weight=0.0,
            )
        )
    return objs


def _make_rodent_smile(prefix, mats, y_front, z_mouth, half_w=0.068, dip=0.020, r=0.0095):
    """Crisp storybook W-shaped rodent mouth curve (outline_weight=0.0)."""
    pts = [
        (-half_w, y_front + 0.012, z_mouth + 0.008),
        (-half_w * 0.50, y_front + 0.003, z_mouth - dip),
        (0.0, y_front - 0.004, z_mouth + 0.005),
        (+half_w * 0.50, y_front + 0.003, z_mouth - dip),
        (+half_w, y_front + 0.012, z_mouth + 0.008),
    ]
    return [
        make_tube(
            f"{prefix}_Mouth",
            mats["Mat_Ink"],
            pts,
            r,
            segs=6,
            smooth_subdivs=1,
            outline_weight=0.0,
        )
    ]


def _make_happy_smile(prefix, mats, y_front, z_mouth, half_w=0.068, dip=0.024, r=0.0095):
    """Gentle curved U-shaped smile for sleepy/friendly woodland critters."""
    pts = [
        (-half_w, y_front + 0.014, z_mouth + 0.014),
        (-half_w * 0.45, y_front + 0.002, z_mouth - dip * 0.75),
        (0.0, y_front - 0.004, z_mouth - dip),
        (+half_w * 0.45, y_front + 0.002, z_mouth - dip * 0.75),
        (+half_w, y_front + 0.014, z_mouth + 0.014),
    ]
    return [
        make_tube(
            f"{prefix}_Smile",
            mats["Mat_Ink"],
            pts,
            r,
            segs=6,
            smooth_subdivs=1,
            outline_weight=0.0,
        )
    ]


def _make_buck_teeth(prefix, mats, tooth_mat, y_front, z_top, width=0.056, height=0.048, thickness=0.022):
    """Pair of protruding rodent buck incisors with crisp center divider line."""
    objs = [
        make_box(
            f"{prefix}_BuckTeeth",
            tooth_mat,
            loc=(0.0, y_front, z_top - height * 0.5),
            size=(width, thickness, height),
            rot=(math.radians(8.0), 0.0, 0.0),
            bevel=0.005,
            bevel_segs=1,
            outline_weight=0.55,
        ),
        make_box(
            f"{prefix}_ToothSplit",
            mats["Mat_Ink"],
            loc=(0.0, y_front - thickness * 0.52, z_top - height * 0.5),
            size=(0.009, 0.008, height * 0.94),
            rot=(math.radians(8.0), 0.0, 0.0),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ]
    return objs


def _make_twin_fangs(prefix, tooth_mat, y_front, z_top, spread=0.044, length=0.042, base_r=0.013):
    """Crisp twin downward predator fangs."""
    f_l = make_horn_or_fang(
        f"{prefix}_Fang_L",
        tooth_mat,
        (+spread, y_front, z_top),
        (-0.004, -0.006, -length),
        base_r=base_r,
        tip_r=0.002,
        curve_mid=(0.0, -0.004, 0.0),
        segs=7,
        steps=4,
        outline_weight=0.50,
    )
    f_r = mirror_x(f_l, f"{prefix}_Fang_R")
    return [f_l, f_r]


def _make_whiskers(prefix, mats, x_root, y_root, z_root, length=0.145, spread_z=0.030):
    """Crisp flat 2D-style ink whiskers fanning cleanly from both cheeks."""
    objs = []
    for idx, (dz_root, dz_tip, dy_tip) in enumerate(
        [(+0.012, +spread_z, -0.020), (-0.012, -spread_z * 0.65, -0.012)]
    ):
        w_l = make_tube(
            f"{prefix}_Whisker_{idx}_L",
            mats["Mat_Ink"],
            [
                (+x_root, y_root, z_root + dz_root),
                (+x_root + length * 0.55, y_root + dy_tip * 0.4, z_root + dz_root + dz_tip * 0.45),
                (+x_root + length, y_root + dy_tip, z_root + dz_root + dz_tip),
            ],
            [0.0075, 0.0065, 0.0045],
            segs=5,
            outline_weight=0.0,
        )
        w_r = mirror_x(w_l, f"{prefix}_Whisker_{idx}_R")
        objs.extend([w_l, w_r])
    return objs


def _make_grounded_foot(name, mat, x, y, rx=0.088, ry=0.125, rz=0.062, yaw_deg=12.0):
    """Rounded storybook chibi foot with a flat sole planted firmly at z = 0.002."""
    def _flatten_sole(p, _d):
        z = max(-rz * 0.52, p.z)
        # Flatten bottom smoothly while keeping chubby rounded top
        return Vector((p.x, p.y, z))

    center_z = rz * 0.52 + 0.002
    return make_ellipsoid(
        name,
        mat,
        loc=(x, y, center_z),
        radii=(rx, ry, rz),
        rot=(0.0, 0.0, math.radians(yaw_deg)),
        cuts=2,
        deform_fn=_flatten_sole,
        outline_weight=1.0,
    )


def _make_cotton_tail(prefix, mat, y_root=0.22, z_root=0.26, scale=1.0):
    """Plush multi-puff bunny cotton tail (3 overlapping soft puffs, great from all 360 deg!)."""
    anchor = (0.0, y_root - 0.04, z_root)
    fade = root_fade_weight(anchor, inner_r=0.02, outer_r=0.09)
    return [
        make_uv_sphere(
            f"{prefix}_TailMain",
            mat,
            loc=(0.0, y_root + 0.06 * scale, z_root + 0.02 * scale),
            r=0.105 * scale,
            scale=(1.05, 1.0, 1.02),
            segs=12,
            rings=8,
            outline_weight=fade,
        ),
        make_uv_sphere(
            f"{prefix}_TailTop",
            mat,
            loc=(0.0, y_root + 0.11 * scale, z_root + 0.085 * scale),
            r=0.072 * scale,
            segs=10,
            rings=7,
            outline_weight=1.0,
        ),
        make_uv_sphere(
            f"{prefix}_TailSideL",
            mat,
            loc=(+0.055 * scale, y_root + 0.09 * scale, z_root + 0.015 * scale),
            r=0.062 * scale,
            segs=10,
            rings=7,
            outline_weight=1.0,
        ),
        make_uv_sphere(
            f"{prefix}_TailSideR",
            mat,
            loc=(-0.055 * scale, y_root + 0.09 * scale, z_root + 0.015 * scale),
            r=0.062 * scale,
            segs=10,
            rings=7,
            outline_weight=1.0,
        ),
    ]


# ============================================================================
# 1. JUNK RAT (`junk-rat.glb`) — Scruffy Alley Rat w/ Tin-Can Crown & Fishbone
# ============================================================================

def build_junk_rat(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#78716C",      # Scruffy alley rat coat
        "Mat_PrimaryDark": "#57534E",  # Darker scruff tufts & back mane
        "Mat_Secondary": "#CBD5E1",    # Bent jagged tin-can lid crown & pull-ring
        "Mat_Accent": "#F472B6",       # Pink inner ears, bulbous nose, paws, wormy tail
        "Mat_Belly": "#E7E5E4",        # Pale belly & muzzle oval
        "Mat_Detail": "#FDE047",       # Yellow buck teeth
        "Mat_Detail2": "#D6D3D1",      # Stitched fabric belly patch
        "Mat_Bone": "#F8FAFC",         # White fishbone skeleton prop
        "Mat_Dark": "#BE185D",         # Ring-scoring marks on pink tail
        "Mat_EyeIris": "#EAB308",      # Sly golden-yellow eyes
    })

    # 1. Hunched pear-shaped alley rat torso (z=0.11..0.72)
    torso_profile = [
        (0.08, 0.11),
        (0.20, 0.14),
        (0.265, 0.24),
        (0.275, 0.38),
        (0.245, 0.53),
        (0.205, 0.64),
        (0.140, 0.71),
        (0.07, 0.73),
    ]
    torso = make_lathe(
        "Rat_Torso",
        mats["Mat_Primary"],
        torso_profile,
        loc=(0.0, 0.01, 0.0),
        segs=14,
        sx=1.02,
        sy=0.92,
    )
    belly = make_ellipsoid(
        "Rat_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.162, 0.375),
        radii=(0.175, 0.118, 0.195),
        cuts=2,
        outline_weight=0.0,
    )

    # Scruffy side & dorsal back fur tufts (360° alley-rat charm!)
    scruff_objs = []
    tuft_l = make_horn_or_fang(
        "Rat_SideTuft_L",
        mats["Mat_PrimaryDark"],
        (+0.23, 0.01, 0.42),
        (+0.09, 0.02, -0.02),
        base_r=0.036,
        tip_r=0.005,
        curve_mid=(0.02, 0.0, 0.02),
        segs=6,
        steps=4,
        outline_weight=root_fade_weight((+0.23, 0.01, 0.42), 0.02, 0.07),
    )
    scruff_objs.extend([tuft_l, mirror_x(tuft_l, "Rat_SideTuft_R")])
    for idx, (tz, tlen) in enumerate([(0.56, 0.09), (0.43, 0.10), (0.31, 0.08)]):
        scruff_objs.append(
            make_horn_or_fang(
                f"Rat_BackTuft_{idx}",
                mats["Mat_PrimaryDark"],
                (0.0, 0.21, tz),
                (0.0, tlen, -0.02),
                base_r=0.042,
                tip_r=0.006,
                curve_mid=(0.0, 0.02, 0.02),
                segs=6,
                steps=4,
                outline_weight=root_fade_weight((0.0, 0.21, tz), 0.02, 0.07),
            )
        )

    # Stitched fabric belly patch clearly visible on upper chest (-X, above the fishbone!)
    patch_center = Vector((-0.095, -0.232, 0.505))
    patch_objs = [
        make_box(
            "Rat_BellyPatch",
            mats["Mat_Detail2"],
            loc=patch_center,
            size=(0.092, 0.022, 0.082),
            rot=(-0.10, 0.0, -0.26),
            bevel=0.005,
            outline_weight=0.45,
        ),
    ]
    for idx, (dx, dz) in enumerate([(-0.030, 0.038), (+0.030, 0.038), (-0.030, -0.038), (+0.030, -0.038)]):
        patch_objs.append(
            make_box(
                f"Rat_PatchStitch_{idx}",
                mats["Mat_Ink"],
                loc=(patch_center.x + dx * 0.92, patch_center.y - 0.013 - dx * 0.26, patch_center.z + dz),
                size=(0.011, 0.010, 0.024),
                rot=(-0.10, 0.0, -0.26),
                bevel=0.0,
                outline_weight=0.0,
            )
        )

    # Grounded pink rat hind feet (planted strictly at z = 0.002!)
    foot_l = _make_grounded_foot("Rat_Foot_L", mats["Mat_Accent"], +0.145, -0.055, rx=0.078, ry=0.128, rz=0.056, yaw_deg=-12.0)
    foot_r = mirror_x(foot_l, "Rat_Foot_R")
    leg_l = make_ellipsoid(
        "Rat_Leg_L",
        mats["Mat_Primary"],
        loc=(+0.155, 0.0, 0.14),
        radii=(0.082, 0.088, 0.095),
        cuts=2,
        outline_weight=root_fade_weight((+0.155, 0.0, 0.19), 0.02, 0.07),
    )
    leg_r = mirror_x(leg_l, "Rat_Leg_R")

    # 2. Ring-scored curling pink wormy rat tail (curving up and behind +X/+Y!)
    tail_pts = [
        (0.0, 0.22, 0.20),
        (+0.10, 0.37, 0.24),
        (+0.24, 0.45, 0.36),
        (+0.29, 0.42, 0.54),
        (+0.22, 0.36, 0.67),
        (+0.13, 0.34, 0.62),
    ]
    tail_rads = [0.054, 0.044, 0.036, 0.028, 0.020, 0.011]
    tail_mesh = make_tube(
        "Rat_Tail",
        mats["Mat_Accent"],
        tail_pts,
        tail_rads,
        segs=10,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, 0.22, 0.20), 0.02, 0.08),
    )
    # Dark-pink ring score marks along the curling tail
    tail_rings = []
    for idx, (pt, nxt, rr) in enumerate(zip(tail_pts[1:5], tail_pts[2:6], tail_rads[1:5])):
        p0, p1 = Vector(pt), Vector(nxt)
        tdir = (p1 - p0).normalized()
        rq = Vector((0.0, 0.0, 1.0)).rotation_difference(tdir).to_euler("XYZ")
        tail_rings.append(
            make_cylinder(
                f"Rat_TailRing_{idx}",
                mats["Mat_Dark"],
                loc=p0,
                r_bot=rr * 1.08,
                r_top=rr * 1.08,
                depth=0.015,
                rot=rq,
                segs=10,
                outline_weight=0.0,
            )
        )

    # 3. Expressive hunched rat head + snout + cheek tufts + tin-can lid crown
    hc = Vector((0.0, -0.03, 0.895))
    hr = (0.255, 0.250, 0.222)
    def _rat_head_deform(p, d):
        # Taper front snout gently forward (-Y) and widen lower cheeks
        y = p.y
        if d.y < 0.0 and d.z < 0.25:
            y -= 0.075 * ((-d.y) ** 1.4) * max(0.0, 1.0 - abs(d.z + 0.15) * 1.4)
        x = p.x * (1.0 + 0.06 * max(0.0, -d.z))
        return Vector((x, y, p.z))

    head = make_ellipsoid("Rat_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3, deform_fn=_rat_head_deform)
    cheek_tuft_l = make_horn_or_fang(
        "Rat_CheekTuft_L",
        mats["Mat_Primary"],
        (+0.22, -0.05, 0.855),
        (+0.095, -0.02, -0.01),
        base_r=0.038,
        tip_r=0.005,
        curve_mid=(0.02, 0.0, 0.015),
        segs=6,
        steps=4,
        outline_weight=root_fade_weight((+0.22, -0.05, 0.855), 0.02, 0.06),
    )
    cheek_tuft_r = mirror_x(cheek_tuft_l, "Rat_CheekTuft_R")

    muzzle = make_ellipsoid(
        "Rat_Muzzle",
        mats["Mat_Belly"],
        loc=(0.0, -0.255, 0.822),
        radii=(0.132, 0.088, 0.082),
        cuts=2,
        outline_weight=0.0,
    )
    nose = make_uv_sphere(
        "Rat_Nose",
        mats["Mat_Accent"],
        loc=(0.0, -0.348, 0.852),
        r=0.044,
        scale=(1.15, 0.92, 0.82),
        segs=12,
        rings=8,
        outline_weight=0.65,
    )
    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.105, 0.930, push=0.015)
    eyes = make_eye_set(
        "Rat_Eye",
        mats,
        left_loc=(+0.105, eye_y, 0.930),
        radius=0.050,
        style="standard",
        brow=True,
        brow_angle_deg=15.0,
        sclera_outline=0.45,
    )
    whiskers = _make_whiskers("Rat", mats, x_root=0.145, y_root=-0.265, z_root=0.835, length=0.155)
    teeth = _make_buck_teeth("Rat", mats, mats["Mat_Detail"], y_front=-0.332, z_top=0.798, width=0.060, height=0.050)
    mouth = _make_rodent_smile("Rat", mats, y_front=-0.338, z_mouth=0.805, half_w=0.066, dip=0.018)

    # Signature Ears: BOLD NOTCHED ear on viewer's LEFT (-X, Ear_R) + scruffy round ear on viewer's RIGHT (+X, Ear_L)!
    notched_ear_pts = [
        (0.00, -0.05),
        (-0.12, -0.04),
        (-0.19, +0.05),
        (-0.16, +0.16),
        (-0.07, +0.08),  # deep unmistakable bite notch!
        (-0.05, +0.20),
        (+0.03, +0.18),
        (+0.06, +0.08),
        (+0.04, -0.02),
    ]
    ear_r_outer = make_extruded_poly(
        "Rat_EarNotched_R",
        mats["Mat_Primary"],
        notched_ear_pts,
        depth=0.044,
        plane="XZ",
        loc=(-0.195, -0.01, 1.035),
        rot=(math.radians(-6.0), math.radians(-8.0), math.radians(-14.0)),
        bevel=0.008,
        outline_weight=root_fade_weight((-0.18, -0.01, 1.02), 0.02, 0.07),
    )
    ear_r_inner = make_uv_sphere(
        "Rat_EarInner_R",
        mats["Mat_Accent"],
        loc=(-0.255, -0.036, 1.095),
        r=0.068,
        scale=(0.88, 0.25, 0.92),
        rot=(math.radians(-6.0), math.radians(-8.0), math.radians(-14.0)),
        segs=10,
        rings=6,
        outline_weight=0.0,
    )
    ear_l_outer = make_uv_sphere(
        "Rat_Ear_L",
        mats["Mat_Primary"],
        loc=(+0.245, -0.01, 1.090),
        r=0.115,
        scale=(0.95, 0.34, 1.05),
        rot=(math.radians(-6.0), math.radians(10.0), math.radians(14.0)),
        segs=12,
        rings=8,
        outline_weight=root_fade_weight((+0.18, -0.01, 1.03), 0.02, 0.07),
    )
    ear_l_inner = make_uv_sphere(
        "Rat_EarInner_L",
        mats["Mat_Accent"],
        loc=(+0.248, -0.042, 1.090),
        r=0.074,
        scale=(0.90, 0.24, 0.95),
        rot=(math.radians(-6.0), math.radians(10.0), math.radians(14.0)),
        segs=10,
        rings=6,
        outline_weight=0.0,
    )

    # Bent jagged tin-can lid crown + pull-ring perched on head (z=1.08..1.32)
    crown_pts = [
        (-0.14, 0.00),
        (-0.12, 0.13),
        (-0.06, 0.08),
        (0.00, 0.17),
        (+0.06, 0.08),
        (+0.13, 0.14),
        (+0.14, 0.00),
    ]
    crown_base = make_cylinder(
        "Rat_TinCrownBand",
        mats["Mat_Secondary"],
        loc=(0.0, -0.025, 1.118),
        r_bot=0.138,
        r_top=0.150,
        depth=0.068,
        rot=(math.radians(6.0), math.radians(-5.0), 0.0),
        segs=14,
        bevel=0.006,
    )
    crown_teeth_front = make_extruded_poly(
        "Rat_TinCrownFront",
        mats["Mat_Secondary"],
        crown_pts,
        depth=0.032,
        plane="XZ",
        loc=(0.0, -0.140, 1.118),
        rot=(math.radians(-10.0), math.radians(-5.0), 0.0),
        bevel=0.005,
    )
    crown_teeth_back = make_extruded_poly(
        "Rat_TinCrownBack",
        mats["Mat_Secondary"],
        crown_pts,
        depth=0.030,
        plane="XZ",
        loc=(0.0, +0.095, 1.115),
        rot=(math.radians(12.0), math.radians(-5.0), 0.0),
        bevel=0.005,
    )
    # Tin-can pull-ring on top of crown
    ring_pts = []
    for k in range(12):
        a = math.tau * k / 12.0
        ring_pts.append((math.cos(a) * 0.038, -0.030, 1.275 + math.sin(a) * 0.038))
    pull_ring = make_tube("Rat_PullRing", mats["Mat_Secondary"], ring_pts, 0.011, segs=6, closed=True)
    crown_objs = [crown_base, crown_teeth_front, crown_teeth_back, pull_ring]

    # 4. Arms + pink paws gripping white fishbone skeleton symmetrically across chest!
    arm_l_upper = make_tube(
        "Rat_Arm_L",
        mats["Mat_Primary"],
        [(+0.21, -0.02, 0.54), (+0.28, -0.14, 0.42), (+0.19, -0.29, 0.34)],
        [0.060, 0.050, 0.042],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.21, -0.02, 0.54), 0.02, 0.07),
    )
    paw_l = make_uv_sphere(
        "Rat_Paw_L",
        mats["Mat_Accent"],
        loc=(+0.175, -0.325, 0.345),
        r=0.058,
        scale=(1.08, 0.95, 0.82),
        segs=10,
        rings=6,
    )
    arm_r_upper = mirror_x(arm_l_upper, "Rat_Arm_R")
    paw_r = mirror_x(paw_l, "Rat_Paw_R")

    # White fishbone skeleton clutched horizontally across both pink paws (bound to Prop bone!)
    fish_rot = (0.0, math.radians(-6.0), 0.0)
    fish_spine = make_tube(
        "Rat_FishSpine",
        mats["Mat_Bone"],
        [(-0.24, -0.345, 0.335), (0.0, -0.352, 0.355), (+0.25, -0.345, 0.375)],
        [0.020, 0.022, 0.018],
        segs=7,
    )
    fish_ribs = []
    for idx, rx_pos in enumerate((-0.075, 0.0, +0.075)):
        rz_pos = 0.348 + idx * 0.008
        fish_ribs.append(
            make_box(
                f"Rat_FishRib_{idx}",
                mats["Mat_Bone"],
                loc=(rx_pos, -0.352, rz_pos),
                size=(0.020, 0.022, 0.130),
                rot=(0.0, math.radians(-6.0), 0.0),
                bevel=0.004,
            )
        )
    fish_head_pts = [(-0.085, 0.00), (-0.01, +0.065), (+0.07, +0.02), (+0.07, -0.02), (-0.01, -0.065)]
    fish_head = make_extruded_poly(
        "Rat_FishHead",
        mats["Mat_Bone"],
        fish_head_pts,
        depth=0.032,
        plane="XZ",
        loc=(-0.275, -0.345, 0.330),
        rot=fish_rot,
        bevel=0.005,
    )
    fish_eye = make_uv_sphere(
        "Rat_FishEye",
        mats["Mat_Ink"],
        loc=(-0.290, -0.365, 0.342),
        r=0.014,
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    fish_tail_pts = [(0.0, 0.0), (+0.085, +0.068), (+0.075, -0.068)]
    fish_tail = make_extruded_poly(
        "Rat_FishTail",
        mats["Mat_Bone"],
        fish_tail_pts,
        depth=0.028,
        plane="XZ",
        loc=(+0.255, -0.345, 0.376),
        rot=fish_rot,
        bevel=0.004,
    )
    fish_objs = [fish_spine, *fish_ribs, fish_head, fish_eye, fish_tail]

    # 5. Armature & Skinning (with Prop bone so both paws swing fishbone cleanly in attack!)
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="JunkRat_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.01, 0.18), (0.0, 0.01, 0.38)),
            "Spine": ((0.0, 0.01, 0.38), (0.0, -0.01, 0.68)),
            "Head": ((0.0, -0.02, 0.68), (0.0, -0.03, 1.22)),
            "Ear_L": ((+0.18, -0.01, 1.03), (+0.29, -0.01, 1.17)),
            "Ear_R": ((-0.18, -0.01, 1.03), (-0.29, -0.01, 1.17)),
            "Arm_L": ((+0.21, -0.02, 0.54), (+0.18, -0.32, 0.35)),
            "Arm_R": ((-0.21, -0.02, 0.54), (-0.18, -0.32, 0.35)),
            "Leg_L": ((+0.15, 0.0, 0.18), (+0.15, -0.06, 0.02)),
            "Leg_R": ((-0.15, 0.0, 0.18), (-0.15, -0.06, 0.02)),
            "Tail_0": ((0.0, 0.22, 0.20), (+0.12, 0.39, 0.26)),
            "Tail_1": ((+0.12, 0.39, 0.26), (+0.27, 0.44, 0.48)),
            "Tail_2": ((+0.27, 0.44, 0.48), (+0.15, 0.35, 0.64)),
        },
        extra_bones=[("Prop", "Spine", (0.0, -0.04, 0.50), (0.0, -0.35, 0.35))],
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.22)
    bind_rigid([*scruff_objs, *patch_objs], arm_obj, "Spine")
    bind_rigid([leg_l, foot_l], arm_obj, "Leg_L")
    bind_rigid([leg_r, foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l_upper, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r_upper, paw_r], arm_obj, "Arm_R")
    bind_rigid(fish_objs, arm_obj, "Prop")
    bind_rigid(
        [head, cheek_tuft_l, cheek_tuft_r, muzzle, nose, *eyes, *whiskers, *teeth, *mouth, *crown_objs],
        arm_obj,
        "Head",
    )
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")
    bind_chain(tail_mesh, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18)
    for r_obj in tail_rings:
        bind_chain(r_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18)

    bake_enemy_animations(
        arm_obj,
        body_plan="biped_chibi",
        hover=False,
        anim_cfg={"amp": 1.05},
        custom_pose_fn=_make_hug_prop_pose_fn(arm_l_lift=24.0, prop_pitch=24.0),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 2. SNEAKY MOUSE (`sneaky-mouse.glb`) — Also shared by WHISKER TRICKSTER
# ============================================================================

def build_sneaky_mouse(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#94A3B8",      # Slate mouse fur (Whisker Trickster -> warm taupe #8B6F56)
        "Mat_PrimaryDark": "#64748B",  # Cheek/back fur tufts (Whisker Trickster -> #634B38)
        "Mat_Secondary": "#F9A8D4",    # Smooth curling pink tail (Whisker Trickster -> amber #D97706)
        "Mat_Accent": "#FDA4AF",       # Pink inner ears, nose, tiptoe paws (Whisker Trickster -> #F472B6)
        "Mat_Belly": "#F1F5F9",        # Pale belly & muzzle oval (Whisker Trickster -> cream #FEF3C7)
        "Mat_Bone": "#FFFFFF",         # Crisp white buck teeth
        "Mat_EyeIris": "#7C3AED",      # Violet eyes (Whisker Trickster -> golden #F59E0B)
    })

    # 1. Compact nimble teardrop body (z=0.10..0.68)
    body_profile = [
        (0.07, 0.10),
        (0.18, 0.14),
        (0.235, 0.25),
        (0.240, 0.39),
        (0.215, 0.52),
        (0.175, 0.62),
        (0.115, 0.68),
        (0.06, 0.70),
    ]
    torso = make_lathe("Mouse_Torso", mats["Mat_Primary"], body_profile, loc=(0.0, 0.0, 0.0), segs=14, sx=1.0, sy=0.92)
    belly = make_ellipsoid(
        "Mouse_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.150, 0.360),
        radii=(0.155, 0.105, 0.185),
        cuts=2,
        outline_weight=0.0,
    )

    # Nimble tiptoe pink hind paws grounded strictly at z=0.002
    foot_l = _make_grounded_foot("Mouse_Foot_L", mats["Mat_Accent"], +0.125, -0.055, rx=0.072, ry=0.118, rz=0.052, yaw_deg=-10.0)
    foot_r = mirror_x(foot_l, "Mouse_Foot_R")
    leg_l = make_ellipsoid(
        "Mouse_Leg_L",
        mats["Mat_Primary"],
        loc=(+0.132, 0.0, 0.125),
        radii=(0.072, 0.076, 0.085),
        cuts=2,
        outline_weight=root_fade_weight((+0.132, 0.0, 0.18), 0.02, 0.06),
    )
    leg_r = mirror_x(leg_l, "Mouse_Leg_R")

    # Sneaky curled front arms & dainty pink paws
    arm_l = make_tube(
        "Mouse_Arm_L",
        mats["Mat_Primary"],
        [(+0.19, -0.02, 0.53), (+0.26, -0.10, 0.44), (+0.22, -0.22, 0.42)],
        [0.054, 0.044, 0.036],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.19, -0.02, 0.53), 0.02, 0.06),
    )
    paw_l = make_uv_sphere(
        "Mouse_Paw_L",
        mats["Mat_Accent"],
        loc=(+0.21, -0.255, 0.425),
        r=0.054,
        scale=(1.05, 0.95, 0.82),
        segs=10,
        rings=7,
    )
    arm_r = mirror_x(arm_l, "Mouse_Arm_R")
    paw_r = mirror_x(paw_l, "Mouse_Paw_R")

    # 2. Smooth curling pink tail sweeping slightly out to +X so it peeks in FRONT 0° too!
    tail_pts = [
        (0.0, 0.20, 0.19),
        (+0.16, 0.33, 0.23),
        (+0.33, 0.36, 0.37),
        (+0.35, 0.30, 0.56),
        (+0.26, 0.26, 0.67),
        (+0.18, 0.26, 0.60),
    ]
    tail = make_tube(
        "Mouse_Tail",
        mats["Mat_Secondary"],
        tail_pts,
        [0.048, 0.038, 0.030, 0.024, 0.018, 0.011],
        segs=8,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, 0.20, 0.19), 0.02, 0.08),
    )

    # 3. Cute rounded-snout mouse head (z=0.64..1.06)
    hc = Vector((0.0, -0.02, 0.855))
    hr = (0.232, 0.232, 0.205)
    def _mouse_head_deform(p, d):
        y = p.y
        if d.y < 0.0 and d.z < 0.20:
            y -= 0.068 * ((-d.y) ** 1.45) * max(0.0, 1.0 - abs(d.z + 0.18) * 1.45)
        return Vector((p.x, y, p.z))

    head = make_ellipsoid("Mouse_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3, deform_fn=_mouse_head_deform)
    # Subtle head crown tuft on Mat_PrimaryDark
    head_tuft = make_horn_or_fang(
        "Mouse_HeadTuft",
        mats["Mat_PrimaryDark"],
        (0.0, -0.03, 1.04),
        (0.0, +0.05, +0.075),
        base_r=0.032,
        tip_r=0.005,
        curve_mid=(0.0, 0.02, 0.02),
        segs=6,
        steps=4,
        outline_weight=root_fade_weight((0.0, -0.03, 1.04), 0.01, 0.05),
    )
    muzzle = make_ellipsoid(
        "Mouse_Muzzle",
        mats["Mat_Belly"],
        loc=(0.0, -0.235, 0.785),
        radii=(0.122, 0.080, 0.074),
        cuts=2,
        outline_weight=0.0,
    )
    nose = make_uv_sphere(
        "Mouse_Nose",
        mats["Mat_Accent"],
        loc=(0.0, -0.322, 0.818),
        r=0.038,
        scale=(1.12, 0.90, 0.82),
        segs=12,
        rings=8,
        outline_weight=0.60,
    )
    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.098, 0.892, push=0.016)
    eyes = make_eye_set(
        "Mouse_Eye",
        mats,
        left_loc=(+0.098, eye_y, 0.892),
        radius=0.052,
        style="standard",
        brow=True,
        brow_angle_deg=11.0,
        sclera_outline=0.45,
    )
    whiskers = _make_whiskers("Mouse", mats, x_root=0.132, y_root=-0.242, z_root=0.798, length=0.165)
    teeth = _make_buck_teeth("Mouse", mats, mats["Mat_Bone"], y_front=-0.314, z_top=0.774, width=0.056, height=0.046)
    mouth = _make_rodent_smile("Mouse", mats, y_front=-0.320, z_mouth=0.778, half_w=0.062, dip=0.018)

    # 4. HUGE oversized round radar mouse ears (signature silhouette, top at z ~ 1.28!)
    ear_l_outer = make_uv_sphere(
        "Mouse_Ear_L",
        mats["Mat_Primary"],
        loc=(+0.255, +0.005, 1.095),
        r=0.188,
        scale=(1.02, 0.28, 1.02),
        rot=(math.radians(-8.0), math.radians(10.0), math.radians(18.0)),
        segs=16,
        rings=10,
        outline_weight=root_fade_weight((+0.15, -0.01, 0.98), 0.02, 0.08),
    )
    ear_l_inner = make_uv_sphere(
        "Mouse_EarInner_L",
        mats["Mat_Accent"],
        loc=(+0.262, -0.036, 1.095),
        r=0.132,
        scale=(0.98, 0.22, 0.98),
        rot=(math.radians(-8.0), math.radians(10.0), math.radians(18.0)),
        segs=14,
        rings=8,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Mouse_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Mouse_EarInner_R")

    # 5. Armature & Skinning
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="SneakyMouse_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.36)),
            "Spine": ((0.0, 0.0, 0.36), (0.0, -0.01, 0.65)),
            "Head": ((0.0, -0.01, 0.65), (0.0, -0.02, 1.08)),
            "Ear_L": ((+0.15, 0.0, 0.98), (+0.32, 0.0, 1.22)),
            "Ear_R": ((-0.15, 0.0, 0.98), (-0.32, 0.0, 1.22)),
            "Arm_L": ((+0.19, -0.02, 0.53), (+0.21, -0.26, 0.42)),
            "Arm_R": ((-0.19, -0.02, 0.53), (-0.21, -0.26, 0.42)),
            "Leg_L": ((+0.13, 0.0, 0.17), (+0.13, -0.06, 0.02)),
            "Leg_R": ((-0.13, 0.0, 0.17), (-0.13, -0.06, 0.02)),
            "Tail_0": ((0.0, 0.20, 0.19), (+0.18, 0.34, 0.26)),
            "Tail_1": ((+0.18, 0.34, 0.26), (+0.34, 0.32, 0.50)),
            "Tail_2": ((+0.34, 0.32, 0.50), (+0.20, 0.26, 0.64)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid([leg_l, foot_l], arm_obj, "Leg_L")
    bind_rigid([leg_r, foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid([head, head_tuft, muzzle, nose, *eyes, *whiskers, *teeth, *mouth], arm_obj, "Head")
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")
    bind_chain(tail, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18)

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, anim_cfg={"amp": 1.05})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 3. GREEDY SQUIRREL (`greedy-squirrel.glb`) — Also shared by NUTKIN!
# ============================================================================

def build_greedy_squirrel(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#D97706",      # Golden squirrel fur (Nutkin -> cinnamon #C2410C)
        "Mat_PrimaryDark": "#B45309",  # Ear tip tufts & back shading (Nutkin -> #9A3412)
        "Mat_Secondary": "#FBBF24",    # Lighter highlight plume along tail (Nutkin -> #FB923C)
        "Mat_Belly": "#FEF3C7",        # Cream belly, puffed cheek pouches, inner ears (Nutkin -> #FFEDD5)
        "Mat_Accent": "#B45309",       # Giant oak acorn nut body (Nutkin -> golden #D97706)
        "Mat_Detail": "#78350F",       # Acorn textured cap & stem
        "Mat_Dark": "#451A03",         # Dark brown nose & acorn cap hatch
        "Mat_Bone": "#FFFFFF",         # Crisp white buck teeth
        "Mat_EyeIris": "#92400E",      # Warm amber-brown eyes (Nutkin -> #9A3412)
    })

    # 1. Plump upright squirrel torso (z=0.10..0.72)
    torso_profile = [
        (0.08, 0.10),
        (0.19, 0.14),
        (0.250, 0.25),
        (0.255, 0.39),
        (0.225, 0.54),
        (0.185, 0.65),
        (0.125, 0.71),
        (0.06, 0.73),
    ]
    torso = make_lathe("Squirrel_Torso", mats["Mat_Primary"], torso_profile, loc=(0.0, 0.0, 0.0), segs=14, sx=1.02, sy=0.92)
    belly = make_ellipsoid(
        "Squirrel_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.158, 0.380),
        radii=(0.168, 0.114, 0.195),
        cuts=2,
        outline_weight=0.0,
    )

    # Sturdy grounded squirrel hind feet
    foot_l = _make_grounded_foot("Squirrel_Foot_L", mats["Mat_Primary"], +0.138, -0.055, rx=0.076, ry=0.128, rz=0.056, yaw_deg=-12.0)
    foot_r = mirror_x(foot_l, "Squirrel_Foot_R")
    leg_l = make_ellipsoid(
        "Squirrel_Leg_L",
        mats["Mat_Primary"],
        loc=(+0.148, 0.01, 0.145),
        radii=(0.082, 0.095, 0.100),
        cuts=2,
        outline_weight=root_fade_weight((+0.148, 0.01, 0.21), 0.02, 0.07),
    )
    leg_r = mirror_x(leg_l, "Squirrel_Leg_R")

    # 2. GIANT S-curled fluffy squirrel tail sweeping out to +X so it frames FRONT 0° & matches nutkin.webp!
    tail_pts = [
        (0.0, +0.18, 0.20),
        (+0.18, +0.34, 0.28),
        (+0.34, +0.44, 0.52),
        (+0.37, +0.45, 0.82),
        (+0.30, +0.40, 1.10),
        (+0.18, +0.30, 1.24),
        (+0.13, +0.24, 1.13),
    ]
    tail_rads = [0.082, 0.132, 0.164, 0.178, 0.158, 0.122, 0.072]
    tail_main = make_tube(
        "Squirrel_Tail",
        mats["Mat_Primary"],
        tail_pts,
        tail_rads,
        segs=10,
        scale_xy=(0.90, 1.08),
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, 0.18, 0.20), 0.02, 0.10),
    )
    # Sculpted plush highlight plume stripe sweeping visibly along outer side/back of tail (Mat_Secondary!)
    plume_pts = [
        (+0.22, +0.36, 0.34),
        (+0.39, +0.46, 0.58),
        (+0.42, +0.48, 0.86),
        (+0.34, +0.43, 1.12),
        (+0.21, +0.34, 1.25),
    ]
    tail_plume = make_tube(
        "Squirrel_TailPlume",
        mats["Mat_Secondary"],
        plume_pts,
        [0.068, 0.098, 0.108, 0.088, 0.056],
        segs=8,
        scale_xy=(0.85, 1.0),
        smooth_subdivs=2,
        outline_weight=0.0,
    )

    # 3. Chubby puffed-cheek squirrel head (z=0.68..1.14)
    hc = Vector((0.0, -0.02, 0.905))
    hr = (0.235, 0.222, 0.215)
    head = make_ellipsoid("Squirrel_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3)

    # Iconic nut-stuffed puffed cheek pouches (twin wide rounded outer + cream inner puffs!)
    cheek_outer_l = make_ellipsoid(
        "Squirrel_CheekOut_L",
        mats["Mat_Primary"],
        loc=(+0.208, -0.112, 0.826),
        radii=(0.128, 0.110, 0.102),
        cuts=2,
        outline_weight=root_fade_weight((+0.11, -0.06, 0.85), 0.02, 0.08),
    )
    cheek_outer_r = mirror_x(cheek_outer_l, "Squirrel_CheekOut_R")
    cheek_cream_l = make_ellipsoid(
        "Squirrel_CheekCream_L",
        mats["Mat_Belly"],
        loc=(+0.188, -0.155, 0.816),
        radii=(0.102, 0.084, 0.084),
        cuts=2,
        outline_weight=0.0,
    )
    cheek_cream_r = mirror_x(cheek_cream_l, "Squirrel_CheekCream_R")
    muzzle = make_ellipsoid(
        "Squirrel_Muzzle",
        mats["Mat_Belly"],
        loc=(0.0, -0.200, 0.822),
        radii=(0.130, 0.072, 0.075),
        cuts=2,
        outline_weight=0.0,
    )
    nose = make_uv_sphere(
        "Squirrel_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.278, 0.862),
        r=0.036,
        scale=(1.22, 0.85, 0.78),
        segs=10,
        rings=7,
        outline_weight=0.50,
    )
    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.102, 0.945, push=0.015)
    eyes = make_eye_set(
        "Squirrel_Eye",
        mats,
        left_loc=(+0.102, eye_y, 0.945),
        radius=0.052,
        style="standard",
        brow=True,
        brow_angle_deg=9.0,
        sclera_outline=0.45,
    )
    teeth = _make_buck_teeth("Squirrel", mats, mats["Mat_Bone"], y_front=-0.268, z_top=0.806, width=0.054, height=0.044)
    mouth = _make_rodent_smile("Squirrel", mats, y_front=-0.274, z_mouth=0.812, half_w=0.064, dip=0.018)

    # Pointed tufted squirrel ears (top at z ~ 1.32)
    ear_pts = [(0.0, 0.0), (+0.075, +0.20), (-0.065, +0.10), (-0.055, -0.02)]
    ear_l_outer = make_extruded_poly(
        "Squirrel_Ear_L",
        mats["Mat_Primary"],
        ear_pts,
        depth=0.052,
        plane="XZ",
        loc=(+0.155, -0.01, 1.055),
        rot=(math.radians(-6.0), math.radians(6.0), math.radians(14.0)),
        bevel=0.010,
        outline_weight=root_fade_weight((+0.14, -0.01, 1.05), 0.02, 0.07),
    )
    ear_l_inner = make_extruded_poly(
        "Squirrel_EarInner_L",
        mats["Mat_Belly"],
        [(0.0, 0.02), (+0.048, +0.145), (-0.036, +0.085)],
        depth=0.018,
        plane="XZ",
        loc=(+0.158, -0.036, 1.062),
        rot=(math.radians(-6.0), math.radians(6.0), math.radians(14.0)),
        bevel=0.002,
        outline_weight=0.0,
    )
    ear_l_tuft = make_horn_or_fang(
        "Squirrel_EarTuft_L",
        mats["Mat_PrimaryDark"],
        (+0.222, -0.015, 1.240),
        (+0.045, +0.015, +0.085),
        base_r=0.024,
        tip_r=0.004,
        curve_mid=(0.015, 0.0, 0.025),
        segs=6,
        steps=4,
        outline_weight=root_fade_weight((+0.222, -0.015, 1.240), 0.01, 0.04),
    )
    ear_r_outer = mirror_x(ear_l_outer, "Squirrel_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Squirrel_EarInner_R")
    ear_r_tuft = mirror_x(ear_l_tuft, "Squirrel_EarTuft_R")

    # 4. Giant Oak Acorn hugged snugly in front of chest + arms wrapping it!
    acorn_c = Vector((0.0, -0.315, 0.375))
    acorn_profile = [
        (0.004, -0.145),
        (0.045, -0.120),
        (0.095, -0.075),
        (0.118, -0.010),
        (0.118, +0.048),
        (0.085, +0.068),
    ]
    acorn_nut = make_lathe(
        "Squirrel_AcornNut",
        mats["Mat_Accent"],
        acorn_profile,
        loc=acorn_c,
        rot=(math.radians(8.0), 0.0, 0.0),
        segs=16,
    )
    # Glossy pale highlight band on front of acorn nut
    acorn_shine = make_tube(
        "Squirrel_AcornShine",
        mats["Mat_Secondary"],
        [(-0.048, -0.415, 0.405), (-0.056, -0.422, 0.355), (-0.036, -0.405, 0.305)],
        [0.013, 0.015, 0.011],
        segs=6,
        outline_weight=0.0,
    )
    cap_profile = [
        (0.132, +0.035),
        (0.138, +0.068),
        (0.115, +0.105),
        (0.068, +0.128),
        (0.018, +0.138),
    ]
    acorn_cap = make_lathe(
        "Squirrel_AcornCap",
        mats["Mat_Detail"],
        cap_profile,
        loc=acorn_c,
        rot=(math.radians(8.0), 0.0, 0.0),
        segs=16,
    )
    acorn_stem = make_tube(
        "Squirrel_AcornStem",
        mats["Mat_Detail"],
        [(0.0, -0.305, 0.505), (+0.015, -0.300, 0.555), (+0.045, -0.295, 0.585)],
        [0.018, 0.016, 0.013],
        segs=7,
    )
    # Subtle cap cross-hatch bands (outline_weight=0.0)
    acorn_hatches = []
    for dx in (-0.055, 0.0, +0.055):
        acorn_hatches.append(
            make_box(
                f"Squirrel_AcornHatch_{dx:+.2f}",
                mats["Mat_Dark"],
                loc=(dx, -0.435 + abs(dx) * 0.25, 0.455),
                size=(0.011, 0.014, 0.072),
                rot=(math.radians(22.0), math.radians(16.0), 0.0),
                bevel=0.0,
                outline_weight=0.0,
            )
        )
    acorn_objs = [acorn_nut, acorn_shine, acorn_cap, acorn_stem, *acorn_hatches]

    # Arms hugging the sides of the giant acorn!
    arm_l = make_tube(
        "Squirrel_Arm_L",
        mats["Mat_Primary"],
        [(+0.20, -0.02, 0.54), (+0.26, -0.14, 0.44), (+0.15, -0.29, 0.37)],
        [0.062, 0.052, 0.044],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.20, -0.02, 0.54), 0.02, 0.07),
    )
    paw_l = make_uv_sphere(
        "Squirrel_Paw_L",
        mats["Mat_Primary"],
        loc=(+0.132, -0.315, 0.365),
        r=0.060,
        scale=(1.02, 1.05, 0.85),
        segs=10,
        rings=7,
    )
    arm_r = mirror_x(arm_l, "Squirrel_Arm_R")
    paw_r = mirror_x(paw_l, "Squirrel_Paw_R")

    # 5. Armature & Skinning (with Prop bone so acorn + paws move together smoothly!)
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="GreedySquirrel_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.38)),
            "Spine": ((0.0, 0.0, 0.38), (0.0, -0.01, 0.68)),
            "Head": ((0.0, -0.01, 0.68), (0.0, -0.02, 1.16)),
            "Ear_L": ((+0.15, -0.01, 1.05), (+0.24, 0.0, 1.32)),
            "Ear_R": ((-0.15, -0.01, 1.05), (-0.24, 0.0, 1.32)),
            "Arm_L": ((+0.20, -0.02, 0.54), (+0.13, -0.32, 0.37)),
            "Arm_R": ((-0.20, -0.02, 0.54), (-0.13, -0.32, 0.37)),
            "Leg_L": ((+0.14, 0.0, 0.18), (+0.14, -0.06, 0.02)),
            "Leg_R": ((-0.14, 0.0, 0.18), (-0.14, -0.06, 0.02)),
            "Tail_0": ((0.0, 0.18, 0.20), (+0.26, 0.39, 0.44)),
            "Tail_1": ((+0.26, 0.39, 0.44), (+0.37, 0.45, 0.88)),
            "Tail_2": ((+0.37, 0.45, 0.88), (+0.16, 0.27, 1.20)),
        },
        extra_bones=[("Prop", "Spine", (0.0, -0.04, 0.50), (0.0, -0.32, 0.38))],
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid([leg_l, foot_l], arm_obj, "Leg_L")
    bind_rigid([leg_r, foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid(acorn_objs, arm_obj, "Prop")
    bind_rigid(
        [head, cheek_outer_l, cheek_outer_r, cheek_cream_l, cheek_cream_r, muzzle, nose, *eyes, *teeth, *mouth],
        arm_obj,
        "Head",
    )
    bind_rigid([ear_l_outer, ear_l_inner, ear_l_tuft], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner, ear_r_tuft], arm_obj, "Ear_R")
    bind_chain(tail_main, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.24)
    bind_chain(tail_plume, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.24)

    bake_enemy_animations(
        arm_obj,
        body_plan="biped_chibi",
        hover=False,
        anim_cfg={"amp": 1.05},
        custom_pose_fn=_make_hug_prop_pose_fn(arm_l_lift=24.0, prop_pitch=24.0),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 4. DOZY BUNNY (`dozy-bunny.glb`) — Matches dozy-bunny.webp, naturallySleepy!
# ============================================================================

def build_dozy_bunny(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#E2BE92",      # Warm cream-tan bunny fur (dozy-bunny.webp)
        "Mat_PrimaryDark": "#C49B6E",  # Warm tan sleepy eyelid hoods & foot detail
        "Mat_Secondary": "#3B82F6",    # Royal blue nightcap body
        "Mat_Accent": "#BAE6FD",       # Sky-blue stripes on nightcap
        "Mat_Belly": "#FEF3C7",        # Cozy cream belly, scalloped chest fluff, muzzle
        "Mat_Detail": "#FDA4AF",       # Pink inner droopy ears & cute triangular pink nose
        "Mat_Detail2": "#FFFFFF",      # Fluffy white nightcap cuff, pom-pom, cotton tail, buck teeth
        "Mat_Blush": "#FDA4AF",        # Soft sleepy cheek blush
        "Mat_EyeIris": "#6366F1",      # Dreamy indigo eyes
    })

    # 1. Warm plump upright bunny torso (z=0.10..0.72)
    torso_profile = [
        (0.08, 0.10),
        (0.20, 0.14),
        (0.260, 0.25),
        (0.262, 0.39),
        (0.232, 0.54),
        (0.188, 0.65),
        (0.130, 0.71),
        (0.06, 0.73),
    ]
    torso = make_lathe("Dozy_Torso", mats["Mat_Primary"], torso_profile, loc=(0.0, 0.0, 0.0), segs=14, sx=1.02, sy=0.92)
    belly = make_ellipsoid(
        "Dozy_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.162, 0.375),
        radii=(0.175, 0.118, 0.195),
        cuts=2,
        outline_weight=0.0,
    )
    # Scalloped 3-lobe fluffy chest tuft
    chest_puffs = [
        make_uv_sphere("Dozy_ChestPuffC", mats["Mat_Belly"], loc=(0.0, -0.228, 0.575), r=0.064, scale=(1.05, 0.72, 0.92), segs=10, rings=7, outline_weight=0.45),
        make_uv_sphere("Dozy_ChestPuffL", mats["Mat_Belly"], loc=(+0.072, -0.215, 0.585), r=0.052, scale=(1.0, 0.70, 0.90), segs=10, rings=7, outline_weight=0.40),
        make_uv_sphere("Dozy_ChestPuffR", mats["Mat_Belly"], loc=(-0.072, -0.215, 0.585), r=0.052, scale=(1.0, 0.70, 0.90), segs=10, rings=7, outline_weight=0.40),
    ]

    # Big comfy grounded bunny hind feet (z=0.002)
    foot_l = _make_grounded_foot("Dozy_Foot_L", mats["Mat_Primary"], +0.145, -0.065, rx=0.088, ry=0.148, rz=0.062, yaw_deg=-14.0)
    foot_r = mirror_x(foot_l, "Dozy_Foot_R")
    foot_pad_l = make_uv_sphere(
        "Dozy_FootToe_L",
        mats["Mat_Belly"],
        loc=(+0.165, -0.165, 0.040),
        r=0.055,
        scale=(1.1, 0.85, 0.65),
        segs=10,
        rings=6,
        outline_weight=0.0,
    )
    foot_pad_r = mirror_x(foot_pad_l, "Dozy_FootToe_R")
    leg_l = make_ellipsoid(
        "Dozy_Leg_L",
        mats["Mat_Primary"],
        loc=(+0.155, 0.01, 0.145),
        radii=(0.090, 0.105, 0.105),
        cuts=2,
        outline_weight=root_fade_weight((+0.155, 0.01, 0.21), 0.02, 0.08),
    )
    leg_r = mirror_x(leg_l, "Dozy_Leg_R")

    # Relaxed tucked bunny arms resting gently in front of tummy (like dozy-bunny.webp!)
    arm_l = make_tube(
        "Dozy_Arm_L",
        mats["Mat_Primary"],
        [(+0.20, -0.02, 0.54), (+0.24, -0.12, 0.44), (+0.15, -0.23, 0.40)],
        [0.064, 0.054, 0.048],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.20, -0.02, 0.54), 0.02, 0.07),
    )
    paw_l = make_uv_sphere(
        "Dozy_Paw_L",
        mats["Mat_Belly"],
        loc=(+0.135, -0.255, 0.398),
        r=0.058,
        scale=(1.08, 0.92, 0.84),
        segs=10,
        rings=7,
    )
    arm_r = mirror_x(arm_l, "Dozy_Arm_R")
    paw_r = mirror_x(paw_l, "Dozy_Paw_R")

    # Fluffy white cotton-puff bunny tail!
    tail_objs = _make_cotton_tail("Dozy", mats["Mat_Detail2"], y_root=0.22, z_root=0.24, scale=1.08)

    # 2. Cute plump bunny head + sleepy half-lidded eyes + triangular pink nose + buck teeth
    hc = Vector((0.0, -0.02, 0.905))
    hr = (0.252, 0.232, 0.228)
    head = make_ellipsoid("Dozy_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3)
    muzzle = make_ellipsoid(
        "Dozy_Muzzle",
        mats["Mat_Belly"],
        loc=(0.0, -0.215, 0.818),
        radii=(0.135, 0.072, 0.076),
        cuts=2,
        outline_weight=0.0,
    )
    # Soft rosy sleepy cheeks
    blush_l = make_uv_sphere(
        "Dozy_Blush_L",
        mats["Mat_Blush"],
        loc=(+0.168, -0.188, 0.845),
        r=0.042,
        scale=(1.1, 0.35, 0.72),
        rot=(0.0, 0.0, math.radians(-26.0)),
        segs=10,
        rings=6,
        outline_weight=0.0,
    )
    blush_r = mirror_x(blush_l, "Dozy_Blush_R")

    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.104, 0.922, push=0.017)
    eyes = _make_half_lidded_eyes(
        "Dozy_Eye",
        mats,
        left_loc=(+0.104, eye_y, 0.922),
        lid_mat=mats["Mat_PrimaryDark"],
        radius=0.063,
        lid_drop=0.50,
        lid_tilt_deg=-10.0,
    )
    # Cute triangular pink bunny nose
    nose = make_extruded_poly(
        "Dozy_Nose",
        mats["Mat_Detail"],
        [(-0.036, +0.022), (+0.036, +0.022), (0.0, -0.024)],
        depth=0.030,
        plane="XZ",
        loc=(0.0, -0.272, 0.855),
        bevel=0.007,
        outline_weight=0.55,
    )
    teeth = _make_buck_teeth("Dozy", mats, mats["Mat_Detail2"], y_front=-0.272, z_top=0.796, width=0.054, height=0.044)
    mouth = _make_rodent_smile("Dozy", mats, y_front=-0.278, z_mouth=0.805, half_w=0.062, dip=0.018)

    # 3. Long droopy lop-ears sweeping gently out & down from under the nightcap (matching dozy-bunny.webp!)
    ear_pts_l = [
        (+0.185, -0.02, 1.00),
        (+0.315, -0.03, 0.93),
        (+0.385, -0.02, 0.76),
        (+0.375, +0.01, 0.56),
    ]
    ear_l_outer = make_tube(
        "Dozy_Ear_L",
        mats["Mat_Primary"],
        ear_pts_l,
        [0.054, 0.082, 0.095, 0.064],
        segs=10,
        scale_xy=(1.15, 0.42),
        smooth_subdivs=2,
        outline_weight=root_fade_weight((+0.185, -0.02, 1.00), 0.02, 0.08),
    )
    ear_l_inner = make_tube(
        "Dozy_EarInner_L",
        mats["Mat_Detail"],
        [
            (+0.265, -0.056, 0.94),
            (+0.345, -0.056, 0.77),
            (+0.345, -0.026, 0.60),
        ],
        [0.046, 0.058, 0.042],
        segs=8,
        scale_xy=(1.0, 0.25),
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Dozy_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Dozy_EarInner_R")

    # 4. Iconic Striped Blue Droopy Nightcap w/ Fluffy White Cuff & Pom-Pom (z=1.02..1.38!)
    cuff_pts = []
    for k in range(16):
        a = math.tau * k / 16.0
        cuff_pts.append((math.cos(a) * 0.238, -0.02 + math.sin(a) * 0.222, 1.045 + math.sin(a) * 0.018))
    cap_cuff = make_tube("Dozy_CapCuff", mats["Mat_Detail2"], cuff_pts, 0.046, segs=8, closed=True)

    # Curved conical nightcap arching up & drooping playfully to +X/+Y (pom-pom visible from FRONT & PROFILE!)
    cap_pts = [
        (0.00, -0.02, 1.06),
        (+0.03, +0.02, 1.18),
        (+0.11, +0.09, 1.29),
        (+0.22, +0.16, 1.32),
        (+0.33, +0.21, 1.22),
        (+0.38, +0.24, 1.11),
    ]
    cap_rads = [0.228, 0.195, 0.145, 0.095, 0.052, 0.024]
    cap_body = make_tube(
        "Dozy_Nightcap",
        mats["Mat_Secondary"],
        cap_pts,
        cap_rads,
        segs=12,
        smooth_subdivs=1,
        outline_weight=1.0,
    )
    # 3 crisp sky-blue stripe bands wrapping cleanly around the nightcap!
    cap_stripes = []
    for idx, (i0, i1, r_s) in enumerate([(0, 1, 0.212), (1, 2, 0.172), (2, 3, 0.120)]):
        p0, p1 = Vector(cap_pts[i0]), Vector(cap_pts[i1])
        mid = p0 * 0.45 + p1 * 0.55
        tdir = (p1 - p0).normalized()
        rq = Vector((0.0, 0.0, 1.0)).rotation_difference(tdir).to_euler("XYZ")
        cap_stripes.append(
            make_cylinder(
                f"Dozy_CapStripe_{idx}",
                mats["Mat_Accent"],
                loc=mid,
                r_bot=r_s * 1.04,
                r_top=r_s * 0.96,
                depth=0.044,
                rot=rq,
                segs=12,
                cap=False,
                outline_weight=0.0,
            )
        )
    # Fluffy white pom-pom ball at drooping nightcap tip
    pom = make_uv_sphere(
        "Dozy_CapPom",
        mats["Mat_Detail2"],
        loc=(+0.405, +0.258, 1.072),
        r=0.076,
        segs=10,
        rings=7,
    )
    cap_objs = [cap_cuff, cap_body, *cap_stripes, pom]

    # 5. Armature & Skinning (naturally_sleepy=True bakes `sleepy` clip!)
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="DozyBunny_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.38)),
            "Spine": ((0.0, 0.0, 0.38), (0.0, -0.01, 0.68)),
            "Head": ((0.0, -0.01, 0.68), (0.0, -0.02, 1.24)),
            "Ear_L": ((+0.185, -0.02, 1.00), (+0.38, 0.0, 0.58)),
            "Ear_R": ((-0.185, -0.02, 1.00), (-0.38, 0.0, 0.58)),
            "Arm_L": ((+0.20, -0.02, 0.54), (+0.14, -0.26, 0.40)),
            "Arm_R": ((-0.20, -0.02, 0.54), (-0.14, -0.26, 0.40)),
            "Leg_L": ((+0.15, 0.0, 0.18), (+0.15, -0.07, 0.02)),
            "Leg_R": ((-0.15, 0.0, 0.18), (-0.15, -0.07, 0.02)),
            "Tail_0": ((0.0, 0.20, 0.24), (0.0, 0.35, 0.28)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid(chest_puffs, arm_obj, "Spine")
    bind_rigid([leg_l, foot_l, foot_pad_l], arm_obj, "Leg_L")
    bind_rigid([leg_r, foot_r, foot_pad_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid(tail_objs, arm_obj, "Tail_0")
    bind_rigid(
        [head, muzzle, blush_l, blush_r, *eyes, nose, *teeth, *mouth, *cap_objs],
        arm_obj,
        "Head",
    )
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, naturally_sleepy=True, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 5. RABBIT (`rabbit.glb`) — Clean Bare-Headed Lagomorph, shared by SNOW HARE!
# ============================================================================

def build_rabbit(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#D69E5E",      # Warm tawny rabbit fur (Snow Hare -> snow-white #F8FAFC)
        "Mat_PrimaryDark": "#B37C40",  # Subtle fur accents (Snow Hare -> ice-grey #CBD5E1)
        "Mat_Secondary": "#FFFFFF",    # Fluffy white cotton tail
        "Mat_Accent": "#FDA4AF",       # Pink inner ears (Snow Hare -> icy sky-blue #7DD3FC!)
        "Mat_Belly": "#FEF3C7",        # Cream belly, chest scallop, muzzle, paws (Snow Hare -> #E0F2FE)
        "Mat_Detail": "#D69E5E",       # UPPER EAR TIPS! Flush on Rabbit, JET-BLACK #1E293B on Snow Hare!
        "Mat_Detail2": "#D69E5E",      # Forehead diamond tuft! Flush on Rabbit, FROSTY BLUE #7DD3FC on Snow Hare!
        "Mat_Blush": "#FB7185",        # Cute triangular pink bunny nose + subtle cheek blush!
        "Mat_Bone": "#FFFFFF",         # Crisp white buck teeth
        "Mat_EyeIris": "#B45309",      # Warm amber eyes (Snow Hare -> glacial blue #0284C7!)
    })

    # 1. Alert athletic upright bunny torso (z=0.10..0.70)
    torso_profile = [
        (0.08, 0.10),
        (0.19, 0.14),
        (0.245, 0.25),
        (0.248, 0.39),
        (0.218, 0.53),
        (0.178, 0.64),
        (0.120, 0.69),
        (0.06, 0.71),
    ]
    torso = make_lathe("Rabbit_Torso", mats["Mat_Primary"], torso_profile, loc=(0.0, 0.0, 0.0), segs=14, sx=1.02, sy=0.92)
    belly = make_ellipsoid(
        "Rabbit_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.155, 0.365),
        radii=(0.165, 0.112, 0.190),
        cuts=2,
        outline_weight=0.0,
    )
    chest_puffs = [
        make_uv_sphere("Rabbit_ChestC", mats["Mat_Belly"], loc=(0.0, -0.215, 0.560), r=0.062, scale=(1.05, 0.72, 0.90), segs=10, rings=7, outline_weight=0.45),
        make_uv_sphere("Rabbit_ChestL", mats["Mat_Belly"], loc=(+0.068, -0.202, 0.570), r=0.050, scale=(1.0, 0.70, 0.88), segs=10, rings=7, outline_weight=0.40),
        make_uv_sphere("Rabbit_ChestR", mats["Mat_Belly"], loc=(-0.068, -0.202, 0.570), r=0.050, scale=(1.0, 0.70, 0.88), segs=10, rings=7, outline_weight=0.40),
    ]

    # Grounded springy bunny hind feet (z=0.002)
    foot_l = _make_grounded_foot("Rabbit_Foot_L", mats["Mat_Belly"], +0.142, -0.068, rx=0.084, ry=0.150, rz=0.058, yaw_deg=-13.0)
    foot_r = mirror_x(foot_l, "Rabbit_Foot_R")
    leg_l = make_ellipsoid(
        "Rabbit_Leg_L",
        mats["Mat_Primary"],
        loc=(+0.150, 0.01, 0.145),
        radii=(0.088, 0.102, 0.102),
        cuts=2,
        outline_weight=root_fade_weight((+0.150, 0.01, 0.21), 0.02, 0.08),
    )
    leg_r = mirror_x(leg_l, "Rabbit_Leg_R")

    # Alert poised front bunny arms & rounded cream paws
    arm_l = make_tube(
        "Rabbit_Arm_L",
        mats["Mat_Primary"],
        [(+0.195, -0.02, 0.53), (+0.265, -0.10, 0.44), (+0.215, -0.22, 0.42)],
        [0.058, 0.048, 0.042],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.195, -0.02, 0.53), 0.02, 0.07),
    )
    paw_l = make_uv_sphere(
        "Rabbit_Paw_L",
        mats["Mat_Belly"],
        loc=(+0.205, -0.255, 0.425),
        r=0.056,
        scale=(1.08, 0.92, 0.84),
        segs=10,
        rings=7,
    )
    arm_r = mirror_x(arm_l, "Rabbit_Arm_R")
    paw_r = mirror_x(paw_l, "Rabbit_Paw_R")

    tail_objs = _make_cotton_tail("Rabbit", mats["Mat_Secondary"], y_root=0.21, z_root=0.24, scale=1.08)

    # 2. Bare-headed expressive lagomorph head (z=0.66..1.08)
    hc = Vector((0.0, -0.02, 0.875))
    hr = (0.252, 0.228, 0.214)
    head = make_ellipsoid("Rabbit_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3)
    muzzle = make_ellipsoid(
        "Rabbit_Muzzle",
        mats["Mat_Belly"],
        loc=(0.0, -0.212, 0.798),
        radii=(0.134, 0.072, 0.074),
        cuts=2,
        outline_weight=0.0,
    )
    # Diamond forehead crest/tuft on Mat_Detail2 (flush on Rabbit, frosty cyan crest on Snow Hare!)
    forehead_crest = make_extruded_poly(
        "Rabbit_BrowCrest",
        mats["Mat_Detail2"],
        [(0.0, +0.068), (+0.046, -0.015), (0.0, +0.008), (-0.046, -0.015)],
        depth=0.022,
        plane="XZ",
        loc=(0.0, -0.226, 0.992),
        rot=(math.radians(-20.0), 0.0, 0.0),
        bevel=0.004,
        outline_weight=0.0,
    )
    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.102, 0.905, push=0.016)
    eyes = make_eye_set(
        "Rabbit_Eye",
        mats,
        left_loc=(+0.102, eye_y, 0.905),
        radius=0.056,
        style="standard",
        brow=True,
        brow_angle_deg=11.0,
        sclera_outline=0.45,
    )
    nose = make_extruded_poly(
        "Rabbit_Nose",
        mats["Mat_Blush"],
        [(-0.036, +0.022), (+0.036, +0.022), (0.0, -0.024)],
        depth=0.028,
        plane="XZ",
        loc=(0.0, -0.264, 0.835),
        bevel=0.006,
        outline_weight=0.0,
    )
    teeth = _make_buck_teeth("Rabbit", mats, mats["Mat_Bone"], y_front=-0.264, z_top=0.778, width=0.054, height=0.044)
    mouth = _make_rodent_smile("Rabbit", mats, y_front=-0.270, z_mouth=0.786, half_w=0.062, dip=0.018)

    # 3. TALL ALERT ARTICULATED RABBIT EARS (z=1.00..1.40) w/ split Mat_Detail upper tips for Snow Hare!
    # Lower 72% on Mat_Primary, upper 28% tip on Mat_Detail (black tips on Snow Hare!)
    ear_base_pts = [
        (+0.115, -0.01, 1.00),
        (+0.155, -0.01, 1.14),
        (+0.180, +0.00, 1.27),
        (+0.186, +0.01, 1.33),
    ]
    ear_l_lower = make_tube(
        "Rabbit_EarLower_L",
        mats["Mat_Primary"],
        ear_base_pts,
        [0.054, 0.072, 0.066, 0.048],
        segs=10,
        scale_xy=(1.08, 0.44),
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.115, -0.01, 1.00), 0.02, 0.08),
    )
    ear_tip_pts = [
        (+0.184, +0.006, 1.292),
        (+0.186, +0.014, 1.358),
        (+0.182, +0.018, 1.402),
    ]
    ear_l_tip = make_tube(
        "Rabbit_EarTip_L",
        mats["Mat_Detail"],
        ear_tip_pts,
        [0.060, 0.048, 0.018],
        segs=10,
        scale_xy=(1.08, 0.44),
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.184, +0.006, 1.292), 0.036, 0.072),
    )
    ear_l_inner = make_tube(
        "Rabbit_EarInner_L",
        mats["Mat_Accent"],
        [(+0.132, -0.036, 1.06), (+0.162, -0.034, 1.18), (+0.178, -0.022, 1.29)],
        [0.032, 0.044, 0.032],
        segs=8,
        scale_xy=(1.0, 0.25),
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    ear_r_lower = mirror_x(ear_l_lower, "Rabbit_EarLower_R")
    ear_r_tip = mirror_x(ear_l_tip, "Rabbit_EarTip_R")
    ear_r_inner = mirror_x(ear_l_inner, "Rabbit_EarInner_R")

    # 4. Armature & Skinning
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="Rabbit_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.36)),
            "Spine": ((0.0, 0.0, 0.36), (0.0, -0.01, 0.66)),
            "Head": ((0.0, -0.01, 0.66), (0.0, -0.02, 1.08)),
            "Ear_L": ((+0.115, -0.01, 1.00), (+0.185, 0.01, 1.40)),
            "Ear_R": ((-0.115, -0.01, 1.00), (-0.185, 0.01, 1.40)),
            "Arm_L": ((+0.195, -0.02, 0.53), (+0.21, -0.26, 0.42)),
            "Arm_R": ((-0.195, -0.02, 0.53), (-0.21, -0.26, 0.42)),
            "Leg_L": ((+0.15, 0.0, 0.18), (+0.15, -0.07, 0.02)),
            "Leg_R": ((-0.15, 0.0, 0.18), (-0.15, -0.07, 0.02)),
            "Tail_0": ((0.0, 0.20, 0.24), (0.0, 0.35, 0.28)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid(chest_puffs, arm_obj, "Spine")
    bind_rigid([leg_l, foot_l], arm_obj, "Leg_L")
    bind_rigid([leg_r, foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid(tail_objs, arm_obj, "Tail_0")
    bind_rigid([head, muzzle, forehead_crest, *eyes, nose, *teeth, *mouth], arm_obj, "Head")
    bind_rigid([ear_l_lower, ear_l_tip, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_lower, ear_r_tip, ear_r_inner], arm_obj, "Ear_R")

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, anim_cfg={"amp": 1.0})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 6. SPINY HEDGEHOG (`spiny-hedgehog.glb`) — Upright Chibi Hedgehog w/ Quill Fan
# ============================================================================

def build_spiny_hedgehog(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#5C3A21",      # Chestnut-brown back quills & widow's-peak brow cap
        "Mat_PrimaryDark": "#3E2723",  # Deep chestnut back quill shell underlayer
        "Mat_Secondary": "#D6B899",    # Warm tan upright hedgehog body & limbs
        "Mat_Accent": "#FDE68A",       # Cream quill highlight tips!
        "Mat_Belly": "#FDF4E7",        # Soft cream belly
        "Mat_Detail": "#F5E6D3",       # Warm cream face & outer round ears
        "Mat_Blush": "#FDA4AF",        # Pink inner ears & subtle cheek blush
        "Mat_Dark": "#3E2723",         # Glossy dark brown button nose
        "Mat_Bone": "#FEF3C7",         # Buck teeth
        "Mat_EyeIris": "#B45309",      # Warm amber-brown eyes
    })

    # 1. Plump upright hedgehog torso (z=0.10..0.72)
    torso = make_ellipsoid(
        "Hedge_Torso",
        mats["Mat_Secondary"],
        loc=(0.0, -0.02, 0.405),
        radii=(0.268, 0.242, 0.305),
        cuts=3,
    )
    belly = make_ellipsoid(
        "Hedge_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.172, 0.385),
        radii=(0.182, 0.122, 0.200),
        cuts=2,
        outline_weight=0.0,
    )

    # Stubby grounded tan paws (z=0.002)
    foot_l = _make_grounded_foot("Hedge_Foot_L", mats["Mat_Detail"], +0.145, -0.060, rx=0.082, ry=0.118, rz=0.056, yaw_deg=-10.0)
    foot_r = mirror_x(foot_l, "Hedge_Foot_R")
    arm_l = make_tube(
        "Hedge_Arm_L",
        mats["Mat_Secondary"],
        [(+0.21, -0.04, 0.52), (+0.26, -0.14, 0.43), (+0.19, -0.25, 0.40)],
        [0.062, 0.052, 0.046],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.21, -0.04, 0.52), 0.02, 0.07),
    )
    paw_l = make_uv_sphere("Hedge_Paw_L", mats["Mat_Detail"], loc=(+0.18, -0.275, 0.400), r=0.058, scale=(1.06, 0.95, 0.85), segs=10, rings=6)
    arm_r = mirror_x(arm_l, "Hedge_Arm_R")
    paw_r = mirror_x(paw_l, "Hedge_Paw_R")

    # 2. Plump 360° Chestnut Quill Mantle Dome + Wide Radial Quill Fan + Cream Highlight Tips!
    quill_shell = make_ellipsoid(
        "Hedge_QuillShell",
        mats["Mat_PrimaryDark"],
        loc=(0.0, +0.075, 0.655),
        radii=(0.335, 0.260, 0.435),
        cuts=3,
    )
    quill_objs = [quill_shell]
    # Outer dramatic radial crown fan (visible boldly in FRONT 0° & 3/4 +30°!)
    fan_angles = [-84, -62, -40, -18, 0, 18, 40, 62, 84]
    for idx, deg in enumerate(fan_angles):
        rad = math.radians(deg)
        sx = math.sin(rad)
        cz_dir = math.cos(rad)
        base = Vector((sx * 0.26, +0.055, 0.72 + cz_dir * 0.25))
        length = 0.30 if abs(deg) <= 42 else 0.26
        tip_off = Vector((sx * length, +0.085, cz_dir * length + 0.02))
        q = make_horn_or_fang(
            f"Hedge_FanQuill_{idx}",
            mats["Mat_Primary"],
            base,
            tip_off,
            base_r=0.074,
            tip_r=0.008,
            curve_mid=(sx * 0.015, +0.03, cz_dir * 0.015),
            segs=6,
            steps=3,
            outline_weight=root_fade_weight(base, 0.02, 0.08),
        )
        quill_objs.append(q)
        # Cream highlight tip cap on alternating outer fan quills
        if idx % 2 == 0:
            tip_start = base + tip_off * 0.62 + Vector((0.0, -0.010, 0.0))
            tip_seg = tip_off * 0.36
            quill_objs.append(
                make_horn_or_fang(
                    f"Hedge_FanTip_{idx}",
                    mats["Mat_Accent"],
                    tip_start,
                    tip_seg,
                    base_r=0.030,
                    tip_r=0.005,
                    curve_mid=(0.0, 0.0, 0.0),
                    segs=5,
                    steps=2,
                    outline_weight=0.0,
                )
            )
    # Full 360° back quills sweeping backward across the spine (so BACK 180° & PROFILE +90° bristle!)
    back_specs = [
        (0.0, 0.25, 0.96, 0.0, +0.23, +0.11),
        (+0.16, 0.23, 0.90, +0.10, +0.22, +0.08),
        (-0.16, 0.23, 0.90, -0.10, +0.22, +0.08),
        (0.0, 0.29, 0.72, 0.0, +0.24, +0.02),
        (+0.18, 0.26, 0.66, +0.13, +0.22, 0.0),
        (-0.18, 0.26, 0.66, -0.13, +0.22, 0.0),
        (0.0, 0.27, 0.46, 0.0, +0.22, -0.05),
        (+0.16, 0.23, 0.42, +0.11, +0.19, -0.05),
        (-0.16, 0.23, 0.42, -0.11, +0.19, -0.05),
    ]
    for idx, (bx, by, bz, tx, ty, tz) in enumerate(back_specs):
        base = Vector((bx, by, bz))
        off = Vector((tx, ty, tz))
        quill_objs.append(
            make_horn_or_fang(
                f"Hedge_BackQuill_{idx}",
                mats["Mat_Primary"],
                base,
                off,
                base_r=0.068,
                tip_r=0.008,
                curve_mid=(0.0, 0.02, 0.02),
                segs=6,
                steps=3,
                outline_weight=root_fade_weight(base, 0.02, 0.08),
            )
        )
        if idx % 2 == 0:
            quill_objs.append(
                make_horn_or_fang(
                    f"Hedge_BackTip_{idx}",
                    mats["Mat_Accent"],
                    base + off * 0.64,
                    off * 0.35,
                    base_r=0.028,
                    tip_r=0.005,
                    curve_mid=(0.0, 0.0, 0.0),
                    segs=5,
                    steps=2,
                    outline_weight=0.0,
                )
            )

    # 3. Warm cream face + widow's-peak quill brow cap + round pink-lined ears + glossy button nose!
    hc = Vector((0.0, -0.06, 0.855))
    hr = (0.248, 0.222, 0.215)
    head = make_ellipsoid("Hedge_Head", mats["Mat_Detail"], loc=hc, radii=hr, cuts=3)
    # Chestnut widow's-peak brow cap hugging top of head
    cap_top = make_ellipsoid(
        "Hedge_BrowCap",
        mats["Mat_Primary"],
        loc=(0.0, -0.035, 0.945),
        radii=(0.256, 0.224, 0.145),
        cuts=3,
        outline_weight=0.85,
    )
    widow_peak = make_extruded_poly(
        "Hedge_WidowPeak",
        mats["Mat_Primary"],
        [(-0.18, +0.06), (0.0, -0.055), (+0.18, +0.06), (+0.14, +0.11), (-0.14, +0.11)],
        depth=0.030,
        plane="XZ",
        loc=(0.0, -0.250, 0.955),
        rot=(math.radians(-18.0), 0.0, 0.0),
        bevel=0.005,
        outline_weight=0.0,
    )

    # Small round ears peeking at front temples
    ear_l_outer = make_uv_sphere(
        "Hedge_Ear_L",
        mats["Mat_Detail"],
        loc=(+0.235, -0.065, 0.975),
        r=0.078,
        scale=(0.95, 0.44, 0.95),
        rot=(0.0, 0.0, math.radians(18.0)),
        segs=12,
        rings=8,
        outline_weight=root_fade_weight((+0.19, -0.06, 0.96), 0.01, 0.06),
    )
    ear_l_inner = make_uv_sphere(
        "Hedge_EarInner_L",
        mats["Mat_Blush"],
        loc=(+0.240, -0.095, 0.975),
        r=0.046,
        scale=(0.90, 0.25, 0.90),
        rot=(0.0, 0.0, math.radians(18.0)),
        segs=10,
        rings=6,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Hedge_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Hedge_EarInner_R")

    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.102, 0.875, push=0.015)
    eyes = make_eye_set(
        "Hedge_Eye",
        mats,
        left_loc=(+0.102, eye_y, 0.875),
        radius=0.050,
        style="standard",
        brow=True,
        brow_angle_deg=11.0,
        sclera_outline=0.45,
    )
    nose = make_uv_sphere(
        "Hedge_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.298, 0.822),
        r=0.042,
        scale=(1.10, 0.95, 0.88),
        segs=12,
        rings=8,
        outline_weight=0.55,
    )
    nose_hi = make_uv_sphere(
        "Hedge_NoseHi",
        mats["Mat_EyeHighlight"],
        loc=(-0.014, -0.335, 0.835),
        r=0.013,
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    teeth = _make_buck_teeth("Hedge", mats, mats["Mat_Bone"], y_front=-0.278, z_top=0.768, width=0.052, height=0.042)
    mouth = _make_rodent_smile("Hedge", mats, y_front=-0.284, z_mouth=0.774, half_w=0.062, dip=0.018)

    # 4. Armature & Skinning
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="SpinyHedgehog_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, -0.02, 0.18), (0.0, -0.02, 0.38)),
            "Spine": ((0.0, -0.02, 0.38), (0.0, -0.03, 0.66)),
            "Head": ((0.0, -0.04, 0.66), (0.0, -0.06, 1.08)),
            "Ear_L": ((+0.20, -0.06, 0.96), (+0.29, -0.07, 1.03)),
            "Ear_R": ((-0.20, -0.06, 0.96), (-0.29, -0.07, 1.03)),
            "Arm_L": ((+0.21, -0.04, 0.52), (+0.22, -0.27, 0.40)),
            "Arm_R": ((-0.21, -0.04, 0.52), (-0.22, -0.27, 0.40)),
            "Leg_L": ((+0.145, -0.03, 0.16), (+0.145, -0.06, 0.02)),
            "Leg_R": ((-0.145, -0.03, 0.16), (-0.145, -0.06, 0.02)),
            "Tail_0": ((0.0, 0.10, 0.58), (0.0, 0.32, 0.66)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid(quill_objs, arm_obj, "Spine")
    bind_rigid([foot_l], arm_obj, "Leg_L")
    bind_rigid([foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid([head, cap_top, widow_peak, *eyes, nose, nose_hi, *teeth, *mouth], arm_obj, "Head")
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, anim_cfg={"amp": 0.96})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 7. PRICKLE (`prickle.glb`) — Adorable Quadruped Meadow Hedgehog (prickle.webp!)
# ============================================================================

def build_prickle(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#6B4226",      # Rounded chestnut-brown quill dome & spines
        "Mat_PrimaryDark": "#4A2C18",  # Deeper chestnut quill underlayer
        "Mat_Secondary": "#F5DEB3",    # Soft sandy-cream snout, face, cheeks, 4 stubby paws
        "Mat_Accent": "#22C55E",       # Bright green meadow leaf skewered on upper-right quills!
        "Mat_Belly": "#FDF4E7",        # Cream underbelly
        "Mat_Detail": "#FDE68A",       # Iconic cream quill flecks/tips dotting the dome (prickle.webp!)
        "Mat_Blush": "#FDA4AF",        # Tiny pink inner ears & rosy cheeks
        "Mat_Dark": "#291810",         # Shiny dark button nose & leaf midrib vein
        "Mat_EyeIris": "#92400E",      # Warm cheerful brown eyes
    })

    # 1. Compact plump quadruped sandy-cream body (scaled nicely to ~1.12 height, sturdy connected paws!)
    lower_body = make_ellipsoid(
        "Prickle_Body",
        mats["Mat_Secondary"],
        loc=(0.0, +0.02, 0.375),
        radii=(0.335, 0.395, 0.260),
        cuts=3,
    )
    underbelly = make_ellipsoid(
        "Prickle_Belly",
        mats["Mat_Belly"],
        loc=(0.0, +0.01, 0.215),
        radii=(0.265, 0.325, 0.125),
        cuts=2,
        outline_weight=0.0,
    )

    # 4 cute stubby sandy-cream quadruped legs + paws solidly connected to torso (ZERO floating gap!)
    def _make_prickle_leg(tag, x, y, yaw_d):
        upper = make_ellipsoid(
            f"Prickle_Leg_{tag}",
            mats["Mat_Secondary"],
            loc=(x, y, 0.155),
            radii=(0.076, 0.086, 0.122),
            cuts=2,
            outline_weight=root_fade_weight((x, y, 0.245), 0.02, 0.07),
        )
        paw = _make_grounded_foot(
            f"Prickle_Paw_{tag}",
            mats["Mat_Secondary"],
            x,
            y - 0.022,
            rx=0.078,
            ry=0.104,
            rz=0.068,
            yaw_deg=yaw_d,
        )
        return [upper, paw]

    paw_fl = _make_prickle_leg("FL", +0.195, -0.225, -10.0)
    paw_fr = _make_prickle_leg("FR", -0.195, -0.225, +10.0)
    paw_bl = _make_prickle_leg("BL", +0.205, +0.215, +8.0)
    paw_br = _make_prickle_leg("BR", -0.205, +0.215, -8.0)

    # 2. Big plush chestnut quill dome mantle wrapping crown, back, flanks & rump!
    dome = make_ellipsoid(
        "Prickle_QuillDome",
        mats["Mat_Primary"],
        loc=(0.0, +0.105, 0.565),
        radii=(0.388, 0.455, 0.380),
        rot=(math.radians(8.0), 0.0, 0.0),
        cuts=3,
    )
    dome_quills = [dome]
    # 24 neat sweeping conical chestnut spines + bright cream fleck tips across the dome!
    quill_rings = [
        (0.84, +0.06, 0.20, 0.26, [-55, -18, +18, +55], 0.23, 0.15),
        (0.71, +0.11, 0.31, 0.36, [-82, -52, -24, 0, +24, +52, +82], 0.24, 0.10),
        (0.52, +0.13, 0.36, 0.41, [-90, -64, -36, -12, +12, +36, +64, +90], 0.23, 0.02),
        (0.35, +0.19, 0.30, 0.37, [-75, -40, 0, +40, +75], 0.19, -0.04),
    ]
    q_idx = 0
    for zc, yc, rx, ry, angs, qlen, lz in quill_rings:
        for deg in angs:
            rad = math.radians(deg)
            sx = math.sin(rad)
            cy_dir = math.cos(rad)
            base = Vector((sx * rx, yc + cy_dir * ry * 0.72, zc))
            dir_v = Vector((sx * 0.72, max(0.35, cy_dir * 0.85), lz / max(0.05, qlen))).normalized()
            off = dir_v * qlen
            dome_quills.append(
                make_horn_or_fang(
                    f"Prickle_Quill_{q_idx}",
                    mats["Mat_Primary"] if q_idx % 3 != 0 else mats["Mat_PrimaryDark"],
                    base,
                    off,
                    base_r=0.060,
                    tip_r=0.008,
                    curve_mid=(0.0, 0.015, 0.015),
                    segs=5,
                    steps=3,
                    outline_weight=root_fade_weight(base, 0.02, 0.07),
                )
            )
            if q_idx % 2 == 0:
                dome_quills.append(
                    make_horn_or_fang(
                        f"Prickle_Fleck_{q_idx}",
                        mats["Mat_Detail"],
                        base + off * 0.56,
                        off * 0.44,
                        base_r=0.028,
                        tip_r=0.005,
                        curve_mid=(0.0, 0.0, 0.0),
                        segs=5,
                        steps=2,
                        outline_weight=0.0,
                    )
                )
            q_idx += 1

    # Cute bright green meadow leaf skewered playfully on the upper-right quills (+X, top)!
    leaf_pts = [
        (0.0, 0.0),
        (+0.075, +0.095),
        (+0.195, +0.125),
        (+0.295, +0.060),
        (+0.240, -0.050),
        (+0.110, -0.070),
    ]
    leaf = make_extruded_poly(
        "Prickle_Leaf",
        mats["Mat_Accent"],
        leaf_pts,
        depth=0.028,
        plane="XZ",
        loc=(+0.180, -0.02, 0.885),
        rot=(math.radians(14.0), math.radians(-18.0), math.radians(16.0)),
        bevel=0.006,
        deform_fn=lambda x, y, z: (x, y + 0.04 * math.sin(x * 8.0), z),
    )
    leaf_vein = make_tube(
        "Prickle_LeafVein",
        mats["Mat_Dark"],
        [(+0.190, -0.036, 0.895), (+0.290, -0.018, 0.956), (+0.410, +0.008, 0.990)],
        [0.011, 0.009, 0.006],
        segs=5,
        outline_weight=0.0,
    )
    dome_quills.extend([leaf, leaf_vein])

    # 3. Cute sandy-cream pointed hedgehog face & snout poking cleanly forward (-Y)!
    hc = Vector((0.0, -0.275, 0.445))
    hr = (0.275, 0.265, 0.232)
    def _prickle_snout(p, d):
        y = p.y
        z = p.z
        if d.y < 0.0:
            taper = (-d.y) ** 1.45
            y -= 0.130 * taper
            p_x = p.x * (1.0 - 0.34 * taper)
            z = z * (1.0 - 0.24 * taper) - 0.022 * taper
            return Vector((p_x, y, z))
        return p

    head = make_ellipsoid("Prickle_Head", mats["Mat_Secondary"], loc=hc, radii=hr, cuts=3, deform_fn=_prickle_snout)
    # Chestnut forehead fringe framing the top of the cute face
    brow_cap = make_ellipsoid(
        "Prickle_BrowCap",
        mats["Mat_Primary"],
        loc=(0.0, -0.220, 0.590),
        radii=(0.285, 0.235, 0.145),
        cuts=2,
        outline_weight=0.80,
    )
    # Tiny round sandy ears with pink inner cups peeking right at quill edge!
    ear_l_outer = make_uv_sphere(
        "Prickle_Ear_L",
        mats["Mat_Secondary"],
        loc=(+0.248, -0.240, 0.578),
        r=0.082,
        scale=(0.95, 0.42, 0.95),
        rot=(0.0, 0.0, math.radians(22.0)),
        segs=10,
        rings=6,
        outline_weight=root_fade_weight((+0.20, -0.24, 0.56), 0.01, 0.06),
    )
    ear_l_inner = make_uv_sphere(
        "Prickle_EarInner_L",
        mats["Mat_Blush"],
        loc=(+0.256, -0.270, 0.578),
        r=0.048,
        scale=(0.90, 0.25, 0.90),
        rot=(0.0, 0.0, math.radians(22.0)),
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Prickle_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Prickle_EarInner_R")

    # Big warm cheerful eyes cleanly framed above cheeks & snout in FRONT 0°!
    eyes = make_eye_set(
        "Prickle_Eye",
        mats,
        left_loc=(+0.128, -0.500, 0.498),
        radius=0.060,
        style="standard",
        brow=True,
        brow_angle_deg=-6.0,
        sclera_outline=0.45,
    )
    blush_l = make_uv_sphere(
        "Prickle_Blush_L",
        mats["Mat_Blush"],
        loc=(+0.185, -0.455, 0.415),
        r=0.042,
        scale=(1.1, 0.35, 0.72),
        rot=(0.0, 0.0, math.radians(-30.0)),
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    blush_r = mirror_x(blush_l, "Prickle_Blush_R")
    nose = make_uv_sphere(
        "Prickle_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.660, 0.422),
        r=0.048,
        scale=(1.08, 0.95, 0.88),
        segs=10,
        rings=7,
        outline_weight=0.60,
    )
    nose_hi = make_uv_sphere(
        "Prickle_NoseHi",
        mats["Mat_EyeHighlight"],
        loc=(-0.016, -0.700, 0.436),
        r=0.014,
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    mouth = _make_happy_smile("Prickle", mats, y_front=-0.602, z_mouth=0.358, half_w=0.076, dip=0.026)

    # 4. Compact Quadruped Armature & Skinning
    arm_obj = build_enemy_armature(
        "quadruped",
        name="Prickle_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, +0.22, 0.37), (0.0, +0.02, 0.39)),
            "Spine": ((0.0, +0.02, 0.39), (0.0, -0.15, 0.42)),
            "Chest": ((0.0, -0.15, 0.42), (0.0, -0.26, 0.44)),
            "Neck": ((0.0, -0.26, 0.44), (0.0, -0.32, 0.45)),
            "Head": ((0.0, -0.32, 0.45), (0.0, -0.62, 0.43)),
            "Ear_L": ((+0.20, -0.24, 0.56), (+0.30, -0.26, 0.63)),
            "Ear_R": ((-0.20, -0.24, 0.56), (-0.30, -0.26, 0.63)),
            "Leg_FL": ((+0.195, -0.225, 0.23), (+0.195, -0.24, 0.02)),
            "Leg_FR": ((-0.195, -0.225, 0.23), (-0.195, -0.24, 0.02)),
            "Leg_BL": ((+0.205, +0.215, 0.23), (+0.205, +0.215, 0.02)),
            "Leg_BR": ((-0.205, +0.215, 0.23), (-0.205, +0.215, 0.02)),
            "Tail_0": ((0.0, +0.36, 0.37), (0.0, +0.55, 0.41)),
        },
        hover=False,
    )

    bind_chain(lower_body, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.28)
    bind_chain(underbelly, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.28)
    bind_rigid(dome_quills, arm_obj, "Spine")
    bind_rigid(paw_fl, arm_obj, "Leg_FL")
    bind_rigid(paw_fr, arm_obj, "Leg_FR")
    bind_rigid(paw_bl, arm_obj, "Leg_BL")
    bind_rigid(paw_br, arm_obj, "Leg_BR")
    bind_rigid([head, brow_cap, *eyes, blush_l, blush_r, nose, nose_hi, *mouth], arm_obj, "Head")
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        anim_cfg={"amp": 0.90},
        custom_pose_fn=_make_quad_pose_fn(neck_atk=6.0, head_counter=-16.0, leg_fl_atk=-26.0, leg_fr_atk=-16.0),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 8. OLD QUILLBACK (`old-quillback.glb`) — Also shared by MERCILESS PORCUPINE!
# ============================================================================

def build_old_quillback(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#44403C",      # Heavy charcoal-brown fur (Merciless -> obsidian #332E2B)
        "Mat_PrimaryDark": "#292524",  # Deep dark dorsal fur base (Merciless -> #1C1917)
        "Mat_Secondary": "#57534E",    # Grizzled stone-grey snout/cheeks & outer ears
        "Mat_Belly": "#78716C",        # Sturdy grey underbelly
        "Mat_Accent": "#78716C",       # Gruff brow V-ridge & chest V-marking (Merciless -> CRIMSON #EF4444!)
        "Mat_Detail": "#A8A29E",       # Inner round ear cups & ruff accent (Merciless -> CRIMSON #EF4444!)
        "Mat_Bone": "#F8FAFC",         # Towering ivory-white war quills, fangs & paw claws!
        "Mat_Dark": "#1E293B",         # Jet-black war quill bands/tips & glossy dark nose!
        "Mat_EyeIris": "#F59E0B",      # Fierce golden-amber eyes (Merciless -> raging red #EF4444!)
    })

    # 1. Heavy muscular low-slung quadruped war-porcupine torso (z=0.14..0.70, y=-0.34..+0.44)
    body = make_ellipsoid(
        "Quill_Body",
        mats["Mat_Primary"],
        loc=(0.0, +0.05, 0.42),
        radii=(0.315, 0.430, 0.270),
        rot=(math.radians(6.0), 0.0, 0.0),
        cuts=3,
    )
    belly = make_ellipsoid(
        "Quill_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.02, 0.275),
        radii=(0.245, 0.340, 0.130),
        cuts=2,
        outline_weight=0.0,
    )
    # Chest war-V marking on Mat_Accent (subtle grey on Old Quillback, crimson V on Merciless!)
    chest_v = make_tube(
        "Quill_ChestV",
        mats["Mat_Accent"],
        [(-0.12, -0.325, 0.42), (0.0, -0.375, 0.31), (+0.12, -0.325, 0.42)],
        [0.024, 0.028, 0.024],
        segs=7,
        outline_weight=0.0,
    )

    # Sturdy muscular clawed quadruped legs planted firmly at z=0.002!
    def _make_porcupine_leg(tag, x, y, is_front=True):
        upper = make_ellipsoid(
            f"Quill_LegUpper_{tag}",
            mats["Mat_Primary"],
            loc=(x, y, 0.21),
            radii=(0.095, 0.105, 0.145),
            cuts=2,
            outline_weight=root_fade_weight((x, y, 0.31), 0.02, 0.09),
        )
        foot = _make_grounded_foot(
            f"Quill_Foot_{tag}",
            mats["Mat_PrimaryDark"],
            x,
            y - (0.045 if is_front else 0.025),
            rx=0.088,
            ry=0.112,
            rz=0.062,
            yaw_deg=-8.0 if x > 0 else 8.0,
        )
        parts = [upper, foot]
        if is_front:
            for ci, dx in enumerate((-0.042, 0.0, +0.042)):
                parts.append(
                    make_horn_or_fang(
                        f"Quill_Claw_{tag}_{ci}",
                        mats["Mat_Bone"],
                        (x + dx, y - 0.125, 0.045),
                        (dx * 0.22, -0.075, -0.024),
                        base_r=0.018,
                        tip_r=0.003,
                        curve_mid=(0.0, -0.02, 0.015),
                        segs=6,
                        steps=3,
                        outline_weight=0.65,
                    )
                )
        return parts

    leg_fl = _make_porcupine_leg("FL", +0.205, -0.225, True)
    leg_fr = _make_porcupine_leg("FR", -0.205, -0.225, True)
    leg_bl = _make_porcupine_leg("BL", +0.215, +0.265, False)
    leg_br = _make_porcupine_leg("BR", -0.215, +0.265, False)

    # Short bristling porcupine rump tail
    tail_base = make_tube(
        "Quill_Tail",
        mats["Mat_PrimaryDark"],
        [(0.0, +0.40, 0.34), (0.0, +0.58, 0.37), (0.0, +0.69, 0.45)],
        [0.085, 0.068, 0.036],
        segs=8,
        outline_weight=root_fade_weight((0.0, +0.40, 0.34), 0.02, 0.08),
    )

    # 2. TOWERING BRISTLING WAR-QUILL MANE (matches old-quillback.webp + Merciless Porcupine!)
    quill_mantle = make_ellipsoid(
        "Quill_BackMantle",
        mats["Mat_PrimaryDark"],
        loc=(0.0, +0.10, 0.56),
        radii=(0.310, 0.405, 0.245),
        rot=(math.radians(10.0), 0.0, 0.0),
        cuts=3,
    )
    quill_objs = [quill_mantle]

    # 3 dramatic layered rows of long sharp ivory-and-black banded war quills sweeping UP & BACK!
    # Row 1: Front-crown dramatic towering fan (visible boldly in FRONT 0°!)
    crown_specs = [
        # (deg_from_center, base_y, base_z, length, pitch_back_y, invert_band)
        (-74, -0.10, 0.54, 0.50, +0.18, False),
        (-54, -0.12, 0.62, 0.58, +0.20, True),
        (-34, -0.12, 0.68, 0.64, +0.20, False),
        (-16, -0.11, 0.72, 0.68, +0.22, True),
        (0,   -0.10, 0.73, 0.70, +0.22, False),
        (+16, -0.11, 0.72, 0.68, +0.22, True),
        (+34, -0.12, 0.68, 0.64, +0.20, False),
        (+54, -0.12, 0.62, 0.58, +0.20, True),
        (+74, -0.10, 0.54, 0.50, +0.18, False),
    ]
    # Row 2: Mid-back massive sweeping war quills (iconic profile mane in old-quillback.webp!)
    mid_specs = [
        (-70, +0.08, 0.50, 0.52, +0.34, True),
        (-46, +0.08, 0.60, 0.62, +0.36, False),
        (-22, +0.08, 0.68, 0.68, +0.38, True),
        (0,   +0.08, 0.70, 0.70, +0.38, False),
        (+22, +0.08, 0.68, 0.68, +0.38, True),
        (+46, +0.08, 0.60, 0.62, +0.36, False),
        (+70, +0.08, 0.50, 0.52, +0.34, True),
    ]
    # Row 3: Rear-rump sweeping defensive quills (makes 180° BACK & PROFILE +90° look formidable!)
    rear_specs = [
        (-62, +0.28, 0.44, 0.44, +0.36, False),
        (-32, +0.30, 0.54, 0.52, +0.40, True),
        (0,   +0.32, 0.58, 0.56, +0.42, False),
        (+32, +0.30, 0.54, 0.52, +0.40, True),
        (+62, +0.28, 0.44, 0.44, +0.36, False),
        (-40, +0.40, 0.38, 0.36, +0.34, True),
        (0,   +0.44, 0.40, 0.40, +0.36, False),
        (+40, +0.40, 0.38, 0.36, +0.34, True),
    ]

    q_counter = 0
    for row_id, specs in enumerate((crown_specs, mid_specs, rear_specs)):
        for deg, by, bz, qlen, back_y, inv in specs:
            rad = math.radians(deg)
            sx = math.sin(rad)
            cz = math.cos(rad)
            p0 = Vector((sx * (0.22 if row_id < 2 else 0.18), by, bz))
            dir_v = Vector((sx * 0.62, back_y, cz * 0.86 if row_id < 2 else cz * 0.58)).normalized()
            p2 = p0 + dir_v * qlen
            p1 = (p0 + p2) * 0.5 + Vector((sx * 0.015, 0.045, 0.025))
            # Exact Bezier sampling along ONE continuous curve -> zero jog between shaft and tip!
            def _qpt(u):
                return ((1.0 - u) ** 2) * p0 + 2.0 * (1.0 - u) * u * p1 + (u ** 2) * p2

            def _qrad(u):
                return max(0.004, 0.044 * ((1.0 - u) ** 1.1) + 0.004 * u)

            mat_shaft = mats["Mat_Dark"] if inv else mats["Mat_Bone"]
            mat_tip = mats["Mat_Bone"] if inv else mats["Mat_Dark"]
            shaft_us = [0.0, 0.22, 0.44, 0.60]
            tip_us = [0.56, 0.72, 0.88, 1.0]
            shaft = make_tube(
                f"Quill_Shaft_{q_counter}",
                mat_shaft,
                [_qpt(u) for u in shaft_us],
                [_qrad(u) for u in shaft_us],
                segs=5,
                outline_weight=root_fade_weight(p0, 0.02, 0.07),
            )
            tip = make_tube(
                f"Quill_Tip_{q_counter}",
                mat_tip,
                [_qpt(u) for u in tip_us],
                [_qrad(u) * 1.04 for u in tip_us],
                segs=5,
                outline_weight=root_fade_weight(_qpt(0.56), 0.01, 0.045),
            )
            quill_objs.extend([shaft, tip])
            q_counter += 1

    # 3. Gruff grizzled war-porcupine head + V-brow war-paint + fierce glaring eyes + fangs!
    hc = Vector((0.0, -0.34, 0.48))
    hr = (0.245, 0.245, 0.215)
    head = make_ellipsoid("Quill_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3)
    muzzle = make_ellipsoid(
        "Quill_Muzzle",
        mats["Mat_Secondary"],
        loc=(0.0, -0.495, 0.435),
        radii=(0.175, 0.140, 0.130),
        cuts=2,
        outline_weight=0.75,
    )
    # Gruff V-shaped war-brow ridge cleanly ABOVE eyes (subtle grey on Old Quillback, CRIMSON on Merciless!)
    brow_v = make_tube(
        "Quill_WarBrow",
        mats["Mat_Accent"],
        [
            (-0.185, -0.492, 0.608),
            (-0.078, -0.545, 0.570),
            (0.0, -0.558, 0.612),
            (+0.078, -0.545, 0.570),
            (+0.185, -0.492, 0.608),
        ],
        [0.018, 0.024, 0.022, 0.024, 0.018],
        segs=6,
        outline_weight=0.0,
    )
    # Small round ears (Mat_Secondary outer, Mat_Detail inner -> crimson on Merciless!)
    ear_l_outer = make_uv_sphere(
        "Quill_Ear_L",
        mats["Mat_Secondary"],
        loc=(+0.215, -0.315, 0.625),
        r=0.072,
        scale=(0.95, 0.44, 0.95),
        rot=(0.0, 0.0, math.radians(18.0)),
        segs=10,
        rings=7,
        outline_weight=root_fade_weight((+0.18, -0.31, 0.60), 0.01, 0.06),
    )
    ear_l_inner = make_uv_sphere(
        "Quill_EarInner_L",
        mats["Mat_Detail"],
        loc=(+0.222, -0.344, 0.625),
        r=0.042,
        scale=(0.88, 0.25, 0.88),
        rot=(0.0, 0.0, math.radians(18.0)),
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Quill_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Quill_EarInner_R")

    eyes = make_eye_set(
        "Quill_Eye",
        mats,
        left_loc=(+0.112, -0.548, 0.505),
        radius=0.052,
        style="standard",
        brow=True,
        brow_angle_deg=18.0,
        sclera_outline=0.45,
    )
    nose = make_uv_sphere(
        "Quill_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.642, 0.455),
        r=0.052,
        scale=(1.22, 0.90, 0.82),
        segs=12,
        rings=8,
        outline_weight=0.60,
    )
    nose_hi = make_uv_sphere(
        "Quill_NoseHi",
        mats["Mat_EyeHighlight"],
        loc=(-0.018, -0.684, 0.468),
        r=0.014,
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    fangs = _make_twin_fangs("Quill", mats["Mat_Bone"], y_front=-0.612, z_top=0.398, spread=0.052, length=0.048, base_r=0.015)
    mouth = _make_rodent_smile("Quill", mats, y_front=-0.620, z_mouth=0.402, half_w=0.075, dip=0.016)

    # 4. Quadruped Armature & Skinning
    arm_obj = build_enemy_armature(
        "quadruped",
        name="OldQuillback_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, +0.26, 0.42), (0.0, +0.06, 0.44)),
            "Spine": ((0.0, +0.06, 0.44), (0.0, -0.14, 0.46)),
            "Chest": ((0.0, -0.14, 0.46), (0.0, -0.28, 0.48)),
            "Neck": ((0.0, -0.28, 0.48), (0.0, -0.36, 0.49)),
            "Head": ((0.0, -0.36, 0.49), (0.0, -0.64, 0.46)),
            "Ear_L": ((+0.18, -0.31, 0.60), (+0.26, -0.33, 0.67)),
            "Ear_R": ((-0.18, -0.31, 0.60), (-0.26, -0.33, 0.67)),
            "Leg_FL": ((+0.205, -0.225, 0.30), (+0.205, -0.24, 0.02)),
            "Leg_FR": ((-0.205, -0.225, 0.30), (-0.205, -0.24, 0.02)),
            "Leg_BL": ((+0.215, +0.265, 0.30), (+0.215, +0.265, 0.02)),
            "Leg_BR": ((-0.215, +0.265, 0.30), (-0.215, +0.265, 0.02)),
            "Tail_0": ((0.0, +0.40, 0.34), (0.0, +0.68, 0.44)),
        },
        hover=False,
    )

    bind_chain(body, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.28)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.28)
    bind_rigid([chest_v], arm_obj, "Chest")
    bind_rigid(quill_objs, arm_obj, "Spine")
    bind_rigid(leg_fl, arm_obj, "Leg_FL")
    bind_rigid(leg_fr, arm_obj, "Leg_FR")
    bind_rigid(leg_bl, arm_obj, "Leg_BL")
    bind_rigid(leg_br, arm_obj, "Leg_BR")
    bind_rigid([tail_base], arm_obj, "Tail_0")
    bind_rigid([head, muzzle, brow_v, *eyes, nose, nose_hi, *fangs, *mouth], arm_obj, "Head")
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        anim_cfg={"amp": 0.92},
        custom_pose_fn=_make_quad_pose_fn(neck_atk=8.0, head_counter=-20.0, leg_fl_atk=-30.0, leg_fr_atk=-18.0),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 9. BURROWING MOLE (`burrowing-mole.glb`) — Also shared by GOLDEN MOLE!
# ============================================================================

def build_burrowing_mole(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#3E2723",      # Velvet subterranean brown (Golden Mole -> #D99B26 gold!)
        "Mat_PrimaryDark": "#271815",  # Deep brown accent (Golden Mole -> #A16207 antique gold!)
        "Mat_Belly": "#6D4C41",        # Lighter chest belly (Golden Mole -> #FDE68A cream-gold!)
        "Mat_Secondary": "#F9A8D4",    # Stubby curled tail (Golden Mole -> #D97706 golden tail!)
        "Mat_Accent": "#FB7185",       # Iconic pink star-shaped mole snout rays!
        "Mat_Detail": "#F43F5E",       # Deep rose mole nose button center!
        "Mat_Bone": "#FDE2E4",         # MASSIVE pale spade digging claws (Golden Mole -> ivory #FEF3C7!)
        "Mat_EyeIris": "#F59E0B",      # Amber eyes (Golden Mole -> #92400E warm brown!)
    })

    # 1. Stout chunky pear-shaped mole body (grounded on rear feet, NO dirt mound — matches golden-mole.webp!)
    body_profile = [
        (0.10, 0.10),
        (0.24, 0.15),
        (0.305, 0.28),
        (0.312, 0.44),
        (0.292, 0.60),
        (0.262, 0.76),
        (0.232, 0.92),
        (0.185, 1.04),
        (0.105, 1.12),
        (0.02, 1.15),
    ]
    torso = make_lathe(
        "Mole_Torso",
        mats["Mat_Primary"],
        body_profile,
        loc=(0.0, 0.01, 0.0),
        segs=18,
        sx=1.02,
        sy=0.94,
    )
    belly = make_ellipsoid(
        "Mole_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.175, 0.425),
        radii=(0.205, 0.135, 0.240),
        cuts=2,
        outline_weight=0.0,
    )

    # Sturdy grounded rear mole feet (planted firmly at z=0.002!)
    foot_l = _make_grounded_foot("Mole_Foot_L", mats["Mat_PrimaryDark"], +0.165, -0.055, rx=0.095, ry=0.145, rz=0.064, yaw_deg=-15.0)
    foot_r = mirror_x(foot_l, "Mole_Foot_R")
    # Cute pale hind toe claws peeking out
    hind_claws_l = []
    for idx, dx in enumerate((-0.036, 0.0, +0.036)):
        hind_claws_l.append(
            make_horn_or_fang(
                f"Mole_HindClaw_L_{idx}",
                mats["Mat_Bone"],
                (+0.165 + dx, -0.170, 0.036),
                (dx * 0.25, -0.055, -0.016),
                base_r=0.016,
                tip_r=0.004,
                curve_mid=(0.0, -0.01, 0.008),
                segs=5,
                steps=3,
                outline_weight=0.55,
            )
        )
    hind_claws_r = [mirror_x(c, c.name.replace("_L_", "_R_")) for c in hind_claws_l]

    # Stubby upturned mole tail (Mat_Secondary -> pink on Burrowing Mole, golden on Golden Mole!)
    tail = make_tube(
        "Mole_Tail",
        mats["Mat_Secondary"],
        [(0.0, +0.26, 0.20), (+0.03, +0.39, 0.24), (+0.05, +0.46, 0.35)],
        [0.052, 0.038, 0.018],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.26, 0.20), 0.02, 0.07),
    )

    # 2. Bullet-domed mole head + tiny hair tuft + ear ridges + iconic pink STAR snout!
    hc = Vector((0.0, -0.05, 0.90))
    hr = (0.252, 0.258, 0.238)
    def _mole_snout_deform(p, d):
        y = p.y
        if d.y < 0.0 and d.z < 0.18:
            taper = (-d.y) ** 1.3
            y -= 0.095 * taper * max(0.0, 1.0 - abs(d.z + 0.15) * 1.35)
        return Vector((p.x, y, p.z))

    head = make_ellipsoid("Mole_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3, deform_fn=_mole_snout_deform)
    # Cute twin top hair tuft (up to z ~ 1.25)
    hair_tufts = [
        make_horn_or_fang("Mole_Tuft_1", mats["Mat_Primary"], (-0.025, -0.04, 1.11), (-0.035, +0.02, +0.135), base_r=0.034, tip_r=0.006, curve_mid=(-0.01, 0.0, 0.03), segs=6, steps=4, outline_weight=root_fade_weight((-0.025, -0.04, 1.11), 0.01, 0.05)),
        make_horn_or_fang("Mole_Tuft_2", mats["Mat_Primary"], (+0.030, -0.04, 1.11), (+0.048, +0.02, +0.115), base_r=0.030, tip_r=0.005, curve_mid=(+0.01, 0.0, 0.03), segs=6, steps=4, outline_weight=root_fade_weight((+0.030, -0.04, 1.11), 0.01, 0.05)),
    ]
    # Small tufted ear ridges on sides
    ear_l = make_horn_or_fang(
        "Mole_Ear_L",
        mats["Mat_PrimaryDark"],
        (+0.22, -0.04, 0.98),
        (+0.085, +0.02, +0.065),
        base_r=0.046,
        tip_r=0.012,
        curve_mid=(0.02, 0.0, 0.02),
        segs=7,
        steps=4,
        outline_weight=root_fade_weight((+0.22, -0.04, 0.98), 0.01, 0.06),
    )
    ear_r = mirror_x(ear_l, "Mole_Ear_R")

    # Sculpted organic tapering furry mole snout cone + iconic 7-rayed pink STAR nose rosette!
    snout_cone = make_tube(
        "Mole_SnoutCone",
        mats["Mat_Primary"],
        [(0.0, -0.220, 0.858), (0.0, -0.315, 0.854), (0.0, -0.388, 0.850)],
        [0.145, 0.098, 0.064],
        segs=12,
        scale_xy=(1.12, 0.88),
        outline_weight=root_fade_weight((0.0, -0.220, 0.858), 0.02, 0.08),
    )
    star_snout = make_extruded_poly(
        "Mole_StarSnout",
        mats["Mat_Accent"],
        star_pts(outer_r=0.102, inner_r=0.052, tips=7, rot_offset=math.pi / 2.0),
        depth=0.044,
        plane="XZ",
        loc=(0.0, -0.398, 0.850),
        bevel=0.008,
        deform_fn=lambda x, y, z: (x, y + 0.022 * math.hypot(x, z) / 0.10, z),
        outline_weight=0.75,
    )
    nose_center = make_uv_sphere(
        "Mole_NoseCenter",
        mats["Mat_Detail"],
        loc=(0.0, -0.422, 0.850),
        r=0.042,
        scale=(1.05, 0.72, 0.95),
        segs=10,
        rings=7,
        outline_weight=0.0,
    )
    # Bright squinting amber eyes (pop cleanly on both velvet brown AND golden fur!)
    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.112, 0.958, push=0.018)
    eyes = make_eye_set(
        "Mole_Eye",
        mats,
        left_loc=(+0.112, eye_y, 0.958),
        radius=0.050,
        style="standard",
        brow=True,
        brow_angle_deg=14.0,
        sclera_outline=0.50,
    )
    # Crisp cheerful digging grin (white buck-grin highlight so readable on dark velvet too!)
    grin = make_box(
        "Mole_Grin",
        mats["Mat_Bone"],
        loc=(0.0, -0.345, 0.752),
        size=(0.112, 0.024, 0.032),
        rot=(math.radians(10.0), 0.0, 0.0),
        bevel=0.006,
        outline_weight=0.45,
    )

    # 3. MASSIVE OVERSIZED PALE SPADE DIGGING CLAWS! (Iconic Burrowing Mole & golden-mole.webp signature!)
    arm_l = make_tube(
        "Mole_Arm_L",
        mats["Mat_Primary"],
        [(+0.25, -0.02, 0.62), (+0.36, -0.12, 0.52), (+0.36, -0.24, 0.42)],
        [0.092, 0.082, 0.072],
        segs=9,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.25, -0.02, 0.62), 0.02, 0.09),
    )
    spade_palm_l = make_ellipsoid(
        "Mole_SpadePalm_L",
        mats["Mat_Bone"],
        loc=(+0.38, -0.28, 0.39),
        radii=(0.115, 0.098, 0.084),
        rot=(math.radians(15.0), math.radians(-18.0), math.radians(-20.0)),
        cuts=2,
        outline_weight=0.95,
    )
    # 4 HUGE curved spade-blade digging claws radiating out of each big paw!
    claws_l = [arm_l, spade_palm_l]
    claw_specs = [
        (-0.058, -0.06, -0.015, -0.048, -0.120, -0.115, 0.036),
        (-0.014, -0.07, -0.020, -0.012, -0.142, -0.140, 0.040),
        (+0.036, -0.06, -0.015, +0.034, -0.132, -0.130, 0.038),
        (+0.076, -0.04, -0.005, +0.076, -0.100, -0.100, 0.032),
    ]
    for ci, (dx, dy, dz, ox, oy, oz, br) in enumerate(claw_specs):
        base = Vector((+0.38 + dx, -0.28 + dy, 0.39 + dz))
        claws_l.append(
            make_horn_or_fang(
                f"Mole_DigClaw_L_{ci}",
                mats["Mat_Bone"],
                base,
                (ox, oy, oz),
                base_r=br,
                tip_r=0.005,
                curve_mid=(ox * 0.15, -0.04, 0.035),
                segs=6,
                steps=4,
                outline_weight=root_fade_weight(base, 0.01, 0.05),
            )
        )
    claws_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in claws_l]

    # 4. Armature & Skinning
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="BurrowingMole_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.01, 0.18), (0.0, 0.01, 0.42)),
            "Spine": ((0.0, 0.01, 0.42), (0.0, -0.02, 0.72)),
            "Head": ((0.0, -0.03, 0.72), (0.0, -0.05, 1.18)),
            "Ear_L": ((+0.22, -0.04, 0.98), (+0.31, -0.02, 1.05)),
            "Ear_R": ((-0.22, -0.04, 0.98), (-0.31, -0.02, 1.05)),
            "Arm_L": ((+0.25, -0.02, 0.62), (+0.44, -0.34, 0.32)),
            "Arm_R": ((-0.25, -0.02, 0.62), (-0.44, -0.34, 0.32)),
            "Leg_L": ((+0.165, -0.02, 0.18), (+0.165, -0.06, 0.02)),
            "Leg_R": ((-0.165, -0.02, 0.18), (-0.165, -0.06, 0.02)),
            "Tail_0": ((0.0, +0.26, 0.20), (+0.05, +0.46, 0.35)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine", "Head"], softness=0.26)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.22)
    bind_rigid([foot_l, *hind_claws_l], arm_obj, "Leg_L")
    bind_rigid([foot_r, *hind_claws_r], arm_obj, "Leg_R")
    bind_rigid(claws_l, arm_obj, "Arm_L")
    bind_rigid(claws_r, arm_obj, "Arm_R")
    bind_rigid([tail], arm_obj, "Tail_0")
    bind_rigid([head, snout_cone, *hair_tufts, star_snout, nose_center, *eyes, grin], arm_obj, "Head")
    bind_rigid([ear_l], arm_obj, "Ear_L")
    bind_rigid([ear_r], arm_obj, "Ear_R")

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, anim_cfg={"amp": 1.0})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 10. HOARDING BEAVER (`hoarding-beaver.glb`) — Also shared by BUSY BEAVER!
# ============================================================================

def build_hoarding_beaver(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#9A3412",      # Chestnut beaver coat (Busy Beaver -> warm amber #B45309)
        "Mat_PrimaryDark": "#7C2D12",  # Deeper fur trim (Busy Beaver -> #92400E)
        "Mat_Secondary": "#5C2410",    # Wide flat cross-hatched paddle tail & webbed feet!
        "Mat_Belly": "#FED7AA",        # Peach-cream belly, twin plump cheeks, inner ears!
        "Mat_Accent": "#FFDE00",       # Hoarded gold coins & trim (Busy Beaver -> athletic crimson #EF4444!)
        "Mat_Detail": "#92400E",       # Chewed timber log bark!
        "Mat_Detail2": "#FDE68A",      # Cut pale wood grain ends on timber log!
        "Mat_Bone": "#FEF08A",         # Oversized protruding yellow beaver buck incisors!
        "Mat_Dark": "#3E2723",         # Wide dark beaver nose & tail cross-hatch grid lines!
        "Mat_EyeIris": "#D97706",      # Warm amber eyes (Busy Beaver -> dark chestnut #78350F!)
    })

    # 1. Stocky plump beaver body (z=0.10..0.72)
    torso_profile = [
        (0.09, 0.10),
        (0.22, 0.14),
        (0.285, 0.26),
        (0.292, 0.41),
        (0.262, 0.56),
        (0.215, 0.66),
        (0.145, 0.72),
        (0.07, 0.74),
    ]
    torso = make_lathe("Beaver_Torso", mats["Mat_Primary"], torso_profile, loc=(0.0, 0.0, 0.0), segs=14, sx=1.05, sy=0.94)
    belly = make_ellipsoid(
        "Beaver_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.178, 0.385),
        radii=(0.195, 0.130, 0.205),
        cuts=2,
        outline_weight=0.0,
    )

    # Sturdy flat dark webbed beaver feet grounded at z=0.002!
    foot_l = _make_grounded_foot("Beaver_Foot_L", mats["Mat_Secondary"], +0.165, -0.055, rx=0.092, ry=0.142, rz=0.056, yaw_deg=-15.0)
    foot_r = mirror_x(foot_l, "Beaver_Foot_R")

    # 2. WIDE FLAT CROSS-HATCHED BEAVER PADDLE TAIL! (Iconic from 3/4, profile & 180° back!)
    paddle_pts = [
        (0.0, +0.20, 0.22),
        (+0.07, +0.36, 0.26),
        (+0.14, +0.54, 0.38),
        (+0.16, +0.68, 0.56),
        (+0.13, +0.74, 0.72),
    ]
    paddle_rads = [0.068, 0.105, 0.148, 0.140, 0.072]
    paddle_tail = make_tube(
        "Beaver_PaddleTail",
        mats["Mat_Secondary"],
        paddle_pts,
        paddle_rads,
        segs=12,
        scale_xy=(1.25, 0.30),
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.20, 0.22), 0.02, 0.09),
    )
    # Crisp flat-ink diagonal cross-hatch grid across the paddle tail (reads vividly in PROFILE & BACK 180°!)
    hatch_objs = []
    for hi, (p0_t, p1_t, rad_h) in enumerate([
        ((+0.07, +0.36, 0.27), (+0.12, +0.49, 0.36), 0.118),
        ((+0.12, +0.49, 0.36), (+0.15, +0.60, 0.48), 0.146),
        ((+0.15, +0.60, 0.48), (+0.15, +0.70, 0.63), 0.132),
    ]):
        v0, v1 = Vector(p0_t), Vector(p1_t)
        mid = (v0 + v1) * 0.5
        tdir = (v1 - v0).normalized()
        rq = Vector((0.0, 0.0, 1.0)).rotation_difference(tdir)
        for tilt in (+36.0, -36.0):
            hq = (rq @ Quaternion((0.0, 1.0, 0.0), math.radians(tilt))).to_euler("XYZ")
            hatch_objs.append(
                make_cylinder(
                    f"Beaver_TailHatch_{hi}_{int(tilt)}",
                    mats["Mat_Ink"],
                    loc=mid,
                    r_bot=rad_h * 1.12,
                    r_top=rad_h * 1.12,
                    depth=0.016,
                    rot=hq,
                    scale=(1.28, 0.48, 1.0),
                    segs=10,
                    cap=False,
                    outline_weight=0.0,
                )
            )

    # 3. Broad plump beaver head + small round ears + twin puffed muzzle cheeks + OVERSIZED BUCK TEETH!
    hc = Vector((0.0, -0.02, 0.920))
    hr = (0.268, 0.242, 0.232)
    head = make_ellipsoid("Beaver_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3)

    # Small round beaver ears high on sides
    ear_l_outer = make_uv_sphere(
        "Beaver_Ear_L",
        mats["Mat_Primary"],
        loc=(+0.215, -0.01, 1.115),
        r=0.078,
        scale=(0.95, 0.45, 0.95),
        rot=(0.0, 0.0, math.radians(15.0)),
        segs=10,
        rings=7,
        outline_weight=root_fade_weight((+0.18, -0.01, 1.08), 0.01, 0.06),
    )
    ear_l_inner = make_uv_sphere(
        "Beaver_EarInner_L",
        mats["Mat_Belly"],
        loc=(+0.220, -0.040, 1.115),
        r=0.044,
        scale=(0.88, 0.25, 0.88),
        rot=(0.0, 0.0, math.radians(15.0)),
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Beaver_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Beaver_EarInner_R")

    # Plump twin muzzle cheek pads (classic beaver face!)
    cheek_l = make_ellipsoid(
        "Beaver_Cheek_L",
        mats["Mat_Belly"],
        loc=(+0.095, -0.238, 0.822),
        radii=(0.108, 0.088, 0.082),
        cuts=2,
        outline_weight=0.45,
    )
    cheek_r = mirror_x(cheek_l, "Beaver_Cheek_R")

    # Wide dark beaver nose
    nose = make_uv_sphere(
        "Beaver_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.318, 0.872),
        r=0.056,
        scale=(1.28, 0.82, 0.78),
        segs=12,
        rings=8,
        outline_weight=0.60,
    )
    # OVERSIZED iconic yellow beaver buck incisors!
    teeth = _make_buck_teeth(
        "Beaver",
        mats,
        mats["Mat_Bone"],
        y_front=-0.312,
        z_top=0.802,
        width=0.106,
        height=0.092,
        thickness=0.032,
    )
    mouth = _make_rodent_smile("Beaver", mats, y_front=-0.318, z_mouth=0.808, half_w=0.095, dip=0.022)

    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.110, 0.962, push=0.016)
    eyes = make_eye_set(
        "Beaver_Eye",
        mats,
        left_loc=(+0.110, eye_y, 0.962),
        radius=0.052,
        style="standard",
        brow=True,
        brow_angle_deg=11.0,
        sclera_outline=0.45,
    )

    # 4. Wide Chewed Timber Log + Distinct Gold Coins / Crimson Athletic Trim clutched across paws!
    log_z = 0.340
    log_y = -0.355
    # Extend clearly past paws (-0.35..+0.35) with bright pale cut ends & gnawed bite notch!
    log_left = make_cylinder(
        "Beaver_Log_L",
        mats["Mat_Detail"],
        loc=(+0.190, log_y, log_z),
        r_bot=0.072,
        r_top=0.068,
        depth=0.31,
        rot=(0.0, math.radians(90.0), 0.0),
        segs=10,
        bevel=0.008,
    )
    log_right = make_cylinder(
        "Beaver_Log_R",
        mats["Mat_Detail"],
        loc=(-0.190, log_y, log_z),
        r_bot=0.068,
        r_top=0.072,
        depth=0.31,
        rot=(0.0, math.radians(90.0), 0.0),
        segs=10,
        bevel=0.008,
    )
    # Bright pale chewed wood core bridging the gnawed center tooth-bite notch!
    log_bite = make_cylinder(
        "Beaver_LogNotch",
        mats["Mat_Detail2"],
        loc=(0.0, log_y, log_z),
        r_bot=0.048,
        r_top=0.048,
        depth=0.115,
        rot=(0.0, math.radians(90.0), 0.0),
        segs=10,
    )
    # Unmistakable cut pale wood grain end discs on both log ends
    log_end_l = make_cylinder(
        "Beaver_LogEnd_L",
        mats["Mat_Detail2"],
        loc=(+0.348, log_y, log_z),
        r_bot=0.056,
        r_top=0.056,
        depth=0.014,
        rot=(0.0, math.radians(90.0), 0.0),
        segs=10,
        outline_weight=0.0,
    )
    log_end_r = mirror_x(log_end_l, "Beaver_LogEnd_R")

    # Crisp gold coins perched atop log + snug strap band on Mat_Accent (bold individual silhouettes!)
    log_strap = make_cylinder(
        "Beaver_LogStrap",
        mats["Mat_Accent"],
        loc=(+0.115, log_y, log_z),
        r_bot=0.080,
        r_top=0.080,
        depth=0.036,
        rot=(0.0, math.radians(90.0), 0.0),
        segs=10,
        bevel=0.004,
    )
    coin_1 = make_cylinder(
        "Beaver_Coin1",
        mats["Mat_Accent"],
        loc=(-0.068, log_y - 0.005, log_z + 0.105),
        r_bot=0.056,
        r_top=0.056,
        depth=0.028,
        rot=(math.radians(82.0), 0.0, math.radians(-16.0)),
        segs=12,
        bevel=0.004,
        outline_weight=0.85,
    )
    coin_2 = make_cylinder(
        "Beaver_Coin2",
        mats["Mat_Accent"],
        loc=(+0.068, log_y + 0.005, log_z + 0.112),
        r_bot=0.058,
        r_top=0.058,
        depth=0.028,
        rot=(math.radians(84.0), 0.0, math.radians(16.0)),
        segs=12,
        bevel=0.004,
        outline_weight=0.85,
    )
    coin_3 = make_cylinder(
        "Beaver_Coin3",
        mats["Mat_Accent"],
        loc=(0.0, log_y - 0.044, log_z + 0.058),
        r_bot=0.052,
        r_top=0.052,
        depth=0.026,
        rot=(math.radians(86.0), 0.0, 0.0),
        segs=12,
        bevel=0.004,
        outline_weight=0.85,
    )
    log_objs = [log_left, log_right, log_bite, log_end_l, log_end_r, log_strap, coin_1, coin_2, coin_3]

    # Stocky beaver arms gripping both sides of the chewed timber log
    arm_l = make_tube(
        "Beaver_Arm_L",
        mats["Mat_Primary"],
        [(+0.23, -0.02, 0.54), (+0.29, -0.16, 0.43), (+0.22, -0.32, 0.36)],
        [0.068, 0.058, 0.050],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.23, -0.02, 0.54), 0.02, 0.07),
    )
    paw_l = make_uv_sphere("Beaver_Paw_L", mats["Mat_Primary"], loc=(+0.215, -0.352, 0.352), r=0.064, scale=(1.05, 1.05, 0.85), segs=10, rings=6)
    arm_r = mirror_x(arm_l, "Beaver_Arm_R")
    paw_r = mirror_x(paw_l, "Beaver_Paw_R")

    # 5. Armature & Skinning (with Prop bone so paws & timber log move together cleanly!)
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="HoardingBeaver_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.40)),
            "Spine": ((0.0, 0.0, 0.40), (0.0, -0.01, 0.70)),
            "Head": ((0.0, -0.01, 0.70), (0.0, -0.02, 1.18)),
            "Ear_L": ((+0.18, -0.01, 1.08), (+0.26, -0.01, 1.18)),
            "Ear_R": ((-0.18, -0.01, 1.08), (-0.26, -0.01, 1.18)),
            "Arm_L": ((+0.23, -0.02, 0.54), (+0.20, -0.32, 0.35)),
            "Arm_R": ((-0.23, -0.02, 0.54), (-0.20, -0.32, 0.35)),
            "Leg_L": ((+0.165, -0.02, 0.16), (+0.165, -0.06, 0.02)),
            "Leg_R": ((-0.165, -0.02, 0.16), (-0.165, -0.06, 0.02)),
            "Tail_0": ((0.0, +0.20, 0.22), (+0.10, +0.44, 0.32)),
            "Tail_1": ((+0.10, +0.44, 0.32), (+0.16, +0.64, 0.52)),
            "Tail_2": ((+0.16, +0.64, 0.52), (+0.13, +0.74, 0.72)),
        },
        extra_bones=[("Prop", "Spine", (0.0, -0.04, 0.50), (0.0, -0.32, 0.35))],
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid([foot_l], arm_obj, "Leg_L")
    bind_rigid([foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid(log_objs, arm_obj, "Prop")
    bind_rigid([head, cheek_l, cheek_r, nose, *teeth, *mouth, *eyes], arm_obj, "Head")
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")
    bind_chain(paddle_tail, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.22)
    for ho in hatch_objs:
        bind_chain(ho, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.22)

    bake_enemy_animations(
        arm_obj,
        body_plan="biped_chibi",
        hover=False,
        anim_cfg={"amp": 0.96},
        custom_pose_fn=_make_hug_prop_pose_fn(arm_l_lift=20.0, prop_pitch=22.0),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 11. PUNISHING ERMINE (`punishing-ermine.glb`) — Sleek Snowy Judge Stoat
# ============================================================================

def build_punishing_ermine(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#F8FAFC",      # Crisp snowy-white winter stoat fur
        "Mat_PrimaryDark": "#CBD5E1",  # Cool silver subtle fur shading
        "Mat_Secondary": "#DC2626",    # Stern scalloped crimson judge collar!
        "Mat_Accent": "#FFDE00",       # Gold collar trim & central judge medallion!
        "Mat_Belly": "#E2E8F0",        # Sleek pale silver-white belly
        "Mat_Dark": "#0F172A",         # Iconic jet-black ermine tail tip & sharp dark nose!
        "Mat_Detail": "#BAE6FD",       # Icy sky-blue inner round ears!
        "Mat_Bone": "#FFFFFF",         # Sharp twin white fangs!
        "Mat_EyeIris": "#0284C7",      # Piercing icy-blue judge glare!
    })

    # 1. Sleek, slender, tall winter stoat torso (z=0.10..0.78)
    torso_profile = [
        (0.07, 0.10),
        (0.165, 0.15),
        (0.205, 0.28),
        (0.202, 0.44),
        (0.180, 0.60),
        (0.150, 0.72),
        (0.115, 0.78),
        (0.06, 0.80),
    ]
    torso = make_lathe("Ermine_Torso", mats["Mat_Primary"], torso_profile, loc=(0.0, 0.0, 0.0), segs=16, sx=1.0, sy=0.92)
    belly = make_ellipsoid(
        "Ermine_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.115, 0.385),
        radii=(0.130, 0.095, 0.215),
        cuts=2,
        outline_weight=0.0,
    )

    # Stern 360° scalloped crimson & gold royal judge collar draping over shoulders!
    def _collar_scallop(x, y, z, ang):
        # Scalloped bottom hem (6 crisp judicial mantle points around 360°!)
        if z < 0.66:
            scallop = 0.048 * math.cos(ang * 6.0)
            return (x * (1.0 + 0.08 * math.cos(ang * 6.0)), y * (1.0 + 0.08 * math.cos(ang * 6.0)), z + scallop)
        return (x, y, z)

    collar_profile = [
        (0.275, 0.565),
        (0.255, 0.625),
        (0.215, 0.685),
        (0.175, 0.735),
        (0.135, 0.755),
    ]
    collar = make_lathe(
        "Ermine_JudgeCollar",
        mats["Mat_Secondary"],
        collar_profile,
        loc=(0.0, -0.005, 0.0),
        segs=24,
        sx=1.06,
        sy=0.96,
        cap_bottom=False,
        cap_top=True,
        deform_fn=_collar_scallop,
    )
    # Crisp gold trim piping tracing the scalloped bottom hem (360°!)
    trim_pts = []
    for k in range(24):
        ang = math.tau * k / 24.0
        sc = 0.048 * math.cos(ang * 6.0)
        r_mod = 1.0 + 0.08 * math.cos(ang * 6.0)
        trim_pts.append((math.cos(ang) * 0.278 * 1.06 * r_mod, -0.005 + math.sin(ang) * 0.278 * 0.96 * r_mod, 0.578 + sc))
    collar_trim = make_tube("Ermine_CollarTrim", mats["Mat_Accent"], trim_pts, 0.016, segs=6, closed=True, outline_weight=0.55)
    # Gleaming central round gold judge medallion on chest!
    medallion = make_cylinder(
        "Ermine_Medallion",
        mats["Mat_Accent"],
        loc=(0.0, -0.246, 0.652),
        r_bot=0.060,
        r_top=0.060,
        depth=0.032,
        rot=(math.radians(78.0), 0.0, 0.0),
        segs=12,
        bevel=0.005,
        outline_weight=0.75,
    )
    collar_objs = [collar, collar_trim, medallion]

    # Sleek grounded white stoat paws (z=0.002) & poised forearms
    foot_l = _make_grounded_foot("Ermine_Foot_L", mats["Mat_Primary"], +0.118, -0.055, rx=0.072, ry=0.125, rz=0.052, yaw_deg=-10.0)
    foot_r = mirror_x(foot_l, "Ermine_Foot_R")
    arm_l = make_tube(
        "Ermine_Arm_L",
        mats["Mat_Primary"],
        [(+0.18, -0.02, 0.58), (+0.26, -0.10, 0.47), (+0.21, -0.22, 0.42)],
        [0.052, 0.044, 0.038],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.18, -0.02, 0.58), 0.02, 0.06),
    )
    paw_l = make_uv_sphere("Ermine_Paw_L", mats["Mat_Primary"], loc=(+0.20, -0.250, 0.422), r=0.052, scale=(1.05, 0.95, 0.82), segs=10, rings=6)
    arm_r = mirror_x(arm_l, "Ermine_Arm_R")
    paw_r = mirror_x(paw_l, "Ermine_Paw_R")

    # 2. Long sinuous snowy stoat tail sweeping out to +X so JET-BLACK ERMINE TIP shows even in FRONT 0°!
    tail_white_pts = [
        (0.0, +0.18, 0.20),
        (+0.18, +0.32, 0.26),
        (+0.34, +0.38, 0.46),
        (+0.37, +0.36, 0.70),
        (+0.32, +0.31, 0.86),
    ]
    tail_white = make_tube(
        "Ermine_TailWhite",
        mats["Mat_Primary"],
        tail_white_pts,
        [0.058, 0.060, 0.064, 0.066, 0.060],
        segs=9,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.18, 0.20), 0.02, 0.08),
    )
    tail_tip_pts = [
        (+0.324, +0.314, 0.845),
        (+0.295, +0.290, 0.980),
        (+0.255, +0.275, 1.090),
    ]
    tail_black_tip = make_tube(
        "Ermine_TailBlackTip",
        mats["Mat_Dark"],
        tail_tip_pts,
        [0.064, 0.060, 0.018],
        segs=9,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.324, +0.314, 0.845), 0.0, 0.035),
    )

    # 3. Sleek regal pointed stoat head + round icy-blue ears + stern icy glare + fangs!
    hc = Vector((0.0, -0.02, 0.965))
    hr = (0.215, 0.225, 0.205)
    def _ermine_head(p, d):
        y = p.y
        if d.y < 0.0 and d.z < 0.15:
            y -= 0.065 * ((-d.y) ** 1.4) * max(0.0, 1.0 - abs(d.z + 0.18) * 1.45)
        return Vector((p.x, y, p.z))

    head = make_ellipsoid("Ermine_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3, deform_fn=_ermine_head)
    # Round stoat ears with icy sky-blue inner cups (top z ~ 1.32)
    ear_l_outer = make_uv_sphere(
        "Ermine_Ear_L",
        mats["Mat_Primary"],
        loc=(+0.175, -0.01, 1.165),
        r=0.095,
        scale=(0.95, 0.36, 1.02),
        rot=(math.radians(-6.0), math.radians(8.0), math.radians(15.0)),
        segs=12,
        rings=8,
        outline_weight=root_fade_weight((+0.14, -0.01, 1.11), 0.01, 0.06),
    )
    ear_l_inner = make_uv_sphere(
        "Ermine_EarInner_L",
        mats["Mat_Detail"],
        loc=(+0.180, -0.040, 1.165),
        r=0.056,
        scale=(0.90, 0.24, 0.94),
        rot=(math.radians(-6.0), math.radians(8.0), math.radians(15.0)),
        segs=10,
        rings=6,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Ermine_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Ermine_EarInner_R")

    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.092, 0.995, push=0.016)
    eyes = make_eye_set(
        "Ermine_Eye",
        mats,
        left_loc=(+0.092, eye_y, 0.995),
        radius=0.048,
        style="standard",
        brow=True,
        brow_angle_deg=17.0,
        sclera_outline=0.45,
    )
    nose = make_extruded_poly(
        "Ermine_Nose",
        mats["Mat_Dark"],
        [(-0.032, +0.020), (+0.032, +0.020), (0.0, -0.022)],
        depth=0.026,
        plane="XZ",
        loc=(0.0, -0.305, 0.922),
        bevel=0.005,
        outline_weight=0.50,
    )
    fangs = _make_twin_fangs("Ermine", mats["Mat_Bone"], y_front=-0.284, z_top=0.874, spread=0.044, length=0.048, base_r=0.013)
    mouth = _make_rodent_smile("Ermine", mats, y_front=-0.290, z_mouth=0.878, half_w=0.064, dip=0.016)

    # 4. Armature & Skinning
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="PunishingErmine_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.42)),
            "Spine": ((0.0, 0.0, 0.42), (0.0, -0.01, 0.74)),
            "Head": ((0.0, -0.01, 0.74), (0.0, -0.02, 1.24)),
            "Ear_L": ((+0.14, -0.01, 1.11), (+0.22, -0.01, 1.27)),
            "Ear_R": ((-0.14, -0.01, 1.11), (-0.22, -0.01, 1.27)),
            "Arm_L": ((+0.18, -0.02, 0.58), (+0.20, -0.25, 0.42)),
            "Arm_R": ((-0.18, -0.02, 0.58), (-0.20, -0.25, 0.42)),
            "Leg_L": ((+0.12, -0.01, 0.17), (+0.12, -0.06, 0.02)),
            "Leg_R": ((-0.12, -0.01, 0.17), (-0.12, -0.06, 0.02)),
            "Tail_0": ((0.0, +0.18, 0.20), (+0.24, +0.35, 0.38)),
            "Tail_1": ((+0.24, +0.35, 0.38), (+0.36, +0.35, 0.74)),
            "Tail_2": ((+0.36, +0.35, 0.74), (+0.26, +0.28, 1.08)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.22)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.22)
    bind_rigid(collar_objs, arm_obj, "Spine")
    bind_rigid([foot_l], arm_obj, "Leg_L")
    bind_rigid([foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid([head, *eyes, nose, *fangs, *mouth], arm_obj, "Head")
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")
    bind_chain(tail_white, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.20)
    bind_chain(tail_black_tip, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.20)

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, anim_cfg={"amp": 1.05})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 12. MASKED BANDIT (`masked-bandit.glb`) — Mischievous Raccoon w/ Loot Sack
# ============================================================================

def build_masked_bandit(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#94A3B8",      # Silver-grey raccoon coat
        "Mat_PrimaryDark": "#64748B",  # Darker silver back fur accents
        "Mat_Dark": "#1E293B",         # Bold charcoal bandit mask, paws, feet, tail rings & tip!
        "Mat_Belly": "#E2E8F0",        # Soft pale-grey belly
        "Mat_Detail2": "#F8FAFC",      # Crisp white brow framing, white snout, white-rimmed ears, rope tie!
        "Mat_Secondary": "#D97706",    # Tied ochre-brown stolen loot sack!
        "Mat_Accent": "#FFDE00",       # Bright gold coin embossed on stolen loot sack!
        "Mat_Bone": "#FFFFFF",         # Mischievous white fangs!
        "Mat_EyeIris": "#F59E0B",      # Gleaming amber eyes!
    })

    # 1. Plump-agile raccoon body (z=0.10..0.72)
    torso_profile = [
        (0.08, 0.10),
        (0.20, 0.14),
        (0.262, 0.26),
        (0.266, 0.40),
        (0.236, 0.55),
        (0.192, 0.65),
        (0.130, 0.71),
        (0.06, 0.73),
    ]
    torso = make_lathe("Bandit_Torso", mats["Mat_Primary"], torso_profile, loc=(0.0, 0.0, 0.0), segs=14, sx=1.02, sy=0.92)
    belly = make_ellipsoid(
        "Bandit_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.162, 0.375),
        radii=(0.172, 0.116, 0.195),
        cuts=2,
        outline_weight=0.0,
    )
    # Dark dorsal bandit stripe down spine (crisp 180° back detail!)
    back_stripe = make_ellipsoid(
        "Bandit_BackStripe",
        mats["Mat_PrimaryDark"],
        loc=(0.0, +0.188, 0.44),
        radii=(0.075, 0.055, 0.185),
        cuts=2,
        outline_weight=0.0,
    )

    # Nimble dark raccoon feet grounded at z=0.002!
    foot_l = _make_grounded_foot("Bandit_Foot_L", mats["Mat_Dark"], +0.148, -0.055, rx=0.082, ry=0.132, rz=0.056, yaw_deg=-12.0)
    foot_r = mirror_x(foot_l, "Bandit_Foot_R")

    # 2. Plump BUSHY DARK-RINGED RACCOON TAIL curving slightly wider to +X so rings peek in FRONT 0°!
    tail_pts = [
        (0.0, +0.20, 0.21),
        (+0.18, +0.34, 0.26),
        (+0.33, +0.42, 0.45),
        (+0.35, +0.41, 0.68),
        (+0.28, +0.36, 0.86),
    ]
    tail_rads = [0.074, 0.102, 0.118, 0.112, 0.068]
    tail_mesh = make_tube(
        "Bandit_Tail",
        mats["Mat_Primary"],
        tail_pts,
        tail_rads,
        segs=10,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.20, 0.21), 0.02, 0.09),
    )
    # 3 crisp dark charcoal bandit rings + dark plush tail tip!
    tail_rings = []
    for ri, (i0, i1, rr) in enumerate([(1, 2, 0.112), (2, 3, 0.118), (3, 4, 0.098)]):
        p0, p1 = Vector(tail_pts[i0]), Vector(tail_pts[i1])
        mid = p0 * 0.55 + p1 * 0.45
        tdir = (p1 - p0).normalized()
        rq = Vector((0.0, 0.0, 1.0)).rotation_difference(tdir).to_euler("XYZ")
        tail_rings.append(
            make_cylinder(
                f"Bandit_TailRing_{ri}",
                mats["Mat_Dark"],
                loc=mid,
                r_bot=rr * 1.05,
                r_top=rr * 1.04,
                depth=0.072,
                rot=rq,
                segs=10,
                cap=False,
                outline_weight=0.0,
            )
        )
    tail_tip = make_uv_sphere(
        "Bandit_TailTip",
        mats["Mat_Dark"],
        loc=(+0.272, +0.352, 0.885),
        r=0.078,
        scale=(0.95, 0.95, 1.15),
        segs=10,
        rings=6,
    )
    tail_rings.append(tail_tip)

    # 3. Wide cheek-tufted raccoon head + CRISP CHARCOAL BANDIT MASK framed in WHITE!
    hc = Vector((0.0, -0.02, 0.915))
    hr = (0.268, 0.232, 0.220)
    def _raccoon_head(p, d):
        # Flare out pointed cheek fur ruffs on +/-X sides!
        x = p.x
        if abs(d.x) > 0.55 and -0.45 < d.z < 0.15:
            x += math.copysign(0.058 * (abs(d.x) - 0.55) / 0.45, d.x)
        return Vector((x, p.y, p.z))

    head = make_ellipsoid("Bandit_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3, deform_fn=_raccoon_head)

    # Crisp white brow framing arch above the mask (Mat_Detail2, outline_weight=0.0!)
    white_brow = make_tube(
        "Bandit_WhiteBrow",
        mats["Mat_Detail2"],
        [
            (-0.225, -0.145, 0.960),
            (-0.125, -0.228, 1.005),
            (0.0, -0.242, 0.975),
            (+0.125, -0.228, 1.005),
            (+0.225, -0.145, 0.960),
        ],
        [0.024, 0.028, 0.022, 0.028, 0.024],
        segs=8,
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    # Bold dark charcoal bandit eye-mask patches wrapping both eyes + forehead stripe!
    mask_l = make_ellipsoid(
        "Bandit_Mask_L",
        mats["Mat_Dark"],
        loc=(+0.122, -0.200, 0.922),
        radii=(0.122, 0.068, 0.072),
        rot=(0.0, math.radians(-10.0), math.radians(-18.0)),
        cuts=2,
        outline_weight=0.0,
    )
    mask_r = mirror_x(mask_l, "Bandit_Mask_R")
    mask_bridge = make_box(
        "Bandit_MaskBridge",
        mats["Mat_Dark"],
        loc=(0.0, -0.232, 0.955),
        size=(0.072, 0.044, 0.145),
        rot=(math.radians(-14.0), 0.0, 0.0),
        bevel=0.008,
        outline_weight=0.0,
    )

    # Crisp white raccoon muzzle + black button nose + mischievous fangs!
    muzzle = make_ellipsoid(
        "Bandit_Muzzle",
        mats["Mat_Detail2"],
        loc=(0.0, -0.232, 0.822),
        radii=(0.132, 0.095, 0.080),
        cuts=2,
        outline_weight=0.45,
    )
    nose = make_uv_sphere(
        "Bandit_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.328, 0.858),
        r=0.040,
        scale=(1.12, 0.88, 0.82),
        segs=10,
        rings=7,
        outline_weight=0.50,
    )
    fangs = _make_twin_fangs("Bandit", mats["Mat_Bone"], y_front=-0.308, z_top=0.802, spread=0.044, length=0.040, base_r=0.012)
    mouth = _make_rodent_smile("Bandit", mats, y_front=-0.314, z_mouth=0.808, half_w=0.066, dip=0.018)

    # Gleaming amber eyes popping brightly out of the charcoal bandit mask!
    eyes = make_eye_set(
        "Bandit_Eye",
        mats,
        left_loc=(+0.106, -0.252, 0.930),
        radius=0.052,
        style="standard",
        brow=False,
        sclera_outline=0.45,
    )
    # Crisp white sly angled brow highlight pips inside upper edge of mask for fierce personality!
    brow_l = make_box(
        "Bandit_SlyBrow_L",
        mats["Mat_Detail2"],
        loc=(+0.108, -0.270, 0.976),
        size=(0.098, 0.014, 0.016),
        rot=(0.0, math.radians(-14.0), math.radians(-14.0)),
        bevel=0.0,
        outline_weight=0.0,
    )
    brow_r = mirror_x(brow_l, "Bandit_SlyBrow_R")

    # White-rimmed pointed triangular raccoon ears (Mat_Detail2 outer, Mat_Dark inner!)
    ear_pts = [(0.0, 0.0), (+0.095, +0.205), (-0.068, +0.105), (-0.055, -0.02)]
    ear_l_outer = make_extruded_poly(
        "Bandit_Ear_L",
        mats["Mat_Detail2"],
        ear_pts,
        depth=0.054,
        plane="XZ",
        loc=(+0.175, -0.01, 1.070),
        rot=(math.radians(-6.0), math.radians(6.0), math.radians(16.0)),
        bevel=0.010,
        outline_weight=root_fade_weight((+0.16, -0.01, 1.06), 0.02, 0.07),
    )
    ear_l_inner = make_extruded_poly(
        "Bandit_EarInner_L",
        mats["Mat_Dark"],
        [(+0.005, 0.025), (+0.062, +0.145), (-0.036, +0.088)],
        depth=0.018,
        plane="XZ",
        loc=(+0.178, -0.038, 1.076),
        rot=(math.radians(-6.0), math.radians(6.0), math.radians(16.0)),
        bevel=0.002,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Bandit_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Bandit_EarInner_R")

    # 4. Tied Ochre Stolen Loot Sack embossed with a bright gold coin + dark nimble raccoon paws!
    sack_c = Vector((0.0, -0.315, 0.355))
    sack_profile = [
        (0.05, -0.140),
        (0.135, -0.115),
        (0.158, -0.045),
        (0.145, +0.040),
        (0.088, +0.105),
        (0.065, +0.135),  # cinched neck
        (0.115, +0.195),  # gathered ruffled sack top!
        (0.04, +0.205),
    ]
    sack_body = make_lathe(
        "Bandit_LootSack",
        mats["Mat_Secondary"],
        sack_profile,
        loc=sack_c,
        rot=(math.radians(8.0), 0.0, 0.0),
        segs=16,
        sx=1.05,
        sy=0.88,
    )
    sack_tie_pts = []
    for k in range(14):
        a = math.tau * k / 14.0
        sack_tie_pts.append((math.cos(a) * 0.078, sack_c.y - 0.018 + math.sin(a) * 0.068, sack_c.z + 0.132))
    sack_tie = make_tube("Bandit_SackTie", mats["Mat_Detail2"], sack_tie_pts, 0.016, segs=6, closed=True)
    sack_coin = make_cylinder(
        "Bandit_SackCoin",
        mats["Mat_Accent"],
        loc=(0.0, sack_c.y - 0.142, sack_c.z - 0.015),
        r_bot=0.066,
        r_top=0.066,
        depth=0.026,
        rot=(math.radians(84.0), 0.0, 0.0),
        segs=14,
        bevel=0.005,
        outline_weight=0.55,
    )
    sack_objs = [sack_body, sack_tie, sack_coin]

    arm_l = make_tube(
        "Bandit_Arm_L",
        mats["Mat_Primary"],
        [(+0.21, -0.02, 0.54), (+0.27, -0.14, 0.44), (+0.17, -0.29, 0.36)],
        [0.062, 0.052, 0.044],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.21, -0.02, 0.54), 0.02, 0.07),
    )
    paw_l = make_uv_sphere("Bandit_Paw_L", mats["Mat_Dark"], loc=(+0.155, -0.320, 0.360), r=0.062, scale=(1.05, 1.02, 0.85), segs=10, rings=7)
    arm_r = mirror_x(arm_l, "Bandit_Arm_R")
    paw_r = mirror_x(paw_l, "Bandit_Paw_R")

    # 5. Armature & Skinning (with Prop bone so paws hug stolen loot sack seamlessly!)
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="MaskedBandit_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.38)),
            "Spine": ((0.0, 0.0, 0.38), (0.0, -0.01, 0.68)),
            "Head": ((0.0, -0.01, 0.68), (0.0, -0.02, 1.18)),
            "Ear_L": ((+0.16, -0.01, 1.06), (+0.26, 0.0, 1.30)),
            "Ear_R": ((-0.16, -0.01, 1.06), (-0.26, 0.0, 1.30)),
            "Arm_L": ((+0.21, -0.02, 0.54), (+0.16, -0.32, 0.36)),
            "Arm_R": ((-0.21, -0.02, 0.54), (-0.16, -0.32, 0.36)),
            "Leg_L": ((+0.15, -0.02, 0.17), (+0.15, -0.06, 0.02)),
            "Leg_R": ((-0.15, -0.02, 0.17), (-0.15, -0.06, 0.02)),
            "Tail_0": ((0.0, +0.20, 0.21), (+0.23, +0.37, 0.34)),
            "Tail_1": ((+0.23, +0.37, 0.34), (+0.35, +0.41, 0.66)),
            "Tail_2": ((+0.35, +0.41, 0.66), (+0.27, +0.35, 0.89)),
        },
        extra_bones=[("Prop", "Spine", (0.0, -0.04, 0.50), (0.0, -0.32, 0.36))],
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid([back_stripe], arm_obj, "Spine")
    bind_rigid([foot_l], arm_obj, "Leg_L")
    bind_rigid([foot_r], arm_obj, "Leg_R")
    bind_rigid([arm_l, paw_l], arm_obj, "Arm_L")
    bind_rigid([arm_r, paw_r], arm_obj, "Arm_R")
    bind_rigid(sack_objs, arm_obj, "Prop")
    bind_rigid(
        [head, white_brow, mask_l, mask_r, mask_bridge, muzzle, nose, *fangs, *mouth, *eyes, brow_l, brow_r],
        arm_obj,
        "Head",
    )
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")
    bind_chain(tail_mesh, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.20)
    for tr in tail_rings:
        bind_chain(tr, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.20)

    bake_enemy_animations(
        arm_obj,
        body_plan="biped_chibi",
        hover=False,
        anim_cfg={"amp": 1.0},
        custom_pose_fn=_make_hug_prop_pose_fn(arm_l_lift=22.0, prop_pitch=22.0),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 13. LAZY SLOTH (`lazy-sloth.glb`) — Shaggy Moss-Brown Sloth, naturallySleepy!
# ============================================================================

def build_lazy_sloth(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#78634A",      # Shaggy moss-brown sloth coat
        "Mat_PrimaryDark": "#5A4835",  # Shaggy hair tufts & back coat shading
        "Mat_Dark": "#3E3024",         # Iconic drooping dark teardrop eye-patches & wide snub nose!
        "Mat_Belly": "#F5EFE6",        # Pale cream facial disc & cozy belly!
        "Mat_Accent": "#22C55E",       # Bright green jungle leaves on back twig!
        "Mat_Detail2": "#4ADE80",      # Soft bright green canopy moss patch on shoulder!
        "Mat_Bone": "#FEF3C7",         # 3 LONG CURVED PALE HOOK-CLAWS per paw!
        "Mat_Secondary": "#5C3A21",    # Woody jungle branch/twig behind back!
        "Mat_EyeIris": "#92400E",      # Warm sleepy brown eyes!
    })

    # 1. Plump shaggy relaxed sloth torso (z=0.10..0.75)
    torso_profile = [
        (0.09, 0.10),
        (0.22, 0.15),
        (0.285, 0.27),
        (0.292, 0.43),
        (0.265, 0.58),
        (0.218, 0.69),
        (0.150, 0.74),
        (0.07, 0.76),
    ]
    torso = make_lathe("Sloth_Torso", mats["Mat_Primary"], torso_profile, loc=(0.0, 0.0, 0.0), segs=14, sx=1.04, sy=0.94)
    # Push cream belly clearly proud of torso front (-0.274) so ZERO polygon clipping on tummy!
    belly = make_ellipsoid(
        "Sloth_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.184, 0.405),
        radii=(0.195, 0.132, 0.215),
        cuts=2,
        outline_weight=0.0,
    )
    # Cozy canopy moss patch growing on viewer's left (-X) shoulder!
    moss_objs = [
        make_uv_sphere("Sloth_Moss1", mats["Mat_Detail2"], loc=(-0.185, -0.095, 0.640), r=0.068, scale=(1.15, 0.95, 0.65), segs=10, rings=7, outline_weight=0.45),
        make_uv_sphere("Sloth_Moss2", mats["Mat_Detail2"], loc=(-0.225, -0.045, 0.615), r=0.052, scale=(1.0, 0.95, 0.70), segs=10, rings=7, outline_weight=0.45),
        make_uv_sphere("Sloth_Moss3", mats["Mat_Accent"], loc=(-0.145, -0.030, 0.665), r=0.046, scale=(1.05, 0.90, 0.65), segs=8, rings=6, outline_weight=0.40),
    ]
    # Shaggy back fur locks for rich 180° back silhouette
    back_locks = []
    for bi, (bx, bz) in enumerate([(0.0, 0.56), (-0.12, 0.48), (+0.12, 0.48), (0.0, 0.34)]):
        back_locks.append(
            make_horn_or_fang(
                f"Sloth_BackLock_{bi}",
                mats["Mat_PrimaryDark"],
                (bx, +0.24, bz),
                (bx * 0.2, +0.08, -0.11),
                base_r=0.048,
                tip_r=0.008,
                curve_mid=(0.0, 0.03, -0.02),
                segs=6,
                steps=4,
                outline_weight=root_fade_weight((bx, +0.24, bz), 0.02, 0.07),
            )
        )

    # Leafy jungle branch sprouting playfully behind back (bound to Tail_0 so it gently sways!)
    twig = make_tube(
        "Sloth_Twig",
        mats["Mat_Secondary"],
        [(+0.04, +0.21, 0.34), (+0.18, +0.34, 0.46), (+0.31, +0.41, 0.66), (+0.37, +0.42, 0.84)],
        [0.036, 0.030, 0.024, 0.015],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.04, +0.21, 0.34), 0.02, 0.07),
    )
    leaf_poly = [(0.0, 0.0), (+0.055, +0.075), (+0.165, +0.105), (+0.220, +0.035), (+0.145, -0.050), (+0.055, -0.045)]
    leaf_1 = make_extruded_poly(
        "Sloth_Leaf1",
        mats["Mat_Accent"],
        leaf_poly,
        depth=0.024,
        plane="XZ",
        loc=(+0.34, +0.41, 0.78),
        rot=(math.radians(15.0), math.radians(-18.0), math.radians(18.0)),
        bevel=0.005,
    )
    leaf_2 = make_extruded_poly(
        "Sloth_Leaf2",
        mats["Mat_Detail2"],
        leaf_poly,
        depth=0.022,
        plane="XZ",
        loc=(+0.26, +0.38, 0.62),
        rot=(math.radians(-12.0), math.radians(22.0), math.radians(-145.0)),
        bevel=0.005,
    )
    twig_objs = [twig, leaf_1, leaf_2]

    # Grounded stout sloth hind feet (z=0.002) with tiny pale toe claws
    foot_l = _make_grounded_foot("Sloth_Foot_L", mats["Mat_Primary"], +0.160, -0.055, rx=0.088, ry=0.132, rz=0.058, yaw_deg=-12.0)
    foot_r = mirror_x(foot_l, "Sloth_Foot_R")
    foot_claws_l = [
        make_horn_or_fang(
            f"Sloth_FootClaw_L_{ci}",
            mats["Mat_Bone"],
            (+0.160 + dx, -0.160, 0.035),
            (dx * 0.2, -0.052, -0.016),
            base_r=0.015,
            tip_r=0.004,
            curve_mid=(0.0, -0.01, 0.008),
            segs=5,
            steps=3,
            outline_weight=0.55,
        )
        for ci, dx in enumerate((-0.032, 0.0, +0.032))
    ]
    foot_claws_r = [mirror_x(c, c.name.replace("_L_", "_R_")) for c in foot_claws_l]

    # 2. Long relaxed shaggy sloth arms ending in 3 LONG CURVED PALE HOOK-CLAWS per paw!
    arm_l = make_tube(
        "Sloth_Arm_L",
        mats["Mat_Primary"],
        [(+0.23, -0.02, 0.58), (+0.34, -0.11, 0.44), (+0.29, -0.23, 0.34)],
        [0.072, 0.064, 0.058],
        segs=9,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.23, -0.02, 0.58), 0.02, 0.08),
    )
    paw_l = make_uv_sphere(
        "Sloth_Paw_L",
        mats["Mat_Primary"],
        loc=(+0.275, -0.255, 0.325),
        r=0.068,
        scale=(1.10, 0.95, 0.85),
        segs=10,
        rings=7,
    )
    hook_claws_l = [arm_l, paw_l]
    for ci, (dx, dy) in enumerate([(-0.052, -0.042), (0.0, -0.054), (+0.052, -0.040)]):
        base = Vector((+0.275 + dx, -0.255 + dy, 0.305))
        hook_claws_l.append(
            make_horn_or_fang(
                f"Sloth_HookClaw_L_{ci}",
                mats["Mat_Bone"],
                base,
                (-0.072, -0.062, -0.165),
                base_r=0.027,
                tip_r=0.004,
                curve_mid=(+0.028, -0.048, -0.058),
                segs=6,
                steps=4,
                outline_weight=root_fade_weight(base, 0.01, 0.04),
            )
        )
    hook_claws_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in hook_claws_l]

    # 3. Cozy round sloth head + shaggy cheek tufts + CREAM FACIAL DISC + DARK TEARDROP EYE-PATCHES!
    hc = Vector((0.0, -0.02, 0.965))
    hr = (0.275, 0.245, 0.250)
    head = make_ellipsoid("Sloth_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3)
    # Shaggy crown hair parting tufts (top z ~ 1.28)
    crown_tufts = [
        make_horn_or_fang("Sloth_HairL", mats["Mat_PrimaryDark"], (+0.04, -0.04, 1.19), (+0.11, +0.02, +0.065), base_r=0.042, tip_r=0.008, curve_mid=(0.03, 0.0, 0.03), segs=6, steps=4, outline_weight=root_fade_weight((+0.04, -0.04, 1.19), 0.01, 0.05)),
        make_horn_or_fang("Sloth_HairR", mats["Mat_PrimaryDark"], (-0.04, -0.04, 1.19), (-0.11, +0.02, +0.065), base_r=0.042, tip_r=0.008, curve_mid=(-0.03, 0.0, 0.03), segs=6, steps=4, outline_weight=root_fade_weight((-0.04, -0.04, 1.19), 0.01, 0.05)),
    ]
    # Shaggy side cheek fur tufts (bound to Ear_L/Ear_R so they bob softly!)
    tuft_l = make_horn_or_fang(
        "Sloth_CheekTuft_L",
        mats["Mat_Primary"],
        (+0.245, -0.02, 0.995),
        (+0.115, +0.01, -0.065),
        base_r=0.058,
        tip_r=0.010,
        curve_mid=(+0.04, 0.0, +0.02),
        segs=7,
        steps=4,
        outline_weight=root_fade_weight((+0.245, -0.02, 0.995), 0.02, 0.07),
    )
    tuft_r = mirror_x(tuft_l, "Sloth_CheekTuft_R")

    # Pale cream facial disc hugging front of sloth head (outline_weight=0.0!)
    face_disc = make_ellipsoid(
        "Sloth_FaceDisc",
        mats["Mat_Belly"],
        loc=(0.0, -0.175, 0.935),
        radii=(0.228, 0.105, 0.178),
        cuts=3,
        outline_weight=0.0,
    )
    # Iconic drooping dark teardrop eye-patches sweeping outward & downward!
    patch_l = make_ellipsoid(
        "Sloth_EyePatch_L",
        mats["Mat_Dark"],
        loc=(+0.132, -0.228, 0.950),
        radii=(0.098, 0.052, 0.066),
        rot=(0.0, math.radians(-26.0), math.radians(-22.0)),
        cuts=2,
        outline_weight=0.0,
    )
    patch_r = mirror_x(patch_l, "Sloth_EyePatch_R")

    # Warm sleepy half-lidded sloth eyes peeking out of the dark teardrop patches!
    eyes = _make_half_lidded_eyes(
        "Sloth_Eye",
        mats,
        left_loc=(+0.122, -0.268, 0.962),
        lid_mat=mats["Mat_Dark"],
        radius=0.048,
        lid_drop=0.45,
        lid_tilt_deg=-12.0,
    )
    # Wide snub dark brown sloth nose + sweet sleepy smile!
    nose = make_uv_sphere(
        "Sloth_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.292, 0.908),
        r=0.050,
        scale=(1.30, 0.78, 0.72),
        segs=12,
        rings=8,
        outline_weight=0.50,
    )
    mouth = _make_happy_smile("Sloth", mats, y_front=-0.285, z_mouth=0.848, half_w=0.088, dip=0.026)

    # 4. Armature & Skinning (naturally_sleepy=True bakes `sleepy` clip!)
    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="LazySloth_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.40)),
            "Spine": ((0.0, 0.0, 0.40), (0.0, -0.01, 0.72)),
            "Head": ((0.0, -0.01, 0.72), (0.0, -0.02, 1.24)),
            "Ear_L": ((+0.24, -0.02, 0.99), (+0.36, -0.01, 0.93)),
            "Ear_R": ((-0.24, -0.02, 0.99), (-0.36, -0.01, 0.93)),
            "Arm_L": ((+0.23, -0.02, 0.58), (+0.28, -0.28, 0.24)),
            "Arm_R": ((-0.23, -0.02, 0.58), (-0.28, -0.28, 0.24)),
            "Leg_L": ((+0.16, -0.02, 0.17), (+0.16, -0.06, 0.02)),
            "Leg_R": ((-0.16, -0.02, 0.17), (-0.16, -0.06, 0.02)),
            "Tail_0": ((+0.04, +0.21, 0.34), (+0.28, +0.39, 0.64)),
            "Tail_1": ((+0.28, +0.39, 0.64), (+0.38, +0.42, 0.86)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.22)
    bind_chain(belly, arm_obj, ["Pelvis", "Spine"], softness=0.22)
    bind_rigid([*moss_objs, *back_locks], arm_obj, "Spine")
    bind_rigid([foot_l, *foot_claws_l], arm_obj, "Leg_L")
    bind_rigid([foot_r, *foot_claws_r], arm_obj, "Leg_R")
    bind_rigid(hook_claws_l, arm_obj, "Arm_L")
    bind_rigid(hook_claws_r, arm_obj, "Arm_R")
    bind_rigid(twig_objs, arm_obj, "Tail_0")
    bind_rigid([head, *crown_tufts, face_disc, patch_l, patch_r, *eyes, nose, *mouth], arm_obj, "Head")
    bind_rigid([tuft_l], arm_obj, "Ear_L")
    bind_rigid([tuft_r], arm_obj, "Ear_R")

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, naturally_sleepy=True, anim_cfg={"amp": 0.85})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 14. CHIHUAHUA (`chihuahua.glb`) — Tiny Feisty Quadruped w/ Huge Radar Ears!
# ============================================================================

def build_chihuahua(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#E59A3C",      # Warm golden-tan chihuahua coat
        "Mat_PrimaryDark": "#C27922",  # Subtle warm back & ear rim shading
        "Mat_Secondary": "#DC2626",    # Spiked crimson leather dog collar!
        "Mat_Accent": "#FDA4AF",       # Huge pink inner bat-ear cups!
        "Mat_Belly": "#FEF3C7",        # Cream chest, muzzle, brow pips & scrappy paws!
        "Mat_Bone": "#F8FAFC",         # Sharp white metal collar spikes & yappy fangs!
        "Mat_Dark": "#1E293B",         # Glossy dark triangular dog nose!
        "Mat_EyeIris": "#451A03",      # Big bulging espresso eyes!
    })

    # 1. Compact slender feisty quadruped chihuahua body (z=0.22..0.58, y=-0.26..+0.34)
    body = make_ellipsoid(
        "Chi_Body",
        mats["Mat_Primary"],
        loc=(0.0, +0.05, 0.395),
        radii=(0.205, 0.325, 0.180),
        rot=(math.radians(6.0), 0.0, 0.0),
        cuts=3,
    )
    chest_belly = make_ellipsoid(
        "Chi_ChestBelly",
        mats["Mat_Belly"],
        loc=(0.0, -0.06, 0.335),
        radii=(0.152, 0.235, 0.132),
        cuts=2,
        outline_weight=0.0,
    )
    neck = make_cylinder(
        "Chi_Neck",
        mats["Mat_Primary"],
        loc=(0.0, -0.185, 0.505),
        r_bot=0.132,
        r_top=0.118,
        depth=0.21,
        rot=(math.radians(-16.0), 0.0, 0.0),
        segs=14,
        outline_weight=root_fade_weight((0.0, -0.185, 0.44), 0.02, 0.08),
    )

    # 4 nimble sturdy chihuahua legs with dainty cream paws grounded strictly at z=0.002!
    def _make_chi_leg(tag, x, y):
        leg = make_tube(
            f"Chi_Leg_{tag}",
            mats["Mat_Primary"],
            [(x, y, 0.33), (x * 1.04, y - 0.015, 0.19), (x * 1.04, y - 0.025, 0.058)],
            [0.068, 0.055, 0.048],
            segs=8,
            outline_weight=root_fade_weight((x, y, 0.33), 0.02, 0.07),
        )
        paw = _make_grounded_foot(
            f"Chi_Paw_{tag}",
            mats["Mat_Belly"],
            x * 1.04,
            y - 0.048,
            rx=0.060,
            ry=0.088,
            rz=0.046,
            yaw_deg=-8.0 if x > 0 else 8.0,
        )
        return [leg, paw]

    leg_fl = _make_chi_leg("FL", +0.135, -0.165)
    leg_fr = _make_chi_leg("FR", -0.135, -0.165)
    leg_bl = _make_chi_leg("BL", +0.145, +0.235)
    leg_br = _make_chi_leg("BR", -0.145, +0.235)

    # Feisty curved sickle tail curling up proudly behind the rump!
    tail = make_tube(
        "Chi_Tail",
        mats["Mat_Primary"],
        [(0.0, +0.34, 0.44), (0.0, +0.47, 0.56), (0.0, +0.46, 0.72), (0.0, +0.37, 0.80)],
        [0.054, 0.046, 0.036, 0.016],
        segs=9,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.34, 0.44), 0.02, 0.07),
    )

    # 2. STUDDED CRIMSON LEATHER COLLAR w/ 360° SHARP WHITE METAL SPIKES!
    collar_c = Vector((0.0, -0.190, 0.505))
    collar_rot = (math.radians(-16.0), 0.0, 0.0)
    collar_band = make_cylinder(
        "Chi_Collar",
        mats["Mat_Secondary"],
        loc=collar_c,
        r_bot=0.148,
        r_top=0.142,
        depth=0.072,
        rot=collar_rot,
        segs=16,
        bevel=0.008,
    )
    collar_objs = [collar_band]
    rot_m = Euler(collar_rot, "XYZ").to_matrix()
    for si in range(7):
        ang = math.radians(-150.0 + si * 50.0)  # wraps front, sides & back!
        local_dir = Vector((math.sin(ang), -math.cos(ang), 0.0))
        w_dir = (rot_m @ local_dir).normalized()
        base = collar_c + w_dir * 0.138
        collar_objs.append(
            make_horn_or_fang(
                f"Chi_CollarSpike_{si}",
                mats["Mat_Bone"],
                base,
                w_dir * 0.082,
                base_r=0.024,
                tip_r=0.003,
                curve_mid=(0.0, 0.0, 0.0),
                segs=6,
                steps=3,
                outline_weight=0.75,
            )
        )

    # 3. BIG ICONIC APPLE-DOMED CHIHUAHUA HEAD + BULGING EYES + CREAM BROW PIPS + YAPPY FANGS!
    hc = Vector((0.0, -0.255, 0.745))
    hr = (0.242, 0.235, 0.228)
    head = make_ellipsoid("Chi_Head", mats["Mat_Primary"], loc=hc, radii=hr, cuts=3)

    # Short feisty cream yappy muzzle protruding forward (-Y)
    muzzle = make_ellipsoid(
        "Chi_Muzzle",
        mats["Mat_Belly"],
        loc=(0.0, -0.468, 0.668),
        radii=(0.115, 0.105, 0.082),
        cuts=2,
        outline_weight=0.65,
    )
    # Cute cream brow pips above each big eye!
    pip_l = make_uv_sphere(
        "Chi_BrowPip_L",
        mats["Mat_Belly"],
        loc=(+0.088, -0.432, 0.888),
        r=0.032,
        scale=(1.15, 0.42, 0.90),
        rot=(math.radians(-22.0), 0.0, math.radians(-16.0)),
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    pip_r = mirror_x(pip_l, "Chi_BrowPip_R")

    # HUGE bulging wide espresso chihuahua eyes cleanly proud of apple-dome in FRONT 0° & 3/4!
    eye_y = _ell_front_y(hc.x, hc.y, hc.z, hr[0], hr[1], hr[2], 0.100, 0.776, push=0.044)
    eyes = make_eye_set(
        "Chi_Eye",
        mats,
        left_loc=(+0.100, eye_y, 0.776),
        radius=0.068,
        style="standard",
        brow=True,
        brow_angle_deg=14.0,
        sclera_outline=0.45,
    )
    nose = make_extruded_poly(
        "Chi_Nose",
        mats["Mat_Dark"],
        [(-0.038, +0.024), (+0.038, +0.024), (0.0, -0.025)],
        depth=0.030,
        plane="XZ",
        loc=(0.0, -0.574, 0.708),
        bevel=0.006,
        outline_weight=0.55,
    )
    fangs = _make_twin_fangs("Chi", mats["Mat_Bone"], y_front=-0.558, z_top=0.654, spread=0.048, length=0.050, base_r=0.015)
    mouth = _make_rodent_smile("Chi", mats, y_front=-0.564, z_mouth=0.658, half_w=0.072, dip=0.018)

    # 4. MASSIVE FLARED POINTED BAT-EARS! (Iconic chihuahua silhouette, tips up to z ~ 1.18!)
    bat_ear_pts = [
        (0.0, -0.04),
        (+0.31, +0.34),
        (+0.02, +0.16),
        (-0.05, +0.02),
    ]
    ear_l_outer = make_extruded_poly(
        "Chi_Ear_L",
        mats["Mat_Primary"],
        bat_ear_pts,
        depth=0.046,
        plane="XZ",
        loc=(+0.155, -0.235, 0.835),
        rot=(math.radians(-8.0), math.radians(4.0), math.radians(20.0)),
        bevel=0.010,
        outline_weight=root_fade_weight((+0.14, -0.23, 0.82), 0.02, 0.08),
    )
    ear_l_inner = make_extruded_poly(
        "Chi_EarInner_L",
        mats["Mat_Accent"],
        [(+0.02, -0.005), (+0.235, +0.255), (+0.025, +0.125)],
        depth=0.018,
        plane="XZ",
        loc=(+0.160, -0.260, 0.840),
        rot=(math.radians(-8.0), math.radians(4.0), math.radians(20.0)),
        bevel=0.003,
        outline_weight=0.0,
    )
    ear_r_outer = mirror_x(ear_l_outer, "Chi_Ear_R")
    ear_r_inner = mirror_x(ear_l_inner, "Chi_EarInner_R")

    # 5. Compact Quadruped Armature & Skinning
    arm_obj = build_enemy_armature(
        "quadruped",
        name="Chihuahua_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, +0.22, 0.39), (0.0, +0.05, 0.40)),
            "Spine": ((0.0, +0.05, 0.40), (0.0, -0.10, 0.41)),
            "Chest": ((0.0, -0.10, 0.41), (0.0, -0.18, 0.46)),
            "Neck": ((0.0, -0.18, 0.46), (0.0, -0.23, 0.62)),
            "Head": ((0.0, -0.23, 0.62), (0.0, -0.52, 0.72)),
            "Ear_L": ((+0.15, -0.23, 0.83), (+0.44, -0.20, 1.16)),
            "Ear_R": ((-0.15, -0.23, 0.83), (-0.44, -0.20, 1.16)),
            "Leg_FL": ((+0.135, -0.165, 0.31), (+0.14, -0.19, 0.02)),
            "Leg_FR": ((-0.135, -0.165, 0.31), (-0.14, -0.19, 0.02)),
            "Leg_BL": ((+0.145, +0.235, 0.31), (+0.15, +0.21, 0.02)),
            "Leg_BR": ((-0.145, +0.235, 0.31), (-0.15, +0.21, 0.02)),
            "Tail_0": ((0.0, +0.34, 0.44), (0.0, +0.47, 0.60)),
            "Tail_1": ((0.0, +0.47, 0.60), (0.0, +0.38, 0.79)),
        },
        hover=False,
    )

    bind_chain(body, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22)
    bind_chain(chest_belly, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22)
    bind_rigid([neck, *collar_objs], arm_obj, "Neck")
    bind_rigid(leg_fl, arm_obj, "Leg_FL")
    bind_rigid(leg_fr, arm_obj, "Leg_FR")
    bind_rigid(leg_bl, arm_obj, "Leg_BL")
    bind_rigid(leg_br, arm_obj, "Leg_BR")
    bind_chain(tail, arm_obj, ["Tail_0", "Tail_1"], softness=0.18)
    bind_rigid([head, muzzle, pip_l, pip_r, *eyes, nose, *fangs, *mouth], arm_obj, "Head")
    bind_rigid([ear_l_outer, ear_l_inner], arm_obj, "Ear_L")
    bind_rigid([ear_r_outer, ear_r_inner], arm_obj, "Ear_R")

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        anim_cfg={"amp": 1.05},
        custom_pose_fn=_make_quad_pose_fn(neck_atk=8.0, head_counter=-22.0, leg_fl_atk=-32.0, leg_fr_atk=-18.0),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# FAMILY REGISTRY (`build_enemy_3d.py --family rodents`)
# ============================================================================

BUILDERS = {
    "junk-rat": build_junk_rat,
    "sneaky-mouse": build_sneaky_mouse,
    "greedy-squirrel": build_greedy_squirrel,
    "dozy-bunny": build_dozy_bunny,
    "rabbit": build_rabbit,
    "spiny-hedgehog": build_spiny_hedgehog,
    "prickle": build_prickle,
    "old-quillback": build_old_quillback,
    "burrowing-mole": build_burrowing_mole,
    "hoarding-beaver": build_hoarding_beaver,
    "punishing-ermine": build_punishing_ermine,
    "masked-bandit": build_masked_bandit,
    "lazy-sloth": build_lazy_sloth,
    "chihuahua": build_chihuahua,
}
