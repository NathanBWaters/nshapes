#!/usr/bin/env python3
"""
Wave-2 3D 2D-Cel Sculptors for NShapes Bosses, Arcane & Aquatic Family (`bosses`).

Owns 15 bespoke GLBs (excluding `training-dummy.glb`, owned by `core-arch`):
  6 Iconic Showstopper Bosses:
    1. ancient-dragon   (Ancient Dragon,  boss_dragon,   grounded, targetH 1.58)
    2. the-hydra        (The Hydra,       boss_hydra,    grounded, targetH 1.58)
    3. krakens-grasp    (Kraken's Grasp,  cephalopod,    grounded, targetH 1.56)
    4. the-reaper       (The Reaper,      boss_floating, hover,    targetH 1.58)
    5. world-eater      (World Eater,     boss_floating, grounded, targetH 1.58)
    6. stone-sentinel   (Stone Sentinel,  boss_golem,    grounded, targetH 1.56)
  9 Aquatic & Arcane Enemies:
    7. wet-crab         (Wet Crab,        pincer_bug,    grounded, targetH 1.24)
    8. lurking-shark    (Lurking Shark,   biped_chibi,   grounded, targetH 1.38)
    9. jellyfish        (Jellyfish,       cephalopod,    hover,    targetH 1.36)
   10. abyssal-octopus  (Abyssal Octopus, cephalopod,    grounded, targetH 1.34)
   11. nightmare-squid  (Nightmare Squid, cephalopod,    hover,    targetH 1.42)
   12. goblin-saboteur  (Goblin Saboteur, biped_chibi,   grounded, targetH 1.32)
   13. wicked-imp       (Wicked Imp,      winged,        hover,    targetH 1.36)
   14. creeping-shadow  (Creeping Shadow, boss_floating, hover,    targetH 1.40)
   15. one-eyed-terror  (One-Eyed Terror, boss_golem,    grounded, targetH 1.46)

Blender Coordinates:
  +X = viewer's right (character's left `_L`), -X = viewer's left (`_R`),
  -Y = FRONT toward camera, +Y = BACK, +Z = UP (ground plane z = 0.0).
"""

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bmesh
from mathutils import Euler, Matrix, Quaternion, Vector

from enemy_3d_core import (
    bake_enemy_animations,
    bind_chain,
    bind_rigid,
    build_enemy_armature,
    clear_scene,
    diamond_pts,
    export_enemy_glb,
    finish_bmesh,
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
    _set_world_rot,
)


# ============================================================================
# SHARED SCULPTING HELPERS FOR BOSSES, AQUATIC & ARCANE CREATURES
# ============================================================================

def _vec(p):
    return Vector((float(p[0]), float(p[1]), float(p[2])))


def make_crystal_shard(name, mat, loc, rx=0.075, ry=0.055, rz_up=0.17, rz_dn=0.13, rot=(0.0, 0.0, 0.0), sides=6, outline_weight=0.88):
    """Build a crisp faceted double-pyramid arcane crystal shard centered at `loc`."""
    bm = bmesh.new()
    top_v = bm.verts.new(Vector((0.0, 0.0, rz_up)))
    bot_v = bm.verts.new(Vector((0.0, 0.0, -rz_dn)))
    ring = []
    for i in range(sides):
        ang = (i / float(sides)) * math.tau
        ring.append(bm.verts.new(Vector((math.cos(ang) * rx, math.sin(ang) * ry, 0.0))))
    for i in range(sides):
        i2 = (i + 1) % sides
        bm.faces.new((ring[i], ring[i2], top_v))
        bm.faces.new((ring[i2], ring[i], bot_v))
    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, outline_weight=outline_weight)


def make_surface_disc(name, mat, loc, normal, rx=0.04, ry=0.04, thickness=0.014, segs=12, outline_weight=0.0):
    """Build a flush oval/circle marking, glowing spot, or pupil disc aligned to `normal`."""
    n = _vec(normal).normalized()
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(n)
    return make_uv_sphere(
        name,
        mat,
        loc=loc,
        r=1.0,
        scale=(rx, ry, thickness),
        rot=q.to_euler("XYZ"),
        segs=segs,
        rings=6,
        outline_weight=outline_weight,
    )


def make_glow_eye_pair(
    prefix,
    mat_glow,
    mat_core=None,
    mat_pupil=None,
    left_loc=(0.085, -0.22, 1.24),
    right_loc=None,
    rx=0.048,
    rz=0.026,
    slant_deg=18.0,
    look_dir=(0.0, -1.0, 0.0),
    slit_pupil=False,
    outline_weight=0.0,
):
    """Build fierce glowing almond/slit spectral eyes (Reaper, Stone Sentinel, World Eater)."""
    objs = []
    fwd = _vec(look_dir).normalized()
    l_vec = _vec(left_loc)
    r_vec = _vec(right_loc) if right_loc is not None else Vector((-l_vec.x, l_vec.y, l_vec.z))
    for tag, center, side in (("L", l_vec, +1.0), ("R", r_vec, -1.0)):
        eye_fwd = (fwd + Vector((side * 0.14, 0.0, 0.0))).normalized()
        eq = Vector((0.0, 0.0, 1.0)).rotation_difference(eye_fwd)
        # Positive slant_deg tilts inner corner DOWN, outer corner UP (menacing V glare!)
        sq = eq @ Quaternion((0.0, 0.0, 1.0), math.radians(slant_deg * side))
        se = sq.to_euler("XYZ")
        objs.append(
            make_uv_sphere(
                f"{prefix}_Glow_{tag}",
                mat_glow,
                loc=center + eye_fwd * 0.006,
                r=1.0,
                scale=(rx, rz, 0.016),
                rot=se,
                segs=12,
                rings=6,
                outline_weight=outline_weight,
            )
        )
        if mat_core is not None:
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Core_{tag}",
                    mat_core,
                    loc=center + eye_fwd * 0.016,
                    r=1.0,
                    scale=(rx * 0.56, rz * 0.54, 0.010),
                    rot=se,
                    segs=10,
                    rings=6,
                    outline_weight=0.0,
                )
            )
        if slit_pupil and mat_pupil is not None:
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Slit_{tag}",
                    mat_pupil,
                    loc=center + eye_fwd * 0.022,
                    r=1.0,
                    scale=(rx * 0.22, rz * 0.92, 0.009),
                    rot=eq.to_euler("XYZ"),
                    segs=8,
                    rings=6,
                    outline_weight=0.0,
                )
            )
    return objs


def make_rune_strip(name, mat, p0, p1, width=0.016, depth=0.014, outline_weight=0.0):
    """Build a crisp glowing rune line segment from `p0` to `p1` (outline_weight=0.0)."""
    v0, v1 = _vec(p0), _vec(p1)
    diff = v1 - v0
    length = diff.length
    if length < 1e-4:
        return None
    mid = (v0 + v1) * 0.5
    q = Vector((1.0, 0.0, 0.0)).rotation_difference(diff.normalized())
    return make_box(
        name,
        mat,
        loc=mid,
        size=(length + width * 0.35, depth, width),
        rot=q.to_euler("XYZ"),
        bevel=0.0,
        outline_weight=outline_weight,
    )


def make_curved_spine_fin(name, mat, base_p, tip_p, back_p, thickness=0.026, outline_weight=0.85):
    """Build a sculpted triangular/swept dorsal spine or fin plate from 3 world points."""
    p0, p1, p2 = _vec(base_p), _vec(tip_p), _vec(back_p)
    bm = bmesh.new()
    # Build thin solid wedge offset perpendicular to triangle plane
    normal = (p1 - p0).cross(p2 - p0)
    if normal.length < 1e-6:
        normal = Vector((1.0, 0.0, 0.0))
    else:
        normal.normalize()
    off = normal * (thickness * 0.5)
    f0 = bm.verts.new(p0 + off)
    f1 = bm.verts.new(p1 + off)
    f2 = bm.verts.new(p2 + off)
    b0 = bm.verts.new(p0 - off)
    b1 = bm.verts.new(p1 - off)
    b2 = bm.verts.new(p2 - off)
    bm.faces.new((f0, f1, f2))
    bm.faces.new((b2, b1, b0))
    bm.faces.new((f0, b0, b1, f1))
    bm.faces.new((f1, b1, b2, f2))
    bm.faces.new((f2, b2, b0, f0))
    return finish_bmesh(bm, name, mat, outline_weight=outline_weight)


def make_dragon_claw_foot(prefix, mat_limb, mat_claw, ankle_loc, foot_dir=(0.0, -1.0, 0.0), scale=1.0):
    """Build a grounded 3-clawed dragon/kaiju foot resting solidly at `z = 0.002`."""
    objs = []
    ax, ay, az = ankle_loc
    fwd = _vec(foot_dir).normalized()
    yaw = math.atan2(fwd.x, -fwd.y)
    # Foot pad sitting firmly on z = 0.002
    pad_h = 0.072 * scale
    pad = make_ellipsoid(
        f"{prefix}_Pad",
        mat_limb,
        loc=(ax + fwd.x * 0.05 * scale, ay + fwd.y * 0.05 * scale, pad_h * 0.62),
        radii=(0.092 * scale, 0.115 * scale, pad_h * 0.62),
        rot=(0.0, 0.0, yaw),
        cuts=2,
        deform_fn=lambda p, d: Vector((p.x, p.y, max(-pad_h * 0.58, p.z))),
    )
    objs.append(pad)
    for idx, spread_deg in enumerate((-26.0, 0.0, +26.0)):
        ang = yaw + math.radians(spread_deg)
        dx = math.sin(ang)
        dy = -math.cos(ang)
        base = (
            ax + dx * 0.095 * scale,
            ay + dy * 0.095 * scale,
            0.042 * scale,
        )
        tip = (
            dx * 0.105 * scale,
            dy * 0.105 * scale,
            -0.036 * scale,
        )
        objs.append(
            make_horn_or_fang(
                f"{prefix}_Claw_{idx}",
                mat_claw,
                base,
                tip,
                base_r=0.024 * scale,
                tip_r=0.003 * scale,
                curve_mid=(dx * 0.015 * scale, dy * 0.015 * scale, 0.022 * scale),
                segs=7,
                steps=5,
                outline_weight=0.82,
            )
        )
    return objs


def make_suckered_tentacle(
    prefix,
    mat_body,
    mat_sucker,
    mat_sucker_center,
    points,
    radii,
    sucker_dir_fn,
    sucker_ts=(0.24, 0.40, 0.56, 0.72, 0.85),
    segs=8,
    smooth_subdivs=1,
    sucker_scale=1.0,
    root_anchor=None,
):
    """Build a lush smooth curling cephalopod tentacle with anatomically placed suction cups."""
    ow = root_fade_weight(root_anchor, inner_r=0.03, outer_r=0.14) if root_anchor is not None else 1.0
    tent = make_tube(
        f"{prefix}_Tube",
        mat_body,
        points,
        radii,
        segs=segs,
        smooth_subdivs=smooth_subdivs,
        outline_weight=ow,
    )
    suckers = []
    pts_v = [_vec(p) for p in points]
    n_seg = len(pts_v) - 1
    for idx, t in enumerate(sucker_ts):
        u = max(0.0, min(1.0, float(t))) * n_seg
        k = min(n_seg - 1, int(u))
        frac = u - k
        pos = pts_v[k].lerp(pts_v[k + 1], frac)
        if callable(radii):
            r_here = float(radii(t))
        elif isinstance(radii, (int, float)):
            r_here = float(radii)
        else:
            r_here = radii[k] * (1.0 - frac) + radii[min(len(radii) - 1, k + 1)] * frac
        sdir = _vec(sucker_dir_fn(pos, t)).normalized()
        s_r = max(0.018, r_here * 0.56 * sucker_scale)
        cup_loc = pos + sdir * (r_here * 0.86)
        q = Vector((0.0, 0.0, 1.0)).rotation_difference(sdir)
        suckers.append(
            make_cylinder(
                f"{prefix}_Sucker_{idx}",
                mat_sucker,
                loc=cup_loc,
                r_bot=s_r * 0.82,
                r_top=s_r,
                depth=s_r * 0.62,
                rot=q.to_euler("XYZ"),
                segs=7,
                bevel=0.0,
                outline_weight=0.55,
            )
        )
        if mat_sucker_center is not None:
            suckers.append(
                make_uv_sphere(
                    f"{prefix}_SuckerIn_{idx}",
                    mat_sucker_center,
                    loc=cup_loc + sdir * (s_r * 0.30),
                    r=s_r * 0.54,
                    scale=(1.0, 1.0, 0.32),
                    rot=q.to_euler("XYZ"),
                    segs=6,
                    rings=4,
                    outline_weight=0.0,
                )
            )
    return tent, suckers


# ============================================================================
# 1. ICONIC BOSS: ANCIENT DRAGON (`ancient-dragon.glb`, `boss_dragon`)
# ============================================================================

def build_ancient_dragon(out_path):
    """
    Tier-4 Iconic Boss: Crimson-and-gold storybook wyrm matching `ancient-dragon.webp`.
    Arched scaly neck, twin swept golden horns, blazing gold slit eyes, articulated fanged jaw
    with glowing ember throat, ribbed golden ventral plastron, colossal scalloped bat wings
    with muscular wing-arms & golden thumb-claws, planted clawed dragon legs, and coiling spined tail!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#B91C1C",       # Crimson dragon scales
        "Mat_PrimaryDark": "#7F1D1D",   # Deep crimson joints / haunches / spars
        "Mat_Secondary": "#DC2626",     # Bright ember-crimson snout / wing-arm ridges
        "Mat_Wing": "#6E1313",          # Rich dark leathery bat-wing membranes
        "Mat_Belly": "#F59E0B",         # Ribbed warm-gold ventral armor plates
        "Mat_Accent": "#F59E0B",        # Golden dorsal spines & tail spade
        "Mat_Bone": "#FEF08A",          # Cream-gold swept horns, cheek spikes, fangs & claws
        "Mat_Glow": "#FF9538",          # Glowing magma-ember chest vent & inner throat
        "Mat_Dark": "#3B0707",          # Deep dragon mouth cavity & nostrils
        "Mat_Blush": "#EF4444",         # Dragon tongue
        "Mat_EyeWhite": "#FFFBEB",
        "Mat_EyeIris": "#FEF08A",
        "Mat_EyePupil": "#1A0A08",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Muscular crouched wyrm torso & haunches (`Pelvis` -> `Spine` -> `Chest`)
    torso_pts = [
        (0.0, +0.26, 0.42),
        (0.0, +0.10, 0.50),
        (0.0, -0.06, 0.68),
        (0.0, -0.18, 0.86),
    ]
    torso = make_tube(
        "Dragon_Torso",
        mats["Mat_Primary"],
        torso_pts,
        [0.245, 0.275, 0.295, 0.250],
        segs=14,
        scale_xy=(1.06, 0.96),
        smooth_subdivs=1,
    )

    # Ribbed golden ventral belly & chest armor plates (7 crisp overlapping horizontal scales!)
    belly_plates = []
    belly_specs = [
        ((0.0, -0.255, 0.88), (0.145, 0.085, 0.056), -0.35),
        ((0.0, -0.280, 0.79), (0.178, 0.095, 0.058), -0.22),
        ((0.0, -0.275, 0.69), (0.205, 0.105, 0.060), -0.10),
        ((0.0, -0.235, 0.59), (0.212, 0.110, 0.060), +0.08),
        ((0.0, -0.165, 0.50), (0.200, 0.112, 0.058), +0.28),
        ((0.0, -0.065, 0.42), (0.180, 0.110, 0.055), +0.46),
        ((0.0, +0.050, 0.37), (0.155, 0.100, 0.052), +0.62),
    ]
    for i, (loc, rads, rx_r) in enumerate(belly_specs):
        belly_plates.append(
            make_ellipsoid(
                f"Dragon_BellyPlate_{i}",
                mats["Mat_Belly"],
                loc=loc,
                radii=rads,
                rot=(rx_r, 0.0, 0.0),
                cuts=2,
                outline_weight=0.45,
            )
        )
    # Crisp glowing ember chest-crest core tucked cleanly at upper chest collar!
    chest_magma = [
        make_extruded_poly(
            "Dragon_MagmaEmblemRim",
            mats["Mat_Dark"],
            diamond_pts(0.058, 0.074),
            depth=0.022,
            plane="XZ",
            loc=(0.0, -0.355, 0.82),
            rot=(-0.22, 0.0, 0.0),
            bevel=0.0,
            outline_weight=0.0,
        ),
        make_extruded_poly(
            "Dragon_MagmaEmblemCore",
            mats["Mat_Glow"],
            diamond_pts(0.042, 0.056),
            depth=0.024,
            plane="XZ",
            loc=(0.0, -0.365, 0.82),
            rot=(-0.22, 0.0, 0.0),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ]

    # 2. Arched muscular dragon neck (`Neck_0`, `Neck_1`) + ribbed throat + golden dorsal spines
    neck_pts = [
        (0.0, -0.16, 0.84),
        (0.0, -0.13, 1.04),
        (0.0, -0.22, 1.22),
        (0.0, -0.34, 1.32),
    ]
    neck = make_tube(
        "Dragon_Neck",
        mats["Mat_Primary"],
        neck_pts,
        [0.195, 0.158, 0.136, 0.125],
        segs=12,
        scale_xy=(0.94, 1.05),
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, -0.16, 0.84), inner_r=0.04, outer_r=0.16),
    )
    neck_plates = []
    for i, (loc, rx_s, rx_r) in enumerate([
        ((0.0, -0.258, 0.97), 0.112, -0.12),
        ((0.0, -0.275, 1.07), 0.102, +0.08),
        ((0.0, -0.318, 1.16), 0.095, +0.26),
        ((0.0, -0.375, 1.23), 0.088, +0.36),
    ]):
        neck_plates.append(
            make_ellipsoid(
                f"Dragon_ThroatPlate_{i}",
                mats["Mat_Belly"],
                loc=loc,
                radii=(rx_s, 0.062, 0.044),
                rot=(rx_r, 0.0, 0.0),
                cuts=2,
                outline_weight=0.48,
            )
        )
    neck_spines = [
        make_curved_spine_fin("Dragon_NeckSpine_0", mats["Mat_Accent"], (0.0, -0.02, 0.90), (0.0, +0.12, 0.99), (0.0, +0.01, 1.02), thickness=0.028),
        make_curved_spine_fin("Dragon_NeckSpine_1", mats["Mat_Accent"], (0.0, -0.02, 1.04), (0.0, +0.12, 1.15), (0.0, -0.04, 1.16), thickness=0.026),
        make_curved_spine_fin("Dragon_NeckSpine_2", mats["Mat_Accent"], (0.0, -0.09, 1.18), (0.0, +0.04, 1.31), (0.0, -0.15, 1.29), thickness=0.024),
        make_curved_spine_fin("Dragon_NeckSpine_3", mats["Mat_Accent"], (0.0, -0.20, 1.31), (0.0, -0.09, 1.44), (0.0, -0.27, 1.38), thickness=0.022),
    ]

    # 3. Ferocious horned dragon head (`Head`) + articulated roaring lower jaw (`Jaw`)
    skull = make_ellipsoid(
        "Dragon_Skull",
        mats["Mat_Primary"],
        loc=(0.0, -0.39, 1.355),
        radii=(0.172, 0.185, 0.138),
        cuts=2,
    )
    snout = make_ellipsoid(
        "Dragon_Snout",
        mats["Mat_Secondary"],
        loc=(0.0, -0.575, 1.325),
        radii=(0.126, 0.168, 0.090),
        rot=(0.06, 0.0, 0.0),
        cuts=2,
        deform_fn=lambda p, d: Vector((p.x * (0.76 if d.y < 0 else 1.04), p.y, p.z * (0.85 if d.y < -0.5 else 1.0))),
    )
    # Armored draconic brow ridges & nostril flares
    brow_l = make_box(
        "Dragon_BrowRidge_L",
        mats["Mat_PrimaryDark"],
        loc=(+0.114, -0.495, 1.448),
        size=(0.092, 0.135, 0.042),
        rot=(0.18, -0.32, -0.16),
        bevel=0.012,
        outline_weight=0.72,
    )
    brow_r = mirror_x(brow_l, "Dragon_BrowRidge_R")
    snout_ridge = make_box(
        "Dragon_SnoutRidge",
        mats["Mat_PrimaryDark"],
        loc=(0.0, -0.605, 1.402),
        size=(0.072, 0.140, 0.036),
        rot=(0.14, 0.0, 0.0),
        bevel=0.010,
        outline_weight=0.55,
    )
    nostril_l = make_surface_disc("Dragon_Nostril_L", mats["Mat_Dark"], (+0.062, -0.712, 1.365), (+0.35, -0.90, 0.25), rx=0.022, ry=0.015)
    nostril_r = make_surface_disc("Dragon_Nostril_R", mats["Mat_Dark"], (-0.062, -0.712, 1.365), (-0.35, -0.90, 0.25), rx=0.022, ry=0.015)

    # Twin majestic swept golden horns + secondary cheek spikes (`Mat_Bone`)
    horn_main_l = make_horn_or_fang(
        "Dragon_HornMain_L",
        mats["Mat_Bone"],
        (+0.105, -0.335, 1.435),
        (+0.155, +0.340, +0.200),
        base_r=0.046,
        tip_r=0.006,
        curve_mid=(+0.035, +0.040, +0.085),
        segs=8,
        steps=6,
        outline_weight=root_fade_weight((+0.105, -0.335, 1.435), 0.02, 0.09),
    )
    horn_main_r = mirror_x(horn_main_l, "Dragon_HornMain_R")
    horn_cheek_l = make_horn_or_fang(
        "Dragon_HornCheek_L",
        mats["Mat_Bone"],
        (+0.148, -0.355, 1.295),
        (+0.115, +0.135, +0.025),
        base_r=0.026,
        tip_r=0.004,
        curve_mid=(+0.02, +0.02, -0.01),
        segs=7,
        steps=4,
        outline_weight=0.85,
    )
    horn_cheek_r = mirror_x(horn_cheek_l, "Dragon_HornCheek_R")
    horn_sub_l = make_horn_or_fang(
        "Dragon_HornSub_L",
        mats["Mat_Accent"],
        (+0.142, -0.320, 1.365),
        (+0.125, +0.185, +0.075),
        base_r=0.026,
        tip_r=0.004,
        curve_mid=(+0.02, +0.02, +0.02),
        segs=7,
        steps=4,
        outline_weight=0.85,
    )
    horn_sub_r = mirror_x(horn_sub_l, "Dragon_HornSub_R")

    # Fierce golden slit dragon eyes glaring clearly forward in FRONT 0° and 3/4!
    eye_objs = make_eye_set(
        "Dragon_Eye",
        mats,
        left_loc=(+0.106, -0.526, 1.384),
        right_loc=(-0.106, -0.526, 1.384),
        radius=0.056,
        style="slit",
        brow=True,
        brow_angle_deg=22.0,
        highlight=True,
        look_dir=(0.0, -1.0, 0.0),
        sclera_outline=0.22,
    )

    # Upper fangs & inner magma throat glow on Head
    upper_fangs = []
    for idx, (fx, fy, fz, fr, flen) in enumerate([
        (+0.074, -0.665, 1.276, 0.022, 0.082),
        (-0.074, -0.665, 1.276, 0.022, 0.082),
        (+0.095, -0.578, 1.272, 0.017, 0.058),
        (-0.095, -0.578, 1.272, 0.017, 0.058),
    ]):
        upper_fangs.append(
            make_horn_or_fang(
                f"Dragon_UFang_{idx}",
                mats["Mat_Bone"],
                (fx, fy, fz),
                (0.0, -0.010, -flen),
                base_r=fr,
                tip_r=0.002,
                curve_mid=(0.0, -0.005, -0.005),
                segs=6,
                steps=3,
                outline_weight=0.35,
            )
        )
    mouth_roof = make_ellipsoid(
        "Dragon_MouthCavity",
        mats["Mat_Dark"],
        loc=(0.0, -0.535, 1.245),
        radii=(0.094, 0.148, 0.054),
        cuts=2,
        outline_weight=0.0,
    )
    throat_glow = make_uv_sphere(
        "Dragon_ThroatEmber",
        mats["Mat_Glow"],
        loc=(0.0, -0.525, 1.236),
        r=0.058,
        scale=(1.1, 1.2, 0.78),
        segs=8,
        rings=6,
        outline_weight=0.0,
    )

    # Articulated roaring lower jaw (`Jaw`) — slightly more open for a fierce roar!
    lower_jaw = make_ellipsoid(
        "Dragon_LowerJaw",
        mats["Mat_Primary"],
        loc=(0.0, -0.550, 1.184),
        radii=(0.105, 0.155, 0.044),
        rot=(-0.26, 0.0, 0.0),
        cuts=2,
    )
    chin_plate = make_ellipsoid(
        "Dragon_ChinGold",
        mats["Mat_Belly"],
        loc=(0.0, -0.560, 1.158),
        radii=(0.082, 0.125, 0.026),
        rot=(-0.26, 0.0, 0.0),
        cuts=2,
        outline_weight=0.45,
    )
    tongue = make_ellipsoid(
        "Dragon_Tongue",
        mats["Mat_Blush"],
        loc=(0.0, -0.570, 1.208),
        radii=(0.052, 0.095, 0.018),
        rot=(-0.24, 0.0, 0.0),
        cuts=2,
        outline_weight=0.0,
    )
    lower_fangs = [
        make_horn_or_fang("Dragon_LFang_L", mats["Mat_Bone"], (+0.058, -0.652, 1.200), (0.0, -0.01, +0.056), base_r=0.016, tip_r=0.002, curve_mid=(0.0, 0.0, 0.005), segs=6, steps=3, outline_weight=0.35),
        make_horn_or_fang("Dragon_LFang_R", mats["Mat_Bone"], (-0.058, -0.652, 1.200), (0.0, -0.01, +0.056), base_r=0.016, tip_r=0.002, curve_mid=(0.0, 0.0, 0.005), segs=6, steps=3, outline_weight=0.35),
    ]

    # 4. COLOSSAL Swept Scalloped Bat Wings (`Wing_L_0/1`, `Wing_R_0/1`)
    # Membrane sculpted with rich upward arch, swept-back depth, and 3 dramatic scallops!
    wing_mem_pts = [
        (0.00, +0.08),
        (0.28, +0.44),
        (0.56, +0.62),   # High apex elbow!
        (0.92, +0.48),   # Outer primary wingtip
        (0.84, +0.06),
        (0.76, -0.28),   # First scallop tip
        (0.58, -0.06),
        (0.46, -0.34),   # Second scallop tip
        (0.28, -0.10),
        (0.16, -0.32),   # Third scallop tip
        (0.00, -0.18),
    ]

    def _deform_dragon_wing(x, y, z):
        u = max(0.0, min(1.0, abs(x) / 0.94))
        # Sweeps cleanly backward into +Y with graceful bat-wing camber!
        y_sweep = y + 0.34 * (u ** 1.15) - 0.06 * math.sin(u * math.pi)
        z_arch = z + 0.08 * math.sin(u * math.pi * 0.88)
        return (x, y_sweep, z_arch)

    wing_root_l = (+0.18, +0.02, 0.88)
    wing_mem_l = make_extruded_poly(
        "Dragon_WingMem_L",
        mats["Mat_Wing"],
        wing_mem_pts,
        depth=0.032,
        plane="XZ",
        loc=wing_root_l,
        bevel=0.006,
        deform_fn=_deform_dragon_wing,
        outline_weight=root_fade_weight(wing_root_l, inner_r=0.04, outer_r=0.14),
    )
    # Muscular leading wing-arm & finger spars proud on BOTH sides of membrane (360° glory!)
    arm_pts_l = [
        (+0.18, +0.02, 0.90),
        (+0.46, +0.11, 1.32),
        (+0.74, +0.23, 1.50),
        (+1.10, +0.36, 1.36),
    ]
    wing_arm_l = make_tube(
        "Dragon_WingArm_L",
        mats["Mat_Secondary"],
        arm_pts_l,
        [0.056, 0.046, 0.040, 0.022],
        segs=9,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.18, +0.02, 0.90), 0.03, 0.12),
    )
    wing_spar1_l = make_tube(
        "Dragon_WingSpar1_L",
        mats["Mat_PrimaryDark"],
        [(+0.74, +0.23, 1.50), (+0.94, +0.29, 0.60)],
        [0.028, 0.015],
        segs=7,
        outline_weight=0.65,
    )
    wing_spar2_l = make_tube(
        "Dragon_WingSpar2_L",
        mats["Mat_PrimaryDark"],
        [(+0.74, +0.23, 1.50), (+0.64, +0.19, 0.54)],
        [0.026, 0.014],
        segs=7,
        outline_weight=0.65,
    )
    wing_spar3_l = make_tube(
        "Dragon_WingSpar3_L",
        mats["Mat_PrimaryDark"],
        [(+0.50, +0.13, 1.30), (+0.34, +0.10, 0.56)],
        [0.024, 0.013],
        segs=7,
        outline_weight=0.65,
    )
    wing_claw_l = make_horn_or_fang(
        "Dragon_WingClaw_L",
        mats["Mat_Bone"],
        (+0.72, +0.21, 1.50),
        (-0.07, -0.09, +0.12),
        base_r=0.030,
        tip_r=0.004,
        curve_mid=(-0.03, -0.02, +0.05),
        segs=7,
        steps=5,
        outline_weight=0.90,
    )
    wing_l_objs = [wing_mem_l, wing_arm_l, wing_spar1_l, wing_spar2_l, wing_spar3_l, wing_claw_l]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # 5. Powerful Clawed Forelegs (`Arm_L`, `Arm_R`) & Braced Hind Legs (`Leg_L`, `Leg_R`)
    # Grounded firmly at z = 0.002!
    fore_l_tube = make_tube(
        "Dragon_ForeLeg_L",
        mats["Mat_Primary"],
        [(+0.22, -0.14, 0.68), (+0.32, -0.22, 0.42), (+0.29, -0.32, 0.08)],
        [0.102, 0.084, 0.072],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.22, -0.14, 0.68), 0.03, 0.14),
    )
    fore_l_foot = make_dragon_claw_foot("Dragon_ForeFoot_L", mats["Mat_Primary"], mats["Mat_Bone"], (+0.29, -0.32, 0.06), foot_dir=(+0.12, -1.0, 0.0), scale=0.96)
    fore_l_objs = [fore_l_tube, *fore_l_foot]
    fore_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in fore_l_objs]

    hind_l_haunch = make_ellipsoid(
        "Dragon_HindHaunch_L",
        mats["Mat_PrimaryDark"],
        loc=(+0.25, +0.18, 0.42),
        radii=(0.135, 0.170, 0.165),
        rot=(-0.18, 0.0, 0.0),
        cuts=2,
        outline_weight=root_fade_weight((+0.16, +0.18, 0.42), 0.03, 0.14),
    )
    hind_l_shin = make_tube(
        "Dragon_HindShin_L",
        mats["Mat_Primary"],
        [(+0.28, +0.20, 0.36), (+0.32, +0.28, 0.20), (+0.30, +0.14, 0.06)],
        [0.096, 0.080, 0.072],
        segs=10,
        smooth_subdivs=1,
        outline_weight=0.95,
    )
    hind_l_foot = make_dragon_claw_foot("Dragon_HindFoot_L", mats["Mat_Primary"], mats["Mat_Bone"], (+0.30, +0.14, 0.06), foot_dir=(+0.18, -0.98, 0.0), scale=1.02)
    hind_l_objs = [hind_l_haunch, hind_l_shin, *hind_l_foot]
    hind_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in hind_l_objs]

    # 6. Coiling Spined Crimson Tail (`Tail_0..3`) curling visibly around side!
    tail_pts = [
        (0.0, +0.28, 0.40),
        (+0.06, +0.58, 0.28),
        (+0.32, +0.76, 0.22),
        (+0.56, +0.58, 0.30),
        (+0.62, +0.34, 0.50),
    ]
    tail = make_tube(
        "Dragon_Tail",
        mats["Mat_Primary"],
        tail_pts,
        [0.148, 0.112, 0.084, 0.056, 0.026],
        segs=9,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.28, 0.40), 0.03, 0.16),
    )
    tail_spines = [
        make_curved_spine_fin("Dragon_TailSpine_0", mats["Mat_Accent"], (0.02, +0.44, 0.44), (0.04, +0.52, 0.56), (0.06, +0.56, 0.40), thickness=0.024),
        make_curved_spine_fin("Dragon_TailSpine_1", mats["Mat_Accent"], (+0.18, +0.68, 0.32), (+0.26, +0.78, 0.46), (+0.32, +0.74, 0.29), thickness=0.022),
        make_curved_spine_fin("Dragon_TailSpine_2", mats["Mat_Accent"], (+0.44, +0.68, 0.30), (+0.56, +0.74, 0.44), (+0.54, +0.60, 0.34), thickness=0.020),
        make_curved_spine_fin("Dragon_TailSpine_3", mats["Mat_Accent"], (+0.58, +0.46, 0.40), (+0.70, +0.46, 0.54), (+0.60, +0.38, 0.47), thickness=0.018),
    ]
    tail_spade = make_extruded_poly(
        "Dragon_TailSpade",
        mats["Mat_Accent"],
        [(0.0, -0.04), (0.075, +0.02), (0.0, +0.145), (-0.075, +0.02)],
        depth=0.028,
        plane="XZ",
        loc=(+0.63, +0.32, 0.54),
        rot=(-0.45, +0.18, -0.45),
        bevel=0.005,
    )

    # 7. Armature (`boss_dragon`) tuned to sculpted joint pivots
    arm_obj = build_enemy_armature(
        "boss_dragon",
        name="AncientDragon_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            "Pelvis": ((0.0, +0.18, 0.44), (0.0, +0.04, 0.54)),
            "Spine": ((0.0, +0.04, 0.54), (0.0, -0.10, 0.72)),
            "Chest": ((0.0, -0.10, 0.72), (0.0, -0.18, 0.90)),
            "Neck_0": ((0.0, -0.16, 0.86), (0.0, -0.16, 1.12)),
            "Neck_1": ((0.0, -0.16, 1.12), (0.0, -0.34, 1.32)),
            "Head": ((0.0, -0.34, 1.32), (0.0, -0.68, 1.34)),
            "Jaw": ((0.0, -0.42, 1.23), (0.0, -0.66, 1.18)),
            "Wing_L_0": ((+0.18, +0.02, 0.90), (+0.68, +0.20, 1.38)),
            "Wing_L_1": ((+0.68, +0.20, 1.38), (+1.08, +0.35, 1.32)),
            "Wing_R_0": ((-0.18, +0.02, 0.90), (-0.68, +0.20, 1.38)),
            "Wing_R_1": ((-0.68, +0.20, 1.38), (-1.08, +0.35, 1.32)),
            "Arm_L": ((+0.24, -0.14, 0.68), (+0.29, -0.32, 0.04)),
            "Arm_R": ((-0.24, -0.14, 0.68), (-0.29, -0.32, 0.04)),
            "Leg_L": ((+0.26, +0.18, 0.44), (+0.30, +0.14, 0.02)),
            "Leg_R": ((-0.26, +0.18, 0.44), (-0.30, +0.14, 0.02)),
            "Tail_0": ((0.0, +0.28, 0.40), (+0.08, +0.58, 0.28)),
            "Tail_1": ((+0.08, +0.58, 0.28), (+0.34, +0.76, 0.22)),
            "Tail_2": ((+0.34, +0.76, 0.22), (+0.56, +0.58, 0.30)),
            "Tail_3": ((+0.56, +0.58, 0.30), (+0.63, +0.32, 0.54)),
        },
        hover=False,
    )

    # 8. Smooth & Rigid Skinning
    bind_chain(torso, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.20)
    for idx, bp in enumerate(belly_plates):
        bind_rigid(bp, arm_obj, "Chest" if idx < 3 else ("Spine" if idx < 5 else "Pelvis"))
    bind_rigid([o for o in chest_magma if o is not None], arm_obj, "Chest")

    bind_chain(neck, arm_obj, ["Chest", "Neck_0", "Neck_1", "Head"], softness=0.17)
    for idx, np in enumerate(neck_plates):
        bind_rigid(np, arm_obj, "Neck_0" if idx < 2 else "Neck_1")
    for idx, ns in enumerate(neck_spines):
        bind_rigid(ns, arm_obj, "Neck_0" if idx < 2 else "Neck_1")

    bind_rigid(
        [
            skull, snout, brow_l, brow_r, snout_ridge, nostril_l, nostril_r,
            horn_main_l, horn_main_r, horn_cheek_l, horn_cheek_r, horn_sub_l, horn_sub_r,
            *eye_objs, *upper_fangs, mouth_roof, throat_glow,
        ],
        arm_obj,
        "Head",
    )
    bind_rigid([lower_jaw, chin_plate, tongue, *lower_fangs], arm_obj, "Jaw")

    for o in wing_l_objs:
        bind_chain(o, arm_obj, ["Wing_L_0", "Wing_L_1"], softness=0.28)
    for o in wing_r_objs:
        bind_chain(o, arm_obj, ["Wing_R_0", "Wing_R_1"], softness=0.28)

    bind_rigid(fore_l_objs, arm_obj, "Arm_L")
    bind_rigid(fore_r_objs, arm_obj, "Arm_R")
    bind_rigid(hind_l_objs, arm_obj, "Leg_L")
    bind_rigid(hind_r_objs, arm_obj, "Leg_R")

    bind_chain(tail, arm_obj, ["Pelvis", "Tail_0", "Tail_1", "Tail_2", "Tail_3"], softness=0.22)
    bind_rigid(tail_spines[0], arm_obj, "Tail_0")
    bind_rigid(tail_spines[1], arm_obj, "Tail_1")
    bind_rigid(tail_spines[2], arm_obj, "Tail_2")
    bind_rigid([tail_spines[3], tail_spade], arm_obj, "Tail_3")

    # 9. Bake all 6 NLA clips & export
    bake_enemy_animations(arm_obj, body_plan="boss_dragon", hover=False, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 2. ICONIC BOSS: THE HYDRA (`the-hydra.glb`, `boss_hydra`)
# ============================================================================

def _build_hydra_head(tag, mats, head_loc, yaw_deg=0.0, scale=1.0, tall_crest=False):
    """Build one sculpted fanged aquatic Hydra dragon-serpent head facing `yaw_deg` around Z."""
    hx, hy, hz = head_loc
    yaw = math.radians(yaw_deg)
    rot_m = Matrix.Rotation(yaw, 4, "Z")
    fwd = (rot_m @ Vector((0.0, -1.0, 0.0))).normalized()
    right = (rot_m @ Vector((1.0, 0.0, 0.0))).normalized()

    def _p(lx, ly, lz):
        v = rot_m @ Vector((lx * scale, ly * scale, lz * scale))
        return (hx + v.x, hy + v.y, hz + v.z)

    objs = []
    # Angular serpentine cranium & long tapered fanged snout (`cuts=2` keeps tris lean & smooth!)
    objs.append(
        make_ellipsoid(
            f"Hydra_Skull_{tag}",
            mats["Mat_Primary"],
            loc=_p(0.0, -0.02, 0.02),
            radii=(0.125 * scale, 0.145 * scale, 0.105 * scale),
            rot=(0.0, 0.0, yaw),
            cuts=2,
        )
    )
    objs.append(
        make_ellipsoid(
            f"Hydra_Snout_{tag}",
            mats["Mat_Secondary"],
            loc=_p(0.0, -0.175, 0.015),
            radii=(0.095 * scale, 0.135 * scale, 0.068 * scale),
            rot=(0.05, 0.0, yaw),
            cuts=2,
        )
    )
    # Brow ridges
    for side_tag, sx in (("L", +1.0), ("R", -1.0)):
        objs.append(
            make_box(
                f"Hydra_Brow_{tag}_{side_tag}",
                mats["Mat_PrimaryDark"],
                loc=_p(sx * 0.086, -0.115, 0.088),
                size=(0.062 * scale, 0.105 * scale, 0.032 * scale),
                rot=(0.15, -0.26 * sx, yaw - 0.15 * sx),
                bevel=0.008 * scale,
                outline_weight=0.65,
            )
        )
        # Swept aquatic cheek horns
        objs.append(
            make_horn_or_fang(
                f"Hydra_Horn_{tag}_{side_tag}",
                mats["Mat_Detail"],
                _p(sx * 0.088, +0.02, 0.075),
                rot_m @ Vector((sx * 0.075 * scale, +0.14 * scale, +0.085 * scale)),
                base_r=0.024 * scale,
                tip_r=0.004 * scale,
                curve_mid=rot_m @ Vector((sx * 0.02 * scale, +0.02 * scale, +0.04 * scale)),
                segs=6,
                steps=4,
                outline_weight=0.82,
            )
        )

    # Jagged vibrant aqua dorsal head crest fin!
    crest_h = 1.32 if tall_crest else 1.12
    crest_pts = [
        (0.00, 0.00),
        (0.05, 0.15 * crest_h * scale),
        (0.11, 0.08 * crest_h * scale),
        (0.18, 0.17 * crest_h * scale),
        (0.22, 0.07 * crest_h * scale),
        (0.29, 0.13 * crest_h * scale),
        (0.26, -0.02 * scale),
        (0.02, -0.02 * scale),
    ]
    objs.append(
        make_extruded_poly(
            f"Hydra_Crest_{tag}",
            mats["Mat_Accent"],
            crest_pts,
            depth=0.028 * scale,
            plane="YZ",
            loc=_p(0.0, -0.04, 0.095),
            rot=(0.0, 0.0, yaw),
            bevel=0.005 * scale,
            outline_weight=0.90,
        )
    )

    # Roaring crimson open jaw + 4 razor white fangs + darting forked crimson tongue!
    objs.append(
        make_ellipsoid(
            f"Hydra_MouthIn_{tag}",
            mats["Mat_Dark"],
            loc=_p(0.0, -0.155, -0.042),
            radii=(0.072 * scale, 0.115 * scale, 0.040 * scale),
            rot=(0.0, 0.0, yaw),
            cuts=1,
            outline_weight=0.0,
        )
    )
    objs.append(
        make_ellipsoid(
            f"Hydra_LowerJaw_{tag}",
            mats["Mat_Primary"],
            loc=_p(0.0, -0.155, -0.082),
            radii=(0.082 * scale, 0.125 * scale, 0.034 * scale),
            rot=(-0.22, 0.0, yaw),
            cuts=2,
        )
    )
    objs.append(
        make_ellipsoid(
            f"Hydra_ChinMint_{tag}",
            mats["Mat_Belly"],
            loc=_p(0.0, -0.160, -0.102),
            radii=(0.062 * scale, 0.098 * scale, 0.020 * scale),
            rot=(-0.22, 0.0, yaw),
            cuts=1,
            outline_weight=0.35,
        )
    )
    for fi, sx in enumerate((+1.0, -1.0)):
        objs.append(
            make_horn_or_fang(
                f"Hydra_UFang_{tag}_{fi}",
                mats["Mat_Bone"],
                _p(sx * 0.052, -0.245, -0.022),
                Vector((0.0, 0.0, -0.058 * scale)),
                base_r=0.015 * scale,
                tip_r=0.002 * scale,
                curve_mid=Vector((0.0, 0.0, 0.0)),
                segs=5,
                steps=2,
                outline_weight=0.35,
            )
        )
        objs.append(
            make_horn_or_fang(
                f"Hydra_LFang_{tag}_{fi}",
                mats["Mat_Bone"],
                _p(sx * 0.044, -0.232, -0.072),
                Vector((0.0, 0.0, +0.044 * scale)),
                base_r=0.012 * scale,
                tip_r=0.002 * scale,
                curve_mid=Vector((0.0, 0.0, 0.0)),
                segs=5,
                steps=2,
                outline_weight=0.35,
            )
        )
    # Forked red tongue flicking forward out of the roaring jaws!
    tongue_base = _p(0.0, -0.185, -0.058)
    tongue_mid = _p(0.0, -0.310, -0.074)
    tongue_l = _p(+0.038, -0.375, -0.092)
    tongue_r = _p(-0.038, -0.375, -0.092)
    objs.append(make_tube(f"Hydra_TongueStem_{tag}", mats["Mat_Blush"], [tongue_base, tongue_mid], [0.014 * scale, 0.010 * scale], segs=5, outline_weight=0.0))
    objs.append(make_tube(f"Hydra_TongueForkL_{tag}", mats["Mat_Blush"], [tongue_mid, tongue_l], [0.009 * scale, 0.004 * scale], segs=5, outline_weight=0.0))
    objs.append(make_tube(f"Hydra_TongueForkR_{tag}", mats["Mat_Blush"], [tongue_mid, tongue_r], [0.009 * scale, 0.004 * scale], segs=5, outline_weight=0.0))

    # Fierce golden vertical-slit serpent eyes!
    objs.extend(
        make_eye_set(
            f"Hydra_Eye_{tag}",
            mats,
            left_loc=_p(+0.088, -0.132, 0.048),
            right_loc=_p(-0.088, -0.132, 0.048),
            radius=0.045 * scale,
            style="slit",
            brow=True,
            brow_angle_deg=20.0,
            highlight=True,
            look_dir=fwd,
            sclera_outline=0.22,
        )
    )
    return objs


def build_the_hydra(out_path):
    """
    Tier-4 Iconic Boss: Triple-headed emerald-teal aquatic Hydra matching `the-hydra.webp`.
    Heavy scaly coiled serpentine base resting solidly on z=0, pale-mint ribbed belly bands,
    THREE articulated sinuous necks with aqua dorsal fin crests & roaring fanged serpent heads,
    and a sweeping aquatic fin-tipped tail!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#059669",       # Rich emerald scales
        "Mat_PrimaryDark": "#064E3B",   # Deep forest-teal underside/ridge
        "Mat_Secondary": "#34D399",     # Bright emerald snout/highlight
        "Mat_Belly": "#6EE7B7",         # Pale mint ribbed ventral belly bands
        "Mat_Accent": "#2DD4BF",        # Vibrant aqua dorsal crests & tail fin
        "Mat_Detail": "#99F6E4",        # Luminous aqua horn/crest tips
        "Mat_Dark": "#7F1D1D",          # Deep crimson roaring mouth interiors
        "Mat_Bone": "#FFFFFF",          # Crisp white serpent fangs
        "Mat_Blush": "#EF4444",         # Flicking forked crimson tongues
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#FACC15",
        "Mat_EyePupil": "#121212",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Heavy grounded coiled serpentine base (figure-8 amphibious loops touching z = 0.002!)
    coil_pts = [
        (-0.34, +0.30, 0.14),
        (-0.46, -0.02, 0.15),
        (-0.26, -0.30, 0.15),
        (+0.08, -0.32, 0.16),
        (+0.40, -0.16, 0.17),
        (+0.42, +0.18, 0.22),
        (+0.14, +0.30, 0.34),
        (-0.14, +0.16, 0.44),
        (0.00, -0.08, 0.62),
    ]
    base_coil = make_tube(
        "Hydra_BaseCoil",
        mats["Mat_Primary"],
        coil_pts,
        [0.145, 0.160, 0.162, 0.168, 0.165, 0.172, 0.185, 0.205, 0.245],
        segs=12,
        scale_xy=(1.12, 0.90),
        smooth_subdivs=1,
        deform_fn=lambda p, t, ang: Vector((p.x, p.y, max(0.002, p.z))),
    )
    # Broad muscular amphibious chest hub where all 3 necks branch cleanly!
    chest_hub = make_ellipsoid(
        "Hydra_ChestHub",
        mats["Mat_Primary"],
        loc=(0.0, -0.08, 0.62),
        radii=(0.31, 0.24, 0.23),
        cuts=2,
    )
    # Aqua dorsal back ridge fins along the rear of the coiled base (`BACK 180°` charm!)
    back_fins = [
        make_curved_spine_fin("Hydra_BackFin_0", mats["Mat_Accent"], (0.0, +0.20, 0.54), (0.0, +0.38, 0.62), (0.0, +0.26, 0.42), thickness=0.028),
        make_curved_spine_fin("Hydra_BackFin_1", mats["Mat_Accent"], (+0.10, +0.30, 0.36), (+0.16, +0.46, 0.44), (+0.20, +0.36, 0.24), thickness=0.026),
        make_curved_spine_fin("Hydra_BackFin_2", mats["Mat_Accent"], (-0.16, +0.30, 0.24), (-0.20, +0.46, 0.34), (-0.28, +0.32, 0.16), thickness=0.026),
    ]
    # Ribbed pale-mint belly bands wrapping front of chest & lower foreground coil (`outline_weight=0.0` for sleek stripes!)
    chest_belly = []
    for idx, (loc, rads, rx_r) in enumerate([
        ((0.0, -0.265, 0.69), (0.21, 0.082, 0.054), -0.15),
        ((0.0, -0.288, 0.59), (0.23, 0.088, 0.056), +0.02),
        ((0.0, -0.268, 0.49), (0.22, 0.086, 0.056), +0.18),
        ((-0.08, -0.425, 0.18), (0.24, 0.075, 0.058), +0.12),
        ((+0.20, -0.365, 0.19), (0.18, 0.070, 0.054), +0.10),
    ]):
        chest_belly.append(
            make_ellipsoid(
                f"Hydra_ChestBelly_{idx}",
                mats["Mat_Belly"],
                loc=loc,
                radii=rads,
                rot=(rx_r, 0.0, 0.0),
                cuts=2,
                outline_weight=0.0,
            )
        )

    # 2. THREE Independent Sinuous Articulated Necks (`C` tall alpha, `L` low-left striker, `R` high-right striker)
    neck_specs = {
        "C": {
            "pts": [(0.0, -0.08, 0.68), (0.0, +0.05, 0.98), (0.0, -0.08, 1.24), (0.0, -0.26, 1.38)],
            "rads": [0.135, 0.108, 0.095, 0.088],
            "head_loc": (0.0, -0.29, 1.38),
            "yaw": 0.0,
            "scale": 1.22,
            "tall_crest": True,
            "belly_off": (0.0, -0.078, 0.0),
            "fin_off": (0.0, +0.120, +0.04),
        },
        "L": {
            "pts": [(+0.20, -0.06, 0.64), (+0.48, +0.04, 0.86), (+0.60, -0.08, 1.04), (+0.58, -0.26, 1.13)],
            "rads": [0.122, 0.096, 0.086, 0.078],
            "head_loc": (+0.58, -0.28, 1.13),
            "yaw": -20.0,
            "scale": 1.08,
            "tall_crest": False,
            "belly_off": (-0.02, -0.072, 0.0),
            "fin_off": (+0.092, +0.092, +0.03),
        },
        "R": {
            "pts": [(-0.20, -0.06, 0.64), (-0.46, +0.05, 0.92), (-0.56, -0.06, 1.12), (-0.54, -0.24, 1.21)],
            "rads": [0.122, 0.096, 0.086, 0.078],
            "head_loc": (-0.54, -0.26, 1.21),
            "yaw": +20.0,
            "scale": 1.10,
            "tall_crest": False,
            "belly_off": (+0.02, -0.072, 0.0),
            "fin_off": (-0.092, +0.092, +0.03),
        },
    }

    neck_meshes = {}
    head_meshes = {}
    for tag, spec in neck_specs.items():
        pts = spec["pts"]
        rads = spec["rads"]
        ntube = make_tube(
            f"Hydra_Neck_{tag}",
            mats["Mat_Primary"],
            pts,
            rads,
            segs=10,
            smooth_subdivs=1,
            outline_weight=root_fade_weight(pts[0], 0.03, 0.14),
        )
        # Sleek continuous pale-mint belly strip (`outline_weight=0.0`) + aqua dorsal fins!
        boff = _vec(spec["belly_off"])
        belly_pts = [_vec(p) + boff * (r / 0.10) for p, r in zip(pts, rads)]
        nbelly_strip = make_tube(
            f"Hydra_NeckBellyStrip_{tag}",
            mats["Mat_Belly"],
            belly_pts,
            [r * 0.56 for r in rads],
            segs=7,
            scale_xy=(1.25, 0.48),
            smooth_subdivs=1,
            outline_weight=0.0,
        )
        nfins = []
        foff = _vec(spec["fin_off"])
        for k in range(1, 5):
            u = k / 5.0 * (len(pts) - 1)
            idx = min(len(pts) - 2, int(u))
            fr = u - idx
            p = _vec(pts[idx]).lerp(_vec(pts[idx + 1]), fr)
            nfins.append(
                make_curved_spine_fin(
                    f"Hydra_NeckFin_{tag}_{k}",
                    mats["Mat_Accent"],
                    p + foff * 0.35 - Vector((0, 0, 0.05)),
                    p + foff * 1.18 + Vector((0, 0, 0.04)),
                    p + foff * 0.35 + Vector((0, 0, 0.07)),
                    thickness=0.024,
                    outline_weight=0.80,
                )
            )
        neck_meshes[tag] = [ntube, nbelly_strip, *nfins]
        head_meshes[tag] = _build_hydra_head(
            tag,
            mats,
            spec["head_loc"],
            yaw_deg=spec["yaw"],
            scale=spec["scale"],
            tall_crest=spec["tall_crest"],
        )

    # 3. Sweeping Finned Tail (`Tail_0..2`) rising gracefully behind & right!
    tail_pts = [
        (-0.28, +0.30, 0.18),
        (+0.18, +0.54, 0.18),
        (+0.56, +0.58, 0.28),
        (+0.74, +0.36, 0.54),
    ]
    tail = make_tube(
        "Hydra_Tail",
        mats["Mat_Primary"],
        tail_pts,
        [0.132, 0.102, 0.074, 0.036],
        segs=9,
        smooth_subdivs=1,
        outline_weight=root_fade_weight(tail_pts[0], 0.03, 0.14),
    )
    tail_fin = make_extruded_poly(
        "Hydra_TailFin",
        mats["Mat_Accent"],
        [(0.0, -0.04), (0.14, +0.06), (0.08, +0.12), (0.15, +0.22), (0.0, +0.16), (-0.12, +0.20), (-0.07, +0.10), (-0.13, +0.04)],
        depth=0.026,
        plane="XZ",
        loc=(+0.76, +0.34, 0.56),
        rot=(-0.22, -0.35, -0.55),
        bevel=0.005,
    )

    # 4. Armature (`boss_hydra`) matching all 3 necks + coil + tail
    arm_obj = build_enemy_armature(
        "boss_hydra",
        name="TheHydra_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            "Pelvis": ((0.0, +0.08, 0.24), (0.0, 0.0, 0.42)),
            "Spine": ((0.0, 0.0, 0.42), (0.0, -0.06, 0.60)),
            "Chest": ((0.0, -0.06, 0.60), (0.0, -0.08, 0.78)),
            "Neck_C_0": ((0.0, -0.08, 0.70), (0.0, +0.02, 1.06)),
            "Neck_C_1": ((0.0, +0.02, 1.06), (0.0, -0.26, 1.38)),
            "Head_C": ((0.0, -0.26, 1.38), (0.0, -0.56, 1.40)),
            "Neck_L_0": ((+0.20, -0.06, 0.66), (+0.48, +0.04, 0.90)),
            "Neck_L_1": ((+0.48, +0.04, 0.90), (+0.58, -0.26, 1.13)),
            "Head_L": ((+0.58, -0.26, 1.13), (+0.62, -0.54, 1.14)),
            "Neck_R_0": ((-0.20, -0.06, 0.66), (-0.46, +0.05, 0.94)),
            "Neck_R_1": ((-0.46, +0.05, 0.94), (-0.54, -0.24, 1.21)),
            "Head_R": ((-0.54, -0.24, 1.21), (-0.58, -0.52, 1.22)),
            "Tail_0": ((-0.10, +0.42, 0.18), (+0.24, +0.56, 0.20)),
            "Tail_1": ((+0.24, +0.56, 0.20), (+0.58, +0.56, 0.30)),
            "Tail_2": ((+0.58, +0.56, 0.30), (+0.76, +0.34, 0.56)),
        },
        hover=False,
    )

    # 5. Bind meshes cleanly
    bind_chain(base_coil, arm_obj, ["Root", "Pelvis", "Spine", "Chest"], softness=0.22)
    bind_rigid([chest_hub, *chest_belly[:3], back_fins[0]], arm_obj, "Chest")
    bind_rigid([*chest_belly[3:], *back_fins[1:]], arm_obj, "Root")

    for tag in ("C", "L", "R"):
        chain_bones = ["Chest", f"Neck_{tag}_0", f"Neck_{tag}_1", f"Head_{tag}"]
        for m in neck_meshes[tag]:
            bind_chain(m, arm_obj, chain_bones, softness=0.18)
        bind_rigid(head_meshes[tag], arm_obj, f"Head_{tag}")

    bind_chain(tail, arm_obj, ["Pelvis", "Tail_0", "Tail_1", "Tail_2"], softness=0.22)
    bind_rigid([tail_fin], arm_obj, "Tail_2")

    bake_enemy_animations(arm_obj, body_plan="boss_hydra", hover=False, anim_cfg={"amp": 0.90})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 3. ICONIC BOSS: KRAKEN'S GRASP (`krakens-grasp.glb`, `cephalopod`)
# ============================================================================

def build_krakens_grasp(out_path):
    """
    Tier-4 Iconic Boss: Deep oceanic-teal abyssal Kraken matching `krakens-grasp.webp`.
    Tall bulbous pointed mantle with ear-like lateral upper mantle fins, luminous seafoam spots,
    heavy furrowed brow ridges over blazing fiery-amber slit eyes, obsidian parrot beak,
    and 8 massive muscular curling tentacles lined with warm terracotta-orange suction cups!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#0F766E",       # Deep abyssal teal mantle & tentacles
        "Mat_PrimaryDark": "#134E4A",   # Dark teal shadow collar & rear folds
        "Mat_Secondary": "#2DD4BF",     # Bright turquoise fin & brow highlights
        "Mat_Detail": "#99F6E4",        # Luminous seafoam mantle spots
        "Mat_Accent": "#EA580C",        # Warm terracotta-orange suction cups
        "Mat_Belly": "#FDBA74",         # Warm peach sucker centers
        "Mat_Dark": "#042F2E",          # Deep socket recess & snapping parrot beak
        "Mat_EyeWhite": "#FFF7ED",
        "Mat_EyeIris": "#F97316",
        "Mat_EyePupil": "#1A0A06",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Tall bulbous pointed Kraken mantle (`z = 0.56..1.55`) leaning slightly back with organic power
    mantle_profile = [
        (0.14, 0.52),
        (0.28, 0.60),
        (0.32, 0.72),
        (0.30, 0.86),
        (0.35, 1.04),
        (0.33, 1.22),
        (0.25, 1.38),
        (0.14, 1.49),
        (0.05, 1.54),
    ]
    mantle = make_lathe(
        "Kraken_Mantle",
        mats["Mat_Primary"],
        mantle_profile,
        loc=(0.0, 0.0, 0.0),
        segs=20,
        sx=1.02,
        sy=0.96,
        deform_fn=lambda x, y, z, ang: Vector((
            x,
            y + 0.09 * max(0.0, (z - 0.82) / 0.72) ** 1.35,
            z,
        )),
    )
    collar = make_ellipsoid(
        "Kraken_Collar",
        mats["Mat_PrimaryDark"],
        loc=(0.0, 0.0, 0.56),
        radii=(0.33, 0.30, 0.16),
        cuts=3,
    )
    # Ear-like lateral squid fins on upper mantle (signature krakens-grasp.webp silhouette!)
    fin_pts = [(0.0, -0.06), (0.21, +0.20), (0.23, +0.32), (0.06, +0.24), (0.0, +0.10)]
    fin_l = make_extruded_poly(
        "Kraken_Fin_L",
        mats["Mat_Primary"],
        fin_pts,
        depth=0.044,
        plane="XZ",
        loc=(+0.21, +0.05, 1.20),
        rot=(-0.15, 0.0, +0.22),
        bevel=0.008,
        outline_weight=root_fade_weight((+0.21, +0.05, 1.20), 0.02, 0.10),
    )
    fin_r = mirror_x(fin_l, "Kraken_Fin_R")

    # Luminous seafoam bioluminescent mantle spots (`outline_weight=0.0`) on front, sides, & back!
    spot_specs = [
        ((0.00, -0.255, 1.32), (0.0, -0.95, 0.32), 0.050, 0.042),
        ((+0.15, -0.275, 1.18), (+0.45, -0.88, 0.15), 0.040, 0.036),
        ((-0.16, -0.268, 1.14), (-0.48, -0.86, 0.15), 0.036, 0.032),
        ((+0.27, -0.100, 1.08), (+0.92, -0.35, 0.10), 0.038, 0.032),
        ((-0.27, -0.100, 1.08), (-0.92, -0.35, 0.10), 0.038, 0.032),
        ((0.00, +0.365, 1.24), (0.0, +0.96, 0.25), 0.052, 0.044),
        ((+0.18, +0.320, 1.06), (+0.52, +0.85, 0.10), 0.040, 0.035),
        ((-0.18, +0.320, 1.06), (-0.52, +0.85, 0.10), 0.040, 0.035),
    ]
    spots = [
        make_surface_disc(f"Kraken_Spot_{i}", mats["Mat_Detail"], loc, nrm, rx=rx, ry=ry, thickness=0.016)
        for i, (loc, nrm, rx, ry) in enumerate(spot_specs)
    ]

    # Heavy brooding furrowed brow ridges & fiery amber vertical-slit eyes!
    brow_l = make_ellipsoid(
        "Kraken_Brow_L",
        mats["Mat_PrimaryDark"],
        loc=(+0.155, -0.268, 0.875),
        radii=(0.112, 0.082, 0.052),
        rot=(0.16, -0.32, -0.24),
        cuts=2,
        outline_weight=0.72,
    )
    brow_r = mirror_x(brow_l, "Kraken_Brow_R")
    socket_l = make_surface_disc("Kraken_Socket_L", mats["Mat_Dark"], (+0.148, -0.285, 0.798), (+0.26, -0.96, 0.0), rx=0.088, ry=0.072, thickness=0.018)
    socket_r = make_surface_disc("Kraken_Socket_R", mats["Mat_Dark"], (-0.148, -0.285, 0.798), (-0.26, -0.96, 0.0), rx=0.088, ry=0.072, thickness=0.018)
    eye_objs = make_eye_set(
        "Kraken_Eye",
        mats,
        left_loc=(+0.148, -0.300, 0.798),
        right_loc=(-0.148, -0.300, 0.798),
        radius=0.068,
        style="slit",
        brow=True,
        brow_angle_deg=24.0,
        highlight=True,
        sclera_outline=0.22,
    )
    # Snapping obsidian parrot beak tucked cleanly between front tentacles
    beak_top = make_horn_or_fang(
        "Kraken_BeakTop",
        mats["Mat_Dark"],
        (0.0, -0.265, 0.625),
        (0.0, -0.105, -0.095),
        base_r=0.055,
        tip_r=0.008,
        curve_mid=(0.0, -0.045, 0.010),
        segs=8,
        steps=5,
        outline_weight=0.70,
    )

    # 2. EIGHT Massive Curling Suckered Tentacles surging outward & upward!
    # 4 grounded curling tentacles (k = 1, 3, 5, 7) resting cleanly on z = 0.002 with spiral upturned tips
    # 4 raised grasping/framing tentacles (k = 0, 2, 4, 6) surging outward and coiling dramatically!
    tent_specs = [
        # k=0: Front-left (+X, -Y) grounded forward slammer curving out & curling up!
        (
            [(+0.14, -0.22, 0.52), (+0.32, -0.36, 0.14), (+0.54, -0.44, 0.075), (+0.74, -0.38, 0.18), (+0.68, -0.28, 0.34)],
            [0.098, 0.082, 0.070, 0.052, 0.026],
            lambda p, t: Vector((+0.35, -0.70, -0.55 if t < 0.6 else +0.25)),
        ),
        # k=1: Mid-left (+X) dramatic high raised grasping tentacle framing silhouette!
        (
            [(+0.24, -0.08, 0.56), (+0.52, -0.10, 0.44), (+0.78, -0.06, 0.62), (+0.86, -0.02, 0.90), (+0.72, -0.04, 1.00)],
            [0.095, 0.078, 0.064, 0.046, 0.024],
            lambda p, t: Vector((-0.25, -0.82, -0.42)),
        ),
        # k=2: Rear-left (+X, +Y) grounded spreading anchor tentacle
        (
            [(+0.20, +0.16, 0.52), (+0.42, +0.32, 0.16), (+0.66, +0.44, 0.072), (+0.82, +0.38, 0.20), (+0.74, +0.26, 0.36)],
            [0.092, 0.076, 0.064, 0.046, 0.024],
            lambda p, t: Vector((+0.25, +0.75, -0.45)),
        ),
        # k=3: Back-left (+X, +Y) curling upward rear sentinel tentacle
        (
            [(+0.12, +0.24, 0.56), (+0.32, +0.48, 0.46), (+0.46, +0.62, 0.74), (+0.38, +0.58, 1.02), (+0.26, +0.50, 0.98)],
            [0.088, 0.072, 0.058, 0.042, 0.022],
            lambda p, t: Vector((0.0, +0.85, -0.40)),
        ),
        # k=4: Back-right (-X, +Y) curling upward rear sentinel tentacle
        (
            [(-0.12, +0.24, 0.56), (-0.32, +0.48, 0.46), (-0.46, +0.62, 0.74), (-0.38, +0.58, 1.02), (-0.26, +0.50, 0.98)],
            [0.088, 0.072, 0.058, 0.042, 0.022],
            lambda p, t: Vector((0.0, +0.85, -0.40)),
        ),
        # k=5: Rear-right (-X, +Y) grounded spreading anchor tentacle
        (
            [(-0.20, +0.16, 0.52), (-0.42, +0.32, 0.16), (-0.66, +0.44, 0.072), (-0.82, +0.38, 0.20), (-0.74, +0.26, 0.36)],
            [0.092, 0.076, 0.064, 0.046, 0.024],
            lambda p, t: Vector((-0.25, +0.75, -0.45)),
        ),
        # k=6: Mid-right (-X) dramatic high raised grasping tentacle framing silhouette!
        (
            [(-0.24, -0.08, 0.56), (-0.52, -0.10, 0.44), (-0.78, -0.06, 0.62), (-0.86, -0.02, 0.90), (-0.72, -0.04, 1.00)],
            [0.095, 0.078, 0.064, 0.046, 0.024],
            lambda p, t: Vector((+0.25, -0.82, -0.42)),
        ),
        # k=7: Front-right (-X, -Y) grounded forward slammer curving out & curling up!
        (
            [(-0.14, -0.22, 0.52), (-0.32, -0.36, 0.14), (-0.54, -0.44, 0.075), (-0.74, -0.38, 0.18), (-0.68, -0.28, 0.34)],
            [0.098, 0.082, 0.070, 0.052, 0.026],
            lambda p, t: Vector((-0.35, -0.70, -0.55 if t < 0.6 else +0.25)),
        ),
    ]

    tent_groups = []
    joints = {
        "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
        "Mantle": ((0.0, 0.0, 0.56), (0.0, 0.04, 1.48)),
    }
    for k, (pts, rads, sfn) in enumerate(tent_specs):
        # Clamp grounded tentacles safely at z >= 0.002 via slight point floor protection
        tent, suckers = make_suckered_tentacle(
            f"Kraken_Tent_{k}",
            mats["Mat_Primary"] if k in (0, 1, 6, 7) else mats["Mat_PrimaryDark"],
            mats["Mat_Accent"],
            mats["Mat_Belly"],
            pts,
            rads,
            sfn,
            sucker_ts=(0.24, 0.44, 0.64, 0.82),
            segs=8,
            smooth_subdivs=1,
            sucker_scale=1.22 if k in (0, 1, 6, 7) else 1.05,
            root_anchor=pts[0],
        )
        tent_groups.append((k, [tent, *suckers]))
        joints[f"Tent_{k}_0"] = (pts[0], pts[2])
        joints[f"Tent_{k}_1"] = (pts[2], pts[4])

    arm_obj = build_enemy_armature("cephalopod", name="KrakensGrasp_Armature", joints=joints, hover=False)

    bind_rigid([mantle, collar, fin_l, fin_r, *spots, brow_l, brow_r, socket_l, socket_r, *eye_objs, beak_top], arm_obj, "Mantle")
    for k, objs in tent_groups:
        for o in objs:
            bind_chain(o, arm_obj, ["Mantle", f"Tent_{k}_0", f"Tent_{k}_1"], softness=0.22)

    bake_enemy_animations(arm_obj, body_plan="cephalopod", hover=False, anim_cfg={"amp": 0.90})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 4. ICONIC BOSS: THE REAPER (`the-reaper.glb`, `boss_floating`, hover=True)
# ============================================================================

def build_the_reaper(out_path):
    """
    Tier-4 Iconic Boss: Floating spectral grim wraith matching `the-reaper.webp`.
    Deep peaked midnight-slate cowl housing pitch-black void & blazing icy-cyan eyes,
    billowing fluted multi-layer tattered cloak & wide bell-sleeves, bony skeletal hands,
    and a COLOSSAL arcing silver crescent scythe with a glowing cyan soul-edge!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#1E293B",       # Midnight-slate spectral cloak
        "Mat_PrimaryDark": "#0F172A",   # Inner shadow cloak folds & tattered under-hem
        "Mat_Secondary": "#3B4B63",     # Draped weathered shoulder mantle & collar
        "Mat_Dark": "#020617",          # Pitch-black void face inside hood
        "Mat_Bone": "#E2E8F0",          # Skeletal hands, bony fingers & skull clasp
        "Mat_Armor": "#CBD5E1",         # Gleaming forged silver crescent scythe blade
        "Mat_Detail": "#64748B",        # Forged iron scythe haft & ferrule
        "Mat_Glow": "#22D3EE",          # Blazing icy-cyan spectral eyes & scythe soul-edge
        "Mat_Glow2": "#CFFAFE",         # Pure ice-cyan eye core highlight
        "Mat_EyeIris": "#22D3EE",
        "Mat_Ink": "#231A16",
    })

    # 1. Billowing fluted spectral cloak with cinched waist & dramatic gothic tattered floating hem (`z = 0.24..1.08`)
    cloak_profile = [
        (0.39, 0.28),
        (0.34, 0.44),
        (0.26, 0.60),
        (0.21, 0.76),
        (0.24, 0.92),
        (0.22, 1.04),
        (0.14, 1.12),
    ]

    def _deform_reaper_cloak(x, y, z, ang):
        # Deep gothic pleats + dramatic jagged floating cloak tatters near bottom!
        flute = 1.0 + 0.115 * math.cos(ang * 7.0) + 0.055 * math.sin(ang * 3.0)
        hem_u = max(0.0, min(1.0, (0.52 - z) / 0.24))
        tatter_z = -0.125 * (hem_u ** 1.35) * (0.5 + 0.5 * math.cos(ang * 7.0 + 0.3))
        sweep_y = 0.11 * (hem_u ** 1.25)
        return Vector((x * flute, y * flute + sweep_y, z + tatter_z))

    outer_cloak = make_lathe(
        "Reaper_OuterCloak",
        mats["Mat_Primary"],
        cloak_profile,
        loc=(0.0, 0.0, 0.0),
        segs=24,
        sx=1.00,
        sy=0.86,
        cap_bottom=False,
        deform_fn=_deform_reaper_cloak,
    )
    # Dark inner shadow cloak lining + subtle glowing spectral cyan wisp sparks beneath hem!
    inner_cloak = make_lathe(
        "Reaper_InnerCloak",
        mats["Mat_PrimaryDark"],
        [(0.28, 0.29), (0.22, 0.52), (0.18, 0.80), (0.13, 1.02)],
        loc=(0.0, +0.02, 0.0),
        segs=16,
        sx=0.92,
        sy=0.80,
        cap_bottom=True,
        outline_weight=0.70,
    )
    soul_wisps = [
        make_crystal_shard("Reaper_SoulWisp_L", mats["Mat_Glow"], (+0.34, +0.02, 0.34), rx=0.028, ry=0.028, rz_up=0.068, rz_dn=0.052, rot=(0.2, 0.1, 0.4), sides=4, outline_weight=0.55),
        make_crystal_shard("Reaper_SoulWisp_R", mats["Mat_Glow"], (-0.34, +0.04, 0.30), rx=0.026, ry=0.026, rz_up=0.062, rz_dn=0.048, rot=(-0.2, 0.2, 0.2), sides=4, outline_weight=0.55),
    ]
    # Draped weathered shoulder mantle capelet + bone skull-clasp brooch on chest!
    mantle_cape = make_lathe(
        "Reaper_ShoulderMantle",
        mats["Mat_Secondary"],
        [(0.34, 0.86), (0.36, 0.96), (0.30, 1.08), (0.18, 1.15)],
        loc=(0.0, 0.0, 0.0),
        segs=20,
        sx=1.10,
        sy=0.92,
        cap_bottom=False,
        deform_fn=lambda x, y, z, ang: Vector((x, y, z - 0.045 * max(0.0, (0.98 - z) / 0.12) * math.cos(ang * 6.0))),
    )
    clasp_skull = make_uv_sphere("Reaper_SkullClasp", mats["Mat_Bone"], loc=(0.0, -0.255, 0.99), r=0.044, scale=(0.95, 0.65, 1.05), segs=12, rings=8, outline_weight=0.65)
    clasp_eye_l = make_uv_sphere("Reaper_ClaspEyeL", mats["Mat_Dark"], loc=(+0.016, -0.282, 0.995), r=0.011, segs=8, rings=6, outline_weight=0.0)
    clasp_eye_r = make_uv_sphere("Reaper_ClaspEyeR", mats["Mat_Dark"], loc=(-0.016, -0.282, 0.995), r=0.011, segs=8, rings=6, outline_weight=0.0)

    # 2. Deep Peaked Spectral Cowl (`Head`, `z = 1.08..1.58`) + Void Face + Glowing Cyan Eyes!
    hood_pts = [
        (0.0, -0.20, 1.24),
        (0.0, -0.06, 1.32),
        (0.0, +0.10, 1.42),
        (0.0, +0.25, 1.53),
        (0.0, +0.38, 1.58),
    ]
    hood_shell = make_tube(
        "Reaper_HoodShell",
        mats["Mat_Primary"],
        hood_pts,
        [0.215, 0.235, 0.180, 0.098, 0.020],
        segs=18,
        scale_xy=(0.96, 1.12),
        smooth_subdivs=2,
        deform_fn=lambda p, t, ang: Vector((
            p.x * (1.06 if p.z < 1.24 else 0.94),
            p.y - (0.048 if (t < 0.25 and p.z > 1.34) else 0.0),
            p.z,
        )),
    )
    # Thick rolled hood brim rim framing the front void opening!
    brim_pts = []
    for k in range(18):
        ang = (k / 18.0) * math.tau
        bx = math.cos(ang) * 0.175
        bz = 1.255 + math.sin(ang) * 0.205
        # Pointed gothic peak at top of hood opening!
        if math.sin(ang) > 0.6:
            bz += 0.038 * ((math.sin(ang) - 0.6) / 0.4) ** 1.4
        by = -0.215 + 0.045 * (math.cos(ang) ** 2)
        brim_pts.append((bx, by, bz))
    hood_brim = make_tube(
        "Reaper_HoodBrim",
        mats["Mat_Secondary"],
        brim_pts,
        0.034,
        segs=8,
        closed=True,
        outline_weight=0.90,
    )
    # Pitch-black void face cavity nested deep inside the hood brim (`outline_weight=0.0`)
    void_face = make_ellipsoid(
        "Reaper_VoidFace",
        mats["Mat_Dark"],
        loc=(0.0, -0.175, 1.255),
        radii=(0.155, 0.095, 0.185),
        cuts=3,
        outline_weight=0.0,
    )
    # Twin fierce slanted glowing icy-cyan spectral eyes peering out of the pitch-black cowl!
    eye_objs = make_glow_eye_pair(
        "Reaper_Eye",
        mats["Mat_Glow"],
        mat_core=mats["Mat_Glow2"],
        left_loc=(+0.064, -0.256, 1.268),
        right_loc=(-0.064, -0.256, 1.268),
        rx=0.048,
        rz=0.022,
        slant_deg=22.0,
        outline_weight=0.0,
    )

    # 3. Wide Draped Bell-Sleeves & Bony Skeletal Hands (`Arm_L`, `Arm_R`)
    # Left arm (+X) holds the colossal crescent scythe; right arm (-X) reaches forward in grim claw!
    sleeve_l = make_tube(
        "Reaper_Sleeve_L",
        mats["Mat_Primary"],
        [(+0.22, -0.02, 1.00), (+0.38, -0.10, 0.88), (+0.48, -0.20, 0.78)],
        [0.105, 0.132, 0.155],
        segs=12,
        scale_xy=(0.82, 1.28),
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.22, -0.02, 1.00), 0.03, 0.12),
    )
    sleeve_l_drape = make_extruded_poly(
        "Reaper_SleeveDrape_L",
        mats["Mat_PrimaryDark"],
        [(0.0, 0.06), (0.14, -0.06), (0.09, -0.34), (0.02, -0.26), (-0.05, -0.36), (-0.09, -0.08)],
        depth=0.062,
        plane="XZ",
        loc=(+0.42, -0.14, 0.80),
        rot=(0.0, 0.0, -0.28),
        bevel=0.010,
        outline_weight=0.85,
    )
    hand_l_palm = make_box("Reaper_HandPalm_L", mats["Mat_Bone"], loc=(+0.50, -0.22, 0.78), size=(0.072, 0.082, 0.095), rot=(0.0, 0.18, 0.12), bevel=0.012, outline_weight=0.78)
    hand_l_fingers = [
        make_tube(
            f"Reaper_Finger_L{i}",
            mats["Mat_Bone"],
            [(+0.48, -0.25, 0.75 + i * 0.022), (+0.53, -0.27, 0.75 + i * 0.022), (+0.55, -0.22, 0.75 + i * 0.022)],
            [0.014, 0.012, 0.010],
            segs=6,
            outline_weight=0.55,
        )
        for i in range(4)
    ]

    # Right arm (-X): draped sleeve + reaching beckoning skeletal claw hand!
    sleeve_r = make_tube(
        "Reaper_Sleeve_R",
        mats["Mat_Primary"],
        [(-0.22, -0.02, 1.00), (-0.36, -0.14, 0.90), (-0.42, -0.28, 0.84)],
        [0.105, 0.128, 0.148],
        segs=12,
        scale_xy=(0.82, 1.25),
        smooth_subdivs=1,
        outline_weight=root_fade_weight((-0.22, -0.02, 1.00), 0.03, 0.12),
    )
    sleeve_r_drape = make_extruded_poly(
        "Reaper_SleeveDrape_R",
        mats["Mat_PrimaryDark"],
        [(0.0, 0.06), (-0.14, -0.06), (-0.09, -0.34), (-0.02, -0.26), (+0.05, -0.36), (+0.09, -0.08)],
        depth=0.062,
        plane="XZ",
        loc=(-0.38, -0.20, 0.84),
        rot=(0.0, 0.0, +0.28),
        bevel=0.010,
        outline_weight=0.85,
    )
    hand_r_palm = make_box("Reaper_HandPalm_R", mats["Mat_Bone"], loc=(-0.44, -0.32, 0.84), size=(0.068, 0.080, 0.062), rot=(0.24, -0.18, -0.18), bevel=0.010, outline_weight=0.78)
    hand_r_fingers = [
        make_horn_or_fang(
            f"Reaper_Finger_R{i}",
            mats["Mat_Bone"],
            (-0.47 + i * 0.024, -0.35, 0.85),
            (-0.02 + i * 0.012, -0.11, -0.05),
            base_r=0.013,
            tip_r=0.004,
            curve_mid=(0.0, -0.03, +0.025),
            segs=6,
            steps=4,
            outline_weight=0.60,
        )
        for i in range(4)
    ]

    # 4. COLOSSAL Arcing Crescent Silver Scythe (`Scythe`, child of `Arm_L`!)
    # Haft passes straight through left skeletal hand at (+0.51, -0.22, 0.78), kept cleanly above hover floor!
    haft_bot = (+0.56, -0.14, 0.40)
    haft_top = (+0.43, -0.28, 1.44)
    scythe_haft = make_tube(
        "Reaper_ScytheHaft",
        mats["Mat_Detail"],
        [haft_bot, (+0.51, -0.22, 0.78), haft_top],
        [0.024, 0.026, 0.030],
        segs=10,
        smooth_subdivs=1,
    )
    scythe_pommel = make_horn_or_fang(
        "Reaper_ScythePommel",
        mats["Mat_Bone"],
        haft_bot,
        (+0.02, +0.02, -0.07),
        base_r=0.028,
        tip_r=0.004,
        curve_mid=(0.0, 0.0, -0.02),
        segs=7,
        steps=4,
        outline_weight=0.80,
    )
    scythe_collar = make_uv_sphere(
        "Reaper_ScytheCollar",
        mats["Mat_Bone"],
        loc=haft_top,
        r=0.054,
        scale=(1.05, 0.90, 1.15),
        segs=12,
        rings=8,
        outline_weight=0.88,
    )
    # Massive sweeping overhead crescent silver scythe blade arching from (+0.44, 1.44) across to (-0.60, 1.16)
    # with subtle forward curve in Y so PROFILE +90° also looks menacing and broad!
    blade_pts = [
        (+0.11, +0.04),
        (+0.02, +0.13),
        (-0.24, +0.20),
        (-0.56, +0.16),
        (-0.84, +0.02),
        (-1.05, -0.26),   # Razor needle tip!
        (-0.80, -0.10),
        (-0.50, +0.01),
        (-0.20, +0.01),
        (+0.02, -0.07),
        (+0.10, -0.16),   # Back counter-spike!
        (+0.15, -0.04),
    ]
    scythe_blade = make_extruded_poly(
        "Reaper_ScytheBlade",
        mats["Mat_Armor"],
        blade_pts,
        depth=0.034,
        plane="XZ",
        loc=haft_top,
        rot=(0.0, 0.0, +0.18),
        bevel=0.007,
        deform_fn=lambda x, y, z: Vector((x, y * (0.45 if x < -0.72 else 1.0) - 0.14 * max(0.0, -x / 1.05) ** 1.4, z)),
        outline_weight=0.95,
    )
    # Glowing icy-cyan soul-edge strip tracing the inner cutting arc of the crescent blade!
    soul_arc_pts = [
        (+0.38, -0.28, 1.40),
        (+0.16, -0.31, 1.46),
        (-0.10, -0.35, 1.45),
        (-0.36, -0.40, 1.36),
        (-0.58, -0.44, 1.20),
    ]
    scythe_soul_edge = make_tube(
        "Reaper_ScytheSoulEdge",
        mats["Mat_Glow"],
        soul_arc_pts,
        [0.015, 0.016, 0.015, 0.013, 0.006],
        segs=7,
        smooth_subdivs=1,
        outline_weight=0.0,
    )

    # 5. Armature (`boss_floating`, hover=True!)
    arm_obj = build_enemy_armature(
        "boss_floating",
        name="TheReaper_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.24), (0.0, 0.0, 0.40)),
            "Body": ((0.0, 0.0, 0.56), (0.0, 0.0, 1.06)),
            "Head": ((0.0, -0.02, 1.08), (0.0, -0.06, 1.48)),
            "Arm_L": ((+0.24, -0.04, 1.00), (+0.50, -0.22, 0.78)),
            "Scythe": ((+0.51, -0.22, 0.78), (+0.43, -0.28, 1.44)),
            "Arm_R": ((-0.24, -0.04, 1.00), (-0.44, -0.32, 0.84)),
            "Cloak_0": ((0.0, +0.04, 0.62), (0.0, +0.08, 0.38)),
            "Cloak_1": ((0.0, +0.08, 0.38), (0.0, +0.12, 0.22)),
        },
        hover=True,
    )

    bind_chain(outer_cloak, arm_obj, ["Body", "Cloak_0", "Cloak_1"], softness=0.26)
    bind_chain(inner_cloak, arm_obj, ["Body", "Cloak_0", "Cloak_1"], softness=0.26)
    bind_rigid([*soul_wisps], arm_obj, "Cloak_1")
    bind_rigid([mantle_cape, clasp_skull, clasp_eye_l, clasp_eye_r], arm_obj, "Body")
    bind_rigid([hood_shell, hood_brim, void_face, *eye_objs], arm_obj, "Head")
    bind_rigid([sleeve_l, sleeve_l_drape, hand_l_palm, *hand_l_fingers], arm_obj, "Arm_L")
    bind_rigid([sleeve_r, sleeve_r_drape, hand_r_palm, *hand_r_fingers], arm_obj, "Arm_R")
    bind_rigid([scythe_haft, scythe_pommel, scythe_collar, scythe_blade, scythe_soul_edge], arm_obj, "Scythe")

    def _reaper_custom_pose(arm, clip, t):
        # Override Arm_L & Scythe during windup/attack so the colossal crescent scythe
        # performs a wide dramatic diagonal reaper cleave cleanly clear of the hood & eyes!
        if clip == "windup":
            wu = min(1.0, t / 0.55)
            wu = wu * wu * (3.0 - 2.0 * wu)
            _set_world_rot(arm, "Arm_L", rx_deg=-34.0 * wu, ry_deg=-18.0 * wu, rz_deg=+14.0 * wu)
            _set_world_rot(arm, "Scythe", rx_deg=-16.0 * wu, ry_deg=+26.0 * wu, rz_deg=+12.0 * wu)
        elif clip == "attack":
            u_coil = (t - 0.16) / 0.16
            coil = 0.0 if abs(u_coil) >= 1.0 else 0.5 * (1.0 + math.cos(u_coil * math.pi))
            if t < 0.24:
                strike = 0.0
            elif t < 0.42:
                s = (t - 0.24) / 0.18
                strike = 1.0 - (1.0 - s) ** 3
            elif t < 0.64:
                strike = 1.0
            else:
                u = (t - 0.64) / 0.36
                strike = 1.0 - (u * u * (3.0 - 2.0 * u))
            # Keep Body & Head facing menacingly forward with cyan eyes unobstructed
            _set_world_rot(arm, "Body", rx_deg=-14.0 * coil + 18.0 * strike, rz_deg=+14.0 * coil - 16.0 * strike)
            _set_world_rot(arm, "Head", rx_deg=+10.0 * coil - 10.0 * strike, rz_deg=+12.0 * strike)
            # Left arm holds haft firmly forward-right, clear of face & chest midline
            _set_world_rot(arm, "Arm_L", rx_deg=-36.0 * coil - 26.0 * strike, ry_deg=-18.0 * coil - 10.0 * strike, rz_deg=+16.0 * coil + 6.0 * strike)
            # Scythe swings in a wide dramatic diagonal arc with full flat silver crescent silhouette!
            _set_world_rot(arm, "Scythe", rx_deg=-18.0 * coil + 16.0 * strike, ry_deg=+24.0 * coil - 58.0 * strike, rz_deg=+10.0 * coil + 24.0 * strike)
            _set_world_rot(arm, "Arm_R", rx_deg=-28.0 * coil - 18.0 * strike, ry_deg=+20.0 * coil - 14.0 * strike, rz_deg=-16.0 * coil + 22.0 * strike)

    bake_enemy_animations(arm_obj, body_plan="boss_floating", hover=True, anim_cfg={"amp": 0.90}, custom_pose_fn=_reaper_custom_pose)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 5. ICONIC BOSS: WORLD EATER (`world-eater.glb`, `boss_floating`, hover=False)
# ============================================================================

def _make_cosmic_ring(prefix, mat_band, mat_core, mat_shard, mat_shard2, center, rx, ry, tilt_x_deg, tilt_y_deg, shard_count=3):
    """Build a tilted elliptical glowing cosmic accretion ring + orbiting crystal stardust shards."""
    cx, cy, cz = center
    rot_m = Euler((math.radians(tilt_x_deg), math.radians(tilt_y_deg), 0.0), "XYZ").to_matrix()
    segs_ring = 28
    pts = []
    for k in range(segs_ring):
        ang = (k / float(segs_ring)) * math.tau
        local_p = Vector((math.cos(ang) * rx, math.sin(ang) * ry, 0.0))
        wp = Vector((cx, cy, cz)) + (rot_m @ local_p)
        pts.append(wp)

    objs = [
        make_tube(
            f"{prefix}_Band",
            mat_band,
            pts,
            0.030,
            segs=7,
            closed=True,
            scale_xy=(1.55, 0.45),
            outline_weight=0.72,
        ),
        make_tube(
            f"{prefix}_Core",
            mat_core,
            pts,
            0.015,
            segs=5,
            closed=True,
            scale_xy=(1.25, 0.52),
            outline_weight=0.0,
        ),
    ]
    for s_idx in range(shard_count):
        ang = (s_idx / float(shard_count)) * math.tau + 0.55
        r_mult = 1.07 if s_idx % 2 == 0 else 0.93
        local_p = Vector((math.cos(ang) * rx * r_mult, math.sin(ang) * ry * r_mult, 0.05 * (1 if s_idx % 2 == 0 else -1)))
        wp = Vector((cx, cy, cz)) + (rot_m @ local_p)
        objs.append(
            make_crystal_shard(
                f"{prefix}_Shard_{s_idx}",
                mat_shard if s_idx % 2 == 0 else mat_shard2,
                loc=wp,
                rx=0.044,
                ry=0.036,
                rz_up=0.082,
                rz_dn=0.068,
                rot=(0.4 * s_idx, 0.5, ang),
                sides=4,
                outline_weight=0.62,
            )
        )
    return objs


def build_world_eater(out_path):
    """
    Tier-4 Iconic Boss: Hunched grounded cosmic void-beast matching `world-eater.webp`.
    Starry obsidian-indigo hide speckled with constellations, crystalline violet dorsal spines,
    glowing cosmic chest singularity core, roaring horned lupine-draconic head with blazing
    magenta starlight maw & slit eyes, grounded clawed digitigrade legs, reaching void forelimbs,
    AND twin tilted counter-rotating `Ring_Inner` / `Ring_Outer` cosmic accretion rings!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#1E1B4B",       # Deep starry cosmic obsidian-indigo hide
        "Mat_PrimaryDark": "#0B0A1F",   # Abyssal void shadows
        "Mat_Secondary": "#4C1D95",     # Nebula violet muscle highlight
        "Mat_Detail": "#6D28D9",        # Crystalline violet dorsal spines & cosmic horns
        "Mat_Accent": "#9333EA",        # Vibrant cosmic purple accretion rings & claws
        "Mat_Glow": "#F0ABFC",          # Luminous lilac inner cosmic ring core & starlight
        "Mat_Glow2": "#EC4899",         # Blazing magenta cosmic core, roaring maw & eyes!
        "Mat_Bone": "#FFFFFF",          # Pure-white cosmic fangs & bright star specks
        "Mat_Detail2": "#FDE047",       # Golden stardust constellation accents
        "Mat_EyeIris": "#EC4899",
        "Mat_EyePupil": "#090412",
        "Mat_Ink": "#231A16",
    })

    # 1. Hunched muscular cosmic void-beast torso (`Body`) with sleek kaiju V-taper + singularity core!
    torso = make_tube(
        "WorldEater_Torso",
        mats["Mat_Primary"],
        [(0.0, +0.16, 0.50), (0.0, +0.06, 0.72), (0.0, -0.06, 0.94), (0.0, -0.14, 1.06)],
        [0.205, 0.275, 0.340, 0.260],
        segs=14,
        scale_xy=(1.10, 0.94),
        smooth_subdivs=1,
    )
    hunch_cap = make_ellipsoid(
        "WorldEater_Hunch",
        mats["Mat_Secondary"],
        loc=(0.0, +0.06, 1.05),
        radii=(0.30, 0.26, 0.20),
        rot=(0.24, 0.0, 0.0),
        cuts=3,
    )
    # Glowing cosmic singularity core on center chest (`outline_weight=0.0` so it blazes crisply!)
    chest_core_outer = make_surface_disc("WorldEater_CoreOuter", mats["Mat_Accent"], (0.0, -0.355, 0.84), (0.0, -1.0, 0.0), rx=0.115, ry=0.125, thickness=0.024)
    chest_core_mid = make_surface_disc("WorldEater_CoreMid", mats["Mat_Glow2"], (0.0, -0.372, 0.84), (0.0, -1.0, 0.0), rx=0.082, ry=0.090, thickness=0.020)
    chest_core_in = make_surface_disc("WorldEater_CoreIn", mats["Mat_Glow"], (0.0, -0.386, 0.84), (0.0, -1.0, 0.0), rx=0.044, ry=0.048, thickness=0.014)

    # Crystalline obsidian-violet dorsal back spines erupting down hunched spine!
    dorsal_spines = [
        make_crystal_shard("WorldEater_Spine_0", mats["Mat_Detail"], (0.0, +0.06, 1.24), rx=0.065, ry=0.082, rz_up=0.20, rz_dn=0.08, rot=(-0.28, 0.0, 0.0), sides=5, outline_weight=0.88),
        make_crystal_shard("WorldEater_Spine_1", mats["Mat_Detail"], (0.0, +0.20, 1.12), rx=0.060, ry=0.078, rz_up=0.19, rz_dn=0.08, rot=(-0.58, 0.0, 0.0), sides=5, outline_weight=0.88),
        make_crystal_shard("WorldEater_Spine_2", mats["Mat_Accent"], (0.0, +0.30, 0.94), rx=0.052, ry=0.068, rz_up=0.16, rz_dn=0.07, rot=(-0.82, 0.0, 0.0), sides=5, outline_weight=0.85),
        make_crystal_shard("WorldEater_Spine_L", mats["Mat_Detail"], (+0.22, +0.08, 1.14), rx=0.050, ry=0.062, rz_up=0.15, rz_dn=0.06, rot=(-0.32, +0.42, 0.0), sides=5, outline_weight=0.82),
        make_crystal_shard("WorldEater_Spine_R", mats["Mat_Detail"], (-0.22, +0.08, 1.14), rx=0.050, ry=0.062, rz_up=0.15, rz_dn=0.06, rot=(-0.32, -0.42, 0.0), sides=5, outline_weight=0.82),
    ]

    # Starlight constellation dots speckled cleanly flush across the obsidian hide (`outline_weight=0.0`)
    star_specs = [
        ((+0.18, -0.295, 0.96), (+0.5, -0.85, 0.1), mats["Mat_Bone"], 0.022),
        ((-0.18, -0.295, 0.92), (-0.5, -0.85, 0.1), mats["Mat_Glow"], 0.020),
        ((+0.24, -0.180, 0.76), (+0.78, -0.60, 0.0), mats["Mat_Detail2"], 0.018),
        ((-0.24, -0.180, 0.74), (-0.78, -0.60, 0.0), mats["Mat_Glow2"], 0.018),
        ((+0.12, -0.285, 0.64), (+0.35, -0.92, 0.0), mats["Mat_Glow"], 0.017),
        ((-0.14, -0.280, 0.60), (-0.40, -0.90, 0.0), mats["Mat_Bone"], 0.019),
        ((+0.16, +0.305, 0.96), (+0.45, +0.88, 0.1), mats["Mat_Bone"], 0.022),
        ((-0.16, +0.305, 0.90), (-0.45, +0.88, 0.1), mats["Mat_Glow"], 0.020),
        ((+0.18, +0.325, 0.70), (+0.45, +0.88, 0.0), mats["Mat_Detail2"], 0.019),
        ((-0.16, +0.320, 0.66), (-0.45, +0.88, 0.0), mats["Mat_Glow2"], 0.018),
    ]
    star_dots = [
        make_surface_disc(f"WorldEater_Star_{i}", m, loc, nrm, rx=r, ry=r, thickness=0.010)
        for i, (loc, nrm, m, r) in enumerate(star_specs)
    ]

    # 2. Grounded Crouched Digitigrade Void Legs (`Root` -> `Body`) + Jagged Cosmic Tail (`Cloak_0/1`)
    leg_l_tube = make_tube(
        "WorldEater_Leg_L",
        mats["Mat_PrimaryDark"],
        [(+0.20, +0.12, 0.56), (+0.28, -0.02, 0.38), (+0.26, +0.16, 0.20), (+0.26, +0.02, 0.06)],
        [0.128, 0.105, 0.088, 0.080],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.20, +0.12, 0.56), 0.03, 0.14),
    )
    leg_l_foot = make_dragon_claw_foot("WorldEater_Foot_L", mats["Mat_PrimaryDark"], mats["Mat_Accent"], (+0.26, +0.02, 0.05), foot_dir=(+0.14, -0.98, 0.0), scale=1.04)
    leg_l_objs = [leg_l_tube, *leg_l_foot]
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    tail_mesh = make_tube(
        "WorldEater_Tail",
        mats["Mat_Primary"],
        [(0.0, +0.26, 0.48), (0.0, +0.52, 0.42), (+0.10, +0.72, 0.54)],
        [0.092, 0.060, 0.024],
        segs=9,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.26, 0.48), 0.03, 0.14),
    )

    # 3. Reaching Muscular Clawed Forelimbs (`Arm_L`, `Arm_R`)
    arm_l_tube = make_tube(
        "WorldEater_Arm_L",
        mats["Mat_Primary"],
        [(+0.30, -0.06, 0.94), (+0.44, -0.18, 0.72), (+0.38, -0.36, 0.50)],
        [0.112, 0.095, 0.082],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.30, -0.06, 0.94), 0.03, 0.14),
    )
    arm_l_hand = make_ellipsoid("WorldEater_Hand_L", mats["Mat_Secondary"], loc=(+0.38, -0.40, 0.48), radii=(0.085, 0.095, 0.072), cuts=2)
    arm_l_claws = [
        make_horn_or_fang(
            f"WorldEater_ArmClaw_L{i}",
            mats["Mat_Glow"] if i == 1 else mats["Mat_Accent"],
            (+0.34 + i * 0.042, -0.46, 0.47),
            (+0.015 * (i - 1), -0.115, -0.065),
            base_r=0.022,
            tip_r=0.003,
            curve_mid=(0.0, -0.02, +0.02),
            segs=7,
            steps=4,
            outline_weight=0.78,
        )
        for i in range(3)
    ]
    arm_l_objs = [arm_l_tube, arm_l_hand, *arm_l_claws]
    arm_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in arm_l_objs]

    # 4. Horned Roaring Lupine-Draconic Cosmic Head (`Head`) — fierce forward thrust & blazing starlight maw!
    head_cranium = make_ellipsoid(
        "WorldEater_Head",
        mats["Mat_Primary"],
        loc=(0.0, -0.29, 1.15),
        radii=(0.210, 0.215, 0.168),
        cuts=2,
    )
    head_snout = make_ellipsoid(
        "WorldEater_Snout",
        mats["Mat_Secondary"],
        loc=(0.0, -0.49, 1.16),
        radii=(0.148, 0.168, 0.095),
        rot=(0.12, 0.0, 0.0),
        cuts=2,
    )
    head_jaw = make_ellipsoid(
        "WorldEater_LowerJaw",
        mats["Mat_PrimaryDark"],
        loc=(0.0, -0.47, 0.99),
        radii=(0.132, 0.162, 0.052),
        rot=(-0.38, 0.0, 0.0),
        cuts=2,
    )
    # Blazing magenta-pink cosmic starlight maw interior (`Mat_Glow2`, `outline_weight=0.0`!)
    maw_glow = make_ellipsoid(
        "WorldEater_MawGlow",
        mats["Mat_Glow2"],
        loc=(0.0, -0.47, 1.075),
        radii=(0.120, 0.148, 0.082),
        cuts=2,
        outline_weight=0.0,
    )
    maw_core = make_uv_sphere(
        "WorldEater_MawStar",
        mats["Mat_Glow"],
        loc=(0.0, -0.53, 1.075),
        r=0.058,
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    # 6 gleaming pure-white fangs framing the roaring starlight maw!
    fangs = []
    for idx, (fx, fy, fz, dz) in enumerate([
        (+0.090, -0.585, 1.115, -0.078),
        (-0.090, -0.585, 1.115, -0.078),
        (+0.036, -0.615, 1.118, -0.058),
        (-0.036, -0.615, 1.118, -0.058),
        (+0.074, -0.568, 1.008, +0.068),
        (-0.074, -0.568, 1.008, +0.068),
    ]):
        fangs.append(
            make_horn_or_fang(
                f"WorldEater_Fang_{idx}",
                mats["Mat_Bone"],
                (fx, fy, fz),
                (0.0, -0.012, dz),
                base_r=0.020,
                tip_r=0.002,
                curve_mid=(0.0, -0.005, 0.0),
                segs=5,
                steps=2,
                outline_weight=0.32,
            )
        )
    # Swept jagged cosmic void horns & flaring wolf-like cheek spikes!
    horn_l = make_horn_or_fang(
        "WorldEater_Horn_L",
        mats["Mat_Detail"],
        (+0.135, -0.25, 1.26),
        (+0.165, +0.26, +0.28),
        base_r=0.050,
        tip_r=0.006,
        curve_mid=(+0.05, +0.02, +0.10),
        segs=7,
        steps=5,
        outline_weight=root_fade_weight((+0.135, -0.25, 1.26), 0.02, 0.09),
    )
    horn_r = mirror_x(horn_l, "WorldEater_Horn_R")
    cheek_fin_l = make_horn_or_fang(
        "WorldEater_CheekFin_L",
        mats["Mat_Secondary"],
        (+0.175, -0.27, 1.10),
        (+0.145, +0.12, +0.04),
        base_r=0.038,
        tip_r=0.005,
        curve_mid=(+0.03, +0.01, -0.01),
        segs=6,
        steps=4,
        outline_weight=0.85,
    )
    cheek_fin_r = mirror_x(cheek_fin_l, "WorldEater_CheekFin_R")
    # Blazing oversized magenta cosmic slit eyes!
    eye_objs = make_glow_eye_pair(
        "WorldEater_Eye",
        mats["Mat_Glow2"],
        mat_core=mats["Mat_Glow"],
        mat_pupil=mats["Mat_EyePupil"],
        left_loc=(+0.114, -0.478, 1.215),
        right_loc=(-0.114, -0.478, 1.215),
        rx=0.064,
        rz=0.038,
        slant_deg=24.0,
        slit_pupil=True,
        outline_weight=0.0,
    )

    # 5. TWIN Counter-Rotating Tilted Cosmic Accretion Rings (`Ring_Inner`, `Ring_Outer`)!
    ring_center = (0.0, 0.0, 0.78)
    ring_inner_objs = _make_cosmic_ring(
        "WorldEater_RingInner",
        mats["Mat_Accent"],
        mats["Mat_Glow"],
        mats["Mat_Glow"],
        mats["Mat_Glow2"],
        center=ring_center,
        rx=0.62,
        ry=0.60,
        tilt_x_deg=+30.0,
        tilt_y_deg=+22.0,
        shard_count=3,
    )
    ring_outer_objs = _make_cosmic_ring(
        "WorldEater_RingOuter",
        mats["Mat_Accent"],
        mats["Mat_Glow"],
        mats["Mat_Glow2"],
        mats["Mat_Detail2"],
        center=ring_center,
        rx=0.77,
        ry=0.74,
        tilt_x_deg=-32.0,
        tilt_y_deg=-24.0,
        shard_count=4,
    )

    # 6. Armature (`boss_floating`, hover=False GROUNDED!)
    arm_obj = build_enemy_armature(
        "boss_floating",
        name="WorldEater_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            "Body": ((0.0, 0.04, 0.56), (0.0, -0.06, 1.06)),
            "Head": ((0.0, -0.22, 1.06), (0.0, -0.52, 1.16)),
            "Arm_L": ((+0.30, -0.06, 0.94), (+0.38, -0.38, 0.48)),
            "Arm_R": ((-0.30, -0.06, 0.94), (-0.38, -0.38, 0.48)),
            "Cloak_0": ((0.0, +0.26, 0.48), (0.0, +0.52, 0.42)),
            "Cloak_1": ((0.0, +0.52, 0.42), (+0.10, +0.72, 0.54)),
            "Ring_Inner": (ring_center, (0.0, 0.0, 0.98)),
            "Ring_Outer": (ring_center, (0.0, 0.0, 1.08)),
        },
        hover=False,
    )

    # Smoothly anchor crouched legs from Root (planted feet!) up into Body!
    for o in leg_l_objs + leg_r_objs:
        bind_chain(o, arm_obj, ["Root", "Body"], softness=0.22)
    bind_rigid(
        [torso, hunch_cap, chest_core_outer, chest_core_mid, chest_core_in, *dorsal_spines, *star_dots],
        arm_obj,
        "Body",
    )
    bind_chain(tail_mesh, arm_obj, ["Body", "Cloak_0", "Cloak_1"], softness=0.20)
    bind_rigid(
        [head_cranium, head_snout, head_jaw, maw_glow, maw_core, *fangs, horn_l, horn_r, cheek_fin_l, cheek_fin_r, *eye_objs],
        arm_obj,
        "Head",
    )
    bind_rigid(arm_l_objs, arm_obj, "Arm_L")
    bind_rigid(arm_r_objs, arm_obj, "Arm_R")
    bind_rigid(ring_inner_objs, arm_obj, "Ring_Inner")
    bind_rigid(ring_outer_objs, arm_obj, "Ring_Outer")

    bake_enemy_animations(arm_obj, body_plan="boss_floating", hover=False, anim_cfg={"amp": 0.86})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 6. ICONIC BOSS: STONE SENTINEL (`stone-sentinel.glb`, `boss_golem`)
# ============================================================================

def build_stone_sentinel(out_path):
    """
    Chapter Boss: Towering beveled basalt rune-golem matching `stone-sentinel.webp`.
    Chiseled monolith visor-helm with recessed pitch-black T-visor & blazing cyan rune eyes,
    colossal carved boulder shoulder pauldrons with cyan rune veins, hexagonal torso with
    glowing cyan chest power core & rune circuits, heavy smashing stone gauntlets & fists,
    planted armored legs, and twin floating arcane cyan crystal shards behind shoulders!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#6B7280",       # Chiseled granite/basalt main armor
        "Mat_PrimaryDark": "#374151",   # Deep recessed joints & shadow stone
        "Mat_Armor": "#475569",         # Heavy dark-slate chest & gauntlet armor
        "Mat_Detail": "#9CA3AF",        # Light weathered stone highlights/knuckles
        "Mat_Dark": "#0F172A",          # Pitch-black recessed T-visor cavity
        "Mat_Glow": "#22D3EE",          # Blazing cyan runes, visor eyes & crystal shards
        "Mat_Glow2": "#CFFAFE",         # Ice-bright inner power core & eye highlights
        "Mat_EyeIris": "#22D3EE",
        "Mat_Ink": "#231A16",
    })

    # 1. Heavy Planted Basalt Pillar Legs (`Leg_L`, `Leg_R`) & Waist Pelvis Slab (`Pelvis`)
    pelvis = make_box(
        "Sentinel_Pelvis",
        mats["Mat_Primary"],
        loc=(0.0, 0.0, 0.50),
        size=(0.46, 0.34, 0.18),
        bevel=0.026,
    )
    belt_buckle = make_box(
        "Sentinel_BeltBuckle",
        mats["Mat_Detail"],
        loc=(0.0, -0.175, 0.50),
        size=(0.14, 0.05, 0.13),
        bevel=0.012,
        outline_weight=0.65,
    )
    belt_rune = make_surface_disc("Sentinel_BeltRune", mats["Mat_Glow"], (0.0, -0.204, 0.50), (0.0, -1.0, 0.0), rx=0.032, ry=0.036, thickness=0.010)

    def _build_leg(side_tag, sx):
        # Heroic wide brawler stance (angled outward at +-11 deg matching stone-sentinel.webp!)
        return [
            make_box(f"Sentinel_Thigh_{side_tag}", mats["Mat_PrimaryDark"], loc=(sx * 0.21, 0.0, 0.38), size=(0.20, 0.23, 0.24), rot=(0.0, sx * 0.16, 0.0), bevel=0.028),
            make_box(f"Sentinel_Shin_{side_tag}", mats["Mat_Primary"], loc=(sx * 0.26, -0.02, 0.19), size=(0.24, 0.26, 0.25), rot=(0.0, sx * 0.10, -sx * 0.12), bevel=0.032),
            make_box(f"Sentinel_Knee_{side_tag}", mats["Mat_Detail"], loc=(sx * 0.25, -0.15, 0.29), size=(0.15, 0.08, 0.12), rot=(0.0, 0.0, -sx * 0.12), bevel=0.018, outline_weight=0.68),
            make_box(f"Sentinel_Boot_{side_tag}", mats["Mat_Armor"], loc=(sx * 0.28, -0.06, 0.054), size=(0.26, 0.34, 0.104), rot=(0.0, 0.0, -sx * 0.16), bevel=0.024),
        ]

    leg_l_objs = _build_leg("L", +1.0)
    leg_r_objs = _build_leg("R", -1.0)

    # 2. Massive Beveled Hexagonal Basalt Torso (`Spine`) & Glowing Cyan Arcane Core (`Core`)
    torso_main = make_box(
        "Sentinel_Torso",
        mats["Mat_Armor"],
        loc=(0.0, 0.0, 0.85),
        size=(0.68, 0.46, 0.54),
        bevel=0.052,
        bevel_segs=2,
        deform_fn=lambda p: Vector((
            p.x * (1.16 if p.z > 0.0 else 0.74),
            p.y * (1.08 if p.z > 0.0 else 0.84),
            p.z,
        )),
    )
    chest_plate = make_box(
        "Sentinel_ChestPlate",
        mats["Mat_Primary"],
        loc=(0.0, -0.21, 0.88),
        size=(0.50, 0.12, 0.42),
        bevel=0.034,
        outline_weight=0.72,
    )
    back_plate = make_box(
        "Sentinel_BackPlate",
        mats["Mat_Primary"],
        loc=(0.0, +0.21, 0.88),
        size=(0.48, 0.12, 0.40),
        bevel=0.034,
        outline_weight=0.72,
    )
    # Glowing cyan arcane rune circuits etched across front chest AND back plate!
    chest_runes = [
        make_rune_strip("Sentinel_Rune_FL1", mats["Mat_Glow"], (+0.07, -0.275, 0.88), (+0.19, -0.272, 0.95), width=0.024, depth=0.016),
        make_rune_strip("Sentinel_Rune_FL2", mats["Mat_Glow"], (+0.19, -0.272, 0.95), (+0.22, -0.268, 0.76), width=0.022, depth=0.016),
        make_rune_strip("Sentinel_Rune_FR1", mats["Mat_Glow"], (-0.07, -0.275, 0.88), (-0.19, -0.272, 0.95), width=0.024, depth=0.016),
        make_rune_strip("Sentinel_Rune_FR2", mats["Mat_Glow"], (-0.19, -0.272, 0.95), (-0.22, -0.268, 0.76), width=0.022, depth=0.016),
        make_rune_strip("Sentinel_Rune_Top", mats["Mat_Glow"], (0.0, -0.275, 0.96), (0.0, -0.275, 1.06), width=0.024, depth=0.016),
        make_rune_strip("Sentinel_Rune_Bot", mats["Mat_Glow"], (0.0, -0.275, 0.78), (0.0, -0.275, 0.69), width=0.024, depth=0.016),
        # Back reactor rune circuit so BACK 180° looks awesome!
        make_rune_strip("Sentinel_BackRune_V", mats["Mat_Glow"], (0.0, +0.275, 0.74), (0.0, +0.275, 1.02), width=0.024, depth=0.016),
        make_rune_strip("Sentinel_BackRune_L", mats["Mat_Glow"], (0.0, +0.275, 0.89), (+0.17, +0.275, 0.96), width=0.022, depth=0.016),
        make_rune_strip("Sentinel_BackRune_R", mats["Mat_Glow"], (0.0, +0.275, 0.89), (-0.17, +0.275, 0.96), width=0.022, depth=0.016),
    ]
    # Hexagonal glowing arcane power core (`Core`)
    core_bezel = make_cylinder(
        "Sentinel_CoreBezel",
        mats["Mat_PrimaryDark"],
        loc=(0.0, -0.258, 0.88),
        r_bot=0.122,
        r_top=0.108,
        depth=0.062,
        rot=(math.radians(90.0), 0.0, 0.0),
        segs=6,
        bevel=0.008,
        outline_weight=0.72,
    )
    core_gem = make_cylinder(
        "Sentinel_CoreGem",
        mats["Mat_Glow"],
        loc=(0.0, -0.282, 0.88),
        r_bot=0.092,
        r_top=0.076,
        depth=0.036,
        rot=(math.radians(90.0), 0.0, 0.0),
        segs=6,
        bevel=0.004,
        outline_weight=0.40,
    )
    core_inner = make_surface_disc("Sentinel_CoreInner", mats["Mat_Glow2"], (0.0, -0.304, 0.88), (0.0, -1.0, 0.0), rx=0.046, ry=0.058, thickness=0.012)
    back_core = make_surface_disc("Sentinel_BackCore", mats["Mat_Glow2"], (0.0, +0.280, 0.88), (0.0, +1.0, 0.0), rx=0.052, ry=0.060, thickness=0.014)

    # 3. Chiseled Monolith T-Visor Helm (`Head`, `z = 1.12..1.54`)
    neck_collar = make_cylinder("Sentinel_Neck", mats["Mat_PrimaryDark"], loc=(0.0, -0.01, 1.12), r_bot=0.18, r_top=0.16, depth=0.12, segs=8, outline_weight=0.75)
    helm_main = make_box(
        "Sentinel_Helm",
        mats["Mat_Primary"],
        loc=(0.0, -0.02, 1.32),
        size=(0.35, 0.35, 0.38),
        bevel=0.052,
        bevel_segs=2,
        deform_fn=lambda p: Vector((p.x * (0.88 if p.z > 0.08 else 1.0), p.y * (0.90 if p.z > 0.08 else 1.0), p.z)),
    )
    helm_brow = make_box("Sentinel_HelmBrow", mats["Mat_Detail"], loc=(0.0, -0.175, 1.43), size=(0.29, 0.08, 0.065), rot=(-0.18, 0.0, 0.0), bevel=0.016, outline_weight=0.68)
    helm_crest = make_box(
        "Sentinel_HelmCrest",
        mats["Mat_Detail"],
        loc=(0.0, 0.0, 1.50),
        size=(0.13, 0.29, 0.085),
        bevel=0.018,
        outline_weight=0.75,
    )
    # Pitch-black recessed T-visor faceplate + blazing cyan visor T-glow & eyes!
    visor_h = make_box("Sentinel_VisorH", mats["Mat_Dark"], loc=(0.0, -0.194, 1.355), size=(0.248, 0.036, 0.088), bevel=0.004, outline_weight=0.0)
    visor_v = make_box("Sentinel_VisorV", mats["Mat_Dark"], loc=(0.0, -0.194, 1.265), size=(0.072, 0.036, 0.155), bevel=0.004, outline_weight=0.0)
    visor_t_glow = make_box("Sentinel_VisorGlowV", mats["Mat_Glow"], loc=(0.0, -0.214, 1.275), size=(0.028, 0.014, 0.118), bevel=0.0, outline_weight=0.0)
    helm_eyes = make_glow_eye_pair(
        "Sentinel_Eye",
        mats["Mat_Glow"],
        mat_core=mats["Mat_Glow2"],
        left_loc=(+0.068, -0.210, 1.358),
        right_loc=(-0.068, -0.210, 1.358),
        rx=0.044,
        rz=0.024,
        slant_deg=12.0,
        outline_weight=0.0,
    )

    # 4. GIGANTIC Chiseled Craggy Stone Boulder Pauldrons (`Shoulder_L`, `Shoulder_R`)!
    pauldron_l = make_ellipsoid(
        "Sentinel_Pauldron_L",
        mats["Mat_Primary"],
        loc=(+0.52, 0.0, 1.07),
        radii=(0.23, 0.22, 0.21),
        rot=(0.08, +0.24, -0.14),
        cuts=2,
        deform_fn=lambda p, d: Vector((
            p.x * (1.08 if d.x > 0.2 else 0.94),
            p.y * (0.92 if abs(d.y) > 0.6 else 1.04),
            p.z * (0.85 if d.z < -0.3 else 1.06),
        )),
    )
    pauldron_l_cap = make_box(
        "Sentinel_PauldronCap_L",
        mats["Mat_Detail"],
        loc=(+0.54, -0.02, 1.21),
        size=(0.25, 0.25, 0.085),
        rot=(0.08, +0.26, -0.12),
        bevel=0.022,
        outline_weight=0.68,
    )
    pauldron_l_joint = make_uv_sphere("Sentinel_JointBall_L", mats["Mat_PrimaryDark"], loc=(+0.46, 0.0, 0.95), r=0.148, segs=12, rings=8, outline_weight=0.75)
    pauldron_l_runes = [
        make_rune_strip("Sentinel_PauldRune_L1", mats["Mat_Glow"], (+0.44, -0.205, 1.13), (+0.57, -0.202, 1.05), width=0.024, depth=0.016),
        make_rune_strip("Sentinel_PauldRune_L2", mats["Mat_Glow"], (+0.57, -0.202, 1.05), (+0.50, -0.205, 0.95), width=0.024, depth=0.016),
        make_rune_strip("Sentinel_PauldRune_L3", mats["Mat_Glow"], (+0.735, -0.04, 1.12), (+0.730, +0.07, 0.98), width=0.024, depth=0.016),
    ]
    shoulder_l_objs = [pauldron_l, pauldron_l_cap, pauldron_l_joint, *pauldron_l_runes]
    shoulder_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in shoulder_l_objs]

    # 5. Bent Muscular Brawler Stone Forearms & Huge Clenched Smashing Fists (`Arm_L`, `Arm_R`)!
    arm_l_upper = make_box("Sentinel_UpperArm_L", mats["Mat_PrimaryDark"], loc=(+0.55, -0.02, 0.84), size=(0.19, 0.21, 0.22), rot=(0.0, -0.22, 0.0), bevel=0.028)
    arm_l_gauntlet = make_box(
        "Sentinel_Gauntlet_L",
        mats["Mat_Armor"],
        loc=(+0.60, -0.14, 0.65),
        size=(0.27, 0.30, 0.28),
        rot=(-0.48, -0.14, +0.16),
        bevel=0.040,
        bevel_segs=2,
    )
    arm_l_fist = make_box(
        "Sentinel_Fist_L",
        mats["Mat_Detail"],
        loc=(+0.58, -0.28, 0.50),
        size=(0.28, 0.29, 0.24),
        rot=(-0.22, 0.0, +0.24),
        bevel=0.040,
        bevel_segs=2,
    )
    arm_l_knuckles = [
        make_box(f"Sentinel_Knuckle_L{i}", mats["Mat_Primary"], loc=(+0.50 + i * 0.068, -0.415, 0.50), size=(0.056, 0.044, 0.125), rot=(0.0, 0.0, +0.24), bevel=0.012, outline_weight=0.50)
        for i in range(3)
    ]
    arm_l_rune = make_rune_strip("Sentinel_GauntRune_L", mats["Mat_Glow"], (+0.742, -0.14, 0.72), (+0.736, -0.22, 0.56), width=0.026, depth=0.016)
    arm_l_objs = [arm_l_upper, arm_l_gauntlet, arm_l_fist, *arm_l_knuckles, arm_l_rune]
    arm_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in arm_l_objs]

    # 6. Floating Arcane Cyan Crystal Shards hovering behind both shoulders (`Shard_L`, `Shard_R`)!
    shard_l_outer = make_crystal_shard(
        "Sentinel_Shard_L",
        mats["Mat_Glow"],
        loc=(+0.64, +0.20, 1.38),
        rx=0.086,
        ry=0.068,
        rz_up=0.205,
        rz_dn=0.150,
        rot=(0.08, +0.22, 0.0),
        sides=6,
        outline_weight=0.88,
    )
    shard_l_core = make_crystal_shard(
        "Sentinel_ShardCore_L",
        mats["Mat_Glow2"],
        loc=(+0.64, +0.16, 1.38),
        rx=0.044,
        ry=0.040,
        rz_up=0.120,
        rz_dn=0.088,
        rot=(0.08, +0.22, 0.0),
        sides=4,
        outline_weight=0.0,
    )
    shard_r_outer = mirror_x(shard_l_outer, "Sentinel_Shard_R")
    shard_r_core = mirror_x(shard_l_core, "Sentinel_ShardCore_R")

    # 7. Armature (`boss_golem`)
    arm_obj = build_enemy_armature(
        "boss_golem",
        name="StoneSentinel_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            "Pelvis": ((0.0, 0.0, 0.44), (0.0, 0.0, 0.62)),
            "Spine": ((0.0, 0.0, 0.62), (0.0, 0.0, 1.10)),
            "Head": ((0.0, -0.02, 1.12), (0.0, -0.02, 1.50)),
            "Core": ((0.0, -0.25, 0.88), (0.0, -0.34, 0.88)),
            "Shoulder_L": ((+0.36, 0.0, 1.04), (+0.54, 0.0, 1.04)),
            "Arm_L": ((+0.52, 0.0, 0.95), (+0.58, -0.28, 0.48)),
            "Shoulder_R": ((-0.36, 0.0, 1.04), (-0.54, 0.0, 1.04)),
            "Arm_R": ((-0.52, 0.0, 0.95), (-0.58, -0.28, 0.48)),
            "Shard_L": ((+0.64, +0.20, 1.38), (+0.68, +0.20, 1.56)),
            "Shard_R": ((-0.64, +0.20, 1.38), (-0.68, +0.20, 1.56)),
            "Leg_L": ((+0.21, 0.0, 0.44), (+0.28, -0.06, 0.02)),
            "Leg_R": ((-0.21, 0.0, 0.44), (-0.28, -0.06, 0.02)),
        },
        hover=False,
    )

    bind_rigid([pelvis, belt_buckle, belt_rune], arm_obj, "Pelvis")
    bind_rigid([torso_main, chest_plate, back_plate, back_core, *[r for r in chest_runes if r is not None]], arm_obj, "Spine")
    bind_rigid([core_bezel, core_gem, core_inner], arm_obj, "Core")
    bind_rigid([neck_collar, helm_main, helm_brow, helm_crest, visor_h, visor_v, visor_t_glow, *helm_eyes], arm_obj, "Head")
    bind_rigid(shoulder_l_objs, arm_obj, "Shoulder_L")
    bind_rigid(shoulder_r_objs, arm_obj, "Shoulder_R")
    bind_rigid(arm_l_objs, arm_obj, "Arm_L")
    bind_rigid(arm_r_objs, arm_obj, "Arm_R")
    bind_rigid([shard_l_outer, shard_l_core], arm_obj, "Shard_L")
    bind_rigid([shard_r_outer, shard_r_core], arm_obj, "Shard_R")
    bind_rigid(leg_l_objs, arm_obj, "Leg_L")
    bind_rigid(leg_r_objs, arm_obj, "Leg_R")

    bake_enemy_animations(arm_obj, body_plan="boss_golem", hover=False, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 7. WET CRAB (`wet-crab.glb`, `pincer_bug`, grounded, targetH ~1.24)
# ============================================================================

def build_wet_crab(out_path):
    """
    Glossy coral-red reef crab matching `WetCrabRig`: wide notched coral carapace,
    segmented pale-gold plastron underbelly, 6 jointed coral walking legs planted on z=0,
    tall upright coral eyestalks with bright blue eyes, TWO oversized raised asymmetric
    notched snapping pincers, and glossy floating sky-blue reef bubbles!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#EF4444",       # Glossy coral-red shell & claws
        "Mat_PrimaryDark": "#B91C1C",   # Deep coral leg & arm segments
        "Mat_Secondary": "#FCA5A5",     # Wet shell gloss highlights
        "Mat_Belly": "#FDE68A",         # Segmented pale-gold plastron
        "Mat_Accent": "#38BDF8",        # Glossy sky-blue reef bubbles
        "Mat_Glow": "#E0F2FE",          # Bubble specular shine crescents
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#0284C7",
        "Mat_EyePupil": "#1A120E",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Wide notched glossy coral-red carapace (`Body`, `z = 0.28..0.78`)
    shell = make_ellipsoid(
        "Crab_Carapace",
        mats["Mat_Primary"],
        loc=(0.0, 0.02, 0.54),
        radii=(0.44, 0.32, 0.22),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.08 if d.z < 0.0 else 0.96),
            p.y,
            p.z * (0.72 if d.z < 0.0 else 1.12),
        )),
    )
    # Notched serrated coral carapace rim teeth framing the wide crab silhouette!
    rim_notches = []
    for side_tag, sx in (("L", +1.0), ("R", -1.0)):
        for ni, (nx, ny, nz, ry_r) in enumerate([
            (0.39, -0.14, 0.56, +0.42),
            (0.45, +0.02, 0.55, +0.05),
            (0.38, +0.18, 0.54, -0.35),
        ]):
            rim_notches.append(
                make_horn_or_fang(
                    f"Crab_Notch_{side_tag}{ni}",
                    mats["Mat_Primary"],
                    (sx * nx, ny, nz),
                    (sx * 0.09, ny * 0.15, +0.03),
                    base_r=0.042,
                    tip_r=0.008,
                    curve_mid=(sx * 0.02, 0.0, +0.015),
                    segs=6,
                    steps=3,
                    outline_weight=0.80,
                )
            )
    # Wet shell glossy shine strips (`outline_weight=0.0`)
    shell_shine = [
        make_surface_disc("Crab_Shine_1", mats["Mat_Secondary"], (-0.12, -0.14, 0.725), (-0.25, -0.40, +0.88), rx=0.14, ry=0.042, thickness=0.014),
        make_surface_disc("Crab_Shine_2", mats["Mat_Secondary"], (+0.16, -0.10, 0.710), (+0.32, -0.35, +0.88), rx=0.075, ry=0.032, thickness=0.012),
    ]
    # Segmented pale-gold plastron underbelly & snappy crustacean mandible mouth
    belly = make_ellipsoid(
        "Crab_Plastron",
        mats["Mat_Belly"],
        loc=(0.0, -0.02, 0.36),
        radii=(0.33, 0.25, 0.11),
        cuts=2,
        outline_weight=0.75,
    )
    belly_line_h = make_box("Crab_BellySeamH", mats["Mat_PrimaryDark"], loc=(0.0, -0.258, 0.37), size=(0.30, 0.014, 0.008), bevel=0.0, outline_weight=0.0)
    belly_line_v = make_box("Crab_BellySeamV", mats["Mat_PrimaryDark"], loc=(0.0, -0.258, 0.36), size=(0.008, 0.014, 0.095), bevel=0.0, outline_weight=0.0)
    mouth_l = make_box("Crab_Mandible_L", mats["Mat_PrimaryDark"], loc=(+0.072, -0.312, 0.48), size=(0.115, 0.035, 0.042), rot=(0.0, +0.20, -0.15), bevel=0.008, outline_weight=0.55)
    mouth_r = mirror_x(mouth_l, "Crab_Mandible_R")

    # 2. Tall Upright Coral Eyestalks (`Head`) topped with big expressive sky-blue crab eyes!
    stalk_l = make_tube(
        "Crab_Eyestalk_L",
        mats["Mat_Primary"],
        [(+0.13, -0.15, 0.68), (+0.15, -0.17, 0.84), (+0.16, -0.18, 0.94)],
        [0.044, 0.038, 0.046],
        segs=9,
        outline_weight=root_fade_weight((+0.13, -0.15, 0.68), 0.02, 0.08),
    )
    stalk_r = mirror_x(stalk_l, "Crab_Eyestalk_R")
    socket_l = make_uv_sphere("Crab_EyeSocket_L", mats["Mat_Primary"], loc=(+0.16, -0.18, 0.96), r=0.088, segs=12, rings=8)
    socket_r = mirror_x(socket_l, "Crab_EyeSocket_R")
    eye_objs = make_eye_set(
        "Crab_Eye",
        mats,
        left_loc=(+0.16, -0.256, 0.96),
        right_loc=(-0.16, -0.256, 0.96),
        radius=0.062,
        style="standard",
        brow=True,
        brow_angle_deg=14.0,
        highlight=True,
        sclera_outline=0.28,
    )

    # 3. TWO Oversized Raised Asymmetric Snapping Pincers (`Pincer_L_0/1`, `Pincer_R_0/1`)!
    def _build_pincer(tag, sx, scale_claw=1.0):
        arm_tube = make_tube(
            f"Crab_PincerArm_{tag}",
            mats["Mat_PrimaryDark"],
            [(sx * 0.34, -0.12, 0.50), (sx * 0.56, -0.22, 0.60), (sx * 0.58, -0.28, 0.78)],
            [0.064, 0.056, 0.060],
            segs=9,
            smooth_subdivs=1,
            outline_weight=root_fade_weight((sx * 0.34, -0.12, 0.50), 0.02, 0.10),
        )
        # Big sculpted notched snapping claw with curved outer shell & serrated inner jaw!
        claw_pts = [
            (0.00, -0.12),
            (0.14, -0.06),
            (0.22, +0.08),
            (0.18, +0.26),
            (0.04, +0.34),   # Outer upper pincer tip
            (0.00, +0.18),   # Serrated inner notch
            (-0.04, +0.15),
            (-0.06, +0.28),  # Inner thumb pincer tip
            (-0.16, +0.18),
            (-0.14, -0.02),
            (-0.06, -0.12),
        ]
        if sx < 0:
            claw_pts = [(-x, z) for (x, z) in claw_pts]
        s_pts = [(x * scale_claw, z * scale_claw) for (x, z) in claw_pts]
        claw = make_extruded_poly(
            f"Crab_Claw_{tag}",
            mats["Mat_Primary"],
            s_pts,
            depth=0.125 * scale_claw,
            plane="XZ",
            loc=(sx * 0.58, -0.30, 0.88),
            rot=(-0.18, 0.0, sx * 0.22),
            bevel=0.024 * scale_claw,
            outline_weight=0.95,
        )
        claw_shine = make_surface_disc(
            f"Crab_ClawShine_{tag}",
            mats["Mat_Secondary"],
            (sx * (0.58 + 0.11 * scale_claw), -0.355, 0.94 + 0.04 * scale_claw),
            (sx * 0.45, -0.85, 0.25),
            rx=0.045 * scale_claw,
            ry=0.075 * scale_claw,
            thickness=0.012,
        )
        return arm_tube, [claw, claw_shine]

    pincer_l_arm, pincer_l_claw = _build_pincer("L", +1.0, scale_claw=1.08)  # Slightly bigger crusher claw!
    pincer_r_arm, pincer_r_claw = _build_pincer("R", -1.0, scale_claw=0.96)  # Nimble snapper claw!

    # 4. Six Pointed Jointed Coral Walking Legs firmly grounded on z = 0.002!
    leg_objs = {}
    leg_configs = [
        ("L0", +1.0, -0.14, 0.36, 0.56, -0.24, 0.52, -0.30),
        ("L1", +1.0, +0.02, 0.38, 0.62, +0.02, 0.58, +0.02),
        ("L2", +1.0, +0.18, 0.34, 0.56, +0.28, 0.50, +0.34),
        ("R0", -1.0, -0.14, 0.36, 0.56, -0.24, 0.52, -0.30),
        ("R1", -1.0, +0.02, 0.38, 0.62, +0.02, 0.58, +0.02),
        ("R2", -1.0, +0.18, 0.34, 0.56, +0.28, 0.50, +0.34),
    ]
    for tag, sx, y0, x0, x1, y1, x2, y2 in leg_configs:
        pts = [(sx * x0, y0, 0.42), (sx * x1, y1, 0.30), (sx * x2, y2, 0.022)]
        leg_objs[tag] = make_tube(
            f"Crab_Leg_{tag}",
            mats["Mat_PrimaryDark"] if tag.endswith("2") else mats["Mat_Primary"],
            pts,
            [0.048, 0.040, 0.022],
            segs=8,
            smooth_subdivs=1,
            outline_weight=root_fade_weight(pts[0], 0.02, 0.08),
        )

    # 5. Glossy Sky-Blue Reef Bubbles rising playfully above carapace!
    bubbles = [
        make_uv_sphere("Crab_Bubble_1", mats["Mat_Accent"], loc=(+0.20, +0.04, 1.08), r=0.072, segs=12, rings=8, outline_weight=0.80),
        make_uv_sphere("Crab_BubbleShine_1", mats["Mat_Glow"], loc=(+0.175, -0.020, 1.115), r=0.024, segs=8, rings=6, outline_weight=0.0),
        make_uv_sphere("Crab_Bubble_2", mats["Mat_Accent"], loc=(+0.04, +0.06, 1.18), r=0.052, segs=10, rings=7, outline_weight=0.78),
        make_uv_sphere("Crab_BubbleShine_2", mats["Mat_Glow"], loc=(+0.025, +0.015, 1.202), r=0.018, segs=8, rings=6, outline_weight=0.0),
        make_uv_sphere("Crab_Bubble_3", mats["Mat_Glow"], loc=(+0.30, -0.02, 1.21), r=0.036, segs=10, rings=6, outline_weight=0.72),
    ]

    arm_obj = build_enemy_armature(
        "pincer_bug",
        name="WetCrab_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Body": ((0.0, +0.04, 0.46), (0.0, -0.18, 0.56)),
            "Head": ((0.0, -0.14, 0.68), (0.0, -0.18, 0.98)),
            "Pincer_L_0": ((+0.34, -0.12, 0.50), (+0.58, -0.28, 0.78)),
            "Pincer_L_1": ((+0.58, -0.28, 0.78), (+0.60, -0.34, 1.14)),
            "Pincer_R_0": ((-0.34, -0.12, 0.50), (-0.58, -0.28, 0.78)),
            "Pincer_R_1": ((-0.58, -0.28, 0.78), (-0.60, -0.34, 1.10)),
            "Leg_L0": ((+0.36, -0.14, 0.42), (+0.52, -0.30, 0.02)),
            "Leg_L1": ((+0.38, +0.02, 0.42), (+0.58, +0.02, 0.02)),
            "Leg_L2": ((+0.34, +0.18, 0.42), (+0.50, +0.34, 0.02)),
            "Leg_R0": ((-0.36, -0.14, 0.42), (-0.52, -0.30, 0.02)),
            "Leg_R1": ((-0.38, +0.02, 0.42), (-0.58, +0.02, 0.02)),
            "Leg_R2": ((-0.34, +0.18, 0.42), (-0.50, +0.34, 0.02)),
        },
        hover=False,
    )

    bind_rigid([shell, *rim_notches, *shell_shine, belly, belly_line_h, belly_line_v, mouth_l, mouth_r, *bubbles], arm_obj, "Body")
    bind_rigid([stalk_l, stalk_r, socket_l, socket_r, *eye_objs], arm_obj, "Head")
    bind_rigid([pincer_l_arm], arm_obj, "Pincer_L_0")
    bind_rigid(pincer_l_claw, arm_obj, "Pincer_L_1")
    bind_rigid([pincer_r_arm], arm_obj, "Pincer_R_0")
    bind_rigid(pincer_r_claw, arm_obj, "Pincer_R_1")
    for tag, lobj in leg_objs.items():
        bind_rigid(lobj, arm_obj, f"Leg_{tag}")

    bake_enemy_animations(arm_obj, body_plan="pincer_bug", hover=False, anim_cfg={"amp": 0.90})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 8. LURKING SHARK (`lurking-shark.glb`, `biped_chibi`, grounded, targetH ~1.38)
# ============================================================================

def build_lurking_shark(out_path):
    """
    Muscular great white shark matching `LurkingSharkRig`: surging upright out of a
    sculpted cobalt ocean wave & white seafoam base collar, iconic tall battle-nicked
    dorsal fin, swept pectoral fins, sweeping crescent caudal tail fin, 3 dark gill slits
    per flank, crisp white belly, fierce amber eyes & cavernous double-row razor shark jaws!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#475569",       # Sleek slate-blue great white shark skin
        "Mat_PrimaryDark": "#334155",   # Deep dorsal fin & upper-back slate
        "Mat_Belly": "#F1F5F9",         # Crisp pale-white shark belly & under-snout
        "Mat_Accent": "#BE123C",        # Cavernous crimson shark gums/jaw interior
        "Mat_Secondary": "#0284C7",     # Churning cobalt ocean wave base
        "Mat_Detail": "#E0F2FE",        # Bright frothy white seafoam wave crest
        "Mat_Bone": "#FFFFFF",          # Double-row serrated razor shark teeth
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#F59E0B",
        "Mat_EyePupil": "#121212",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Sculpted Churning Cobalt Ocean Wave & White Seafoam Base Collar (planted at z = 0.002 on `Root`!)
    wave_profile = [
        (0.46, 0.002),
        (0.50, 0.060),
        (0.47, 0.145),
        (0.40, 0.210),
        (0.30, 0.240),
    ]
    wave_base = make_lathe(
        "Shark_WaveBase",
        mats["Mat_Secondary"],
        wave_profile,
        loc=(0.0, 0.0, 0.0),
        segs=22,
        sx=1.08,
        sy=0.95,
        deform_fn=lambda x, y, z, ang: Vector((
            x * (1.0 + 0.08 * math.cos(ang * 5.0)),
            y * (1.0 + 0.08 * math.cos(ang * 5.0)),
            max(0.002, z + (0.042 * math.sin(ang * 5.0 + 0.3) if z > 0.08 else 0.0)),
        )),
    )
    # Frothy seafoam crest bubbles & scalloped wave lip hugging the shark's surging waist!
    foam_objs = []
    for k in range(12):
        ang = (k / 12.0) * math.tau
        fx = math.cos(ang) * 0.43
        fy = math.sin(ang) * 0.38
        fz = 0.195 + 0.032 * math.sin(ang * 5.0 + 0.3)
        foam_objs.append(
            make_uv_sphere(
                f"Shark_Foam_{k}",
                mats["Mat_Detail"],
                loc=(fx, fy, fz),
                r=0.072 + 0.016 * (k % 2),
                scale=(1.15, 1.05, 0.72),
                segs=10,
                rings=6,
                outline_weight=0.72,
            )
        )

    # 2. Muscular Torpedo Shark Body (`Pelvis` -> `Spine` -> `Head`) surging fiercely forward out of waves!
    body_pts = [
        (0.0, +0.08, 0.16),
        (0.0, +0.05, 0.44),
        (0.0, -0.02, 0.74),
        (0.0, -0.14, 1.02),
        (0.0, -0.32, 1.18),
    ]
    shark_body = make_tube(
        "Shark_Body",
        mats["Mat_Primary"],
        body_pts,
        [0.255, 0.315, 0.325, 0.285, 0.130],
        segs=16,
        scale_xy=(0.98, 1.08),
        smooth_subdivs=1,
    )
    # Sharp sleek overhanging great-white triangular shark snout projecting boldly forward (`-Y`)!
    snout = make_ellipsoid(
        "Shark_Snout",
        mats["Mat_Primary"],
        loc=(0.0, -0.34, 1.14),
        radii=(0.228, 0.305, 0.148),
        rot=(-0.10, 0.0, 0.0),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (0.58 if d.y < -0.35 else 1.04),
            p.y,
            p.z * (0.62 if d.y < -0.35 else 1.02) + (0.045 if d.y < -0.55 and d.z > 0 else 0.0),
        )),
    )
    # Crisp white shark belly & lower throat contour (`Mat_Belly`)
    belly_torso = make_ellipsoid(
        "Shark_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.15, 0.56),
        radii=(0.245, 0.215, 0.375),
        cuts=2,
        outline_weight=0.55,
    )
    belly_chin = make_ellipsoid(
        "Shark_UnderSnout",
        mats["Mat_Belly"],
        loc=(0.0, -0.30, 0.90),
        radii=(0.205, 0.225, 0.148),
        cuts=2,
        outline_weight=0.55,
    )
    # 3 Sculpted Dark Gill Slits on each flank (`outline_weight=0.0`)
    gills = []
    for side_tag, sx in (("L", +1.0), ("R", -1.0)):
        for gi in range(3):
            gills.append(
                make_box(
                    f"Shark_Gill_{side_tag}{gi}",
                    mats["Mat_Ink"],
                    loc=(sx * (0.305 - gi * 0.010), -0.05 - gi * 0.050, 0.68 - gi * 0.025),
                    size=(0.018, 0.018, 0.125),
                    rot=(0.14, 0.0, sx * 0.25),
                    bevel=0.0,
                    outline_weight=0.0,
                )
            )

    # 3. Tall Towering Battle-Nicked Dorsal Fin + Wide Swept Pectoral Fins (`Arm_L/R`) + Caudal Tail Fin!
    dorsal_pts = [
        (0.00, 0.00),
        (0.12, +0.44),   # Tall apex towering cleanly above the shark head!
        (0.28, +0.30),
        (0.21, +0.23),   # Battle nick notch!
        (0.32, +0.14),
        (0.26, -0.16),
        (0.00, -0.18),
    ]
    dorsal_fin = make_extruded_poly(
        "Shark_DorsalFin",
        mats["Mat_PrimaryDark"],
        dorsal_pts,
        depth=0.048,
        plane="YZ",
        loc=(0.0, +0.12, 1.00),
        bevel=0.008,
        outline_weight=root_fade_weight((0.0, +0.12, 0.98), 0.03, 0.12),
    )
    pect_pts = [
        (0.00, +0.12),
        (0.46, -0.16),
        (0.38, -0.26),
        (0.16, -0.18),
        (0.00, -0.14),
    ]
    pect_l = make_extruded_poly(
        "Shark_PectFin_L",
        mats["Mat_Primary"],
        pect_pts,
        depth=0.056,
        plane="XZ",
        loc=(+0.27, -0.04, 0.62),
        rot=(-0.18, 0.0, +0.28),
        bevel=0.010,
        outline_weight=root_fade_weight((+0.27, -0.04, 0.62), 0.03, 0.12),
    )
    pect_r = mirror_x(pect_l, "Shark_PectFin_R")

    # Sweeping curved crescent shark tail emerging behind the wave!
    tail_stalk = make_tube(
        "Shark_TailStalk",
        mats["Mat_Primary"],
        [(0.0, +0.20, 0.24), (+0.10, +0.46, 0.30), (+0.18, +0.62, 0.44)],
        [0.145, 0.100, 0.055],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.20, 0.24), 0.03, 0.12),
    )
    caudal_pts = [
        (0.00, 0.00),
        (+0.18, +0.34),  # Tall swept upper shark tail lobe!
        (+0.14, +0.12),
        (+0.06, +0.02),
        (+0.16, -0.16),  # Shorter lower shark tail lobe!
        (-0.02, -0.08),
    ]
    caudal_fin = make_extruded_poly(
        "Shark_CaudalFin",
        mats["Mat_PrimaryDark"],
        caudal_pts,
        depth=0.038,
        plane="YZ",
        loc=(+0.18, +0.60, 0.44),
        rot=(0.0, 0.0, -0.25),
        bevel=0.007,
        outline_weight=0.92,
    )

    # 4. Fierce Amber Shark Eyes, Nostrils & HUGE Cavernous Double-Row Serrated Razor Jaws!
    eye_objs = make_eye_set(
        "Shark_Eye",
        mats,
        left_loc=(+0.172, -0.442, 1.118),
        right_loc=(-0.172, -0.442, 1.118),
        radius=0.052,
        style="angry",
        brow=True,
        brow_angle_deg=24.0,
        highlight=True,
        sclera_outline=0.25,
    )
    nostril_l = make_surface_disc("Shark_Nostril_L", mats["Mat_Ink"], (+0.078, -0.580, 1.158), (+0.3, -0.92, 0.2), rx=0.018, ry=0.012)
    nostril_r = make_surface_disc("Shark_Nostril_R", mats["Mat_Ink"], (-0.078, -0.580, 1.158), (-0.3, -0.92, 0.2), rx=0.018, ry=0.012)

    # Wide gaping crescent crimson jaw cavity (`outline_weight=0.0`) + double-row serrated white shark teeth!
    jaw_cavity = make_ellipsoid(
        "Shark_JawCavity",
        mats["Mat_Accent"],
        loc=(0.0, -0.415, 0.945),
        radii=(0.205, 0.125, 0.115),
        cuts=2,
        outline_weight=0.0,
    )
    jaw_rim = make_tube(
        "Shark_JawRim",
        mats["Mat_Ink"],
        [
            (-0.205, -0.405, 0.94),
            (-0.135, -0.495, 1.030),
            (0.000, -0.528, 1.055),
            (+0.135, -0.495, 1.030),
            (+0.205, -0.405, 0.94),
            (+0.130, -0.495, 0.855),
            (0.000, -0.520, 0.835),
            (-0.130, -0.495, 0.855),
        ],
        0.015,
        segs=6,
        closed=True,
        outline_weight=0.0,
    )
    teeth = []
    # 7 bold upper serrated razor teeth
    for i in range(7):
        u = (i - 3.0) / 3.0
        tx = u * 0.165
        ty = -0.518 + 0.082 * (u * u)
        tz = 1.036 - 0.036 * (u * u)
        teeth.append(
            make_horn_or_fang(
                f"Shark_UTooth_{i}",
                mats["Mat_Bone"],
                (tx, ty, tz),
                (0.0, -0.008, -0.080 + 0.014 * abs(u)),
                base_r=0.024,
                tip_r=0.002,
                curve_mid=(0.0, -0.005, 0.0),
                segs=5,
                steps=2,
                outline_weight=0.35,
            )
        )
    # 5 bold lower serrated razor teeth
    for i in range(5):
        u = (i - 2.0) / 2.0
        tx = u * 0.132
        ty = -0.508 + 0.068 * (u * u)
        tz = 0.852 + 0.024 * (u * u)
        teeth.append(
            make_horn_or_fang(
                f"Shark_LTooth_{i}",
                mats["Mat_Bone"],
                (tx, ty, tz),
                (0.0, -0.008, +0.066 - 0.008 * abs(u)),
                base_r=0.022,
                tip_r=0.002,
                curve_mid=(0.0, -0.005, 0.0),
                segs=5,
                steps=2,
                outline_weight=0.35,
            )
        )

    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="LurkingShark_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Pelvis": ((0.0, 0.0, 0.18), (0.0, 0.0, 0.44)),
            "Spine": ((0.0, 0.0, 0.44), (0.0, -0.04, 0.82)),
            "Head": ((0.0, -0.04, 0.82), (0.0, -0.18, 1.28)),
            "Arm_L": ((+0.27, -0.02, 0.62), (+0.58, -0.14, 0.48)),
            "Arm_R": ((-0.27, -0.02, 0.62), (-0.58, -0.14, 0.48)),
            "Tail_0": ((0.0, +0.20, 0.24), (+0.08, +0.46, 0.30)),
            "Tail_1": ((+0.08, +0.46, 0.30), (+0.16, +0.62, 0.44)),
            "Tail_2": ((+0.16, +0.62, 0.44), (+0.18, +0.76, 0.72)),
        },
        hover=False,
    )

    bind_rigid([wave_base, *foam_objs], arm_obj, "Root")
    bind_chain(shark_body, arm_obj, ["Pelvis", "Spine", "Head"], softness=0.22)
    bind_chain(belly_torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid([dorsal_fin, *gills], arm_obj, "Spine")
    bind_rigid([snout, belly_chin, *eye_objs, nostril_l, nostril_r, jaw_cavity, jaw_rim, *teeth], arm_obj, "Head")
    bind_rigid([pect_l], arm_obj, "Arm_L")
    bind_rigid([pect_r], arm_obj, "Arm_R")
    bind_chain(tail_stalk, arm_obj, ["Pelvis", "Tail_0", "Tail_1"], softness=0.20)
    bind_rigid([caudal_fin], arm_obj, "Tail_1")

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, anim_cfg={"amp": 0.90, "rigid_post": True})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 9. JELLYFISH (`jellyfish.glb`, `cephalopod`, hover=True, targetH ~1.36)
# ============================================================================

def build_jellyfish(out_path):
    """
    Hovering bioluminescent jellyfish matching `JellyfishRig`: wide scalloped pastel
    violet-and-cyan opaque dome bell, glowing ice-cyan & magenta bio-nucleus crown spots,
    deep-violet scalloped skirt, expressive teal eyes, and 8 trailing undulating beaded
    magenta/cyan ribbon tentacles with a central electric star spark!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#8B5CF6",       # Vivid luminous pastel-violet dome bell
        "Mat_PrimaryDark": "#6D28D9",   # Deep violet scalloped inner skirt
        "Mat_Secondary": "#22D3EE",     # Bright pastel-cyan bioluminescent bell trim & ribbons
        "Mat_Accent": "#E879F9",        # Glowing orchid-magenta tentacles & core band
        "Mat_Glow": "#ECFEFF",          # Ice-white bioluminescent nucleus spots & electric star
        "Mat_Glow2": "#67E8F9",         # Bright cyan nematocyst beads
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#0891B2",
        "Mat_EyePupil": "#121212",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Wide Scalloped Bioluminescent Bell Dome (`z = 0.84..1.36`, opaque pastel cel!)
    bell_profile = [
        (0.45, 0.88),
        (0.47, 0.94),
        (0.45, 1.05),
        (0.40, 1.17),
        (0.31, 1.27),
        (0.18, 1.34),
        (0.04, 1.36),
    ]
    bell = make_lathe(
        "Jelly_Bell",
        mats["Mat_Primary"],
        bell_profile,
        loc=(0.0, 0.0, 0.0),
        segs=24,
        deform_fn=lambda x, y, z, ang: Vector((
            x * (1.0 + 0.065 * max(0.0, (1.02 - z) / 0.14) * math.cos(ang * 8.0)),
            y * (1.0 + 0.065 * max(0.0, (1.02 - z) / 0.14) * math.cos(ang * 8.0)),
            z - 0.048 * max(0.0, (1.00 - z) / 0.12) * (0.5 + 0.5 * math.cos(ang * 8.0)),
        )),
    )
    # Bright cyan lower dome band & deep-violet scalloped inner skirt peeking cleanly below!
    cyan_rim = make_lathe(
        "Jelly_CyanBand",
        mats["Mat_Secondary"],
        [(0.455, 0.91), (0.472, 0.95), (0.452, 1.01)],
        loc=(0.0, 0.0, 0.0),
        segs=24,
        cap_bottom=False,
        cap_top=False,
        deform_fn=lambda x, y, z, ang: Vector((
            x * (1.0 + 0.06 * math.cos(ang * 8.0)),
            y * (1.0 + 0.06 * math.cos(ang * 8.0)),
            z - 0.032 * (0.5 + 0.5 * math.cos(ang * 8.0)),
        )),
        outline_weight=0.65,
    )
    inner_skirt = make_lathe(
        "Jelly_Skirt",
        mats["Mat_PrimaryDark"],
        [(0.32, 0.78), (0.37, 0.85), (0.39, 0.92)],
        loc=(0.0, 0.0, 0.0),
        segs=20,
        deform_fn=lambda x, y, z, ang: Vector((
            x,
            y,
            z - 0.042 * max(0.0, (0.86 - z) / 0.08) * (0.5 + 0.5 * math.sin(ang * 6.0)),
        )),
        outline_weight=0.82,
    )

    # Glowing bio-nucleus crown dome & luminous spots distributed 360° across the bell (`outline_weight=0.0`!)
    nucleus_outer = make_ellipsoid("Jelly_NucleusOuter", mats["Mat_Glow"], loc=(0.0, 0.0, 1.315), radii=(0.18, 0.16, 0.052), cuts=2, outline_weight=0.0)
    nucleus_inner = make_ellipsoid("Jelly_NucleusInner", mats["Mat_Accent"], loc=(0.0, 0.0, 1.348), radii=(0.095, 0.088, 0.032), cuts=2, outline_weight=0.0)
    glow_spots = []
    for i in range(6):
        ang = (i / 6.0) * math.tau + 0.52
        sx, sy = math.cos(ang) * 0.365, math.sin(ang) * 0.365
        glow_spots.append(
            make_surface_disc(
                f"Jelly_Spot_{i}",
                mats["Mat_Glow"] if i % 2 == 0 else mats["Mat_Accent"],
                (sx, sy, 1.18),
                (math.cos(ang) * 0.82, math.sin(ang) * 0.82, 0.55),
                rx=0.056,
                ry=0.046,
                thickness=0.016,
            )
        )

    # Expressive cartoon eyes right on the lower front dome!
    eye_objs = make_eye_set(
        "Jelly_Eye",
        mats,
        left_loc=(+0.155, -0.435, 1.032),
        right_loc=(-0.155, -0.435, 1.032),
        radius=0.066,
        style="standard",
        brow=True,
        brow_angle_deg=6.0,
        highlight=True,
        sclera_outline=0.26,
    )
    # Central glowing electric sting star peeking cleanly between the front ribbons!
    elec_star = make_extruded_poly(
        "Jelly_ElecStar",
        mats["Mat_Glow"],
        star_pts(0.115, 0.042, tips=4),
        depth=0.028,
        plane="XZ",
        loc=(0.0, -0.15, 0.62),
        bevel=0.004,
        outline_weight=0.65,
    )

    # 2. EIGHT Undulating Beaded Magenta & Cyan Stinging Ribbon Tentacles (`Tent_0..7`, `z = 0.25..0.85`)
    tent_groups = []
    joints = {
        "Root": ((0.0, 0.0, 0.24), (0.0, 0.0, 0.40)),
        "Mantle": ((0.0, 0.0, 0.84), (0.0, 0.0, 1.36)),
    }
    for k in range(8):
        ang = (k / 8.0) * math.tau + math.pi / 8.0
        ca, sa = math.cos(ang), math.sin(ang)
        is_outer = (k % 2 == 0)
        r_base = 0.29 if is_outer else 0.16
        z_bot = 0.25 if is_outer else 0.30
        sway = 0.075 if is_outer else 0.055
        tx, ty = -sa, ca  # tangent vector for graceful S-wave!
        pts = [
            (ca * r_base, sa * r_base, 0.84),
            (ca * (r_base + 0.04) + tx * sway, sa * (r_base + 0.04) + ty * sway, 0.64),
            (ca * (r_base + 0.02) - tx * sway, sa * (r_base + 0.02) - ty * sway, 0.45),
            (ca * (r_base + 0.06) + tx * sway * 0.6, sa * (r_base + 0.06) + ty * sway * 0.6, z_bot),
        ]
        mat_t = mats["Mat_Accent"] if is_outer else mats["Mat_Secondary"]
        t_mesh = make_tube(
            f"Jelly_Tent_{k}",
            mat_t,
            pts,
            [0.036, 0.030, 0.024, 0.012],
            segs=7,
            scale_xy=(1.25, 0.72),
            smooth_subdivs=1,
            outline_weight=root_fade_weight(pts[0], 0.02, 0.08),
        )
        beads = [
            make_uv_sphere(
                f"Jelly_Bead_{k}_{bi}",
                mats["Mat_Glow"] if bi == 0 else mats["Mat_Glow2"],
                loc=pts[bi + 1],
                r=0.034 if bi == 0 else 0.028,
                segs=8,
                rings=6,
                outline_weight=0.52,
            )
            for bi in range(2)
        ]
        tent_groups.append((k, [t_mesh, *beads]))
        joints[f"Tent_{k}_0"] = (pts[0], pts[2])
        joints[f"Tent_{k}_1"] = (pts[2], pts[3])

    arm_obj = build_enemy_armature("cephalopod", name="Jellyfish_Armature", joints=joints, hover=True)
    bind_rigid([bell, cyan_rim, inner_skirt, nucleus_outer, nucleus_inner, *glow_spots, *eye_objs, elec_star], arm_obj, "Mantle")
    for k, objs in tent_groups:
        for o in objs:
            bind_chain(o, arm_obj, ["Mantle", f"Tent_{k}_0", f"Tent_{k}_1"], softness=0.22)

    bake_enemy_animations(arm_obj, body_plan="cephalopod", hover=True, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 10. ABYSSAL OCTOPUS (`abyssal-octopus.glb`, `cephalopod`, grounded, targetH ~1.34)
# ============================================================================

def build_abyssal_octopus(out_path):
    """
    Plump deep-indigo abyssal octopus matching `AbyssalOctopusRig`: bulbous violet-indigo
    mantle studded with glowing cyan bioluminescent ring spots, lateral breathing siphon,
    big expressive cyan eyes, and 8 thick curling spiral-tip tentacles lined with rose-pink suckers!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#4C1D95",       # Deep violet-indigo mantle & arms
        "Mat_PrimaryDark": "#312E81",   # Deep abyssal indigo shadow arms & collar
        "Mat_Secondary": "#7C3AED",     # Luminous violet raised curl tentacles
        "Mat_Accent": "#F472B6",        # Rose-pink suction cups
        "Mat_Belly": "#FBCFE8",         # Pale pink sucker centers
        "Mat_Glow": "#22D3EE",          # Glowing cyan bioluminescent ring spots
        "Mat_Glow2": "#ECFEFF",         # Ice-white spot cores
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#22D3EE",
        "Mat_EyePupil": "#121212",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Plump Bulbous Deep-Indigo Octopus Head/Mantle (`z = 0.50..1.34`)
    mantle = make_ellipsoid(
        "Octo_Mantle",
        mats["Mat_Primary"],
        loc=(0.0, 0.02, 0.96),
        radii=(0.36, 0.34, 0.38),
        cuts=3,
        deform_fn=lambda p, d: Vector((
            p.x * (1.08 if d.z > 0.1 else 0.94),
            p.y + 0.06 * max(0.0, d.z),
            p.z,
        )),
    )
    collar = make_ellipsoid("Octo_Collar", mats["Mat_PrimaryDark"], loc=(0.0, 0.0, 0.54), radii=(0.30, 0.28, 0.16), cuts=2)
    # Cute lateral breathing siphon tube on right side (`+X`)
    siphon = make_cylinder(
        "Octo_Siphon",
        mats["Mat_PrimaryDark"],
        loc=(+0.33, -0.02, 0.68),
        r_bot=0.062,
        r_top=0.044,
        depth=0.14,
        rot=(0.0, math.radians(72.0), 0.0),
        segs=10,
        outline_weight=0.80,
    )

    # Glowing cyan bioluminescent ring spots (`Mat_Glow` + `Mat_Glow2` centers, `outline_weight=0.0`)
    bio_spots = []
    spot_specs = [
        ((0.00, -0.250, 1.24), (0.0, -0.70, 0.72), 0.062),
        ((+0.20, -0.260, 1.14), (+0.52, -0.76, 0.38), 0.050),
        ((-0.20, -0.260, 1.14), (-0.52, -0.76, 0.38), 0.050),
        ((+0.34, -0.060, 1.00), (+0.95, -0.20, 0.18), 0.042),
        ((-0.34, -0.060, 1.00), (-0.95, -0.20, 0.18), 0.042),
        ((0.00, +0.390, 1.12), (0.0, +0.94, 0.32), 0.060),
        ((+0.20, +0.340, 0.98), (+0.55, +0.82, 0.15), 0.045),
        ((-0.20, +0.340, 0.98), (-0.55, +0.82, 0.15), 0.045),
    ]
    for i, (loc, nrm, r) in enumerate(spot_specs):
        nv = _vec(nrm).normalized()
        bio_spots.append(make_surface_disc(f"Octo_BioRing_{i}", mats["Mat_Glow"], loc, nv, rx=r, ry=r, thickness=0.016))
        bio_spots.append(make_surface_disc(f"Octo_BioCore_{i}", mats["Mat_Glow2"], _vec(loc) + nv * 0.010, nv, rx=r * 0.48, ry=r * 0.48, thickness=0.012))

    # Big expressive luminous cyan eyes!
    eye_objs = make_eye_set(
        "Octo_Eye",
        mats,
        left_loc=(+0.148, -0.340, 0.78),
        right_loc=(-0.148, -0.340, 0.78),
        radius=0.076,
        style="standard",
        brow=True,
        brow_angle_deg=15.0,
        highlight=True,
        sclera_outline=0.22,
    )

    # 2. EIGHT Thick Curling Spiral-Tip Tentacles with Bright Rose-Pink Suckers!
    tent_specs = [
        # k=0 Front-left grounded curl
        ([(+0.13, -0.20, 0.48), (+0.28, -0.36, 0.12), (+0.48, -0.44, 0.068), (+0.60, -0.34, 0.18), (+0.52, -0.26, 0.28)], [0.088, 0.074, 0.062, 0.045, 0.022], lambda p, t: Vector((+0.3, -0.75, -0.5)), mats["Mat_Primary"]),
        # k=1 High-left playful spiral wave
        ([(+0.24, -0.06, 0.54), (+0.50, -0.08, 0.50), (+0.68, -0.04, 0.72), (+0.62, -0.02, 0.94), (+0.50, -0.04, 0.88)], [0.086, 0.070, 0.056, 0.040, 0.020], lambda p, t: Vector((-0.2, -0.82, -0.4)), mats["Mat_Secondary"]),
        # k=2 Rear-left grounded spiral
        ([(+0.18, +0.16, 0.48), (+0.40, +0.32, 0.14), (+0.58, +0.42, 0.068), (+0.66, +0.34, 0.18), (+0.56, +0.26, 0.28)], [0.082, 0.068, 0.056, 0.040, 0.020], lambda p, t: Vector((+0.3, +0.75, -0.4)), mats["Mat_PrimaryDark"]),
        # k=3 Back-left mid-curl
        ([(+0.10, +0.22, 0.52), (+0.26, +0.44, 0.42), (+0.38, +0.54, 0.62), (+0.32, +0.48, 0.82), (+0.22, +0.42, 0.76)], [0.078, 0.064, 0.050, 0.036, 0.018], lambda p, t: Vector((0.0, +0.85, -0.4)), mats["Mat_Primary"]),
        # k=4 Back-right mid-curl
        ([(-0.10, +0.22, 0.52), (-0.26, +0.44, 0.42), (-0.38, +0.54, 0.62), (-0.32, +0.48, 0.82), (-0.22, +0.42, 0.76)], [0.078, 0.064, 0.050, 0.036, 0.018], lambda p, t: Vector((0.0, +0.85, -0.4)), mats["Mat_Primary"]),
        # k=5 Rear-right grounded spiral
        ([(-0.18, +0.16, 0.48), (-0.40, +0.32, 0.14), (-0.58, +0.42, 0.068), (-0.66, +0.34, 0.18), (-0.56, +0.26, 0.28)], [0.082, 0.068, 0.056, 0.040, 0.020], lambda p, t: Vector((-0.3, +0.75, -0.4)), mats["Mat_PrimaryDark"]),
        # k=6 High-right playful spiral wave
        ([(-0.24, -0.06, 0.54), (-0.50, -0.08, 0.50), (-0.68, -0.04, 0.72), (-0.62, -0.02, 0.94), (-0.50, -0.04, 0.88)], [0.086, 0.070, 0.056, 0.040, 0.020], lambda p, t: Vector((+0.2, -0.82, -0.4)), mats["Mat_Secondary"]),
        # k=7 Front-right grounded curl
        ([(-0.13, -0.20, 0.48), (-0.28, -0.36, 0.12), (-0.48, -0.44, 0.068), (-0.60, -0.34, 0.18), (-0.52, -0.26, 0.28)], [0.088, 0.074, 0.062, 0.045, 0.022], lambda p, t: Vector((-0.3, -0.75, -0.5)), mats["Mat_Primary"]),
    ]

    tent_groups = []
    joints = {
        "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
        "Mantle": ((0.0, 0.0, 0.54), (0.0, 0.02, 1.32)),
    }
    for k, (pts, rads, sfn, mat_t) in enumerate(tent_specs):
        tent, suckers = make_suckered_tentacle(
            f"Octo_Tent_{k}",
            mat_t,
            mats["Mat_Accent"],
            mats["Mat_Belly"],
            pts,
            rads,
            sfn,
            sucker_ts=(0.28, 0.56, 0.82),
            segs=7,
            smooth_subdivs=1,
            sucker_scale=1.12,
            root_anchor=pts[0],
        )
        tent_groups.append((k, [tent, *suckers]))
        joints[f"Tent_{k}_0"] = (pts[0], pts[2])
        joints[f"Tent_{k}_1"] = (pts[2], pts[4])

    arm_obj = build_enemy_armature("cephalopod", name="AbyssalOctopus_Armature", joints=joints, hover=False)
    bind_rigid([mantle, collar, siphon, *bio_spots, *eye_objs], arm_obj, "Mantle")
    for k, objs in tent_groups:
        for o in objs:
            bind_chain(o, arm_obj, ["Mantle", f"Tent_{k}_0", f"Tent_{k}_1"], softness=0.22)

    bake_enemy_animations(arm_obj, body_plan="cephalopod", hover=False, anim_cfg={"amp": 0.90})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 11. NIGHTMARE SQUID (`nightmare-squid.glb`, `cephalopod`, hover=True, targetH ~1.42)
# ============================================================================

def build_nightmare_squid(out_path):
    """
    Hovering streamlined crimson-plum abyssal spear-squid matching `NightmareSquidRig`:
    sharp triangular arrowhead torpedo fins, central crimson ridge, hypnotic gold-ringed
    vertical-slit eyes, sharp obsidian parrot beak, 6 writhing pink-suckered arms,
    and 2 long side-whipping feeding tentacles tipped with barbed diamond spear-clubs!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#881337",       # Deep crimson-plum squid mantle
        "Mat_PrimaryDark": "#4C0519",   # Dark abyssal burgundy collar & rear arms
        "Mat_Secondary": "#BE123C",     # Vivid crimson mantle ridge & spear-clubs
        "Mat_Accent": "#FDA4AF",        # Rose-pink suckers
        "Mat_Glow": "#FACC15",          # Hypnotic golden eye rings & forehead gem
        "Mat_Dark": "#121212",          # Sharp obsidian parrot beak
        "Mat_EyeWhite": "#FEF9C3",
        "Mat_EyeIris": "#FACC15",
        "Mat_EyePupil": "#121212",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Streamlined Torpedo Mantle (`z = 0.72..1.42`) + Sharp Arrowhead Stabilizer Fins!
    mantle_prof = [
        (0.18, 0.70),
        (0.24, 0.80),
        (0.24, 0.98),
        (0.21, 1.15),
        (0.14, 1.30),
        (0.05, 1.40),
        (0.01, 1.42),
    ]
    mantle = make_lathe(
        "Squid_Mantle",
        mats["Mat_Primary"],
        mantle_prof,
        loc=(0.0, 0.0, 0.0),
        segs=18,
        sx=1.04,
        sy=0.92,
    )
    # Sharp triangular arrowhead torpedo fins flaring cleanly from upper mantle!
    arrow_pts = [
        (0.00, +0.34),   # Apex spear tip at z=1.42
        (+0.46, -0.02),  # Wide razor wing tip!
        (+0.20, -0.05),
        (+0.12, -0.14),
        (-0.12, -0.14),
        (-0.20, -0.05),
        (-0.46, -0.02),
    ]
    arrow_fins = make_extruded_poly(
        "Squid_ArrowFins",
        mats["Mat_Primary"],
        arrow_pts,
        depth=0.044,
        plane="XZ",
        loc=(0.0, +0.02, 1.08),
        bevel=0.008,
        outline_weight=0.92,
    )
    # Central bright crimson diamond ridge + glowing golden forehead jewel!
    fore_ridge = make_extruded_poly(
        "Squid_Ridge",
        mats["Mat_Secondary"],
        diamond_pts(0.075, 0.19),
        depth=0.036,
        plane="XZ",
        loc=(0.0, -0.195, 1.14),
        rot=(-0.22, 0.0, 0.0),
        bevel=0.006,
        outline_weight=0.45,
    )
    back_ridge = make_extruded_poly(
        "Squid_BackRidge",
        mats["Mat_Secondary"],
        diamond_pts(0.070, 0.18),
        depth=0.036,
        plane="XZ",
        loc=(0.0, +0.195, 1.14),
        rot=(+0.22, 0.0, 0.0),
        bevel=0.006,
        outline_weight=0.45,
    )
    crown_gem = make_surface_disc("Squid_CrownGem", mats["Mat_Glow"], (0.0, -0.220, 1.18), (0.0, -0.96, 0.25), rx=0.034, ry=0.042, thickness=0.016)
    collar = make_cylinder("Squid_Collar", mats["Mat_PrimaryDark"], loc=(0.0, 0.0, 0.68), r_bot=0.17, r_top=0.22, depth=0.14, segs=14)

    # Hypnotic gold-ringed eye sockets & glowing vertical-slit golden eyes + obsidian beak!
    ring_l = make_surface_disc("Squid_HypnoRing_L", mats["Mat_Glow"], (+0.142, -0.222, 0.875), (+0.34, -0.94, 0.0), rx=0.082, ry=0.082, thickness=0.014)
    ring_r = make_surface_disc("Squid_HypnoRing_R", mats["Mat_Glow"], (-0.142, -0.222, 0.875), (-0.34, -0.94, 0.0), rx=0.082, ry=0.082, thickness=0.014)
    sock_l = make_surface_disc("Squid_Sock_L", mats["Mat_PrimaryDark"], (+0.146, -0.230, 0.875), (+0.34, -0.94, 0.0), rx=0.068, ry=0.068, thickness=0.014)
    sock_r = make_surface_disc("Squid_Sock_R", mats["Mat_PrimaryDark"], (-0.146, -0.230, 0.875), (-0.34, -0.94, 0.0), rx=0.068, ry=0.068, thickness=0.014)
    eye_objs = make_eye_set(
        "Squid_Eye",
        mats,
        left_loc=(+0.150, -0.242, 0.875),
        right_loc=(-0.150, -0.242, 0.875),
        radius=0.056,
        style="slit",
        brow=True,
        brow_angle_deg=20.0,
        highlight=True,
        sclera_outline=0.18,
    )
    beak = make_horn_or_fang(
        "Squid_Beak",
        mats["Mat_Dark"],
        (0.0, -0.15, 0.68),
        (0.0, -0.07, -0.12),
        base_r=0.052,
        tip_r=0.006,
        curve_mid=(0.0, -0.04, 0.0),
        segs=7,
        steps=4,
        outline_weight=0.72,
    )

    # 2. SIX Writhing Tapered Arms (`k=1,2,3,5,6,7`) + TWO Long Whipping Spear-Club Tentacles (`k=0,4`)!
    tent_groups = []
    joints = {
        "Root": ((0.0, 0.0, 0.24), (0.0, 0.0, 0.40)),
        "Mantle": ((0.0, 0.0, 0.72), (0.0, 0.0, 1.38)),
    }
    whip_configs = {
        0: (+1.0, [(+0.18, -0.04, 0.68), (+0.48, -0.10, 0.62), (+0.66, -0.14, 0.44), (+0.58, -0.18, 0.28)]),
        4: (-1.0, [(-0.18, -0.04, 0.68), (-0.48, -0.10, 0.62), (-0.66, -0.14, 0.44), (-0.58, -0.18, 0.28)]),
    }
    arm_angles = [0, 0.55, 1.35, 2.25, 0, 3.95, 4.85, 5.72]
    for k in range(8):
        if k in whip_configs:
            sx, pts = whip_configs[k]
            whip = make_tube(
                f"Squid_Whip_{k}",
                mats["Mat_Secondary"],
                pts,
                [0.048, 0.036, 0.028, 0.024],
                segs=8,
                smooth_subdivs=1,
                outline_weight=root_fade_weight(pts[0], 0.02, 0.08),
            )
            club = make_extruded_poly(
                f"Squid_SpearClub_{k}",
                mats["Mat_Secondary"],
                [(0.0, +0.07), (+0.075, -0.02), (0.0, -0.15), (-0.075, -0.02)],
                depth=0.034,
                plane="XZ",
                loc=pts[-1],
                rot=(0.0, sx * 0.35, 0.0),
                bevel=0.006,
                outline_weight=0.90,
            )
            club_dot = make_surface_disc(f"Squid_ClubDot_{k}", mats["Mat_Accent"], (pts[-1][0], pts[-1][1] - 0.020, pts[-1][2] - 0.02), (0.0, -1.0, 0.0), rx=0.026, ry=0.032)
            tent_groups.append((k, [whip, club, club_dot]))
            joints[f"Tent_{k}_0"] = (pts[0], pts[2])
            joints[f"Tent_{k}_1"] = (pts[2], pts[3])
        else:
            ang = arm_angles[k]
            ca, sa = math.cos(ang), math.sin(ang)
            pts = [
                (ca * 0.14, sa * 0.12, 0.66),
                (ca * 0.25, sa * 0.20, 0.48),
                (ca * 0.18, sa * 0.16, 0.35),
                (ca * 0.26, sa * 0.22, 0.24),
            ]
            t_mesh, suckers = make_suckered_tentacle(
                f"Squid_Arm_{k}",
                mats["Mat_Secondary"] if sa < 0 else mats["Mat_PrimaryDark"],
                mats["Mat_Accent"],
                None,
                pts,
                [0.054, 0.042, 0.030, 0.014],
                lambda p, t, ca=ca, sa=sa: Vector((-ca * 0.5, -0.8 if sa < 0 else +0.6, -0.2)),
                sucker_ts=(0.35, 0.65),
                segs=7,
                sucker_scale=0.92,
                root_anchor=pts[0],
            )
            tent_groups.append((k, [t_mesh, *suckers]))
            joints[f"Tent_{k}_0"] = (pts[0], pts[2])
            joints[f"Tent_{k}_1"] = (pts[2], pts[3])

    arm_obj = build_enemy_armature("cephalopod", name="NightmareSquid_Armature", joints=joints, hover=True)
    bind_rigid([mantle, arrow_fins, fore_ridge, back_ridge, crown_gem, collar, ring_l, ring_r, sock_l, sock_r, *eye_objs, beak], arm_obj, "Mantle")
    for k, objs in tent_groups:
        for o in objs:
            bind_chain(o, arm_obj, ["Mantle", f"Tent_{k}_0", f"Tent_{k}_1"], softness=0.22)

    bake_enemy_animations(arm_obj, body_plan="cephalopod", hover=True, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 12. GOBLIN SABOTEUR (`goblin-saboteur.glb`, `biped_chibi`, grounded, targetH ~1.32)
# ============================================================================

def build_goblin_saboteur(out_path):
    """
    Mischievous emerald goblin tinker matching `GoblinSaboteurRig` + brief:
    huge horizontal pointed green ears (with brass hoop earring), brass welding goggles
    with sky-blue glass lenses & crimson bandana strap, hooked goblin nose, jagged grin,
    leather vest with brass bandolier & rear dynamite backpack, steel open-jaw wrench (R),
    and chunky round lit cast-iron bomb with blazing star-spark fuse (L)!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#16A34A",       # Emerald goblin skin
        "Mat_PrimaryDark": "#15803D",   # Deep green inner ears, nose & shadow skin
        "Mat_Secondary": "#78350F",     # Brown leather tinker vest, boots & demo pack
        "Mat_Armor": "#CBD5E1",         # Gleaming steel open-jaw wrench
        "Mat_Detail": "#F59E0B",        # Brass goggles rims, buckle, bandolier & earring
        "Mat_Detail2": "#38BDF8",       # Sky-blue glass goggle lenses
        "Mat_Accent": "#EF4444",        # Red bandana strap, bomb danger stripe & dynamite sticks
        "Mat_Dark": "#27272A",          # Cast-iron round bomb & dark leather soles
        "Mat_Glow": "#FFDE00",          # Blazing yellow fuse spark star
        "Mat_Glow2": "#FF9538",         # Warm orange spark halo
        "Mat_Bone": "#FFFFFF",          # Jagged goblin teeth
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#FACC15",
        "Mat_EyePupil": "#1A120E",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Grounded Chunky Leather Tinker Boots (`Leg_L`, `Leg_R`, z = 0.002)
    def _boot(tag, sx):
        return [
            make_cylinder(f"Goblin_Leg_{tag}", mats["Mat_Primary"], loc=(sx * 0.145, 0.0, 0.21), r_bot=0.062, r_top=0.072, depth=0.16, segs=10),
            make_ellipsoid(f"Goblin_Boot_{tag}", mats["Mat_Secondary"], loc=(sx * 0.150, -0.04, 0.065), radii=(0.088, 0.135, 0.064), cuts=2, deform_fn=lambda p, d: Vector((p.x, p.y, max(-0.062, p.z)))),
            make_cylinder(f"Goblin_BootCuff_{tag}", mats["Mat_Dark"], loc=(sx * 0.150, -0.01, 0.132), r_bot=0.078, r_top=0.082, depth=0.045, segs=10, outline_weight=0.70),
        ]

    leg_l_objs = _boot("L", +1.0)
    leg_r_objs = _boot("R", -1.0)

    # 2. Leather Tinker Vest Torso (`Pelvis` / `Spine`) + Brass Bandolier + Demolition Backpack!
    torso = make_lathe(
        "Goblin_Vest",
        mats["Mat_Secondary"],
        [(0.18, 0.24), (0.24, 0.34), (0.25, 0.48), (0.22, 0.64), (0.16, 0.74)],
        loc=(0.0, 0.0, 0.0),
        segs=16,
        sx=1.02,
        sy=0.88,
    )
    chest_v = make_extruded_poly("Goblin_ChestV", mats["Mat_PrimaryDark"], [(-0.08, 0.06), (+0.08, 0.06), (0.0, -0.09)], depth=0.025, plane="XZ", loc=(0.0, -0.205, 0.64), bevel=0.004, outline_weight=0.40)
    belt = make_cylinder("Goblin_Belt", mats["Mat_Dark"], loc=(0.0, 0.0, 0.36), r_bot=0.258, r_top=0.258, depth=0.065, scale=(1.02, 0.89, 1.0), segs=16, outline_weight=0.72)
    buckle = make_box("Goblin_Buckle", mats["Mat_Detail"], loc=(0.0, -0.235, 0.36), size=(0.115, 0.042, 0.082), bevel=0.008, outline_weight=0.68)
    bandolier = make_tube(
        "Goblin_Bandolier",
        mats["Mat_Detail"],
        [(-0.15, -0.17, 0.70), (-0.04, -0.22, 0.56), (+0.11, -0.21, 0.42), (+0.20, -0.04, 0.38)],
        0.022,
        segs=7,
        outline_weight=0.55,
    )
    # Demolition Backpack on BACK (`+Y`) packed with red dynamite sticks & sparking fuse!
    pack_box = make_box("Goblin_DemoPack", mats["Mat_Secondary"], loc=(0.0, +0.265, 0.52), size=(0.30, 0.17, 0.30), bevel=0.024)
    pack_flap = make_box("Goblin_PackFlap", mats["Mat_Dark"], loc=(0.0, +0.285, 0.62), size=(0.31, 0.15, 0.085), bevel=0.014, outline_weight=0.68)
    pack_dyn = [
        make_cylinder(f"Goblin_PackDyn_{i}", mats["Mat_Accent"], loc=(-0.06 + i * 0.06, +0.27, 0.74), r_bot=0.028, r_top=0.028, depth=0.18, rot=(0.14, -0.1 + i * 0.1, 0.0), segs=9)
        for i in range(3)
    ]

    # 3. Angular Mischievous Emerald Goblin Head (`Head`) + Huge Pointed Ears (`Ear_L/R`) + Brass Goggles!
    head = make_ellipsoid(
        "Goblin_Head",
        mats["Mat_Primary"],
        loc=(0.0, -0.02, 0.99),
        radii=(0.255, 0.235, 0.235),
        cuts=3,
        deform_fn=lambda p, d: Vector((p.x * (0.90 if d.z < -0.35 else 1.04), p.y, p.z)),
    )
    # Huge pointed horizontal goblin ears (`Ear_L` gets brass hoop earring!)
    ear_pts = [(0.0, +0.06), (0.34, +0.16), (0.20, -0.06), (0.0, -0.09)]
    ear_l = make_extruded_poly("Goblin_Ear_L", mats["Mat_Primary"], ear_pts, depth=0.056, plane="XZ", loc=(+0.21, -0.01, 1.01), rot=(0.0, 0.0, +0.18), bevel=0.012, outline_weight=root_fade_weight((+0.21, -0.01, 1.01), 0.02, 0.09))
    ear_in_l = make_extruded_poly("Goblin_EarIn_L", mats["Mat_PrimaryDark"], [(0.04, +0.03), (0.24, +0.10), (0.14, -0.03)], depth=0.020, plane="XZ", loc=(+0.21, -0.036, 1.01), rot=(0.0, 0.0, +0.18), bevel=0.0, outline_weight=0.0)
    ear_ring_l = make_tube(
        "Goblin_Earring_L",
        mats["Mat_Detail"],
        [(+0.39 + 0.032 * math.cos(a), -0.02, 0.93 + 0.032 * math.sin(a)) for a in [k * math.tau / 10 for k in range(10)]],
        0.012,
        segs=6,
        closed=True,
        outline_weight=0.65,
    )
    ear_r = mirror_x(ear_l, "Goblin_Ear_R")
    ear_in_r = mirror_x(ear_in_l, "Goblin_EarIn_R")

    # Crimson saboteur bandana strap + chunky brass welding goggles with sky-blue lenses on forehead!
    strap = make_lathe(
        "Goblin_BandanaStrap",
        mats["Mat_Accent"],
        [(0.242, 1.075), (0.264, 1.115), (0.258, 1.168), (0.232, 1.195)],
        loc=(0.0, -0.02, 0.0),
        segs=20,
        sx=1.02,
        sy=0.94,
        cap_bottom=False,
        cap_top=False,
        outline_weight=0.88,
    )
    strap_knot = make_uv_sphere("Goblin_StrapKnot", mats["Mat_Accent"], loc=(0.0, +0.235, 1.13), r=0.048, segs=10, rings=7)
    strap_tail = make_tube("Goblin_StrapTail", mats["Mat_Accent"], [(0.0, +0.255, 1.12), (+0.08, +0.34, 1.00)], [0.030, 0.018], segs=7, scale_xy=(1.2, 0.45))

    goggles = []
    for side_tag, sx in (("L", +1.0), ("R", -1.0)):
        gx, gy, gz = sx * 0.112, -0.235, 1.135
        g_rot = (math.radians(82.0), 0.0, math.radians(-sx * 14.0))
        g_nrm = (Euler(g_rot, "XYZ").to_matrix() @ Vector((0.0, 0.0, 1.0))).normalized()
        goggles.append(make_cylinder(f"Goblin_GoggleRim_{side_tag}", mats["Mat_Detail"], loc=(gx, gy, gz), r_bot=0.084, r_top=0.080, depth=0.068, rot=g_rot, segs=14, bevel=0.008, outline_weight=0.85))
        goggles.append(make_cylinder(f"Goblin_GoggleLens_{side_tag}", mats["Mat_Detail2"], loc=Vector((gx, gy, gz)) + g_nrm * 0.024, r_bot=0.056, r_top=0.056, depth=0.028, rot=g_rot, segs=12, outline_weight=0.0))
        goggles.append(make_uv_sphere(f"Goblin_GoggleGlint_{side_tag}", mats["Mat_Bone"], loc=Vector((gx - 0.020, gy, gz + 0.020)) + g_nrm * 0.038, r=0.016, segs=7, rings=5, outline_weight=0.0))

    # Hooked pointy goblin nose, sneaky golden eyes, and curved jagged mischievous goblin grin!
    nose = make_horn_or_fang("Goblin_Nose", mats["Mat_PrimaryDark"], (0.0, -0.235, 0.96), (0.0, -0.105, -0.055), base_r=0.044, tip_r=0.014, curve_mid=(0.0, -0.03, +0.025), segs=8, steps=4, outline_weight=0.82)
    eye_objs = make_eye_set("Goblin_Eye", mats, left_loc=(+0.108, -0.235, 0.995), right_loc=(-0.108, -0.235, 0.995), radius=0.052, style="angry", brow=True, brow_angle_deg=20.0, highlight=True, sclera_outline=0.25)
    grin_bar = make_tube(
        "Goblin_GrinCavity",
        mats["Mat_Ink"],
        [(-0.115, -0.215, 0.888), (-0.055, -0.236, 0.865), (0.0, -0.242, 0.858), (+0.055, -0.236, 0.865), (+0.115, -0.215, 0.888)],
        [0.016, 0.024, 0.028, 0.024, 0.016],
        segs=7,
        outline_weight=0.0,
    )
    grin_lines = [
        make_horn_or_fang(
            f"Goblin_Tooth_{i}",
            mats["Mat_Bone"],
            (tx, -0.242 + 0.015 * abs(tx / 0.09), 0.885 - 0.008 * abs(tx / 0.09)),
            (0.0, -0.006, -0.042),
            base_r=0.016,
            tip_r=0.002,
            curve_mid=(0.0, 0.0, 0.0),
            segs=5,
            steps=2,
            outline_weight=0.25,
        )
        for i, tx in enumerate((-0.072, -0.036, 0.0, +0.036, +0.072))
    ]

    # 4. Left Arm (`Arm_L`): Holding a CHUNKY ROUND LIT CAST-IRON BOMB with blazing star-spark fuse!
    arm_l_tube = make_tube("Goblin_Arm_L", mats["Mat_Primary"], [(+0.23, -0.02, 0.64), (+0.38, -0.12, 0.56), (+0.44, -0.26, 0.62)], [0.062, 0.052, 0.054], segs=9, smooth_subdivs=1, outline_weight=root_fade_weight((+0.23, -0.02, 0.64), 0.02, 0.08))
    hand_l = make_uv_sphere("Goblin_Hand_L", mats["Mat_Primary"], loc=(+0.44, -0.27, 0.62), r=0.064, segs=10, rings=7)
    bomb_ball = make_uv_sphere("Goblin_Bomb", mats["Mat_Dark"], loc=(+0.47, -0.30, 0.77), r=0.142, segs=14, rings=10)
    bomb_band = make_cylinder("Goblin_BombBand", mats["Mat_Accent"], loc=(+0.47, -0.30, 0.77), r_bot=0.146, r_top=0.146, depth=0.042, segs=14, outline_weight=0.45)
    bomb_cap = make_cylinder("Goblin_BombCap", mats["Mat_Detail"], loc=(+0.47, -0.30, 0.915), r_bot=0.048, r_top=0.042, depth=0.055, segs=10)
    bomb_fuse = make_tube("Goblin_BombFuse", mats["Mat_Secondary"], [(+0.47, -0.30, 0.94), (+0.52, -0.32, 1.03), (+0.59, -0.34, 1.05)], [0.016, 0.014, 0.012], segs=6, smooth_subdivs=1)
    bomb_spark_out = make_extruded_poly("Goblin_SparkOut", mats["Mat_Glow2"], star_pts(0.095, 0.038, tips=6), depth=0.032, plane="XZ", loc=(+0.60, -0.34, 1.06), bevel=0.004, outline_weight=0.65)
    bomb_spark_in = make_extruded_poly("Goblin_SparkIn", mats["Mat_Glow"], star_pts(0.062, 0.024, tips=6), depth=0.040, plane="XZ", loc=(+0.60, -0.34, 1.06), bevel=0.0, outline_weight=0.0)

    # 5. Right Arm (`Arm_R`): Brandishing a gleaming STEEL OPEN-JAW WRENCH!
    arm_r_tube = make_tube("Goblin_Arm_R", mats["Mat_Primary"], [(-0.23, -0.02, 0.64), (-0.38, -0.10, 0.56), (-0.44, -0.24, 0.60)], [0.062, 0.052, 0.054], segs=9, smooth_subdivs=1, outline_weight=root_fade_weight((-0.23, -0.02, 0.64), 0.02, 0.08))
    hand_r = make_uv_sphere("Goblin_Hand_R", mats["Mat_Primary"], loc=(-0.44, -0.25, 0.60), r=0.064, segs=10, rings=7)
    wrench_shaft = make_box("Goblin_WrenchShaft", mats["Mat_Armor"], loc=(-0.47, -0.28, 0.72), size=(0.048, 0.032, 0.34), rot=(0.0, +0.20, 0.0), bevel=0.007)
    wrench_jaw_pts = [(-0.085, 0.00), (-0.095, +0.11), (-0.038, +0.12), (-0.035, +0.05), (+0.035, +0.05), (+0.038, +0.12), (+0.095, +0.11), (+0.085, 0.00), (+0.042, -0.05), (-0.042, -0.05)]
    wrench_head = make_extruded_poly("Goblin_WrenchHead", mats["Mat_Armor"], wrench_jaw_pts, depth=0.036, plane="XZ", loc=(-0.50, -0.28, 0.89), rot=(0.0, +0.20, 0.0), bevel=0.006)

    arm_obj = build_enemy_armature(
        "biped_chibi",
        name="GoblinSaboteur_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            "Pelvis": ((0.0, 0.0, 0.24), (0.0, 0.0, 0.44)),
            "Spine": ((0.0, 0.0, 0.44), (0.0, 0.0, 0.76)),
            "Head": ((0.0, -0.02, 0.76), (0.0, -0.02, 1.24)),
            "Ear_L": ((+0.22, -0.01, 1.01), (+0.52, -0.01, 1.12)),
            "Ear_R": ((-0.22, -0.01, 1.01), (-0.52, -0.01, 1.12)),
            "Arm_L": ((+0.23, -0.02, 0.64), (+0.45, -0.28, 0.62)),
            "Arm_R": ((-0.23, -0.02, 0.64), (-0.45, -0.25, 0.60)),
            "Leg_L": ((+0.15, 0.0, 0.24), (+0.15, -0.04, 0.02)),
            "Leg_R": ((-0.15, 0.0, 0.24), (-0.15, -0.04, 0.02)),
        },
        hover=False,
    )

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.20)
    bind_rigid([belt, buckle], arm_obj, "Pelvis")
    bind_rigid([chest_v, bandolier, pack_box, pack_flap, *pack_dyn], arm_obj, "Spine")
    bind_rigid([head, strap, strap_knot, strap_tail, *goggles, nose, *eye_objs, grin_bar, *grin_lines], arm_obj, "Head")
    bind_rigid([ear_l, ear_in_l, ear_ring_l], arm_obj, "Ear_L")
    bind_rigid([ear_r, ear_in_r], arm_obj, "Ear_R")
    bind_rigid([arm_l_tube, hand_l, bomb_ball, bomb_band, bomb_cap, bomb_fuse, bomb_spark_out, bomb_spark_in], arm_obj, "Arm_L")
    bind_rigid([arm_r_tube, hand_r, wrench_shaft, wrench_head], arm_obj, "Arm_R")
    bind_rigid(leg_l_objs, arm_obj, "Leg_L")
    bind_rigid(leg_r_objs, arm_obj, "Leg_R")

    bake_enemy_animations(arm_obj, body_plan="biped_chibi", hover=False, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 13. WICKED IMP (`wicked-imp.glb`, `winged`, hover=True, targetH ~1.36)
# ============================================================================

def build_wicked_imp(out_path):
    """
    Hovering crimson devil imp matching `WickedImpRig`: curved jet-black devil horns,
    pointed devil ears, leathery dark-crimson bat wings, dark loin sash with yellow buckle,
    whipping red tail tipped with black arrow-spade, golden vertical-slit eyes,
    cheeky fanged grin, and gleaming 3-pronged silver pitchfork!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#DC2626",       # Crimson devil imp skin
        "Mat_PrimaryDark": "#991B1B",   # Shadow crimson ears/limbs
        "Mat_Wing": "#7F1D1D",          # Leathery dark-crimson bat wings
        "Mat_Dark": "#1E293B",          # Curved jet-black devil horns, loin sash, spade tail & haft
        "Mat_Accent": "#FFDE00",        # Bright gold sash buckle
        "Mat_Armor": "#E2E8F0",         # Gleaming 3-pronged silver pitchfork
        "Mat_Bone": "#FFFFFF",          # Cheeky white imp fangs
        "Mat_EyeWhite": "#FFFBEB",
        "Mat_EyeIris": "#FACC15",
        "Mat_EyePupil": "#121212",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Hovering Agile Imp Torso (`Pelvis` / `Spine`, z = 0.44..0.90) + Loin Sash & Tucked Legs!
    torso = make_lathe(
        "Imp_Torso",
        mats["Mat_Primary"],
        [(0.15, 0.46), (0.19, 0.56), (0.20, 0.72), (0.17, 0.86), (0.11, 0.92)],
        loc=(0.0, 0.0, 0.0),
        segs=16,
        sx=1.02,
        sy=0.88,
    )
    sash = make_cylinder("Imp_Sash", mats["Mat_Dark"], loc=(0.0, 0.0, 0.56), r_bot=0.205, r_top=0.202, depth=0.088, scale=(1.03, 0.90, 1.0), segs=16, outline_weight=0.75)
    buckle = make_uv_sphere("Imp_Buckle", mats["Mat_Accent"], loc=(0.0, -0.192, 0.56), r=0.044, scale=(1.1, 0.55, 1.1), segs=10, rings=7, outline_weight=0.68)

    leg_l = make_tube("Imp_Leg_L", mats["Mat_Primary"], [(+0.11, -0.02, 0.48), (+0.14, -0.09, 0.36), (+0.12, -0.04, 0.27)], [0.056, 0.046, 0.036], segs=8, outline_weight=root_fade_weight((+0.11, -0.02, 0.48), 0.02, 0.07))
    hoof_l = make_uv_sphere("Imp_Hoof_L", mats["Mat_Dark"], loc=(+0.12, -0.06, 0.265), r=0.044, scale=(0.95, 1.35, 0.72), segs=8, rings=6)
    leg_r = mirror_x(leg_l, "Imp_Leg_R")
    hoof_r = mirror_x(hoof_l, "Imp_Hoof_R")

    # 2. Pointed-Chin Crimson Head (`Head`) + Twin Curved Black Horns + Pointed Ears + Fanged Grin!
    head = make_ellipsoid(
        "Imp_Head",
        mats["Mat_Primary"],
        loc=(0.0, -0.03, 1.08),
        radii=(0.225, 0.205, 0.215),
        cuts=3,
        deform_fn=lambda p, d: Vector((p.x * (0.76 if d.z < -0.45 else 1.02), p.y, p.z * (1.06 if d.z < -0.45 else 1.0))),
    )
    horn_l = make_horn_or_fang(
        "Imp_Horn_L",
        mats["Mat_Dark"],
        (+0.115, -0.01, 1.24),
        (+0.165, +0.06, +0.205),
        base_r=0.044,
        tip_r=0.005,
        curve_mid=(+0.07, +0.02, +0.06),
        segs=9,
        steps=6,
        outline_weight=root_fade_weight((+0.115, -0.01, 1.24), 0.02, 0.07),
    )
    horn_r = mirror_x(horn_l, "Imp_Horn_R")
    ear_l = make_extruded_poly("Imp_Ear_L", mats["Mat_PrimaryDark"], [(0.0, +0.05), (0.18, +0.10), (0.04, -0.08)], depth=0.038, plane="XZ", loc=(+0.19, -0.02, 1.08), bevel=0.007, outline_weight=root_fade_weight((+0.19, -0.02, 1.08), 0.02, 0.07))
    ear_r = mirror_x(ear_l, "Imp_Ear_R")

    eye_objs = make_eye_set("Imp_Eye", mats, left_loc=(+0.095, -0.222, 1.095), right_loc=(-0.095, -0.222, 1.095), radius=0.052, style="slit", brow=True, brow_angle_deg=24.0, highlight=True, sclera_outline=0.22)
    grin_line = make_tube("Imp_Grin", mats["Mat_Ink"], [(-0.11, -0.205, 0.995), (0.0, -0.228, 0.968), (+0.11, -0.205, 0.995)], 0.013, segs=6, outline_weight=0.0)
    fang_l = make_horn_or_fang("Imp_Fang_L", mats["Mat_Bone"], (+0.062, -0.222, 0.988), (0.0, -0.008, -0.052), base_r=0.018, tip_r=0.002, curve_mid=(0.0, 0.0, 0.0), segs=6, steps=3, outline_weight=0.35)
    fang_r = mirror_x(fang_l, "Imp_Fang_R")

    # 3. Leathery Scalloped Dark-Crimson Bat Wings (`Wing_L_0/1`, `Wing_R_0/1`)!
    imp_wing_pts = [
        (0.00, +0.08),
        (0.28, +0.40),
        (0.64, +0.42),
        (0.54, +0.08),
        (0.56, -0.20),
        (0.36, -0.06),
        (0.24, -0.24),
        (0.00, -0.14),
    ]
    wing_l = make_extruded_poly(
        "Imp_Wing_L",
        mats["Mat_Wing"],
        imp_wing_pts,
        depth=0.032,
        plane="XZ",
        loc=(+0.15, +0.10, 0.80),
        bevel=0.006,
        deform_fn=lambda x, y, z: Vector((x, y + 0.18 * (abs(x) / 0.64), z)),
        outline_weight=root_fade_weight((+0.15, +0.10, 0.80), 0.02, 0.10),
    )
    wing_r = mirror_x(wing_l, "Imp_Wing_R")

    # 4. Whipping S-Curved Crimson Devil Tail (`Tail_0/1`) + Sharp Black Arrow-Spade!
    tail_pts = [(0.0, +0.16, 0.52), (+0.22, +0.36, 0.54), (+0.42, +0.30, 0.72), (+0.38, +0.18, 0.94)]
    tail = make_tube("Imp_Tail", mats["Mat_Primary"], tail_pts, [0.040, 0.032, 0.026, 0.022], segs=8, smooth_subdivs=1, outline_weight=root_fade_weight(tail_pts[0], 0.02, 0.08))
    spade = make_extruded_poly(
        "Imp_TailSpade",
        mats["Mat_Dark"],
        [(0.0, +0.12), (+0.075, -0.02), (0.0, +0.015), (-0.075, -0.02)],
        depth=0.026,
        plane="XZ",
        loc=(+0.38, +0.18, 0.96),
        rot=(-0.18, -0.15, 0.0),
        bevel=0.005,
        outline_weight=0.88,
    )

    # 5. Imp Arms + Gleaming 3-Pronged Silver Pitchfork (`Arm_L` extra bone thrusts forward on attack!)
    arm_l = make_tube("Imp_Arm_L", mats["Mat_Primary"], [(+0.18, -0.02, 0.78), (+0.32, -0.14, 0.70), (+0.34, -0.26, 0.72)], [0.048, 0.040, 0.042], segs=8, outline_weight=root_fade_weight((+0.18, -0.02, 0.78), 0.02, 0.07))
    hand_l = make_uv_sphere("Imp_Hand_L", mats["Mat_Primary"], loc=(+0.34, -0.26, 0.72), r=0.050, segs=9, rings=6)
    arm_r = make_tube("Imp_Arm_R", mats["Mat_Primary"], [(-0.18, -0.02, 0.78), (-0.30, -0.14, 0.72), (-0.28, -0.24, 0.64)], [0.048, 0.040, 0.042], segs=8, outline_weight=root_fade_weight((-0.18, -0.02, 0.78), 0.02, 0.07))
    hand_r = make_uv_sphere("Imp_Hand_R", mats["Mat_Primary"], loc=(-0.28, -0.24, 0.64), r=0.050, segs=9, rings=6)

    # Pitchfork gripped firmly by left hand (+0.34, -0.26, 0.72), angled dramatically!
    pf_bot = (+0.18, -0.22, 0.36)
    pf_top = (+0.48, -0.32, 1.04)
    pf_haft = make_tube("Imp_PitchforkHaft", mats["Mat_Dark"], [pf_bot, (+0.34, -0.26, 0.72), pf_top], [0.020, 0.022, 0.022], segs=8)
    pf_cross = make_box("Imp_PitchforkCross", mats["Mat_Armor"], loc=pf_top, size=(0.24, 0.028, 0.034), rot=(0.10, +0.42, 0.0), bevel=0.006)
    pf_dir = (_vec(pf_top) - _vec(pf_bot)).normalized()
    pf_right = pf_dir.cross(Vector((0.0, -1.0, 0.0))).normalized()
    pf_prongs = []
    for pi, off in enumerate((-0.105, 0.0, +0.105)):
        base_p = _vec(pf_top) + pf_right * off
        plen = 0.23 if pi == 1 else 0.19
        pf_prongs.append(
            make_horn_or_fang(
                f"Imp_Prong_{pi}",
                mats["Mat_Armor"],
                base_p,
                pf_dir * plen,
                base_r=0.018,
                tip_r=0.003,
                curve_mid=pf_right * (off * 0.18),
                segs=6,
                steps=4,
                outline_weight=0.80,
            )
        )

    arm_obj = build_enemy_armature(
        "winged",
        name="WickedImp_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.24), (0.0, 0.0, 0.40)),
            "Pelvis": ((0.0, 0.0, 0.46), (0.0, 0.0, 0.64)),
            "Spine": ((0.0, 0.0, 0.64), (0.0, -0.02, 0.90)),
            "Head": ((0.0, -0.02, 0.90), (0.0, -0.03, 1.32)),
            "Wing_L_0": ((+0.15, +0.10, 0.80), (+0.42, +0.18, 0.92)),
            "Wing_L_1": ((+0.42, +0.18, 0.92), (+0.68, +0.26, 0.96)),
            "Wing_R_0": ((-0.15, +0.10, 0.80), (-0.42, +0.18, 0.92)),
            "Wing_R_1": ((-0.42, +0.18, 0.92), (-0.68, +0.26, 0.96)),
            "Leg_L": ((+0.11, -0.02, 0.48), (+0.12, -0.05, 0.26)),
            "Leg_R": ((-0.11, -0.02, 0.48), (-0.12, -0.05, 0.26)),
            "Tail_0": ((0.0, +0.16, 0.52), (+0.24, +0.36, 0.56)),
            "Tail_1": ((+0.24, +0.36, 0.56), (+0.38, +0.18, 0.96)),
        },
        extra_bones=[
            ("Arm_L", "Spine", (+0.18, -0.02, 0.78), (+0.34, -0.26, 0.72)),
            ("Arm_R", "Spine", (-0.18, -0.02, 0.78), (-0.28, -0.24, 0.64)),
        ],
        hover=True,
    )

    def _imp_custom_pose(arm, clip, t):
        ph = t * math.tau
        if clip == "idle":
            _set_world_rot(arm, "Arm_L", rx_deg=-8.0 * math.sin(ph))
            _set_world_rot(arm, "Arm_R", rx_deg=+8.0 * math.sin(ph))
        elif clip == "windup":
            wu = min(1.0, t / 0.55)
            _set_world_rot(arm, "Arm_L", rx_deg=-26.0 * wu, rz_deg=+18.0 * wu)
        elif clip == "attack":
            st = 1.0 if 0.42 <= t <= 0.64 else (0.0 if t < 0.24 else (max(0.0, 1.0 - (t - 0.64) / 0.36) if t > 0.64 else (t - 0.24) / 0.18))
            _set_world_rot(arm, "Arm_L", rx_deg=-28.0 * st, rz_deg=-18.0 * st)
            _set_world_rot(arm, "Arm_R", rx_deg=-22.0 * st)

    bind_chain(torso, arm_obj, ["Pelvis", "Spine"], softness=0.18)
    bind_rigid([sash, buckle], arm_obj, "Pelvis")
    bind_rigid([head, horn_l, horn_r, ear_l, ear_r, *eye_objs, grin_line, fang_l, fang_r], arm_obj, "Head")
    bind_chain(wing_l, arm_obj, ["Wing_L_0", "Wing_L_1"], softness=0.22)
    bind_chain(wing_r, arm_obj, ["Wing_R_0", "Wing_R_1"], softness=0.22)
    bind_rigid([leg_l, hoof_l], arm_obj, "Leg_L")
    bind_rigid([leg_r, hoof_r], arm_obj, "Leg_R")
    bind_chain(tail, arm_obj, ["Pelvis", "Tail_0", "Tail_1"], softness=0.20)
    bind_rigid([spade], arm_obj, "Tail_1")
    bind_rigid([arm_l, hand_l, pf_haft, pf_cross, *pf_prongs], arm_obj, "Arm_L")
    bind_rigid([arm_r, hand_r], arm_obj, "Arm_R")

    bake_enemy_animations(arm_obj, body_plan="winged", hover=True, anim_cfg={"amp": 0.90, "flap_speed": 1.2}, custom_pose_fn=_imp_custom_pose)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 14. CREEPING SHADOW (`creeping-shadow.glb`, `boss_floating`, hover=True, targetH ~1.40)
# ============================================================================

def build_creeping_shadow(out_path):
    """
    Hovering midnight shadow wraith matching `CreepingShadowRig`: flame-crested pitch-indigo
    phantom hood, sweeping violet-rimmed shadow-horn wisps, billowing ragged shroud tapering
    into jagged smoky violet tendrils, lunging jagged shadow claws, SINGLE luminous golden
    vertical-slit Cyclops eye, and jagged glowing golden zigzag grin!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#18181B",       # Pitch-charcoal midnight shadow body
        "Mat_Dark": "#09090B",          # Abyssal shadow hood core
        "Mat_Secondary": "#5B21B6",     # Smoky royal-violet mist shroud & tendrils
        "Mat_Accent": "#8B5CF6",        # Luminous violet shadow-horn & claw edges
        "Mat_Glow": "#FACC15",          # Blazing golden cyclops eye & jagged zigzag grin!
        "Mat_Glow2": "#A855F7",         # Orbiting phantom mist sparks
        "Mat_EyeWhite": "#FEF9C3",
        "Mat_EyeIris": "#FACC15",
        "Mat_EyePupil": "#09090B",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Billowing Ragged Phantom Shroud tapering into jagged smoky violet tendrils (`z = 0.24..0.96`)
    shroud_prof = [
        (0.32, 0.30),
        (0.30, 0.46),
        (0.27, 0.64),
        (0.28, 0.80),
        (0.24, 0.94),
    ]
    shroud = make_lathe(
        "Shadow_Shroud",
        mats["Mat_Primary"],
        shroud_prof,
        loc=(0.0, 0.0, 0.0),
        segs=20,
        sx=1.02,
        sy=0.88,
        cap_bottom=False,
        deform_fn=lambda x, y, z, ang: Vector((
            x * (1.0 + 0.12 * math.cos(ang * 6.0)),
            y * (1.0 + 0.10 * math.cos(ang * 6.0)) + 0.08 * max(0.0, (0.56 - z) / 0.26),
            z - 0.105 * max(0.0, (0.52 - z) / 0.22) * (0.5 + 0.5 * math.cos(ang * 7.0)),
        )),
    )
    # Smoky royal-violet inner mist core & swirling lower shadow tendril ring!
    mist_core = make_lathe(
        "Shadow_MistCore",
        mats["Mat_Secondary"],
        [(0.34, 0.27), (0.31, 0.38), (0.22, 0.54), (0.16, 0.72)],
        loc=(0.0, +0.02, 0.0),
        segs=16,
        deform_fn=lambda x, y, z, ang: Vector((
            x * (1.0 + 0.16 * math.sin(ang * 5.0)),
            y * (1.0 + 0.16 * math.sin(ang * 5.0)),
            z - 0.06 * max(0.0, (0.42 - z) / 0.15) * math.cos(ang * 5.0),
        )),
        outline_weight=0.78,
    )
    # Orbiting floating phantom shadow wisps flanking the lower mist!
    wisp_l = make_uv_sphere("Shadow_Wisp_L", mats["Mat_Accent"], loc=(+0.44, -0.02, 0.44), r=0.048, segs=10, rings=7, outline_weight=0.72)
    wisp_r = make_uv_sphere("Shadow_Wisp_R", mats["Mat_Glow2"], loc=(-0.44, +0.04, 0.50), r=0.042, segs=10, rings=7, outline_weight=0.72)

    # 2. Flame-Crested Peaked Shadow Hood (`Head`, `z = 0.86..1.40`) + Twin Sweeping Horn Wisps!
    hood = make_ellipsoid(
        "Shadow_Hood",
        mats["Mat_Dark"],
        loc=(0.0, -0.02, 1.06),
        radii=(0.285, 0.255, 0.255),
        cuts=3,
        deform_fn=lambda p, d: Vector((p.x * (0.84 if d.z > 0.35 else 1.02), p.y + 0.08 * max(0.0, d.z), p.z)),
    )
    # Jagged flame-crest tips licking up from crown of shadow head!
    flame_c = make_horn_or_fang("Shadow_FlameC", mats["Mat_Dark"], (0.0, +0.02, 1.24), (-0.04, +0.10, +0.20), base_r=0.095, tip_r=0.008, curve_mid=(+0.04, +0.04, +0.08), segs=9, steps=5, outline_weight=0.90)
    flame_l = make_horn_or_fang("Shadow_FlameL", mats["Mat_Secondary"], (+0.11, +0.04, 1.22), (+0.10, +0.12, +0.16), base_r=0.062, tip_r=0.006, curve_mid=(+0.04, +0.02, +0.06), segs=8, steps=4, outline_weight=0.85)
    flame_r = mirror_x(flame_l, "Shadow_FlameR")

    # Sweeping curved violet-rimmed shadow-horn wisps framing the head silhouette!
    horn_wisp_l = make_horn_or_fang("Shadow_HornWisp_L", mats["Mat_Accent"], (+0.23, -0.02, 1.02), (+0.24, +0.06, +0.26), base_r=0.056, tip_r=0.006, curve_mid=(+0.14, +0.02, +0.04), segs=8, steps=6, outline_weight=root_fade_weight((+0.23, -0.02, 1.02), 0.02, 0.09))
    horn_wisp_r = mirror_x(horn_wisp_l, "Shadow_HornWisp_R")

    # Luminous violet aura + fierce violet brow flare + SINGLE GIANT Glowing Golden Vertical-Slit Cyclops Eye!
    eye_aura = make_surface_disc("Shadow_EyeAura", mats["Mat_Secondary"], (0.0, -0.264, 1.08), (0.0, -1.0, 0.0), rx=0.148, ry=0.132, thickness=0.014)
    eye_brow_glow = make_tube("Shadow_EyeBrowGlow", mats["Mat_Accent"], [(-0.125, -0.266, 1.185), (0.0, -0.280, 1.148), (+0.125, -0.266, 1.185)], [0.012, 0.018, 0.012], segs=6, outline_weight=0.0)
    eye_objs = make_eye_set(
        "Shadow_Eye",
        mats,
        left_loc=(0.0, -0.276, 1.08),
        radius=0.092,
        style="slit",
        brow=False,
        highlight=True,
        sclera_outline=0.0,
        cyclops=True,
    )
    eye_objs.append(eye_brow_glow)
    # Jagged glowing golden zigzag shadow grin (`outline_weight=0.0`)!
    grin_pts = [
        (-0.155, -0.250, 0.935),
        (-0.095, -0.268, 0.905),
        (-0.045, -0.275, 0.942),
        (0.000, -0.278, 0.895),
        (+0.045, -0.275, 0.942),
        (+0.095, -0.268, 0.905),
        (+0.155, -0.250, 0.935),
    ]
    grin = make_tube("Shadow_ZigzagGrin", mats["Mat_Glow"], grin_pts, 0.015, segs=6, outline_weight=0.0)

    # 3. Lunging Jagged Violet-Rimmed Shadow Claws (`Arm_L`, `Arm_R`)!
    arm_l_base = make_tube("Shadow_Arm_L", mats["Mat_Dark"], [(+0.24, -0.02, 0.80), (+0.42, -0.16, 0.72), (+0.46, -0.28, 0.68)], [0.072, 0.064, 0.062], segs=8, outline_weight=root_fade_weight((+0.24, -0.02, 0.80), 0.02, 0.08))
    claw_l_pts = [(0.0, +0.06), (+0.22, +0.04), (+0.11, -0.01), (+0.24, -0.06), (+0.10, -0.08), (+0.18, -0.15), (0.0, -0.08)]
    claw_l = make_extruded_poly("Shadow_Claw_L", mats["Mat_Accent"], claw_l_pts, depth=0.036, plane="XZ", loc=(+0.44, -0.30, 0.68), rot=(0.0, +0.18, -0.45), bevel=0.006, outline_weight=0.88)
    arm_l_objs = [arm_l_base, claw_l]
    arm_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in arm_l_objs]

    arm_obj = build_enemy_armature(
        "boss_floating",
        name="CreepingShadow_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.24), (0.0, 0.0, 0.40)),
            "Body": ((0.0, 0.0, 0.56), (0.0, 0.0, 0.92)),
            "Head": ((0.0, -0.02, 0.92), (0.0, -0.02, 1.38)),
            "Arm_L": ((+0.24, -0.02, 0.80), (+0.52, -0.34, 0.66)),
            "Arm_R": ((-0.24, -0.02, 0.80), (-0.52, -0.34, 0.66)),
            "Cloak_0": ((0.0, +0.04, 0.58), (0.0, +0.08, 0.38)),
            "Cloak_1": ((0.0, +0.08, 0.38), (0.0, +0.12, 0.22)),
        },
        hover=True,
    )

    bind_chain(shroud, arm_obj, ["Body", "Cloak_0", "Cloak_1"], softness=0.25)
    bind_chain(mist_core, arm_obj, ["Body", "Cloak_0", "Cloak_1"], softness=0.25)
    bind_rigid([wisp_l, wisp_r], arm_obj, "Cloak_0")
    bind_rigid([hood, flame_c, flame_l, flame_r, horn_wisp_l, horn_wisp_r, eye_aura, *eye_objs, grin], arm_obj, "Head")
    bind_rigid(arm_l_objs, arm_obj, "Arm_L")
    bind_rigid(arm_r_objs, arm_obj, "Arm_R")

    bake_enemy_animations(arm_obj, body_plan="boss_floating", hover=True, anim_cfg={"amp": 0.92})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 15. ONE-EYED TERROR (`one-eyed-terror.glb`, `boss_golem`, grounded, targetH ~1.46)
# ============================================================================

def build_one_eyed_terror(out_path):
    """
    Hulking purple-charcoal / granite Cyclops brute matching `OneEyedTerrorRig` + brief:
    heavy overhanging brow ridge, ONE GIANT expressive blazing crimson Cyclops eye,
    twin curved ivory bull horns, scowling underbite jaw with jutting lower boar-tusks,
    brown leather fur bandolier harness, iron-spiked wooden brute club slung across back,
    massive smashing club-fists, and planted brute legs!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#5C637A",       # Hulking purple-charcoal granite brute hide
        "Mat_PrimaryDark": "#3E4357",   # Deep brow ridge & shadow muscle
        "Mat_Detail": "#8B93AB",        # Lighter granite fists, chest highlights & buckle
        "Mat_Secondary": "#78350F",     # Brown leather fur bandolier & spiked wooden club
        "Mat_Armor": "#CBD5E1",         # Iron club spikes
        "Mat_Bone": "#F8FAFC",          # Curved ivory bull horns & jutting lower boar-tusks
        "Mat_Blush": "#F43F5E",         # Subtle bloodshot eye rim accent
        "Mat_EyeWhite": "#FFFFFF",
        "Mat_EyeIris": "#EF4444",       # Blazing giant crimson Cyclops iris!
        "Mat_EyePupil": "#140808",
        "Mat_EyeHighlight": "#FFFFFF",
        "Mat_Ink": "#231A16",
    })

    # 1. Sturdy Planted Brute Legs (`Leg_L`, `Leg_R`, z = 0.002) & Belt (`Pelvis`)
    pelvis = make_ellipsoid("Cyclops_Pelvis", mats["Mat_PrimaryDark"], loc=(0.0, 0.0, 0.44), radii=(0.32, 0.25, 0.16), cuts=2)
    belt = make_cylinder("Cyclops_Belt", mats["Mat_PrimaryDark"], loc=(0.0, 0.0, 0.46), r_bot=0.335, r_top=0.325, depth=0.10, scale=(1.0, 0.82, 1.0), segs=16)
    buckle = make_uv_sphere("Cyclops_Buckle", mats["Mat_Detail"], loc=(0.0, -0.278, 0.46), r=0.072, scale=(1.1, 0.50, 1.0), segs=12, rings=8, outline_weight=0.72)

    def _brute_leg(tag, sx):
        return [
            make_tube(f"Cyclops_Leg_{tag}", mats["Mat_Primary"], [(sx * 0.20, 0.0, 0.44), (sx * 0.27, -0.02, 0.24), (sx * 0.28, -0.04, 0.08)], [0.130, 0.118, 0.110], segs=10, outline_weight=root_fade_weight((sx * 0.20, 0.0, 0.44), 0.02, 0.10)),
            make_ellipsoid(f"Cyclops_Foot_{tag}", mats["Mat_PrimaryDark"], loc=(sx * 0.28, -0.09, 0.068), radii=(0.125, 0.172, 0.066), cuts=2, deform_fn=lambda p, d: Vector((p.x, p.y, max(-0.064, p.z)))),
        ]

    leg_l_objs = _brute_leg("L", +1.0)
    leg_r_objs = _brute_leg("R", -1.0)

    # 2. Barrel-Chested Muscular Brute Torso (`Spine`) + Fur Bandolier + Back Spiked Wooden Club!
    torso = make_ellipsoid(
        "Cyclops_Torso",
        mats["Mat_Primary"],
        loc=(0.0, 0.0, 0.78),
        radii=(0.39, 0.30, 0.34),
        cuts=3,
        deform_fn=lambda p, d: Vector((p.x * (1.12 if d.z > 0.1 else 0.86), p.y, p.z)),
    )
    bandolier = make_tube(
        "Cyclops_Bandolier",
        mats["Mat_Secondary"],
        [(-0.26, -0.14, 1.00), (-0.08, -0.28, 0.82), (+0.14, -0.28, 0.62), (+0.30, -0.06, 0.50), (+0.22, +0.26, 0.58), (0.0, +0.30, 0.82), (-0.22, +0.22, 0.98)],
        0.046,
        segs=8,
        closed=True,
        scale_xy=(1.35, 0.55),
        outline_weight=0.78,
    )
    # Chunky Iron-Spiked Wooden Brute Club slung diagonally behind shoulder (iconic in all views!)
    club_shaft = make_tube(
        "Cyclops_Club",
        mats["Mat_Secondary"],
        [(-0.28, +0.30, 0.58), (+0.08, +0.32, 0.88), (+0.42, +0.30, 1.18)],
        [0.044, 0.072, 0.118],
        segs=10,
        smooth_subdivs=1,
    )
    club_spikes = [
        make_horn_or_fang("Cyclops_ClubSpk_1", mats["Mat_Armor"], (+0.36, +0.30, 1.24), (+0.08, +0.02, +0.12), base_r=0.028, tip_r=0.004, curve_mid=(0, 0, 0), segs=6, steps=3, outline_weight=0.78),
        make_horn_or_fang("Cyclops_ClubSpk_2", mats["Mat_Armor"], (+0.46, +0.28, 1.12), (+0.12, -0.02, +0.04), base_r=0.028, tip_r=0.004, curve_mid=(0, 0, 0), segs=6, steps=3, outline_weight=0.78),
        make_horn_or_fang("Cyclops_ClubSpk_3", mats["Mat_Armor"], (+0.34, +0.38, 1.10), (+0.04, +0.12, +0.04), base_r=0.026, tip_r=0.004, curve_mid=(0, 0, 0), segs=6, steps=3, outline_weight=0.78),
        make_horn_or_fang("Cyclops_ClubSpk_4", mats["Mat_Armor"], (+0.22, +0.36, 1.00), (+0.02, +0.10, +0.06), base_r=0.024, tip_r=0.004, curve_mid=(0, 0, 0), segs=6, steps=3, outline_weight=0.78),
    ]

    # 3. Heavy Brute Cranium (`Head`), Overhanging Stone Brow, Bull Horns, GIANT CYCLOPS EYE & Boar Tusks!
    head = make_ellipsoid(
        "Cyclops_Head",
        mats["Mat_Primary"],
        loc=(0.0, -0.05, 1.19),
        radii=(0.275, 0.255, 0.255),
        cuts=3,
        deform_fn=lambda p, d: Vector((p.x * (1.08 if d.z < -0.2 else 0.96), p.y, p.z)),
    )
    brow_ridge = make_box(
        "Cyclops_BrowRidge",
        mats["Mat_PrimaryDark"],
        loc=(0.0, -0.275, 1.325),
        size=(0.40, 0.125, 0.085),
        rot=(-0.14, 0.0, 0.0),
        bevel=0.022,
        outline_weight=0.88,
    )
    # Twin curved ivory bull horns sweeping wide & up!
    horn_l = make_horn_or_fang(
        "Cyclops_Horn_L",
        mats["Mat_Bone"],
        (+0.22, -0.02, 1.32),
        (+0.24, -0.04, +0.20),
        base_r=0.062,
        tip_r=0.007,
        curve_mid=(+0.12, -0.03, -0.02),
        segs=10,
        steps=6,
        outline_weight=root_fade_weight((+0.22, -0.02, 1.32), 0.02, 0.09),
    )
    horn_r = mirror_x(horn_l, "Cyclops_Horn_R")

    # ONE GIANT EXPRESSIVE CYCLOPS EYE (`cyclops=True`, `radius=0.112`!) + subtle bloodshot outer rim!
    eye_rim = make_surface_disc("Cyclops_EyeRim", mats["Mat_Blush"], (0.0, -0.292, 1.215), (0.0, -1.0, 0.0), rx=0.122, ry=0.122, thickness=0.016)
    eye_objs = make_eye_set(
        "Cyclops_Eye",
        mats,
        left_loc=(0.0, -0.300, 1.215),
        radius=0.110,
        style="standard",
        brow=False,
        highlight=True,
        sclera_outline=0.22,
        cyclops=True,
    )

    # Wide brute underbite scowl & two large upward-jutting lower ivory boar-tusks!
    jaw_scowl = make_tube("Cyclops_Scowl", mats["Mat_Ink"], [(-0.17, -0.275, 1.035), (0.0, -0.298, 1.062), (+0.17, -0.275, 1.035)], 0.018, segs=6, outline_weight=0.0)
    tusk_l = make_horn_or_fang("Cyclops_Tusk_L", mats["Mat_Bone"], (+0.145, -0.270, 1.035), (+0.038, -0.055, +0.135), base_r=0.034, tip_r=0.004, curve_mid=(+0.025, -0.03, +0.02), segs=8, steps=5, outline_weight=0.80)
    tusk_r = mirror_x(tusk_l, "Cyclops_Tusk_R")

    # 4. Massive Smashing Granite Club-Fists & Heavy Shoulders (`Shoulder_L/R`, `Arm_L/R`)!
    sh_l = make_ellipsoid("Cyclops_Shoulder_L", mats["Mat_Primary"], loc=(+0.44, 0.0, 0.96), radii=(0.175, 0.170, 0.160), cuts=2)
    sh_r = mirror_x(sh_l, "Cyclops_Shoulder_R")

    arm_l_tube = make_tube("Cyclops_Arm_L", mats["Mat_Primary"], [(+0.46, 0.0, 0.92), (+0.58, -0.08, 0.72), (+0.54, -0.24, 0.52)], [0.130, 0.128, 0.142], segs=10, smooth_subdivs=1, outline_weight=root_fade_weight((+0.46, 0.0, 0.92), 0.03, 0.12))
    fist_l = make_box("Cyclops_Fist_L", mats["Mat_Detail"], loc=(+0.54, -0.28, 0.44), size=(0.25, 0.25, 0.22), rot=(-0.15, 0.0, +0.20), bevel=0.040, bevel_segs=2)
    knuck_l = [
        make_box(f"Cyclops_Knuck_L{i}", mats["Mat_PrimaryDark"], loc=(+0.47 + i * 0.068, -0.405, 0.44), size=(0.050, 0.036, 0.110), rot=(0.0, 0.0, +0.20), bevel=0.008, outline_weight=0.45)
        for i in range(3)
    ]
    arm_l_objs = [arm_l_tube, fist_l, *knuck_l]
    arm_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in arm_l_objs]

    arm_obj = build_enemy_armature(
        "boss_golem",
        name="OneEyedTerror_Armature",
        joints={
            "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
            "Pelvis": ((0.0, 0.0, 0.42), (0.0, 0.0, 0.58)),
            "Spine": ((0.0, 0.0, 0.58), (0.0, 0.0, 1.02)),
            "Head": ((0.0, -0.04, 1.02), (0.0, -0.05, 1.44)),
            "Shoulder_L": ((+0.32, 0.0, 0.96), (+0.48, 0.0, 0.96)),
            "Arm_L": ((+0.46, 0.0, 0.92), (+0.54, -0.28, 0.44)),
            "Shoulder_R": ((-0.32, 0.0, 0.96), (-0.48, 0.0, 0.96)),
            "Arm_R": ((-0.46, 0.0, 0.92), (-0.54, -0.28, 0.44)),
            "Leg_L": ((+0.22, 0.0, 0.44), (+0.28, -0.06, 0.02)),
            "Leg_R": ((-0.22, 0.0, 0.44), (-0.28, -0.06, 0.02)),
        },
        hover=False,
    )

    bind_rigid([pelvis, belt, buckle], arm_obj, "Pelvis")
    bind_rigid([torso, bandolier, club_shaft, *club_spikes], arm_obj, "Spine")
    bind_rigid([head, brow_ridge, horn_l, horn_r, eye_rim, *eye_objs, jaw_scowl, tusk_l, tusk_r], arm_obj, "Head")
    bind_rigid([sh_l], arm_obj, "Shoulder_L")
    bind_rigid([sh_r], arm_obj, "Shoulder_R")
    bind_rigid(arm_l_objs, arm_obj, "Arm_L")
    bind_rigid(arm_r_objs, arm_obj, "Arm_R")
    bind_rigid(leg_l_objs, arm_obj, "Leg_L")
    bind_rigid(leg_r_objs, arm_obj, "Leg_R")

    bake_enemy_animations(arm_obj, body_plan="boss_golem", hover=False, anim_cfg={"amp": 0.90})
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# FAMILY REGISTRY — ALL 15 BESPOKE WAVE-2 `bosses` SLUGS
# ============================================================================

BUILDERS = {
    # 6 Iconic Showstopper Bosses
    "ancient-dragon": build_ancient_dragon,
    "the-hydra": build_the_hydra,
    "krakens-grasp": build_krakens_grasp,
    "the-reaper": build_the_reaper,
    "world-eater": build_world_eater,
    "stone-sentinel": build_stone_sentinel,
    # 9 Distinct Aquatic & Arcane Enemies
    "wet-crab": build_wet_crab,
    "lurking-shark": build_lurking_shark,
    "jellyfish": build_jellyfish,
    "abyssal-octopus": build_abyssal_octopus,
    "nightmare-squid": build_nightmare_squid,
    "goblin-saboteur": build_goblin_saboteur,
    "wicked-imp": build_wicked_imp,
    "creeping-shadow": build_creeping_shadow,
    "one-eyed-terror": build_one_eyed_terror,
}

