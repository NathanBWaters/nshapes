#!/usr/bin/env python3
"""
Winged & Avian 3D 2D-Cel Enemy Sculptors for NShapes (11 Bespoke GLBs).

Covers all 11 `winged` family flyers (ALL `hover=True`, opaque pastel cel `Mat_Wing`,
articulated flapping `Wing_L_0/1` & `Wing_R_0/1`, swooping `attack` clips):
  1.  thieving-raven    — Glossy midnight-indigo corvid + stolen gold stopwatch & chain
  2.  magpie            — Crisp black-and-white pied tuxedo + iridescent teal diamond tail + gold coin
  3.  night-owl         — Plump horned barn owl + heart facial disc + huge amber eyes + speckled breast
  4.  wild-goose        — Snow-white chaotic goose + long S-neck + open honking orange bill + webbed feet
  5.  circling-vulture  — Hunched charcoal scavenger + fluffy white neck ruff + bald crimson head + tattered wings
  6.  diving-hawk       — Sleek slate peregrine falcon + swept supersonic wings + barred rust breast & tail
  7.  hunting-eagle     — Majestic dark-chocolate eagle + snow-white hooded head & tail + golden V-brow & talons
  8.  shadow-bat        — Velvety midnight-indigo vampire bat + huge magenta radar ears + scalloped wings + fangs
  9.  prism-moth        — Twilight moth + fluffy lavender collar + feathery gold antennae + stained-glass rainbow wings
  10. swift-bee         — Plump honey-gold & charcoal striped bee + sky-blue veined wings + venomous lime stinger
  11. bumble-bomber     — Chunky striped bumblebee + cast-iron cannonball bomb abdomen + lit sizzling star-spark fuse
"""

import math
import bmesh
from mathutils import Euler, Quaternion, Vector

from enemy_3d_core import (
    MOCHI_INK,
    bake_enemy_animations,
    bind_by_fn,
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
    make_horn_or_fang,
    make_lathe,
    make_material,
    make_palette,
    make_tube,
    make_uv_sphere,
    mirror_x,
    root_fade_weight,
    star_pts,
)


# ============================================================================
# SHARED WINGED SCULPTING, EYE, BEAK, WING, TAIL & SKINNING HELPERS
# ============================================================================

def _smoothstep(x):
    x = max(0.0, min(1.0, float(x)))
    return x * x * (3.0 - 2.0 * x)


def make_surface_eyes(
    prefix,
    mats,
    head_center,
    head_radii,
    eye_x=0.10,
    eye_z_off=0.01,
    radius=0.056,
    brow=True,
    brow_angle_deg=15.0,
    brow_height_mul=0.76,
    iris_scale=0.74,
    dark_mask=False,
    brow_mat=None,
    sclera_outline=0.45,
    extra_push=0.005,
    highlight=True,
):
    """
    Place crisp 2D-cel cartoon eyes flush on the exact front (-Y) surface of an ellipsoid head,
    guaranteeing zero floating and zero buried-skull artifacts at 0 deg, +30 deg, and +90 deg!
    """
    hc = Vector(head_center)
    rx, ry, rz = float(head_radii[0]), float(head_radii[1]), float(head_radii[2])
    ux = max(-0.88, min(0.88, eye_x / rx))
    uz = max(-0.85, min(0.85, eye_z_off / rz))
    uy = -math.sqrt(max(0.08, 1.0 - ux * ux - uz * uz))

    mat_white = mats.get("Mat_EyeWhite") or make_material("Mat_EyeWhite", "#FFFFFF")
    mat_iris = mats.get("Mat_EyeIris") or mats.get("Mat_Accent") or make_material("Mat_EyeIris", "#F59E0B")
    mat_pupil = mats.get("Mat_EyePupil") or make_material("Mat_EyePupil", "#1A120E")
    mat_hi = mats.get("Mat_EyeHighlight") or make_material("Mat_EyeHighlight", "#FFFFFF")
    mat_ink = mats.get("Mat_Ink") or make_material("Mat_Ink", MOCHI_INK)
    effective_brow_mat = brow_mat if brow_mat is not None else (mat_white if dark_mask else mat_ink)

    objs = []
    for tag, side in (("L", +1.0), ("R", -1.0)):
        px = hc.x + side * ux * rx
        py = hc.y + uy * ry
        pz = hc.z + uz * rz
        center = Vector((px, py, pz))

        # Exact outward ellipsoid normal blended gently toward front (-Y) so eyes read cleanly in 0 deg & +30 deg
        raw_n = Vector((side * ux / rx, uy / ry, uz / rz)).normalized()
        eye_fwd = (raw_n * 0.72 + Vector((side * 0.14, -1.0, 0.04)).normalized() * 0.28).normalized()

        eq = Vector((0.0, 0.0, 1.0)).rotation_difference(eye_fwd)
        ee = eq.to_euler("XYZ")
        er = (eq @ Vector((1.0, 0.0, 0.0))).normalized()
        eu = (eq @ Vector((0.0, 1.0, 0.0))).normalized()

        # Subtle dark outline on light faces; crisp rim on dark masks
        sc_out = 0.0 if dark_mask else sclera_outline
        objs.append(
            make_uv_sphere(
                f"{prefix}_Sclera_{tag}",
                mat_white,
                loc=center + eye_fwd * extra_push,
                r=radius,
                scale=(1.0, 1.04, 0.34),
                rot=ee,
                segs=14,
                rings=8,
                outline_weight=sc_out,
            )
        )
        objs.append(
            make_uv_sphere(
                f"{prefix}_Iris_{tag}",
                mat_iris,
                loc=center + eye_fwd * (extra_push + radius * 0.26),
                r=radius * iris_scale,
                scale=(1.0, 1.02, 0.28),
                rot=ee,
                segs=12,
                rings=6,
                outline_weight=0.0,
            )
        )
        objs.append(
            make_uv_sphere(
                f"{prefix}_Pupil_{tag}",
                mat_pupil,
                loc=center + eye_fwd * (extra_push + radius * 0.39),
                r=radius * 0.43,
                scale=(0.98, 1.0, 0.26),
                rot=ee,
                segs=10,
                rings=6,
                outline_weight=0.0,
            )
        )
        if highlight:
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Hi_{tag}",
                    mat_hi,
                    loc=center + eye_fwd * (extra_push + radius * 0.49) - er * (radius * 0.24) + eu * (radius * 0.26),
                    r=radius * 0.24,
                    scale=(1.0, 1.0, 0.24),
                    rot=ee,
                    segs=8,
                    rings=6,
                    outline_weight=0.0,
                )
            )
        if brow:
            ang = math.radians(brow_angle_deg) * side
            bq = eq @ Quaternion((0.0, 0.0, 1.0), ang)
            objs.append(
                make_box(
                    f"{prefix}_Brow_{tag}",
                    effective_brow_mat,
                    loc=center + eu * (radius * brow_height_mul) + eye_fwd * (radius * 0.42),
                    size=(radius * 2.15, radius * 0.34, radius * 0.22),
                    rot=bq.to_euler("XYZ"),
                    bevel=0.002,
                    outline_weight=0.0,
                )
            )
    return objs


def make_hooked_beak(
    prefix,
    mat_base,
    base_loc,
    length=0.22,
    width=0.11,
    height=0.095,
    hook_drop=0.075,
    mat_tip=None,
    tip_start=0.58,
    lower_mat=None,
    open_mouth=False,
    mat_mouth=None,
):
    """
    Build a sculpted 3D avian hooked beak projecting cleanly toward -Y with curved culmen,
    pointed downward hook tip, optional 2-tone tip band, and tucked lower mandible.
    """
    b0 = Vector(base_loc)
    objs = []

    def _build_upper(t0, t1, name_suffix, mat, ow=0.95):
        n_rings = 7
        segs = 10
        bm = bmesh.new()
        rings = []
        for i in range(n_rings):
            t = t0 + (t1 - t0) * (i / float(n_rings - 1))
            y = b0.y - length * t
            # Smooth arching culmen + downward hook drop near tip
            z_center = b0.z - hook_drop * (t ** 2.15)
            rx = max(0.004, width * 0.5 * ((1.0 - t * 0.92) ** 0.82))
            rz_up = max(0.004, height * 0.58 * ((1.0 - t * 0.90) ** 0.78))
            rz_dn = max(0.002, height * 0.16 * (1.0 - t * 0.85))
            ring = []
            for s in range(segs):
                ang = math.tau * s / segs
                ca, sa = math.cos(ang), math.sin(ang)
                px = b0.x + ca * rx
                pz = z_center + (sa * rz_up if sa >= 0.0 else sa * rz_dn)
                ring.append(bm.verts.new((px, y, pz)))
            rings.append(ring)
        for i in range(n_rings - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(segs):
                s2 = (s + 1) % segs
                bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
        # Cap root & tip
        vr = bm.verts.new((b0.x, b0.y - length * t0, b0.z - hook_drop * (t0 ** 2.15)))
        vt = bm.verts.new((b0.x, b0.y - length * t1 - 0.008 * (1.0 if t1 > 0.95 else 0.0), b0.z - hook_drop * (t1 ** 2.15) - 0.010 * (1.0 if t1 > 0.95 else 0.0)))
        for s in range(segs):
            s2 = (s + 1) % segs
            bm.faces.new((rings[0][s2], rings[0][s], vr))
            bm.faces.new((rings[-1][s], rings[-1][s2], vt))
        return finish_bmesh(bm, f"{prefix}_{name_suffix}", mat, outline_weight=ow)

    if mat_tip is not None:
        objs.append(_build_upper(0.0, tip_start + 0.04, "UpperBase", mat_base, ow=root_fade_weight(b0, 0.02, 0.07)))
        objs.append(_build_upper(tip_start, 1.0, "UpperTip", mat_tip, ow=0.95))
    else:
        objs.append(_build_upper(0.0, 1.0, "Upper", mat_base, ow=root_fade_weight(b0, 0.02, 0.07)))

    # Lower mandible (snug tucked under upper beak, or opened slightly)
    lm = lower_mat if lower_mat is not None else mat_base
    lower_len = length * 0.64
    drop_ang = 0.24 if open_mouth else 0.04
    l_pts = [
        (b0.x, b0.y + 0.01, b0.z - height * 0.22),
        (b0.x, b0.y - lower_len * 0.55, b0.z - height * 0.34 - drop_ang * 0.14),
        (b0.x, b0.y - lower_len, b0.z - height * 0.26 - drop_ang * 0.28),
    ]
    objs.append(
        make_tube(
            f"{prefix}_Lower",
            lm,
            l_pts,
            [width * 0.34, width * 0.24, 0.008],
            segs=8,
            scale_xy=(1.15, 0.55),
            outline_weight=0.80,
        )
    )
    if open_mouth and mat_mouth is not None:
        objs.append(
            make_ellipsoid(
                f"{prefix}_MouthIn",
                mat_mouth,
                loc=(b0.x, b0.y - lower_len * 0.42, b0.z - height * 0.26),
                radii=(width * 0.28, lower_len * 0.40, height * 0.22),
                cuts=2,
                outline_weight=0.0,
            )
        )
    return objs


def make_lofted_wing(
    name,
    mat,
    root_loc,
    span,
    stations,
    n_span=9,
    profile_segs=8,
    root_fade=True,
    outline_weight=None,
):
    """
    Build a smooth 3D cambered airfoil wing lofted along +X from `root_loc` with clean spanwise
    edge loops so `Wing_L_0 -> Wing_L_1` bends with zero creases!
    `stations`: list of `(u, y_front, y_back, z_top, z_bot)` sorted from `u=0.0` to `u=1.0`,
    where `y_front` (typically negative) and `y_back` (typically positive) define chord sweep,
    and `z_top` / `z_bot` define wing height & thickness/camber relative to `root_loc`.
    """
    r0 = Vector(root_loc)

    def _interp(u):
        if u <= stations[0][0]:
            return stations[0][1:]
        if u >= stations[-1][0]:
            return stations[-1][1:]
        for k in range(len(stations) - 1):
            u0, yf0, yb0, zt0, zb0 = stations[k]
            u1, yf1, yb1, zt1, zb1 = stations[k + 1]
            if u0 <= u <= u1:
                f = (u - u0) / max(1e-5, u1 - u0)
                return (
                    yf0 + (yf1 - yf0) * f,
                    yb0 + (yb1 - yb0) * f,
                    zt0 + (zt1 - zt0) * f,
                    zb0 + (zb1 - zb0) * f,
                )
        return stations[-1][1:]

    bm = bmesh.new()
    rings = []
    # Cross-section angles in chord-thickness plane (Y-Z)
    for i in range(n_span):
        u = i / float(n_span - 1)
        yf, yb, zt, zb = _interp(u)
        px = r0.x + span * u
        y_mid = 0.5 * (yf + yb)
        y_half = max(0.008, 0.5 * abs(yb - yf))
        z_mid = 0.5 * (zt + zb)
        z_half = max(0.010, 0.5 * abs(zt - zb))
        # Subtle airfoil camber: thicker near front, slightly bowed back
        ring = []
        for s in range(profile_segs):
            ang = math.tau * s / profile_segs
            # cos(ang) goes around Z (height), sin(ang) goes around Y (front-back thickness)
            # Notice for hovering birds facing -Y, wings are oriented mostly in X-Z plane (broad face facing viewer -Y/+Y!)
            ca = math.cos(ang)
            sa = math.sin(ang)
            pz = r0.z + z_mid + ca * z_half
            py = r0.y + y_mid + sa * y_half
            ring.append(bm.verts.new((px, py, pz)))
        rings.append(ring)

    for i in range(n_span - 1):
        r_a, r_b = rings[i], rings[i + 1]
        for s in range(profile_segs):
            s2 = (s + 1) % profile_segs
            bm.faces.new((r_a[s], r_a[s2], r_b[s2], r_b[s]))

    # Rounded root and tip caps
    yf0, yb0, zt0, zb0 = _interp(0.0)
    v_root = bm.verts.new((r0.x - 0.015, r0.y + 0.5 * (yf0 + yb0), r0.z + 0.5 * (zt0 + zb0)))
    yf1, yb1, zt1, zb1 = _interp(1.0)
    v_tip = bm.verts.new((r0.x + span + 0.016, r0.y + 0.5 * (yf1 + yb1), r0.z + 0.5 * (zt1 + zb1)))
    for s in range(profile_segs):
        s2 = (s + 1) % profile_segs
        bm.faces.new((rings[0][s2], rings[0][s], v_root))
        bm.faces.new((rings[-1][s], rings[-1][s2], v_tip))

    if outline_weight is not None:
        ow = outline_weight
    elif root_fade:
        ow = root_fade_weight((r0.x + 0.03, r0.y, r0.z), inner_r=0.03, outer_r=0.11)
    else:
        ow = 1.0
    return finish_bmesh(bm, name, mat, outline_weight=ow)


def make_primary_feathers(
    prefix,
    mat,
    specs,
    outline_weight=0.95,
):
    """
    Build crisp sculpted overlapping primary wingtip feathers (`specs`: list of `(p0, p1, r_base, r_tip, thick_ratio)`).
    Gives avian wings unmistakable 2D-storybook fingered silhouettes!
    """
    objs = []
    for idx, (p0, p1, rb, rt, th) in enumerate(specs):
        v0, v1 = Vector(p0), Vector(p1)
        mid = (v0 + v1) * 0.5 + Vector((0.0, 0.012, 0.010))
        objs.append(
            make_tube(
                f"{prefix}_Prim_{idx}",
                mat,
                [v0, mid, v1],
                [rb, rb * 0.88, rt],
                segs=8,
                scale_xy=(th, 1.0),
                smooth_subdivs=1,
                outline_weight=outline_weight,
            )
        )
    return objs


def skin_wing_group(objs, arm_obj, side, x_mid, blend=0.14, rigid_only=False):
    """
    Skin all meshes of one wing (`side`: 'L' or 'R') with the exact same smoothstep weight
    function along `abs(x)` so main wing, wingbars, facets, and feathers deform in 100% lockstep!
    """
    b0 = f"Wing_{side}_0"
    b1 = f"Wing_{side}_1"
    if rigid_only:
        bind_rigid(objs, arm_obj, b0)
        return

    def _wfn(co):
        ax = abs(co.x)
        w1 = _smoothstep((ax - (x_mid - blend)) / max(1e-4, 2.0 * blend))
        return {b0: 1.0 - w1, b1: w1}

    for o in objs:
        bind_by_fn(o, arm_obj, _wfn)


def make_bird_talons(
    prefix,
    mat_leg,
    mat_claw,
    hip_loc=(+0.12, -0.02, 0.56),
    foot_z=0.33,
    toe_len=0.105,
    toe_r=0.021,
    leg_r=0.026,
    feathered_boot_mat=None,
):
    """Build one sculpted bird leg + 3 forward grasping toes + rear hallux + curved dark claws (on +X side)."""
    hx, hy, hz = hip_loc
    ankle = Vector((hx + 0.01, hy - 0.02, foot_z + 0.05))
    objs = []

    # Leg shaft
    objs.append(
        make_tube(
            f"{prefix}_Leg",
            mat_leg,
            [(hx, hy, hz + 0.04), (hx + 0.005, hy - 0.01, 0.5 * (hz + foot_z + 0.05)), ankle],
            [leg_r * 1.15, leg_r, leg_r * 0.92],
            segs=8,
            outline_weight=root_fade_weight((hx, hy, hz + 0.02), 0.02, 0.07),
        )
    )
    if feathered_boot_mat is not None:
        objs.append(
            make_ellipsoid(
                f"{prefix}_Boot",
                feathered_boot_mat,
                loc=(hx + 0.005, hy - 0.01, foot_z + 0.11),
                radii=(0.068, 0.062, 0.065),
                cuts=2,
                outline_weight=0.85,
            )
        )

    # 3 forward toes fanning cleanly toward -Y and curling slightly downward
    for idx, yaw_deg in enumerate((-26.0, 0.0, +26.0)):
        rad = math.radians(yaw_deg)
        dx = math.sin(rad) * toe_len
        dy = -math.cos(rad) * toe_len
        t_mid = ankle + Vector((dx * 0.55, dy * 0.55, -0.020))
        t_tip = ankle + Vector((dx, dy, -0.055))
        objs.append(
            make_tube(
                f"{prefix}_Toe_{idx}",
                mat_leg,
                [ankle, t_mid, t_tip],
                [toe_r, toe_r * 0.82, toe_r * 0.50],
                segs=7,
                outline_weight=0.85,
            )
        )
        objs.append(
            make_horn_or_fang(
                f"{prefix}_Claw_{idx}",
                mat_claw,
                t_tip - Vector((dx * 0.10, dy * 0.10, -0.005)),
                (dx * 0.34, dy * 0.34, -0.055),
                base_r=toe_r * 0.52,
                tip_r=0.003,
                curve_mid=(0.0, -0.008, -0.008),
                segs=6,
                steps=5,
                outline_weight=0.75,
            )
        )

    # Rear hallux toe for crisp 360-degree profile silhouette
    h_tip = ankle + Vector((0.0, +toe_len * 0.62, -0.038))
    objs.append(
        make_tube(
            f"{prefix}_Hallux",
            mat_leg,
            [ankle, ankle + Vector((0.0, +toe_len * 0.34, -0.015)), h_tip],
            [toe_r * 0.90, toe_r * 0.70, toe_r * 0.42],
            segs=7,
            outline_weight=0.80,
        )
    )
    objs.append(
        make_horn_or_fang(
            f"{prefix}_HalluxClaw",
            mat_claw,
            h_tip,
            (0.0, +0.025, -0.036),
            base_r=toe_r * 0.42,
            tip_r=0.003,
            curve_mid=(0.0, 0.006, -0.005),
            segs=6,
            steps=4,
            outline_weight=0.70,
        )
    )
    return objs


def make_tail_fan(
    prefix,
    mat_main,
    root_loc=(0.0, 0.16, 0.62),
    length=0.40,
    spread_x=0.22,
    drop_z=0.14,
    n_feathers=5,
    feather_w=0.068,
    feather_th=0.022,
    center_long_mul=1.18,
    mat_center=None,
):
    """Build a crisp overlapping fan of sculpted 3D tail feathers sweeping back (+Y) & down (-Z)."""
    r0 = Vector(root_loc)
    objs = []
    for i in range(n_feathers):
        frac = 0.0 if n_feathers == 1 else (i / float(n_feathers - 1)) * 2.0 - 1.0  # -1..+1
        dist_c = abs(frac)
        l_mul = center_long_mul - (center_long_mul - 0.86) * (dist_c ** 1.4)
        fl = length * l_mul
        tx = r0.x + frac * spread_x
        ty = r0.y + fl
        tz = r0.z - drop_z * l_mul + (1.0 - dist_c) * 0.018
        p0 = Vector((r0.x + frac * 0.045, r0.y - 0.03, r0.z))
        pm = Vector((r0.x + frac * spread_x * 0.52, r0.y + fl * 0.52, r0.z - drop_z * l_mul * 0.48 + (1.0 - dist_c) * 0.012))
        p1 = Vector((tx, ty, tz))
        use_mat = mat_center if (mat_center is not None and dist_c < 0.35) else mat_main
        objs.append(
            make_tube(
                f"{prefix}_Feather_{i}",
                use_mat,
                [p0, pm, p1],
                [feather_w * 0.58, feather_w * 0.92, feather_w * 0.36],
                segs=8,
                scale_xy=(1.0, feather_th / max(0.01, feather_w)),
                smooth_subdivs=1,
                outline_weight=root_fade_weight(p0, 0.02, 0.08),
            )
        )
    return objs


def make_ruff_ring(
    prefix,
    mat,
    center=(0.0, -0.02, 0.90),
    rx=0.26,
    ry=0.22,
    n_lobes=10,
    lobe_r=(0.095, 0.085, 0.075),
    z_wave=0.018,
    outline_weight=0.92,
):
    """Build a lush 360-degree scalloped fluffy collar ring (Vulture neck ruff, Moth collar, Bee collar)."""
    cx, cy, cz = center
    objs = []
    for i in range(n_lobes):
        ang = (i / float(n_lobes)) * math.tau
        px = cx + math.cos(ang) * rx
        py = cy + math.sin(ang) * ry
        pz = cz + (z_wave if i % 2 == 0 else -z_wave)
        objs.append(
            make_ellipsoid(
                f"{prefix}_Lobe_{i}",
                mat,
                loc=(px, py, pz),
                radii=lobe_r,
                rot=(0.0, 0.0, ang),
                cuts=2,
                outline_weight=outline_weight,
            )
        )
    return objs


def make_avian_armature(
    name,
    z_pelvis=0.62,
    z_spine=0.80,
    z_head=1.02,
    z_top=1.34,
    head_y=-0.04,
    wing_root=(0.18, 0.02, 0.88),
    wing_mid=(0.52, 0.07, 0.95),
    wing_tip=(0.88, 0.14, 0.90),
    leg_x=0.12,
    leg_y=-0.02,
    leg_top_z=0.58,
    leg_bot_z=0.30,
    tail_root=(0.0, 0.16, 0.64),
    tail_mid=(0.0, 0.38, 0.56),
    tail_tip=(0.0, 0.58, 0.48),
):
    """Build a customized `winged` armature (`hover=True`) tailored precisely to a flyer's proportions."""
    wx0, wy0, wz0 = wing_root
    wx1, wy1, wz1 = wing_mid
    wx2, wy2, wz2 = wing_tip
    joints = {
        "Root": ((0.0, 0.0, 0.28), (0.0, 0.0, 0.44)),
        "Pelvis": ((0.0, 0.02, z_pelvis), (0.0, 0.0, z_spine)),
        "Spine": ((0.0, 0.0, z_spine), (0.0, head_y * 0.5, z_head)),
        "Head": ((0.0, head_y * 0.5, z_head), (0.0, head_y, z_top)),
        "Wing_L_0": ((+wx0, wy0, wz0), (+wx1, wy1, wz1)),
        "Wing_L_1": ((+wx1, wy1, wz1), (+wx2, wy2, wz2)),
        "Wing_R_0": ((-wx0, wy0, wz0), (-wx1, wy1, wz1)),
        "Wing_R_1": ((-wx1, wy1, wz1), (-wx2, wy2, wz2)),
        "Leg_L": ((+leg_x, leg_y, leg_top_z), (+leg_x + 0.01, leg_y - 0.02, leg_bot_z)),
        "Leg_R": ((-leg_x, leg_y, leg_top_z), (-leg_x - 0.01, leg_y - 0.02, leg_bot_z)),
        "Tail_0": (tail_root, tail_mid),
        "Tail_1": (tail_mid, tail_tip),
    }
    return build_enemy_armature("winged", name=name, joints=joints, hover=True)


# ============================================================================
# 1. THIEVING RAVEN (`thieving-raven.glb`)
# ============================================================================

def build_thieving_raven(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#1E1B4B",       # Glossy midnight-indigo plumage
        "Mat_PrimaryDark": "#0F0D2E",   # Deep raven shadow accents
        "Mat_Secondary": "#4338CA",     # Iridescent indigo sheen bars
        "Mat_Belly": "#312E81",         # Ruffled midnight breast ruff
        "Mat_Detail": "#475569",        # Sharp dark slate corvid beak
        "Mat_Detail2": "#FFFBEB",       # Cream stopwatch dial face
        "Mat_Accent": "#F59E0B",        # Stolen gold stopwatch case & chain
        "Mat_Dark": "#1E293B",          # Talons & beak ridge shadow
        "Mat_Glow": "#DC2626",          # Red stopwatch hands
        "Mat_EyeIris": "#F59E0B",       # Fierce amber hunter eyes
    })

    # Plump sleek corvid torso
    body = make_ellipsoid(
        "Raven_Body",
        mats["Mat_Primary"],
        loc=(0.0, 0.01, 0.72),
        radii=(0.24, 0.22, 0.25),
        cuts=3,
    )
    belly_patch = make_ellipsoid(
        "Raven_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.06, 0.69),
        radii=(0.18, 0.175, 0.17),
        cuts=3,
        outline_weight=0.0,
    )
    # Jagged scalloped indigo chest ruff spikes
    ruff_objs = []
    for i, ang_d in enumerate((-48, -24, 0, 24, 48)):
        rad = math.radians(ang_d)
        px = math.sin(rad) * 0.175
        py = -math.cos(rad) * 0.185 - 0.02
        pz = 0.875 - abs(ang_d) * 0.0005
        ruff_objs.append(
            make_horn_or_fang(
                f"Raven_Ruff_{i}",
                mats["Mat_Belly"],
                (px, py, pz + 0.03),
                (px * 0.12, -0.028, -0.105),
                base_r=0.042,
                tip_r=0.006,
                curve_mid=(0.0, -0.014, -0.01),
                segs=7,
                steps=5,
                outline_weight=0.35,
            )
        )
    # Glossy indigo chest sheen accent
    ruff_sheen = make_tube(
        "Raven_RuffSheen",
        mats["Mat_Secondary"],
        [(-0.15, -0.175, 0.855), (0.0, -0.225, 0.835), (+0.15, -0.175, 0.855)],
        [0.014, 0.018, 0.014],
        segs=7,
        smooth_subdivs=2,
        outline_weight=0.0,
    )

    # Head + swept bandit crest + fierce amber eyes + sharp corvid beak
    head_c = Vector((0.0, -0.04, 1.06))
    head_r = (0.215, 0.205, 0.185)
    head = make_ellipsoid("Raven_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)
    # Subtle glossy crown highlight tucked along top-back crest base (not a forehead headband!)
    head_sheen = make_ellipsoid(
        "Raven_HeadSheen",
        mats["Mat_Belly"],
        loc=(0.0, -0.02, 1.225),
        radii=(0.115, 0.115, 0.036),
        cuts=2,
        outline_weight=0.0,
    )
    # 3-feather swept bandit head crest
    crest_objs = [
        make_horn_or_fang(
            "Raven_Crest_C",
            mats["Mat_Primary"],
            (0.0, -0.02, 1.21),
            (0.0, +0.10, +0.145),
            base_r=0.046,
            tip_r=0.006,
            curve_mid=(0.0, 0.01, 0.05),
            segs=8,
            outline_weight=root_fade_weight((0.0, -0.02, 1.21), 0.02, 0.06),
        ),
        make_horn_or_fang(
            "Raven_Crest_L",
            mats["Mat_Primary"],
            (+0.055, -0.03, 1.20),
            (+0.085, +0.08, +0.115),
            base_r=0.036,
            tip_r=0.005,
            curve_mid=(0.02, 0.01, 0.04),
            segs=7,
            outline_weight=root_fade_weight((+0.055, -0.03, 1.20), 0.02, 0.06),
        ),
        make_horn_or_fang(
            "Raven_Crest_R",
            mats["Mat_Primary"],
            (-0.055, -0.03, 1.20),
            (-0.085, +0.08, +0.115),
            base_r=0.036,
            tip_r=0.005,
            curve_mid=(-0.02, 0.01, 0.04),
            segs=7,
            outline_weight=root_fade_weight((-0.055, -0.03, 1.20), 0.02, 0.06),
        ),
    ]
    eyes = make_surface_eyes(
        "Raven_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.105,
        eye_z_off=0.010,
        radius=0.056,
        brow=True,
        brow_angle_deg=18.0,
        brow_height_mul=0.72,
        dark_mask=True,
    )
    beak_objs = make_hooked_beak(
        "Raven_Beak",
        mats["Mat_Detail"],
        base_loc=(0.0, -0.215, 1.015),
        length=0.24,
        width=0.115,
        height=0.095,
        hook_drop=0.058,
        lower_mat=mats["Mat_Dark"],
    )

    # Broad corvid feathered wings (fuller curved airfoil + fingered primaries + glossy covert sheen!)
    wing_stations = [
        (0.00, -0.055, +0.060, +0.13, -0.14),
        (0.25, -0.040, +0.070, +0.23, -0.17),
        (0.55, -0.015, +0.092, +0.22, -0.16),
        (0.82, +0.015, +0.118, +0.14, -0.10),
        (1.00, +0.050, +0.138, +0.05, -0.04),
    ]
    w_l_main = make_lofted_wing(
        "Raven_WingMain_L",
        mats["Mat_Primary"],
        root_loc=(+0.16, 0.03, 0.84),
        span=0.68,
        stations=wing_stations,
        n_span=9,
    )
    w_l_prims = make_primary_feathers(
        "Raven_WingPrim_L",
        mats["Mat_Primary"],
        [
            ((+0.74, 0.09, 0.92), (+0.98, 0.14, 0.92), 0.052, 0.010, 0.42),
            ((+0.70, 0.10, 0.84), (+0.94, 0.15, 0.79), 0.050, 0.010, 0.42),
            ((+0.62, 0.09, 0.77), (+0.84, 0.14, 0.69), 0.048, 0.010, 0.42),
            ((+0.50, 0.08, 0.73), (+0.70, 0.13, 0.63), 0.046, 0.010, 0.44),
        ],
    )
    # Glossy indigo covert panel hugging front & back of upper wing cleanly
    sheen_stations = [
        (0.00, -0.052, +0.068, +0.11, +0.01),
        (0.50, -0.030, +0.088, +0.18, +0.02),
        (1.00, +0.005, +0.112, +0.10, +0.02),
    ]
    w_l_sheen = make_lofted_wing(
        "Raven_WingSheen_L",
        mats["Mat_Belly"],
        root_loc=(+0.23, 0.03, 0.86),
        span=0.46,
        stations=sheen_stations,
        n_span=6,
        root_fade=False,
        outline_weight=0.0,
    )
    wing_l_objs = [w_l_main, *w_l_prims, w_l_sheen]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Wedge-fanned ruffled tail
    tail_objs = make_tail_fan(
        "Raven_Tail",
        mats["Mat_Primary"],
        root_loc=(0.0, 0.16, 0.62),
        length=0.40,
        spread_x=0.22,
        drop_z=0.14,
        n_feathers=5,
        feather_w=0.068,
        center_long_mul=1.18,
    )
    tail_sheen_l = make_tube(
        "Raven_TailSheen_L",
        mats["Mat_Secondary"],
        [(+0.05, 0.21, 0.625), (+0.11, 0.44, 0.545)],
        [0.013, 0.008],
        segs=6,
        outline_weight=0.0,
    )
    tail_sheen_r = mirror_x(tail_sheen_l, "Raven_TailSheen_R")
    tail_objs.extend([tail_sheen_l, tail_sheen_r])

    # Talons: viewer's left (-X = Leg_R) free grasping claws, viewer's right (+X = Leg_L) clutching STOLEN GOLD STOPWATCH!
    leg_r_objs = [
        mirror_x(o, o.name.replace("_L", "_R"))
        for o in make_bird_talons("Raven_Foot_L", mats["Mat_Dark"], mats["Mat_Ink"], hip_loc=(+0.125, -0.02, 0.54), foot_z=0.35)
    ]
    # Remove temporary mirror sources
    import bpy
    for o in list(bpy.data.objects):
        if o.name.startswith("Raven_Foot_L"):
            bpy.data.objects.remove(o, do_unlink=True)

    # Viewer's right talon (+X = Leg_L) gripping the stolen golden stopwatch!
    watch_c = Vector((+0.175, -0.095, 0.355))
    watch_rot = (math.radians(88.0), 0.0, math.radians(-16.0))
    watch_n = (Euler(watch_rot, "XYZ").to_matrix() @ Vector((0.0, 0.0, 1.0))).normalized()
    leg_l_objs = make_bird_talons(
        "Raven_WatchFoot_L",
        mats["Mat_Dark"],
        mats["Mat_Ink"],
        hip_loc=(+0.135, -0.02, 0.54),
        foot_z=0.425,
        toe_len=0.088,
        toe_r=0.019,
    )
    watch_objs = [
        # Gold case body
        make_cylinder(
            "Raven_WatchCase",
            mats["Mat_Accent"],
            loc=watch_c,
            r_bot=0.115,
            r_top=0.115,
            depth=0.048,
            rot=watch_rot,
            segs=18,
            bevel=0.010,
            outline_weight=0.95,
        ),
        # Top stopwatch stem & ring
        make_cylinder(
            "Raven_WatchStem",
            mats["Mat_Accent"],
            loc=watch_c + Vector((0.0, 0.0, 0.125)),
            r_bot=0.022,
            r_top=0.024,
            depth=0.042,
            segs=10,
            outline_weight=0.80,
        ),
        make_tube(
            "Raven_WatchRing",
            mats["Mat_Accent"],
            [
                watch_c + Vector((math.cos(a) * 0.036, 0.0, 0.155 + math.sin(a) * 0.036))
                for a in [k * math.tau / 12.0 for k in range(12)]
            ],
            0.012,
            segs=6,
            closed=True,
            outline_weight=0.75,
        ),
        # Swinging golden chain loop draped beside talon!
        make_tube(
            "Raven_WatchChain",
            mats["Mat_Accent"],
            [
                watch_c + Vector((-0.02, 0.0, 0.16)),
                watch_c + Vector((-0.095, -0.025, 0.11)),
                watch_c + Vector((-0.135, -0.01, 0.04)),
                watch_c + Vector((-0.095, +0.02, 0.125)),
            ],
            [0.013, 0.014, 0.013, 0.012],
            segs=6,
            smooth_subdivs=2,
            outline_weight=0.75,
        ),
        # Cream watch dial face (front -Y)
        make_cylinder(
            "Raven_WatchDial",
            mats["Mat_Detail2"],
            loc=watch_c + watch_n * 0.024,
            r_bot=0.084,
            r_top=0.084,
            depth=0.012,
            rot=watch_rot,
            segs=16,
            outline_weight=0.0,
        ),
        # Red stopwatch hands (vertical + angled)
        make_box(
            "Raven_WatchHand1",
            mats["Mat_Glow"],
            loc=watch_c + watch_n * 0.033 + Vector((0.0, 0.0, 0.022)),
            size=(0.014, 0.012, 0.050),
            rot=(0.0, 0.0, math.radians(-16.0)),
            bevel=0.0,
            outline_weight=0.0,
        ),
        make_box(
            "Raven_WatchHand2",
            mats["Mat_Glow"],
            loc=watch_c + watch_n * 0.033 + Vector((0.020, 0.005, -0.010)),
            size=(0.044, 0.012, 0.014),
            rot=(0.0, math.radians(26.0), math.radians(-16.0)),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ]
    leg_l_objs.extend(watch_objs)

    # Armature & skinning
    arm = make_avian_armature(
        "ThievingRaven_Armature",
        z_pelvis=0.62,
        z_spine=0.80,
        z_head=0.98,
        z_top=1.34,
        head_y=-0.04,
        wing_root=(0.18, 0.03, 0.85),
        wing_mid=(0.50, 0.07, 0.90),
        wing_tip=(0.88, 0.14, 0.86),
        leg_x=0.13,
        leg_top_z=0.56,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.16, 0.62),
        tail_mid=(0.0, 0.36, 0.55),
        tail_tip=(0.0, 0.56, 0.48),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_chain(belly_patch, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_rigid([*ruff_objs, ruff_sheen], arm, "Spine")
    bind_rigid([head, head_sheen, *crest_objs, *eyes, *beak_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.50, blend=0.15)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.50, blend=0.15)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.20)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.0, "flap_speed": 1.0})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 2. MAGPIE (`magpie.glb`)
# ============================================================================

def build_magpie(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#0F172A",       # Crisp obsidian-black tuxedo plumage
        "Mat_PrimaryDark": "#020617",
        "Mat_Belly": "#FFFFFF",         # Snow-white tuxedo waistcoat & bold white wingbars!
        "Mat_Secondary": "#14B8A6",     # Iridescent teal sheen & tail core
        "Mat_Detail": "#0F766E",        # Deep teal graduated tail outer blades
        "Mat_Accent": "#FFDE00",        # Oversized shiny stolen gold coin!
        "Mat_Detail2": "#334155",       # Sharp charcoal magpie beak
        "Mat_Bone": "#F59E0B",          # Warm gold coin inner emboss
        "Mat_Glow": "#FFFFFF",          # Crisp star-sparkle glint on coin!
        "Mat_Dark": "#1E293B",          # Talons
        "Mat_EyeIris": "#14B8A6",       # Gleaming teal eyes
    })

    # Sleek black-and-white pied magpie torso
    body = make_ellipsoid(
        "Magpie_Body",
        mats["Mat_Primary"],
        loc=(0.0, 0.01, 0.72),
        radii=(0.23, 0.215, 0.245),
        cuts=3,
    )
    # Crisp snow-white tuxedo waistcoat wrapping cleanly around lower chest & flanks!
    waistcoat = make_ellipsoid(
        "Magpie_Waistcoat",
        mats["Mat_Belly"],
        loc=(0.0, -0.025, 0.655),
        radii=(0.222, 0.210, 0.175),
        cuts=3,
        outline_weight=0.0,
    )
    # Crisp teal bib trim separating black chest bib from white waistcoat
    teal_trim = make_tube(
        "Magpie_TealBibTrim",
        mats["Mat_Secondary"],
        [(-0.195, -0.08, 0.775), (-0.11, -0.195, 0.755), (0.0, -0.225, 0.742), (+0.11, -0.195, 0.755), (+0.195, -0.08, 0.775)],
        [0.014, 0.018, 0.020, 0.018, 0.014],
        segs=7,
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    # Crisp white shoulder scapular stripes on back (+Y) for 180-degree tuxedo readability!
    back_stripe_l = make_ellipsoid(
        "Magpie_BackScapular_L",
        mats["Mat_Belly"],
        loc=(+0.125, +0.165, 0.78),
        radii=(0.075, 0.055, 0.115),
        rot=(0.15, 0.0, -0.45),
        cuts=2,
        outline_weight=0.0,
    )
    back_stripe_r = mirror_x(back_stripe_l, "Magpie_BackScapular_R")

    # Head + swept crest + gleaming teal eyes + sharp charcoal beak
    head_c = Vector((0.0, -0.04, 1.05))
    head_r = (0.205, 0.198, 0.180)
    head = make_ellipsoid("Magpie_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)
    # Subtle iridescent-teal crown glint at top-back of head (no headband stripe!)
    head_sheen = make_ellipsoid(
        "Magpie_HeadSheen",
        mats["Mat_Detail"],
        loc=(0.0, -0.01, 1.212),
        radii=(0.095, 0.105, 0.030),
        cuts=2,
        outline_weight=0.0,
    )
    crest_objs = [
        make_horn_or_fang(
            "Magpie_Crest_C",
            mats["Mat_Primary"],
            (0.0, -0.02, 1.195),
            (0.0, +0.11, +0.14),
            base_r=0.042,
            tip_r=0.005,
            curve_mid=(0.0, 0.02, 0.04),
            segs=7,
            outline_weight=root_fade_weight((0.0, -0.02, 1.195), 0.02, 0.06),
        ),
        make_horn_or_fang(
            "Magpie_Crest_L",
            mats["Mat_Primary"],
            (+0.045, -0.02, 1.19),
            (+0.075, +0.09, +0.105),
            base_r=0.032,
            tip_r=0.005,
            curve_mid=(0.01, 0.02, 0.03),
            segs=7,
            outline_weight=root_fade_weight((+0.045, -0.02, 1.19), 0.02, 0.06),
        ),
    ]
    eyes = make_surface_eyes(
        "Magpie_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.100,
        eye_z_off=0.010,
        radius=0.055,
        brow=True,
        brow_angle_deg=17.0,
        brow_height_mul=0.72,
        dark_mask=True,
    )
    beak_objs = make_hooked_beak(
        "Magpie_Beak",
        mats["Mat_Detail2"],
        base_loc=(0.0, -0.205, 1.005),
        length=0.22,
        width=0.102,
        height=0.085,
        hook_drop=0.042,
        lower_mat=mats["Mat_Primary"],
    )

    # Pied black-and-white wings with HUGE bold snow-white wingbars + iridescent teal sheen on front & back!
    wing_stations = [
        (0.00, -0.052, +0.058, +0.11, -0.11),
        (0.28, -0.038, +0.068, +0.18, -0.14),
        (0.58, -0.015, +0.088, +0.16, -0.13),
        (0.84, +0.015, +0.110, +0.10, -0.08),
        (1.00, +0.045, +0.128, +0.04, -0.03),
    ]
    w_l_main = make_lofted_wing(
        "Magpie_WingMain_L",
        mats["Mat_Primary"],
        root_loc=(+0.155, 0.03, 0.84),
        span=0.64,
        stations=wing_stations,
        n_span=9,
    )
    w_l_prims = make_primary_feathers(
        "Magpie_WingPrim_L",
        mats["Mat_Primary"],
        [
            ((+0.70, 0.09, 0.89), (+0.93, 0.14, 0.89), 0.046, 0.010, 0.42),
            ((+0.66, 0.09, 0.82), (+0.89, 0.14, 0.77), 0.044, 0.010, 0.42),
            ((+0.58, 0.09, 0.76), (+0.78, 0.13, 0.69), 0.042, 0.010, 0.42),
        ],
    )
    # Bold snow-white upper wingbar (both front & back surfaces!)
    white_bar_stations = [
        (0.00, -0.048, +0.072, +0.135, +0.015),
        (0.45, -0.036, +0.085, +0.155, +0.010),
        (0.85, -0.012, +0.100, +0.125, +0.000),
        (1.00, +0.005, +0.108, +0.090, +0.015),
    ]
    w_l_whitebar = make_lofted_wing(
        "Magpie_WhiteBar_L",
        mats["Mat_Belly"],
        root_loc=(+0.22, 0.03, 0.84),
        span=0.44,
        stations=white_bar_stations,
        n_span=6,
        root_fade=False,
        outline_weight=0.0,
    )
    w_l_teal_f = make_tube(
        "Magpie_WingTealF_L",
        mats["Mat_Secondary"],
        [(+0.26, -0.010, 0.77), (+0.50, +0.015, 0.76), (+0.72, +0.050, 0.78)],
        [0.018, 0.022, 0.015],
        segs=7,
        scale_xy=(0.55, 1.0),
        outline_weight=0.0,
    )
    w_l_teal_b = make_tube(
        "Magpie_WingTealB_L",
        mats["Mat_Secondary"],
        [(+0.26, +0.095, 0.77), (+0.50, +0.120, 0.76), (+0.72, +0.145, 0.78)],
        [0.018, 0.022, 0.015],
        segs=7,
        scale_xy=(0.55, 1.0),
        outline_weight=0.0,
    )
    wing_l_objs = [w_l_main, *w_l_prims, w_l_whitebar, w_l_teal_f, w_l_teal_b]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Iconic LONG graduated iridescent-teal diamond tail (peeks visibly below white belly in FRONT 0 deg too!)
    tail_objs = make_tail_fan(
        "Magpie_Tail",
        mats["Mat_Detail"],
        root_loc=(0.0, 0.14, 0.60),
        length=0.60,
        spread_x=0.17,
        drop_z=0.33,
        n_feathers=5,
        feather_w=0.066,
        feather_th=0.020,
        center_long_mul=1.24,
        mat_center=mats["Mat_Secondary"],
    )

    # Free viewer's left talon (-X = Leg_R)
    import bpy
    tmp_l = make_bird_talons("Magpie_Tmp_L", mats["Mat_Dark"], mats["Mat_Ink"], hip_loc=(+0.12, -0.02, 0.54), foot_z=0.35)
    leg_r_objs = [mirror_x(o, o.name.replace("Tmp_L", "Foot_R")) for o in tmp_l]
    for o in tmp_l:
        bpy.data.objects.remove(o, do_unlink=True)

    # Viewer's right talon (+X = Leg_L) clutching OVERSIZED SHINY GOLD COIN + sparkle star!
    coin_c = Vector((+0.17, -0.09, 0.355))
    coin_rot = (math.radians(88.0), 0.0, math.radians(-16.0))
    coin_n = (Euler(coin_rot, "XYZ").to_matrix() @ Vector((0.0, 0.0, 1.0))).normalized()
    leg_l_objs = make_bird_talons(
        "Magpie_CoinFoot_L",
        mats["Mat_Dark"],
        mats["Mat_Ink"],
        hip_loc=(+0.13, -0.02, 0.54),
        foot_z=0.425,
        toe_len=0.088,
        toe_r=0.019,
    )
    leg_l_objs.extend([
        make_cylinder(
            "Magpie_CoinBody",
            mats["Mat_Accent"],
            loc=coin_c,
            r_bot=0.118,
            r_top=0.118,
            depth=0.040,
            rot=coin_rot,
            segs=18,
            bevel=0.008,
            outline_weight=0.95,
        ),
        make_cylinder(
            "Magpie_CoinInnerF",
            mats["Mat_Bone"],
            loc=coin_c + coin_n * 0.018,
            r_bot=0.080,
            r_top=0.080,
            depth=0.012,
            rot=coin_rot,
            segs=16,
            outline_weight=0.0,
        ),
        make_cylinder(
            "Magpie_CoinInnerB",
            mats["Mat_Bone"],
            loc=coin_c - coin_n * 0.018,
            r_bot=0.080,
            r_top=0.080,
            depth=0.012,
            rot=coin_rot,
            segs=16,
            outline_weight=0.0,
        ),
        make_box(
            "Magpie_CoinBarF",
            mats["Mat_Accent"],
            loc=coin_c + coin_n * 0.025,
            size=(0.022, 0.010, 0.086),
            rot=(0.0, 0.0, math.radians(-16.0)),
            bevel=0.0,
            outline_weight=0.0,
        ),
        # Cute 4-point gleaming white sparkle positioned clearly on outer-upper coin rim!
        make_extruded_poly(
            "Magpie_CoinGlint",
            mats["Mat_Glow"],
            star_pts(0.064, 0.020, tips=4),
            depth=0.020,
            plane="XZ",
            loc=coin_c + Vector((+0.125, -0.042, +0.088)),
            rot=(0.0, 0.0, math.radians(-16.0)),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ])

    arm = make_avian_armature(
        "Magpie_Armature",
        z_pelvis=0.62,
        z_spine=0.80,
        z_head=0.98,
        z_top=1.34,
        head_y=-0.04,
        wing_root=(0.175, 0.03, 0.85),
        wing_mid=(0.48, 0.07, 0.90),
        wing_tip=(0.86, 0.14, 0.86),
        leg_x=0.13,
        leg_top_z=0.56,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.15, 0.62),
        tail_mid=(0.0, 0.44, 0.50),
        tail_tip=(0.0, 0.72, 0.36),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_chain(waistcoat, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_rigid([teal_trim, back_stripe_l, back_stripe_r], arm, "Spine")
    bind_rigid([head, head_sheen, *crest_objs, *eyes, *beak_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.48, blend=0.15)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.48, blend=0.15)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.22)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.0, "flap_speed": 1.0})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 3. NIGHT OWL (`night-owl.glb`)
# ============================================================================

def build_night_owl(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#6B4226",       # Warm nocturnal chestnut brown
        "Mat_PrimaryDark": "#4A2C18",   # Deep owl shadow accents
        "Mat_Secondary": "#475569",     # Slate-grey ear tufts & wing bars
        "Mat_Belly": "#FEF3C7",         # Warm cream speckled breast & boots
        "Mat_Detail": "#FFFBEB",        # Ivory heart-shaped barn-owl facial disc!
        "Mat_Accent": "#D97706",        # Short hooked amber owl beak
        "Mat_Dark": "#3B2414",          # Talons
        "Mat_EyeIris": "#F59E0B",       # HUGE luminous golden-amber owl eyes!
    })

    # Plump chubby round owl torso
    body = make_ellipsoid(
        "Owl_Body",
        mats["Mat_Primary"],
        loc=(0.0, 0.01, 0.68),
        radii=(0.285, 0.255, 0.265),
        cuts=3,
    )
    belly = make_ellipsoid(
        "Owl_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.075, 0.655),
        radii=(0.225, 0.210, 0.205),
        cuts=3,
        outline_weight=0.0,
    )
    # Crisp V-chevron nocturnal breast speckles on front of cream belly!
    speckle_objs = []
    speckle_coords = [
        (-0.10, 0.74), (+0.10, 0.74),
        (0.00, 0.66),
        (-0.11, 0.58), (+0.11, 0.58),
    ]
    for idx, (sx, sz) in enumerate(speckle_coords):
        # Compute exact surface Y on belly ellipsoid
        ux = sx / 0.225
        uz = (sz - 0.655) / 0.205
        uy = -math.sqrt(max(0.08, 1.0 - ux * ux - uz * uz))
        sy = -0.075 + uy * 0.210 - 0.006
        for arm_s, sgn in (("L", +1.0), ("R", -1.0)):
            speckle_objs.append(
                make_box(
                    f"Owl_Speck_{idx}_{arm_s}",
                    mats["Mat_Primary"],
                    loc=(sx + sgn * 0.018, sy, sz + 0.008),
                    size=(0.044, 0.016, 0.016),
                    rot=(0.0, math.radians(-36.0 * sgn), math.radians(-18.0 * sx / 0.11)),
                    bevel=0.0,
                    outline_weight=0.0,
                )
            )

    # Extra-wide plump round owl head + heart-shaped ivory facial disc + swept slate ear tufts!
    head_c = Vector((0.0, -0.02, 1.035))
    head_r = (0.305, 0.260, 0.235)
    head = make_ellipsoid("Owl_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Swept feathered slate ear-tufts (iconic horned owl silhouette!)
    tuft_l = make_horn_or_fang(
        "Owl_EarTuft_L",
        mats["Mat_Secondary"],
        (+0.185, -0.03, 1.20),
        (+0.185, +0.02, +0.185),
        base_r=0.072,
        tip_r=0.008,
        curve_mid=(+0.02, 0.0, +0.04),
        segs=8,
        outline_weight=root_fade_weight((+0.185, -0.03, 1.20), 0.03, 0.09),
    )
    tuft_r = mirror_x(tuft_l, "Owl_EarTuft_R")
    # Secondary small cheek feather plume beside tuft for extra owl richness
    tuft2_l = make_horn_or_fang(
        "Owl_EarTuftSub_L",
        mats["Mat_Primary"],
        (+0.22, -0.02, 1.17),
        (+0.13, +0.03, +0.10),
        base_r=0.045,
        tip_r=0.006,
        curve_mid=(0.01, 0.0, 0.02),
        segs=7,
        outline_weight=root_fade_weight((+0.22, -0.02, 1.17), 0.02, 0.07),
    )
    tuft2_r = mirror_x(tuft2_l, "Owl_EarTuftSub_R")

    # Ivory heart-shaped barn-owl facial disc framed with warm-chestnut rim!
    disc_rim_l = make_ellipsoid(
        "Owl_FaceRim_L",
        mats["Mat_PrimaryDark"],
        loc=(+0.106, -0.188, 1.036),
        radii=(0.160, 0.095, 0.158),
        rot=(0.0, 0.0, math.radians(-15.0)),
        cuts=3,
        outline_weight=0.0,
    )
    disc_rim_r = mirror_x(disc_rim_l, "Owl_FaceRim_R")
    disc_rim_chin = make_ellipsoid(
        "Owl_FaceRim_Chin",
        mats["Mat_PrimaryDark"],
        loc=(0.0, -0.205, 0.942),
        radii=(0.148, 0.090, 0.106),
        cuts=2,
        outline_weight=0.0,
    )
    disc_l = make_ellipsoid(
        "Owl_FaceDisc_L",
        mats["Mat_Detail"],
        loc=(+0.104, -0.202, 1.035),
        radii=(0.148, 0.096, 0.146),
        rot=(0.0, 0.0, math.radians(-15.0)),
        cuts=3,
        outline_weight=0.0,
    )
    disc_r = mirror_x(disc_l, "Owl_FaceDisc_R")
    disc_chin = make_ellipsoid(
        "Owl_FaceDisc_Chin",
        mats["Mat_Detail"],
        loc=(0.0, -0.220, 0.946),
        radii=(0.135, 0.090, 0.094),
        cuts=2,
        outline_weight=0.0,
    )
    # Warm chestnut brow V-bridge dipping clearly into top of the heart disc!
    heart_dip = make_ellipsoid(
        "Owl_HeartDip",
        mats["Mat_Primary"],
        loc=(0.0, -0.244, 1.148),
        radii=(0.072, 0.062, 0.078),
        cuts=2,
        outline_weight=0.0,
    )

    # HUGE luminous golden-amber owl eyes seated cleanly on the ivory facial disc!
    eyes = make_surface_eyes(
        "Owl_Eye",
        mats,
        head_center=(0.0, -0.044, 1.036),
        head_radii=(0.285, 0.258, 0.225),
        eye_x=0.122,
        eye_z_off=0.008,
        radius=0.078,
        brow=True,
        brow_angle_deg=16.0,
        brow_height_mul=0.78,
        iris_scale=0.80,
        dark_mask=False,
        sclera_outline=0.62,
        extra_push=0.014,
    )
    # Bolder hooked amber owl beak nestled unmistakably in the center of the heart disc!
    beak_objs = make_hooked_beak(
        "Owl_Beak",
        mats["Mat_Accent"],
        base_loc=(0.0, -0.268, 0.985),
        length=0.155,
        width=0.106,
        height=0.098,
        hook_drop=0.068,
        lower_mat=mats["Mat_PrimaryDark"],
    )

    # Broad rounded scalloped brown/slate nocturnal wings with sculpted covert bands (no thin pipe sticks!)
    wing_stations = [
        (0.00, -0.055, +0.065, +0.12, -0.14),
        (0.30, -0.035, +0.078, +0.18, -0.18),
        (0.62, -0.010, +0.095, +0.15, -0.16),
        (0.86, +0.018, +0.115, +0.09, -0.11),
        (1.00, +0.042, +0.128, +0.03, -0.04),
    ]
    w_l_main = make_lofted_wing(
        "Owl_WingMain_L",
        mats["Mat_Primary"],
        root_loc=(+0.20, 0.03, 0.78),
        span=0.58,
        stations=wing_stations,
        n_span=9,
    )
    # Rounded scalloped trailing feather lobes (soft silent owl wing edge!)
    w_l_scallops = make_primary_feathers(
        "Owl_WingScallop_L",
        mats["Mat_Primary"],
        [
            ((+0.68, 0.08, 0.80), (+0.86, 0.12, 0.76), 0.060, 0.024, 0.45),
            ((+0.60, 0.08, 0.72), (+0.78, 0.12, 0.65), 0.058, 0.024, 0.45),
            ((+0.48, 0.07, 0.66), (+0.64, 0.11, 0.59), 0.056, 0.024, 0.45),
        ],
    )
    # Clean sculpted slate-grey covert band + soft cream lower trim hugging front & back airfoil!
    owl_slate_stations = [
        (0.00, -0.052, +0.074, +0.12, +0.01),
        (0.50, -0.028, +0.092, +0.14, +0.00),
        (1.00, +0.010, +0.115, +0.08, -0.01),
    ]
    w_l_slate = make_lofted_wing(
        "Owl_WingSlate_L",
        mats["Mat_Secondary"],
        root_loc=(+0.25, 0.03, 0.80),
        span=0.46,
        stations=owl_slate_stations,
        n_span=6,
        root_fade=False,
        outline_weight=0.0,
    )
    owl_cream_stations = [
        (0.00, -0.044, +0.076, -0.02, -0.075),
        (0.55, -0.020, +0.094, -0.02, -0.078),
        (1.00, +0.012, +0.112, -0.02, -0.065),
    ]
    w_l_cream = make_lofted_wing(
        "Owl_WingCream_L",
        mats["Mat_Belly"],
        root_loc=(+0.26, 0.03, 0.79),
        span=0.42,
        stations=owl_cream_stations,
        n_span=6,
        root_fade=False,
        outline_weight=0.0,
    )
    wing_l_objs = [w_l_main, *w_l_scallops, w_l_slate, w_l_cream]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Rounded owl tail with cream horizontal bar
    tail_objs = make_tail_fan(
        "Owl_Tail",
        mats["Mat_Primary"],
        root_loc=(0.0, 0.18, 0.56),
        length=0.32,
        spread_x=0.20,
        drop_z=0.10,
        n_feathers=5,
        feather_w=0.074,
        center_long_mul=1.08,
    )
    tail_bar = make_tube(
        "Owl_TailBar",
        mats["Mat_Belly"],
        [(-0.16, 0.37, 0.51), (0.0, 0.40, 0.50), (+0.16, 0.37, 0.51)],
        [0.018, 0.022, 0.018],
        segs=7,
        outline_weight=0.0,
    )
    tail_objs.append(tail_bar)

    # Fluffy cream-feathered owl talons
    leg_l_objs = make_bird_talons(
        "Owl_Foot_L",
        mats["Mat_Belly"],
        mats["Mat_Dark"],
        hip_loc=(+0.135, -0.02, 0.50),
        foot_z=0.34,
        toe_len=0.095,
        toe_r=0.022,
        feathered_boot_mat=mats["Mat_Belly"],
    )
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    arm = make_avian_armature(
        "NightOwl_Armature",
        z_pelvis=0.58,
        z_spine=0.76,
        z_head=0.94,
        z_top=1.35,
        head_y=-0.02,
        wing_root=(0.22, 0.03, 0.78),
        wing_mid=(0.50, 0.07, 0.82),
        wing_tip=(0.82, 0.12, 0.76),
        leg_x=0.135,
        leg_top_z=0.50,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.18, 0.56),
        tail_mid=(0.0, 0.34, 0.51),
        tail_tip=(0.0, 0.48, 0.46),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_chain(belly, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_rigid(speckle_objs, arm, "Spine")
    bind_rigid([head, tuft_l, tuft_r, tuft2_l, tuft2_r, disc_rim_l, disc_rim_r, disc_rim_chin, disc_l, disc_r, disc_chin, heart_dip, *eyes, *beak_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.50, blend=0.15)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.50, blend=0.15)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.20)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 0.95, "flap_speed": 0.9})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 4. WILD GOOSE (`wild-goose.glb`)
# ============================================================================

def build_wild_goose(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#FFFFFF",       # Snow-white chaotic goose plumage
        "Mat_PrimaryDark": "#E2E8F0",   # Soft feather shade
        "Mat_Secondary": "#CBD5E1",     # Wing & tail feather accent ribs
        "Mat_Accent": "#FF9538",        # Bright honking orange bill & webbed feet!
        "Mat_Detail": "#991B1B",        # Open crimson honking mouth interior
        "Mat_Blush": "#FB7185",         # Hissing pink goose tongue!
        "Mat_EyeIris": "#0F172A",       # Intense beady dark goose eyes
    })

    # Plump horizontal-leaning waterfowl body
    body = make_ellipsoid(
        "Goose_Body",
        mats["Mat_Primary"],
        loc=(0.0, 0.04, 0.62),
        radii=(0.255, 0.305, 0.215),
        rot=(math.radians(-10.0), 0.0, 0.0),
        cuts=3,
    )
    # Soft cool-grey chest contour underside band
    chest_shade = make_tube(
        "Goose_ChestShade",
        mats["Mat_PrimaryDark"],
        [(-0.18, -0.14, 0.52), (0.0, -0.22, 0.49), (+0.18, -0.14, 0.52)],
        [0.022, 0.028, 0.022],
        segs=7,
        smooth_subdivs=2,
        outline_weight=0.0,
    )

    # ICONIC LONG S-CURVED WHITE GOOSE NECK!
    neck_pts = [
        (0.0, -0.12, 0.72),
        (0.0, -0.19, 0.86),
        (0.0, -0.08, 1.03),
        (0.0, -0.16, 1.18),
        (0.0, -0.19, 1.26),
    ]
    neck = make_tube(
        "Goose_SNeck",
        mats["Mat_Primary"],
        neck_pts,
        [0.125, 0.095, 0.084, 0.082, 0.088],
        segs=14,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, -0.12, 0.72), 0.04, 0.12),
    )

    # Sleek chaotic goose head perched atop the S-neck
    head_c = Vector((0.0, -0.20, 1.29))
    head_r = (0.165, 0.185, 0.145)
    head = make_ellipsoid("Goose_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)
    # Cheeky ruffled crown feather tuft
    crown_tuft = make_horn_or_fang(
        "Goose_CrownTuft",
        mats["Mat_Primary"],
        (0.0, -0.16, 1.41),
        (0.0, +0.08, +0.07),
        base_r=0.032,
        tip_r=0.005,
        curve_mid=(0.0, 0.02, 0.03),
        segs=7,
        outline_weight=root_fade_weight((0.0, -0.16, 1.41), 0.015, 0.045),
    )

    # Fierce angry dark eyes with sharply slanted menacing brows!
    eyes = make_surface_eyes(
        "Goose_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.094,
        eye_z_off=0.022,
        radius=0.052,
        brow=True,
        brow_angle_deg=26.0,
        brow_height_mul=0.76,
        dark_mask=False,
        sclera_outline=0.45,
    )

    # ICONIC ANGRY OPEN HONKING ORANGE GOOSE BILL + CRIMSON MOUTH + HISSING PINK TONGUE!
    bill_base = Vector((0.0, -0.355, 1.255))
    bill_upper = make_ellipsoid(
        "Goose_BillUpper",
        mats["Mat_Accent"],
        loc=bill_base + Vector((0.0, -0.115, +0.032)),
        radii=(0.092, 0.155, 0.044),
        rot=(math.radians(-16.0), 0.0, 0.0),
        cuts=3,
        outline_weight=0.95,
    )
    bill_lower = make_ellipsoid(
        "Goose_BillLower",
        mats["Mat_Accent"],
        loc=bill_base + Vector((0.0, -0.095, -0.068)),
        radii=(0.080, 0.135, 0.034),
        rot=(math.radians(+26.0), 0.0, 0.0),
        cuts=3,
        outline_weight=0.92,
    )
    mouth_cavity = make_ellipsoid(
        "Goose_MouthCavity",
        mats["Mat_Detail"],
        loc=bill_base + Vector((0.0, -0.068, -0.018)),
        radii=(0.068, 0.092, 0.062),
        cuts=2,
        outline_weight=0.0,
    )
    goose_tongue = make_ellipsoid(
        "Goose_Tongue",
        mats["Mat_Blush"],
        loc=bill_base + Vector((0.0, -0.105, -0.036)),
        radii=(0.044, 0.082, 0.024),
        rot=(math.radians(+16.0), 0.0, 0.0),
        cuts=2,
        outline_weight=0.0,
    )
    # Cute nostril dots on upper orange bill
    nostril_l = make_uv_sphere(
        "Goose_Nostril_L",
        mats["Mat_Ink"],
        loc=bill_base + Vector((+0.038, -0.10, +0.068)),
        r=0.012,
        scale=(0.8, 1.3, 0.5),
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    nostril_r = mirror_x(nostril_l, "Goose_Nostril_R")
    bill_objs = [bill_upper, bill_lower, mouth_cavity, goose_tongue, nostril_l, nostril_r]

    # WIDE CHAOTIC UP-FLAPPING WHITE GOOSE WINGS!
    wing_stations = [
        (0.00, -0.060, +0.065, +0.10, -0.11),
        (0.28, -0.045, +0.075, +0.26, -0.08),
        (0.60, -0.020, +0.095, +0.42, +0.04),
        (0.85, +0.015, +0.118, +0.48, +0.18),
        (1.00, +0.045, +0.132, +0.44, +0.26),
    ]
    w_l_main = make_lofted_wing(
        "Goose_WingMain_L",
        mats["Mat_Primary"],
        root_loc=(+0.19, 0.02, 0.68),
        span=0.66,
        stations=wing_stations,
        n_span=9,
    )
    w_l_prims = make_primary_feathers(
        "Goose_WingPrim_L",
        mats["Mat_Primary"],
        [
            ((+0.78, 0.09, 1.08), (+0.98, 0.14, 1.18), 0.052, 0.012, 0.42),
            ((+0.74, 0.09, 0.98), (+0.95, 0.14, 1.03), 0.050, 0.012, 0.42),
            ((+0.68, 0.09, 0.87), (+0.89, 0.14, 0.89), 0.048, 0.012, 0.42),
            ((+0.58, 0.08, 0.78), (+0.78, 0.13, 0.75), 0.046, 0.012, 0.44),
        ],
    )
    # Soft sculpted cool-grey wing covert arc hugging front & back of goose wings cleanly
    goose_cov_stations = [
        (0.00, -0.052, +0.072, +0.16, +0.02),
        (0.55, -0.025, +0.098, +0.34, +0.14),
        (1.00, +0.015, +0.122, +0.39, +0.26),
    ]
    w_l_shade = make_lofted_wing(
        "Goose_WingShade_L",
        mats["Mat_PrimaryDark"],
        root_loc=(+0.25, 0.02, 0.70),
        span=0.50,
        stations=goose_cov_stations,
        n_span=6,
        root_fade=False,
        outline_weight=0.0,
    )
    wing_l_objs = [w_l_main, *w_l_prims, w_l_shade]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Crisp white goose tail fan
    tail_objs = make_tail_fan(
        "Goose_Tail",
        mats["Mat_Primary"],
        root_loc=(0.0, 0.28, 0.64),
        length=0.34,
        spread_x=0.18,
        drop_z=-0.04,  # Slightly jaunty upturned waterfowl tail!
        n_feathers=5,
        feather_w=0.068,
        center_long_mul=1.14,
    )

    # SPLAYED BRIGHT ORANGE WEBBED GOOSE FEET tucked neatly in flight!
    def _make_webbed_foot_l():
        ankle = Vector((+0.135, 0.02, 0.355))
        leg = make_tube(
            "Goose_Leg_L",
            mats["Mat_Accent"],
            [(+0.12, 0.00, 0.50), (+0.13, 0.01, 0.42), ankle],
            [0.028, 0.024, 0.022],
            segs=8,
            outline_weight=root_fade_weight((+0.12, 0.00, 0.50), 0.02, 0.06),
        )
        # Webbed orange fan blade angled slightly forward & down
        web_pts = [
            (0.0, 0.02),
            (+0.095, -0.10),
            (+0.045, -0.088),
            (0.0, -0.125),
            (-0.045, -0.088),
            (-0.095, -0.10),
        ]
        web = make_extruded_poly(
            "Goose_Web_L",
            mats["Mat_Accent"],
            web_pts,
            depth=0.028,
            plane="XY",
            loc=ankle + Vector((0.0, -0.025, -0.012)),
            rot=(math.radians(-38.0), 0.0, math.radians(-10.0)),
            bevel=0.006,
            outline_weight=0.90,
        )
        return [leg, web]

    leg_l_objs = _make_webbed_foot_l()
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    arm = make_avian_armature(
        "WildGoose_Armature",
        z_pelvis=0.58,
        z_spine=0.74,
        z_head=1.12,
        z_top=1.42,
        head_y=-0.20,
        wing_root=(0.20, 0.02, 0.70),
        wing_mid=(0.52, 0.06, 0.90),
        wing_tip=(0.88, 0.13, 1.06),
        leg_x=0.13,
        leg_y=0.01,
        leg_top_z=0.50,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.28, 0.64),
        tail_mid=(0.0, 0.44, 0.66),
        tail_tip=(0.0, 0.60, 0.68),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_rigid(chest_shade, arm, "Pelvis")
    bind_chain(neck, arm, ["Spine", "Head"], softness=0.24)
    bind_rigid([head, crown_tuft, *eyes, *bill_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.52, blend=0.16)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.52, blend=0.16)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.20)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.05, "flap_speed": 1.25})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 5. CIRCLING VULTURE (`circling-vulture.glb`)
# ============================================================================

def build_circling_vulture(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#292524",       # Dark charcoal scavenger plumage
        "Mat_PrimaryDark": "#1C1917",
        "Mat_Detail": "#44403C",        # Dusty wing coverts & chest feathers
        "Mat_Belly": "#F5F5F4",         # HUGE fluffy scalloped white neck ruff collar!
        "Mat_Secondary": "#E11D48",     # Wrinkled bald crimson head & hunched neck!
        "Mat_Detail2": "#FEF9C3",       # Pale-cream scavenger beak base
        "Mat_Accent": "#EAB308",        # Bright yellow hooked beak tip!
        "Mat_Talon": "#FDA4AF",         # Cel-shaded pinkish-tan grasping talons!
        "Mat_Wrinkle": "#9F1239",       # Deep crimson bald-forehead skin folds
        "Mat_Blush": "#FB7185",         # Subtle bald scalp highlight
        "Mat_Dark": "#1C1917",          # Sharp dark claws
        "Mat_EyeIris": "#FACC15",       # Cunning yellow scavenger eyes
    })

    # Hunched broad dark scavenger torso
    body = make_ellipsoid(
        "Vulture_Body",
        mats["Mat_Primary"],
        loc=(0.0, 0.04, 0.70),
        radii=(0.255, 0.245, 0.255),
        rot=(math.radians(14.0), 0.0, 0.0),
        cuts=3,
    )
    chest_patch = make_ellipsoid(
        "Vulture_Chest",
        mats["Mat_Detail"],
        loc=(0.0, -0.05, 0.66),
        radii=(0.185, 0.175, 0.165),
        cuts=2,
        outline_weight=0.0,
    )

    # MASSIVE FLUFFY WHITE SCALLOPED NECK RUFF COLLAR (lush overlapping cloud ring 360 deg!)
    ruff_objs = make_ruff_ring(
        "Vulture_Ruff",
        mats["Mat_Belly"],
        center=(0.0, -0.02, 0.90),
        rx=0.225,
        ry=0.195,
        n_lobes=10,
        lobe_r=(0.114, 0.102, 0.092),
        z_wave=0.018,
        outline_weight=0.92,
    )

    # Hunched wrinkled crimson bald neck & head emerging forward out of the white ruff!
    bald_neck = make_tube(
        "Vulture_BaldNeck",
        mats["Mat_Secondary"],
        [(0.0, 0.00, 0.90), (0.0, -0.08, 1.04), (0.0, -0.15, 1.15)],
        [0.105, 0.092, 0.102],
        segs=12,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, 0.00, 0.90), 0.04, 0.10),
    )
    head_c = Vector((0.0, -0.165, 1.18))
    head_r = (0.175, 0.195, 0.168)
    head = make_ellipsoid("Vulture_Head", mats["Mat_Secondary"], loc=head_c, radii=head_r, cuts=3)
    # Bald crown sheen + sculpted deep-crimson forehead wrinkle folds (cleanly above brows!)
    scalp_shine = make_ellipsoid(
        "Vulture_ScalpShine",
        mats["Mat_Blush"],
        loc=(0.0, -0.175, 1.325),
        radii=(0.090, 0.072, 0.028),
        cuts=2,
        outline_weight=0.0,
    )
    wrinkles = [
        make_tube(
            "Vulture_Wrinkle1",
            mats["Mat_Wrinkle"],
            [(-0.078, -0.292, 1.295), (0.0, -0.320, 1.310), (+0.078, -0.292, 1.295)],
            0.008,
            segs=6,
            outline_weight=0.0,
        ),
        make_tube(
            "Vulture_Wrinkle2",
            mats["Mat_Wrinkle"],
            [(-0.062, -0.248, 1.330), (0.0, -0.272, 1.342), (+0.062, -0.248, 1.330)],
            0.007,
            segs=6,
            outline_weight=0.0,
        ),
    ]
    eyes = make_surface_eyes(
        "Vulture_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.098,
        eye_z_off=-0.012,
        radius=0.052,
        brow=True,
        brow_angle_deg=18.0,
        brow_height_mul=0.76,
        dark_mask=False,
    )
    # Heavy hooked pale-cream beak with bright yellow hooked tip!
    beak_objs = make_hooked_beak(
        "Vulture_Beak",
        mats["Mat_Detail2"],
        base_loc=(0.0, -0.335, 1.135),
        length=0.25,
        width=0.118,
        height=0.105,
        hook_drop=0.085,
        mat_tip=mats["Mat_Accent"],
        tip_start=0.52,
        lower_mat=mats["Mat_Detail2"],
    )

    # HUGE BROAD TATTERED DARK SCAVENGER WINGS with long splayed finger pinions!
    wing_stations = [
        (0.00, -0.050, +0.065, +0.13, -0.14),
        (0.28, -0.035, +0.075, +0.26, -0.16),
        (0.60, -0.010, +0.095, +0.24, -0.15),
        (0.84, +0.020, +0.120, +0.15, -0.10),
        (1.00, +0.055, +0.140, +0.05, -0.04),
    ]
    w_l_main = make_lofted_wing(
        "Vulture_WingMain_L",
        mats["Mat_Primary"],
        root_loc=(+0.18, 0.04, 0.85),
        span=0.70,
        stations=wing_stations,
        n_span=9,
    )
    # 5 long tattered splayed scavenger wingtip pinions!
    w_l_prims = make_primary_feathers(
        "Vulture_WingPrim_L",
        mats["Mat_Primary"],
        [
            ((+0.78, 0.10, 0.94), (+1.06, 0.16, 0.98), 0.046, 0.009, 0.40),
            ((+0.76, 0.10, 0.86), (+1.04, 0.16, 0.84), 0.045, 0.009, 0.40),
            ((+0.70, 0.10, 0.78), (+0.95, 0.15, 0.70), 0.044, 0.009, 0.40),
            ((+0.58, 0.09, 0.72), (+0.80, 0.14, 0.61), 0.042, 0.009, 0.42),
            ((+0.44, 0.08, 0.70), (+0.62, 0.13, 0.57), 0.042, 0.009, 0.42),
        ],
    )
    # Dusty brown-grey wing coverts on front & back
    covert_stations = [
        (0.00, -0.052, +0.072, +0.13, +0.00),
        (0.50, -0.035, +0.090, +0.20, -0.02),
        (1.00, +0.005, +0.115, +0.12, +0.00),
    ]
    w_l_covert = make_lofted_wing(
        "Vulture_Covert_L",
        mats["Mat_Detail"],
        root_loc=(+0.22, 0.04, 0.86),
        span=0.52,
        stations=covert_stations,
        n_span=6,
        root_fade=False,
        outline_weight=0.0,
    )
    wing_l_objs = [w_l_main, *w_l_prims, w_l_covert]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Jagged dark scavenger tail
    tail_objs = make_tail_fan(
        "Vulture_Tail",
        mats["Mat_Primary"],
        root_loc=(0.0, 0.18, 0.60),
        length=0.38,
        spread_x=0.22,
        drop_z=0.14,
        n_feathers=5,
        feather_w=0.066,
        center_long_mul=1.16,
    )

    # Cel-shaded pinkish-tan grasping vulture talons with dark claws
    leg_l_objs = make_bird_talons(
        "Vulture_Foot_L",
        mats["Mat_Talon"],
        mats["Mat_Dark"],
        hip_loc=(+0.135, 0.00, 0.52),
        foot_z=0.33,
        toe_len=0.112,
        toe_r=0.022,
    )
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    arm = make_avian_armature(
        "CirclingVulture_Armature",
        z_pelvis=0.60,
        z_spine=0.78,
        z_head=0.98,
        z_top=1.38,
        head_y=-0.16,
        wing_root=(0.20, 0.04, 0.86),
        wing_mid=(0.54, 0.08, 0.92),
        wing_tip=(0.94, 0.15, 0.88),
        leg_x=0.135,
        leg_y=0.0,
        leg_top_z=0.52,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.18, 0.60),
        tail_mid=(0.0, 0.36, 0.53),
        tail_tip=(0.0, 0.54, 0.46),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_chain(chest_patch, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_rigid(ruff_objs, arm, "Spine")
    bind_chain(bald_neck, arm, ["Spine", "Head"], softness=0.20)
    bind_rigid([head, scalp_shine, *wrinkles, *eyes, *beak_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.54, blend=0.16)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.54, blend=0.16)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.20)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 0.95, "flap_speed": 0.85})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 6. DIVING HAWK (`diving-hawk.glb`)
# ============================================================================

def build_diving_hawk(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#334155",       # Sleek peregrine slate-blue
        "Mat_PrimaryDark": "#1E293B",   # Deep raptor shadow
        "Mat_Secondary": "#64748B",     # Lighter steel-slate wing coverts & tail
        "Mat_Belly": "#FDBA74",         # Warm rust-terracotta peach breast!
        "Mat_Accent": "#C2410C",        # Bold terracotta-rust breast bars!
        "Mat_Detail": "#FACC15",        # Sharp hooked yellow falcon beak & golden talons!
        "Mat_Detail2": "#FFF7ED",       # White peregrine cheek patches!
        "Mat_Dark": "#0F172A",          # Peregrine malar teardrop stripes, tail bars & black beak tip!
        "Mat_EyeIris": "#F59E0B",       # Fierce amber falcon eyes
    })

    # Sleek aerodynamic tapered falcon torso
    body = make_ellipsoid(
        "Hawk_Body",
        mats["Mat_Primary"],
        loc=(0.0, 0.01, 0.71),
        radii=(0.225, 0.215, 0.255),
        rot=(math.radians(8.0), 0.0, 0.0),
        cuts=3,
    )
    belly = make_ellipsoid(
        "Hawk_Belly",
        mats["Mat_Belly"],
        loc=(0.0, -0.058, 0.69),
        radii=(0.188, 0.178, 0.195),
        cuts=3,
        outline_weight=0.0,
    )
    # 3 bold curved rust-terracotta falcon breast bars!
    bar_objs = []
    for idx, (bz, span_x, rad_b) in enumerate([(0.77, 0.145, 0.018), (0.695, 0.155, 0.017), (0.62, 0.125, 0.015)]):
        uz = (bz - 0.69) / 0.195
        y_c = -0.058 - math.sqrt(max(0.1, 1.0 - uz * uz)) * 0.178 - 0.008
        ux_end = span_x / 0.188
        y_e = -0.058 - math.sqrt(max(0.08, 1.0 - ux_end * ux_end - uz * uz)) * 0.178 - 0.006
        bar_objs.append(
            make_tube(
                f"Hawk_BreastBar_{idx}",
                mats["Mat_Accent"],
                [(-span_x, y_e, bz + 0.012), (0.0, y_c, bz - 0.008), (+span_x, y_e, bz + 0.012)],
                [rad_b * 0.85, rad_b, rad_b * 0.85],
                segs=7,
                smooth_subdivs=2,
                outline_weight=0.0,
            )
        )

    # Sleek peregrine falcon helmet head + white cheek patches + dark malar teardrop stripes!
    head_c = Vector((0.0, -0.04, 1.045))
    head_r = (0.205, 0.205, 0.182)
    head = make_ellipsoid("Hawk_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)
    # Noble peregrine falcon white cheek & throat patches + outer dark malar helmet stripes!
    cheek_l = make_ellipsoid(
        "Hawk_Cheek_L",
        mats["Mat_Detail2"],
        loc=(+0.112, -0.156, 0.968),
        radii=(0.088, 0.082, 0.068),
        rot=(0.0, 0.0, math.radians(-22.0)),
        cuts=2,
        outline_weight=0.0,
    )
    cheek_r = mirror_x(cheek_l, "Hawk_Cheek_R")
    # Dark peregrine malar stripe framing the OUTER cheek edge cleanly (zero "crying tears"!)
    malar_l = make_tube(
        "Hawk_Malar_L",
        mats["Mat_Dark"],
        [(+0.148, -0.178, 1.032), (+0.172, -0.150, 0.972), (+0.165, -0.132, 0.922)],
        [0.018, 0.020, 0.010],
        segs=7,
        outline_weight=0.0,
    )
    malar_r = mirror_x(malar_l, "Hawk_Malar_R")
    # Swept aerodynamic crown ridge
    crown_ridge = make_horn_or_fang(
        "Hawk_CrownRidge",
        mats["Mat_Primary"],
        (0.0, -0.01, 1.19),
        (0.0, +0.12, +0.08),
        base_r=0.048,
        tip_r=0.008,
        curve_mid=(0.0, 0.04, 0.03),
        segs=7,
        outline_weight=root_fade_weight((0.0, -0.01, 1.19), 0.02, 0.06),
    )

    eyes = make_surface_eyes(
        "Hawk_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.104,
        eye_z_off=0.018,
        radius=0.055,
        brow=True,
        brow_angle_deg=21.0,
        brow_height_mul=0.72,
        dark_mask=True,
    )
    # Sharp hooked yellow falcon beak with jet-black raptor tip!
    beak_objs = make_hooked_beak(
        "Hawk_Beak",
        mats["Mat_Detail"],
        base_loc=(0.0, -0.218, 1.005),
        length=0.205,
        width=0.105,
        height=0.092,
        hook_drop=0.072,
        mat_tip=mats["Mat_Dark"],
        tip_start=0.56,
        lower_mat=mats["Mat_Detail"],
    )

    # ICONIC SWEPT POINTED SUPERSONIC FALCON WINGS (sharp fighter-jet swept back & high!)
    wing_stations = [
        (0.00, -0.048, +0.058, +0.10, -0.12),
        (0.28, -0.032, +0.072, +0.24, -0.10),
        (0.58, +0.005, +0.098, +0.34, +0.02),
        (0.84, +0.055, +0.135, +0.39, +0.18),
        (1.00, +0.110, +0.165, +0.36, +0.29),
    ]
    w_l_main = make_lofted_wing(
        "Hawk_WingMain_L",
        mats["Mat_Primary"],
        root_loc=(+0.16, 0.03, 0.83),
        span=0.72,
        stations=wing_stations,
        n_span=9,
    )
    # Razor-sharp pointed falcon tip feather + crisp secondary notch
    w_l_prims = make_primary_feathers(
        "Hawk_WingPrim_L",
        mats["Mat_Primary"],
        [
            ((+0.80, 0.13, 1.15), (+1.02, 0.22, 1.22), 0.044, 0.007, 0.38),
            ((+0.72, 0.11, 1.02), (+0.92, 0.18, 1.04), 0.040, 0.008, 0.40),
        ],
    )
    # Smoothly tapered steel-slate covert panel hugging front & back of swept falcon wing cleanly!
    covert_stations = [
        (0.00, -0.046, +0.066, +0.09, -0.05),
        (0.48, -0.016, +0.090, +0.20, +0.01),
        (0.82, +0.022, +0.114, +0.24, +0.11),
        (1.00, +0.046, +0.128, +0.22, +0.18),
    ]
    w_l_covert = make_lofted_wing(
        "Hawk_Covert_L",
        mats["Mat_Secondary"],
        root_loc=(+0.21, 0.03, 0.84),
        span=0.52,
        stations=covert_stations,
        n_span=7,
        root_fade=False,
        outline_weight=0.0,
    )
    wing_l_objs = [w_l_main, *w_l_prims, w_l_covert]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Aerodynamic BARRED hawk tail (with 2 crisp dark bands wrapping cleanly across top & underside!)
    tail_objs = make_tail_fan(
        "Hawk_Tail",
        mats["Mat_Secondary"],
        root_loc=(0.0, 0.16, 0.60),
        length=0.44,
        spread_x=0.15,
        drop_z=0.16,
        n_feathers=5,
        feather_w=0.060,
        center_long_mul=1.10,
    )
    for b_idx, (ty, tz, tw) in enumerate([(0.37, 0.525, 0.145), (0.49, 0.480, 0.168)]):
        tail_objs.append(
            make_box(
                f"Hawk_TailBar_{b_idx}",
                mats["Mat_Dark"],
                loc=(0.0, ty, tz),
                size=(tw * 2.0, 0.040, 0.046),
                rot=(math.radians(-20.0), 0.0, 0.0),
                bevel=0.0,
                outline_weight=0.0,
            )
        )

    # Fierce golden raptor talons!
    leg_l_objs = make_bird_talons(
        "Hawk_Foot_L",
        mats["Mat_Detail"],
        mats["Mat_Dark"],
        hip_loc=(+0.125, -0.02, 0.53),
        foot_z=0.33,
        toe_len=0.108,
        toe_r=0.022,
    )
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    arm = make_avian_armature(
        "DivingHawk_Armature",
        z_pelvis=0.60,
        z_spine=0.78,
        z_head=0.96,
        z_top=1.34,
        head_y=-0.04,
        wing_root=(0.18, 0.03, 0.84),
        wing_mid=(0.52, 0.08, 1.00),
        wing_tip=(0.94, 0.18, 1.16),
        leg_x=0.125,
        leg_top_z=0.53,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.16, 0.60),
        tail_mid=(0.0, 0.38, 0.52),
        tail_tip=(0.0, 0.60, 0.44),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_chain(belly, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_rigid(bar_objs, arm, "Spine")
    bind_rigid([head, cheek_l, cheek_r, malar_l, malar_r, crown_ridge, *eyes, *beak_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.52, blend=0.16)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.52, blend=0.16)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.20)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.05, "flap_speed": 1.15})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 7. HUNTING EAGLE (`hunting-eagle.glb`)
# ============================================================================

def build_hunting_eagle(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#3E2723",       # Majestic dark chocolate eagle wings & back
        "Mat_PrimaryDark": "#271815",
        "Mat_Belly": "#4E342E",         # Broad dark-chocolate armored breast
        "Mat_Detail": "#6D4C41",        # Warm bronze chest & wing covert trim
        "Mat_Secondary": "#FFFFFF",     # Unmistakable SNOWY-WHITE eagle head, jagged collar & tail!
        "Mat_Accent": "#FBBF24",        # Heavy hooked golden eagle beak & powerful golden talons!
        "Mat_Detail2": "#F59E0B",       # Fierce golden V-brow ridge!
        "Mat_Wing": "#CBD5E1",          # Crisp white tail feather shaft accents
        "Mat_Dark": "#1C1917",          # Sharp dark talon claws
        "Mat_EyeIris": "#EAB308",       # Piercing golden eagle eyes
    })

    # Majestic broad dark-chocolate torso
    body = make_ellipsoid(
        "Eagle_Body",
        mats["Mat_Belly"],
        loc=(0.0, 0.01, 0.72),
        radii=(0.275, 0.245, 0.275),
        cuts=3,
    )
    # Sculpted bronze chest armor V-chevrons!
    chest_chevrons = []
    for idx, cz in enumerate((0.71, 0.61)):
        chest_chevrons.append(
            make_tube(
                f"Eagle_ChestChev_{idx}",
                mats["Mat_Detail"],
                [(-0.155, -0.185, cz + 0.04), (0.0, -0.242, cz - 0.025), (+0.155, -0.185, cz + 0.04)],
                [0.018, 0.024, 0.018],
                segs=7,
                smooth_subdivs=1,
                outline_weight=0.0,
            )
        )

    # UNMISTAKABLE SNOWY-WHITE EAGLE HEAD + JAGGED 360-DEGREE WHITE MANTLE COLLAR!
    head_c = Vector((0.0, -0.035, 1.095))
    head_r = (0.235, 0.228, 0.210)
    head = make_ellipsoid("Eagle_Head", mats["Mat_Secondary"], loc=head_c, radii=head_r, cuts=3)
    # Jagged feathered snowy-white collar points cascading over the chocolate shoulders 360 degrees!
    collar_spikes = []
    n_spikes = 10
    for i in range(n_spikes):
        ang = (i / float(n_spikes)) * math.tau + math.pi / n_spikes
        ca, sa = math.cos(ang), math.sin(ang)
        p0 = Vector((ca * 0.205, -0.02 + sa * 0.195, 0.975))
        p1 = Vector((ca * 0.275, -0.01 + sa * 0.250, 0.835))
        collar_spikes.append(
            make_horn_or_fang(
                f"Eagle_WhiteCollar_{i}",
                mats["Mat_Secondary"],
                p0,
                p1 - p0,
                base_r=0.062,
                tip_r=0.008,
                curve_mid=(ca * 0.02, sa * 0.02, 0.01),
                segs=7,
                steps=5,
                outline_weight=root_fade_weight(p0, 0.03, 0.08),
            )
        )

    # Fierce single sculpted golden V-brow ridge overhanging piercing golden eagle eyes (no double-brow!)
    eyes = make_surface_eyes(
        "Eagle_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.114,
        eye_z_off=0.008,
        radius=0.058,
        brow=False,
        dark_mask=False,
        sclera_outline=0.48,
    )
    gbrow_l = make_tube(
        "Eagle_GoldBrow_L",
        mats["Mat_Detail2"],
        [(+0.022, -0.258, 1.128), (+0.115, -0.244, 1.158), (+0.208, -0.170, 1.186)],
        [0.022, 0.028, 0.018],
        segs=7,
        outline_weight=0.45,
    )
    gbrow_r = mirror_x(gbrow_l, "Eagle_GoldBrow_R")

    # Heavy powerful hooked golden eagle beak!
    beak_objs = make_hooked_beak(
        "Eagle_Beak",
        mats["Mat_Accent"],
        base_loc=(0.0, -0.238, 1.045),
        length=0.270,
        width=0.148,
        height=0.128,
        hook_drop=0.098,
        lower_mat=mats["Mat_Detail2"],
    )

    # MAJESTIC BROAD DARK-CHOCOLATE EAGLE WINGS with warm bronze covert trim & splayed primaries!
    wing_stations = [
        (0.00, -0.055, +0.068, +0.14, -0.14),
        (0.28, -0.038, +0.078, +0.26, -0.16),
        (0.58, -0.012, +0.098, +0.26, -0.15),
        (0.84, +0.020, +0.125, +0.17, -0.10),
        (1.00, +0.055, +0.145, +0.06, -0.04),
    ]
    w_l_main = make_lofted_wing(
        "Eagle_WingMain_L",
        mats["Mat_Primary"],
        root_loc=(+0.20, 0.03, 0.86),
        span=0.72,
        stations=wing_stations,
        n_span=9,
    )
    w_l_prims = make_primary_feathers(
        "Eagle_WingPrim_L",
        mats["Mat_Primary"],
        [
            ((+0.82, 0.10, 0.96), (+1.08, 0.16, 1.00), 0.050, 0.010, 0.42),
            ((+0.78, 0.10, 0.88), (+1.05, 0.16, 0.86), 0.048, 0.010, 0.42),
            ((+0.72, 0.10, 0.80), (+0.96, 0.15, 0.72), 0.046, 0.010, 0.42),
            ((+0.60, 0.09, 0.74), (+0.82, 0.14, 0.64), 0.046, 0.010, 0.44),
        ],
    )
    covert_stations = [
        (0.00, -0.056, +0.074, +0.14, +0.00),
        (0.48, -0.038, +0.092, +0.22, -0.01),
        (1.00, +0.005, +0.118, +0.14, +0.02),
    ]
    w_l_covert = make_lofted_wing(
        "Eagle_Covert_L",
        mats["Mat_Detail"],
        root_loc=(+0.24, 0.03, 0.87),
        span=0.52,
        stations=covert_stations,
        n_span=6,
        root_fade=False,
        outline_weight=0.0,
    )
    wing_l_objs = [w_l_main, *w_l_prims, w_l_covert]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # ICONIC SNOWY-WHITE FANNED EAGLE TAIL!
    tail_objs = make_tail_fan(
        "Eagle_Tail",
        mats["Mat_Secondary"],
        root_loc=(0.0, 0.18, 0.62),
        length=0.44,
        spread_x=0.25,
        drop_z=0.14,
        n_feathers=5,
        feather_w=0.078,
        center_long_mul=1.14,
    )
    # Subtle grey feather shafts on back of white tail
    tshaft_l = make_tube("Eagle_TailShaft_L", mats["Mat_Wing"], [(+0.06, 0.24, 0.62), (+0.14, 0.52, 0.52)], [0.012, 0.008], segs=6, outline_weight=0.0)
    tshaft_r = mirror_x(tshaft_l, "Eagle_TailShaft_R")
    tail_objs.extend([tshaft_l, tshaft_r])

    # Powerful golden grasping eagle talons with dark-brown feathered thighs!
    leg_l_objs = make_bird_talons(
        "Eagle_Foot_L",
        mats["Mat_Accent"],
        mats["Mat_Dark"],
        hip_loc=(+0.145, -0.02, 0.54),
        foot_z=0.33,
        toe_len=0.122,
        toe_r=0.025,
        leg_r=0.030,
        feathered_boot_mat=mats["Mat_Primary"],
    )
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    arm = make_avian_armature(
        "HuntingEagle_Armature",
        z_pelvis=0.62,
        z_spine=0.82,
        z_head=1.00,
        z_top=1.42,
        head_y=-0.04,
        wing_root=(0.22, 0.03, 0.87),
        wing_mid=(0.56, 0.08, 0.94),
        wing_tip=(0.98, 0.16, 0.90),
        leg_x=0.145,
        leg_top_z=0.54,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.18, 0.62),
        tail_mid=(0.0, 0.40, 0.55),
        tail_tip=(0.0, 0.62, 0.48),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_rigid(chest_chevrons, arm, "Spine")
    bind_rigid([head, *collar_spikes, *eyes, gbrow_l, gbrow_r, *beak_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.56, blend=0.16)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.56, blend=0.16)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.20)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.0, "flap_speed": 0.9})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 8. SHADOW BAT (`shadow-bat.glb`)
# ============================================================================

def build_shadow_bat(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#1E1B4B",       # Velvety midnight-indigo bat fur
        "Mat_PrimaryDark": "#0F0D2E",
        "Mat_Wing": "#4C1D95",          # Scalloped leathery deep-violet bat wings!
        "Mat_Detail": "#7C3AED",        # Raised bright-violet wing finger ribs
        "Mat_Belly": "#6D28D9",         # Fluffy plum vampire chest ruff & claws
        "Mat_Accent": "#DB2777",        # Hot magenta inner radar ears & leaf nose!
        "Mat_Bone": "#FFFFFF",          # Twin sharp white vampire fangs & grin!
        "Mat_EyeIris": "#F43F5E",       # Glowing crimson-rose bat eyes!
    })

    # Plump chibi vampire bat torso
    body = make_ellipsoid(
        "Bat_Body",
        mats["Mat_Primary"],
        loc=(0.0, 0.01, 0.66),
        radii=(0.24, 0.215, 0.235),
        cuts=3,
    )
    # Fluffy jagged plum vampire chest ruff!
    ruff_objs = []
    for i, (rx_off, rz_len) in enumerate([(-0.14, 0.12), (-0.07, 0.16), (0.0, 0.19), (+0.07, 0.16), (+0.14, 0.12)]):
        uy = -math.sqrt(max(0.15, 1.0 - (rx_off / 0.24) ** 2)) * 0.20
        ruff_objs.append(
            make_horn_or_fang(
                f"Bat_Ruff_{i}",
                mats["Mat_Belly"],
                (rx_off, uy - 0.01, 0.855),
                (rx_off * 0.12, -0.025, -rz_len),
                base_r=0.052,
                tip_r=0.008,
                curve_mid=(0.0, -0.018, -0.01),
                segs=7,
                steps=5,
                outline_weight=0.55,
            )
        )

    # Wide chibi bat head + HUGE pointed radar ears + leaf nose + cute vampire fangs!
    head_c = Vector((0.0, -0.025, 1.015))
    head_r = (0.245, 0.215, 0.190)
    head = make_ellipsoid("Bat_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Huge pointed radar ears with hot-magenta inner dishes!
    ear_pts = [
        (0.00, -0.04),
        (+0.18, +0.34),
        (-0.04, +0.16),
        (-0.10, +0.02),
    ]
    ear_l = make_extruded_poly(
        "Bat_Ear_L",
        mats["Mat_Primary"],
        ear_pts,
        depth=0.064,
        plane="XZ",
        loc=(+0.155, -0.01, 1.12),
        rot=(0.0, 0.0, math.radians(-16.0)),
        bevel=0.012,
        outline_weight=root_fade_weight((+0.155, -0.01, 1.12), 0.03, 0.09),
    )
    ear_inner_pts = [
        (0.01, +0.01),
        (+0.135, +0.265),
        (-0.02, +0.13),
        (-0.05, +0.04),
    ]
    ear_in_l = make_extruded_poly(
        "Bat_EarInner_L",
        mats["Mat_Accent"],
        ear_inner_pts,
        depth=0.024,
        plane="XZ",
        loc=(+0.155, -0.040, 1.12),
        rot=(0.0, 0.0, math.radians(-16.0)),
        bevel=0.004,
        outline_weight=0.0,
    )
    ear_r = mirror_x(ear_l, "Bat_Ear_R")
    ear_in_r = mirror_x(ear_in_l, "Bat_EarInner_R")

    # Crimson-rose eyes + snug crisp white darkMask brows
    eyes = make_surface_eyes(
        "Bat_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.112,
        eye_z_off=0.018,
        radius=0.058,
        brow=True,
        brow_angle_deg=18.0,
        brow_height_mul=0.72,
        dark_mask=True,
    )

    # Cute magenta bat leaf-nose!
    nose = make_extruded_poly(
        "Bat_LeafNose",
        mats["Mat_Accent"],
        [(0.0, +0.045), (+0.044, -0.008), (0.0, -0.034), (-0.044, -0.008)],
        depth=0.036,
        plane="XZ",
        loc=(0.0, -0.240, 0.995),
        bevel=0.007,
        outline_weight=0.45,
    )
    # Crisp white cheeky smirk + TWO UNMISTAKABLE SHARP WHITE VAMPIRE FANGS!
    mouth_smile = make_tube(
        "Bat_MouthLine",
        mats["Mat_Bone"],
        [(-0.098, -0.210, 0.936), (0.0, -0.236, 0.916), (+0.098, -0.210, 0.936)],
        0.011,
        segs=7,
        smooth_subdivs=2,
        outline_weight=0.0,
    )
    fang_l = make_horn_or_fang(
        "Bat_Fang_L",
        mats["Mat_Bone"],
        (+0.064, -0.228, 0.928),
        (+0.006, -0.020, -0.080),
        base_r=0.026,
        tip_r=0.003,
        curve_mid=(0.0, -0.008, -0.01),
        segs=7,
        steps=5,
        outline_weight=0.65,
    )
    fang_r = mirror_x(fang_l, "Bat_Fang_R")

    # SCALLOPED LEATHERY VAMPIRE BAT WINGS (swept gracefully back in profile + arched elbow + thumb claw + finger ribs!)
    wing_stations = [
        (0.00, -0.035, +0.045, +0.10, -0.14),
        (0.22, -0.015, +0.068, +0.26, -0.10),  # First scallop arch up!
        (0.42, +0.008, +0.092, +0.38, -0.22),  # High bat wing elbow + deep lower finger point!
        (0.62, +0.035, +0.118, +0.34, -0.10),  # Second scallop bay!
        (0.80, +0.068, +0.148, +0.26, -0.20),  # Outer finger point!
        (1.00, +0.115, +0.185, +0.16, +0.04),  # Swept bat wingtip!
    ]
    w_l_mem = make_lofted_wing(
        "Bat_WingMem_L",
        mats["Mat_Wing"],
        root_loc=(+0.17, 0.03, 0.78),
        span=0.76,
        stations=wing_stations,
        n_span=11,
        profile_segs=8,
    )
    # Dark leading wing-arm bone + hooked bat thumb claw at the upper elbow apex!
    elbow_pt = Vector((+0.49, 0.080, 1.155))
    w_l_arm = make_tube(
        "Bat_WingArm_L",
        mats["Mat_Primary"],
        [(+0.17, 0.03, 0.87), (+0.34, 0.055, 1.03), elbow_pt, (+0.74, 0.125, 1.07), (+0.93, 0.180, 0.94)],
        [0.034, 0.028, 0.030, 0.024, 0.016],
        segs=8,
        outline_weight=0.85,
    )
    w_l_thumb = make_horn_or_fang(
        "Bat_WingThumb_L",
        mats["Mat_Bone"],
        elbow_pt + Vector((0.0, 0.0, 0.01)),
        (-0.025, -0.030, +0.095),
        base_r=0.020,
        tip_r=0.004,
        curve_mid=(-0.01, -0.015, 0.03),
        segs=7,
        outline_weight=0.80,
    )
    # Raised bright-violet membrane finger struts on BOTH front and back!
    w_l_ribs = [
        make_tube("Bat_Rib1F_L", mats["Mat_Detail"], [elbow_pt + Vector((0.0, -0.032, -0.01)), (+0.50, 0.045, 0.58)], [0.016, 0.010], segs=6, outline_weight=0.0),
        make_tube("Bat_Rib2F_L", mats["Mat_Detail"], [elbow_pt + Vector((0.0, -0.032, -0.01)), (+0.77, 0.095, 0.60)], [0.016, 0.010], segs=6, outline_weight=0.0),
        make_tube("Bat_Rib1B_L", mats["Mat_Detail"], [elbow_pt + Vector((0.0, +0.042, -0.01)), (+0.50, 0.125, 0.58)], [0.016, 0.010], segs=6, outline_weight=0.0),
        make_tube("Bat_Rib2B_L", mats["Mat_Detail"], [elbow_pt + Vector((0.0, +0.042, -0.01)), (+0.77, 0.175, 0.60)], [0.016, 0.010], segs=6, outline_weight=0.0),
    ]
    wing_l_objs = [w_l_mem, w_l_arm, w_l_thumb, *w_l_ribs]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Pointed swept forked bat tail membrane (graceful V-notch silhouette in front, back & profile!)
    tail_pts = [
        (-0.095, +0.04),
        (+0.095, +0.04),
        (+0.145, -0.22),
        (+0.055, -0.14),
        (0.000, -0.08),
        (-0.055, -0.14),
        (-0.145, -0.22),
    ]
    tail_mem = make_extruded_poly(
        "Bat_TailMem",
        mats["Mat_Primary"],
        tail_pts,
        depth=0.028,
        plane="XZ",
        loc=(0.0, 0.16, 0.52),
        rot=(math.radians(42.0), 0.0, 0.0),
        bevel=0.005,
        outline_weight=root_fade_weight((0.0, 0.15, 0.54), 0.02, 0.08),
    )
    leg_l_objs = make_bird_talons(
        "Bat_Foot_L",
        mats["Mat_Belly"],
        mats["Mat_PrimaryDark"],
        hip_loc=(+0.11, 0.00, 0.48),
        foot_z=0.34,
        toe_len=0.082,
        toe_r=0.019,
        leg_r=0.022,
    )
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    arm = make_avian_armature(
        "ShadowBat_Armature",
        z_pelvis=0.58,
        z_spine=0.74,
        z_head=0.90,
        z_top=1.34,
        head_y=-0.03,
        wing_root=(0.18, 0.03, 0.80),
        wing_mid=(0.50, 0.07, 0.94),
        wing_tip=(0.90, 0.14, 0.90),
        leg_x=0.11,
        leg_y=0.0,
        leg_top_z=0.48,
        leg_bot_z=0.30,
        tail_root=(0.0, 0.13, 0.52),
        tail_mid=(0.0, 0.22, 0.42),
        tail_tip=(0.0, 0.30, 0.34),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_rigid(ruff_objs, arm, "Spine")
    bind_rigid([head, ear_l, ear_r, ear_in_l, ear_in_r, *eyes, nose, mouth_smile, fang_l, fang_r], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.50, blend=0.15)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.50, blend=0.15)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    bind_chain(tail_mem, arm, ["Tail_0", "Tail_1"], softness=0.18)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.05, "flap_speed": 1.35})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 9. PRISM MOTH (`prism-moth.glb`) — Matches `prism-moth.webp` + `PrismMothRig`!
# ============================================================================

def build_prism_moth(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#312E81",       # Velvety twilight indigo abdomen
        "Mat_PrimaryDark": "#1E1B4B",   # Deep indigo head & stained-glass wing frame
        "Mat_Belly": "#E0E7FF",         # Fluffy pale-lavender cream moth neck collar!
        "Mat_Secondary": "#F43F5E",     # Vibrant stained-glass rose-coral wing facet!
        "Mat_Accent": "#FACC15",        # Sunlit gold stained-glass facet & feathery antennae!
        "Mat_Detail": "#14B8A6",        # Emerald-teal stained-glass hindwing facet & prism mote!
        "Mat_Detail2": "#8B5CF6",       # Iridescent violet stained-glass facet!
        "Mat_Wing": "#67E8F9",          # Luminous pastel aqua-cyan outer wingtip facet (opaque cel!)
        "Mat_Armor": "#6366F1",         # Velvet indigo abdomen stripe rings
        "Mat_Glow": "#FACC15",          # Glowing golden chest gem & tail sparkle orbs!
        "Mat_Glow2": "#E0F2FE",         # Radiant white-cyan wing eye-spot sparkles!
        "Mat_EyeIris": "#38BDF8",       # Bright crystalline sky-blue moth eyes!
    })

    # Plump velvety striped twilight moth abdomen
    body = make_ellipsoid(
        "Moth_Abdomen",
        mats["Mat_Primary"],
        loc=(0.0, 0.02, 0.65),
        radii=(0.205, 0.210, 0.240),
        rot=(math.radians(10.0), 0.0, 0.0),
        cuts=3,
    )
    # Velvet indigo horizontal abdominal rings wrapping cleanly 360 degrees
    abd_rings = []
    for idx, (rz_pos, rx_r, ry_r) in enumerate([(0.66, 0.208, 0.212), (0.56, 0.188, 0.192)]):
        pts = [
            (math.cos(a) * rx_r, 0.02 + math.sin(a) * ry_r, rz_pos)
            for a in [k * math.tau / 16.0 for k in range(16)]
        ]
        abd_rings.append(
            make_tube(f"Moth_AbdRing_{idx}", mats["Mat_Armor"], pts, 0.016, segs=6, closed=True, outline_weight=0.0)
        )

    # FLUFFY CLOUD-LIKE LAVENDER-CREAM NECK COLLAR (iconic from `prism-moth.webp`!) + diamond gold chest gem!
    collar_objs = make_ruff_ring(
        "Moth_Collar",
        mats["Mat_Belly"],
        center=(0.0, -0.015, 0.875),
        rx=0.195,
        ry=0.178,
        n_lobes=8,
        lobe_r=(0.095, 0.086, 0.078),
        z_wave=0.014,
        outline_weight=0.92,
    )
    chest_gem = make_extruded_poly(
        "Moth_ChestGem",
        mats["Mat_Glow"],
        diamond_pts(0.056, 0.082),
        depth=0.036,
        plane="XZ",
        loc=(0.0, -0.228, 0.845),
        bevel=0.008,
        outline_weight=0.75,
    )

    # Cute dark twilight-indigo moth head + FEATHERY GOLDEN PLUMOSE ANTENNAE (matching `prism-moth.webp`!)
    head_c = Vector((0.0, -0.035, 1.04))
    head_r = (0.195, 0.185, 0.165)
    head = make_ellipsoid("Moth_Head", mats["Mat_PrimaryDark"], loc=head_c, radii=head_r, cuts=3)
    eyes = make_surface_eyes(
        "Moth_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.102,
        eye_z_off=0.012,
        radius=0.058,
        brow=True,
        brow_angle_deg=12.0,
        brow_height_mul=0.72,
        dark_mask=True,
    )
    # Curled golden proboscis / happy smile
    proboscis = make_tube(
        "Moth_Smile",
        mats["Mat_Belly"],
        [(-0.062, -0.202, 0.968), (0.0, -0.220, 0.950), (+0.062, -0.202, 0.968)],
        0.011,
        segs=6,
        smooth_subdivs=1,
        outline_weight=0.0,
    )

    # Lush curled feathery golden antennae (main curved stem + sculpted golden feather fronds!)
    ant_l_stem = make_tube(
        "Moth_AntStem_L",
        mats["Mat_Accent"],
        [(+0.085, -0.06, 1.16), (+0.155, -0.08, 1.29), (+0.265, -0.06, 1.355), (+0.325, -0.03, 1.315)],
        [0.024, 0.028, 0.024, 0.015],
        segs=8,
        smooth_subdivs=2,
        outline_weight=0.88,
    )
    ant_l_fronds = [
        make_ellipsoid("Moth_AntFrond1_L", mats["Mat_Accent"], loc=(+0.165, -0.075, 1.285), radii=(0.052, 0.024, 0.026), rot=(0.0, math.radians(-35.0), 0.0), cuts=2, outline_weight=0.75),
        make_ellipsoid("Moth_AntFrond2_L", mats["Mat_Accent"], loc=(+0.235, -0.065, 1.345), radii=(0.056, 0.024, 0.028), rot=(0.0, math.radians(-10.0), 0.0), cuts=2, outline_weight=0.75),
        make_ellipsoid("Moth_AntFrond3_L", mats["Mat_Accent"], loc=(+0.300, -0.042, 1.338), radii=(0.048, 0.022, 0.026), rot=(0.0, math.radians(24.0), 0.0), cuts=2, outline_weight=0.75),
    ]
    ant_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in [ant_l_stem, *ant_l_fronds]]

    # SHOWSTOPPER STAINED-GLASS RAINBOW MOTH WINGS (Opaque cel, faceted on BOTH Front & Back!)
    # Sweeping upper forewing frame + lush lower hindwing lobe!
    fore_stations = [
        (0.00, -0.028, +0.034, +0.09, -0.10),
        (0.28, -0.015, +0.048, +0.28, -0.10),
        (0.62, +0.012, +0.072, +0.40, -0.04),
        (0.88, +0.042, +0.098, +0.39, +0.08),
        (1.00, +0.065, +0.115, +0.28, +0.16),
    ]
    w_l_fore = make_lofted_wing(
        "Moth_ForeFrame_L",
        mats["Mat_PrimaryDark"],
        root_loc=(+0.15, 0.02, 0.85),
        span=0.80,
        stations=fore_stations,
        n_span=9,
    )
    hind_stations = [
        (0.00, -0.018, +0.040, +0.04, -0.13),
        (0.35, -0.005, +0.055, +0.04, -0.22),
        (0.72, +0.022, +0.078, +0.00, -0.20),
        (1.00, +0.048, +0.098, -0.04, -0.10),
    ]
    w_l_hind = make_lofted_wing(
        "Moth_HindFrame_L",
        mats["Mat_PrimaryDark"],
        root_loc=(+0.15, 0.035, 0.72),
        span=0.56,
        stations=hind_stations,
        n_span=7,
    )

    # Crisp stained-glass rainbow facet panels sitting flush on BOTH front & back of the wing frames!
    # Zero bevel keeps lead borders razor-sharp AND saves ~2,500 tris!
    def _make_wing_facet_pair(fname, mat, pts_xz, y_sweep_scale=0.095, y_front=-0.012, y_back=+0.056):
        """Place crisp stained-glass facet panels hugging both front and back of the swept left wing."""
        def _def_f(x, y, z):
            u = max(0.0, min(1.0, (x - 0.15) / 0.80))
            return (x, y + y_sweep_scale * (u ** 1.15), z)

        f_front = make_extruded_poly(
            f"{fname}_F_L",
            mat,
            pts_xz,
            depth=0.018,
            plane="XZ",
            loc=(0.0, y_front, 0.0),
            bevel=0.0,
            deform_fn=_def_f,
            outline_weight=0.0,
        )
        f_back = make_extruded_poly(
            f"{fname}_B_L",
            mat,
            pts_xz,
            depth=0.018,
            plane="XZ",
            loc=(0.0, y_back, 0.0),
            bevel=0.0,
            deform_fn=_def_f,
            outline_weight=0.0,
        )
        return [f_front, f_back]

    w_l_facets = []
    # 1. Inner upper violet prism facet
    w_l_facets.extend(_make_wing_facet_pair("Moth_FacViolet", mats["Mat_Detail2"], [(+0.21, 0.90), (+0.43, 1.07), (+0.52, 0.94), (+0.32, 0.80)]))
    # 2. Leading mid rose-coral stained-glass facet
    w_l_facets.extend(_make_wing_facet_pair("Moth_FacCoral", mats["Mat_Secondary"], [(+0.46, 1.09), (+0.74, 1.21), (+0.72, 1.01), (+0.54, 0.96)]))
    # 3. Outer wingtip luminous pastel aqua-cyan facet!
    w_l_facets.extend(_make_wing_facet_pair("Moth_FacCyan", mats["Mat_Wing"], [(+0.76, 1.20), (+0.91, 1.12), (+0.84, 0.97), (+0.74, 1.02)]))
    # 4. Mid-lower sunlit gold facet!
    w_l_facets.extend(_make_wing_facet_pair("Moth_FacGold", mats["Mat_Accent"], [(+0.35, 0.80), (+0.53, 0.93), (+0.72, 0.98), (+0.65, 0.83), (+0.46, 0.78)]))
    # 5. Lower hindwing emerald-teal facet (inset cleanly inside hindwing indigo border!)
    w_l_facets.extend(_make_wing_facet_pair("Moth_FacTeal", mats["Mat_Detail"], [(+0.24, 0.73), (+0.46, 0.73), (+0.60, 0.62), (+0.46, 0.56), (+0.26, 0.61)], y_sweep_scale=0.072, y_front=+0.008, y_back=+0.074))
    # 6. Lower outer hindwing lavender-violet lobe (inset cleanly inside hindwing border!)
    w_l_facets.extend(_make_wing_facet_pair("Moth_FacHindVio", mats["Mat_Detail2"], [(+0.48, 0.72), (+0.64, 0.70), (+0.62, 0.63), (+0.50, 0.59)], y_sweep_scale=0.075, y_front=+0.010, y_back=+0.076))

    # Glowing white-cyan eye-spot & gold star sparkles on BOTH front and back of upper forewings!
    spark_f_l = make_uv_sphere("Moth_EyeSpotF_L", mats["Mat_Glow2"], loc=(+0.64, +0.025, 1.06), r=0.036, scale=(1.0, 0.45, 1.0), segs=10, rings=8, outline_weight=0.0)
    spark_b_l = make_uv_sphere("Moth_EyeSpotB_L", mats["Mat_Glow2"], loc=(+0.64, +0.118, 1.06), r=0.036, scale=(1.0, 0.45, 1.0), segs=10, rings=8, outline_weight=0.0)
    spark2_f_l = make_extruded_poly("Moth_StarSparkF_L", mats["Mat_Glow"], star_pts(0.036, 0.013, tips=4), depth=0.014, plane="XZ", loc=(+0.80, +0.052, 1.11), bevel=0.0, outline_weight=0.0)
    spark2_b_l = make_extruded_poly("Moth_StarSparkB_L", mats["Mat_Glow"], star_pts(0.036, 0.013, tips=4), depth=0.014, plane="XZ", loc=(+0.80, +0.146, 1.11), bevel=0.0, outline_weight=0.0)

    wing_l_objs = [w_l_fore, w_l_hind, *w_l_facets, spark_f_l, spark_b_l, spark2_f_l, spark2_b_l]
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Shimmering swallowtail violet & teal hind-tails tipped with golden orbs!
    tail_l = make_tube(
        "Moth_SwallowTail_L",
        mats["Mat_Detail"],
        [(+0.08, 0.14, 0.50), (+0.16, 0.24, 0.40), (+0.13, 0.30, 0.30)],
        [0.044, 0.036, 0.022],
        segs=8,
        scale_xy=(1.1, 0.48),
        smooth_subdivs=1,
        outline_weight=0.88,
    )
    tail_r = make_tube(
        "Moth_SwallowTail_R",
        mats["Mat_Detail2"],
        [(-0.08, 0.14, 0.50), (-0.16, 0.24, 0.40), (-0.13, 0.30, 0.30)],
        [0.044, 0.036, 0.022],
        segs=8,
        scale_xy=(1.1, 0.48),
        smooth_subdivs=1,
        outline_weight=0.88,
    )
    tail_orb_l = make_uv_sphere("Moth_TailOrb_L", mats["Mat_Glow"], loc=(+0.13, 0.30, 0.30), r=0.032, segs=10, rings=8, outline_weight=0.0)
    tail_orb_r = make_uv_sphere("Moth_TailOrb_R", mats["Mat_Glow"], loc=(-0.13, 0.30, 0.30), r=0.032, segs=10, rings=8, outline_weight=0.0)
    tail_objs = [tail_l, tail_r, tail_orb_l, tail_orb_r]

    # Dainty dark moth forelegs clasping a glowing teal prism crystal mote!
    leg_l = make_tube("Moth_ForeLeg_L", mats["Mat_PrimaryDark"], [(+0.11, -0.10, 0.54), (+0.08, -0.17, 0.44), (+0.04, -0.19, 0.41)], [0.020, 0.017, 0.014], segs=7, outline_weight=0.80)
    leg_r = mirror_x(leg_l, "Moth_ForeLeg_R")
    prism_mote = make_extruded_poly(
        "Moth_PrismMote",
        mats["Mat_Detail"],
        diamond_pts(0.055, 0.082),
        depth=0.048,
        plane="XZ",
        loc=(0.0, -0.205, 0.41),
        bevel=0.010,
        outline_weight=0.82,
    )
    mote_core = make_uv_sphere("Moth_MoteCore", mats["Mat_Glow2"], loc=(0.0, -0.232, 0.41), r=0.022, segs=8, rings=6, outline_weight=0.0)

    arm = make_avian_armature(
        "PrismMoth_Armature",
        z_pelvis=0.58,
        z_spine=0.76,
        z_head=0.94,
        z_top=1.30,
        head_y=-0.03,
        wing_root=(0.17, 0.02, 0.84),
        wing_mid=(0.54, 0.06, 0.94),
        wing_tip=(0.94, 0.12, 1.02),
        leg_x=0.09,
        leg_y=-0.12,
        leg_top_z=0.54,
        leg_bot_z=0.38,
        tail_root=(0.0, 0.14, 0.50),
        tail_mid=(0.0, 0.22, 0.40),
        tail_tip=(0.0, 0.30, 0.30),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.24)
    bind_rigid([*abd_rings, prism_mote, mote_core], arm, "Pelvis")
    bind_rigid([*collar_objs, chest_gem], arm, "Spine")
    bind_rigid([head, *eyes, proboscis, ant_l_stem, *ant_l_fronds, *ant_r_objs], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.54, blend=0.18)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.54, blend=0.18)
    bind_rigid([leg_l], arm, "Leg_L")
    bind_rigid([leg_r], arm, "Leg_R")
    for to in tail_objs:
        bind_chain(to, arm, ["Tail_0", "Tail_1"], softness=0.18)

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.0, "flap_speed": 1.15})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 10. SWIFT BEE (`swift-bee.glb`)
# ============================================================================

def _make_insect_wing_pair_l(prefix, mat_wing, mat_vein, root_loc, fore_len=0.54, fore_h=0.22, hind_len=0.36, hind_h=0.14, tilt_z=0.24):
    """Build opaque pastel sky-blue oval teardrop bee forewing + smaller hindwing with crisp veins on both faces!"""
    r0 = Vector(root_loc)
    # Upper teardrop forewing
    f_stations = [
        (0.00, -0.022, +0.024, +0.03, -0.04),
        (0.28, -0.015, +0.034, +fore_h * 0.85, -fore_h * 0.28),
        (0.65, +0.008, +0.052, +fore_h * 1.10, -fore_h * 0.20),
        (0.90, +0.030, +0.068, +fore_h * 0.82, +fore_h * 0.08),
        (1.00, +0.042, +0.075, +fore_h * 0.48, +fore_h * 0.22),
    ]
    fore = make_lofted_wing(
        f"{prefix}_Fore_L",
        mat_wing,
        root_loc=r0,
        span=fore_len,
        stations=f_stations,
        n_span=8,
        profile_segs=8,
    )
    # Lower oval hindwing tucked slightly lower and behind
    h_stations = [
        (0.00, +0.000, +0.036, +0.02, -0.04),
        (0.35, +0.010, +0.052, +hind_h * 0.45, -hind_h * 0.72),
        (0.75, +0.028, +0.068, +hind_h * 0.35, -hind_h * 0.65),
        (1.00, +0.044, +0.078, +0.00, -hind_h * 0.22),
    ]
    hind = make_lofted_wing(
        f"{prefix}_Hind_L",
        mat_wing,
        root_loc=r0 + Vector((0.0, 0.03, -0.06)),
        span=hind_len,
        stations=h_stations,
        n_span=7,
        profile_segs=8,
    )
    # Crisp sky-blue veins on BOTH front and back of forewing (outline_weight=0.0!)
    vein1_f = make_tube(
        f"{prefix}_Vein1F_L",
        mat_vein,
        [r0 + Vector((0.05, -0.018, 0.02)), r0 + Vector((fore_len * 0.55, +0.002, fore_h * 0.48)), r0 + Vector((fore_len * 0.86, +0.026, fore_h * 0.52))],
        [0.011, 0.010, 0.007],
        segs=6,
        outline_weight=0.0,
    )
    vein1_b = make_tube(
        f"{prefix}_Vein1B_L",
        mat_vein,
        [r0 + Vector((0.05, +0.038, 0.02)), r0 + Vector((fore_len * 0.55, +0.056, fore_h * 0.48)), r0 + Vector((fore_len * 0.86, +0.072, fore_h * 0.52))],
        [0.011, 0.010, 0.007],
        segs=6,
        outline_weight=0.0,
    )
    vein2_f = make_tube(
        f"{prefix}_Vein2F_L",
        mat_vein,
        [r0 + Vector((fore_len * 0.38, -0.008, fore_h * 0.28)), r0 + Vector((fore_len * 0.68, +0.016, fore_h * 0.08))],
        [0.009, 0.006],
        segs=6,
        outline_weight=0.0,
    )
    vein2_b = make_tube(
        f"{prefix}_Vein2B_L",
        mat_vein,
        [r0 + Vector((fore_len * 0.38, +0.048, fore_h * 0.28)), r0 + Vector((fore_len * 0.68, +0.066, fore_h * 0.08))],
        [0.009, 0.006],
        segs=6,
        outline_weight=0.0,
    )
    return [fore, hind, vein1_f, vein1_b, vein2_f, vein2_b]


def build_swift_bee(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#FFDE00",       # Vibrant honey-gold bee fur
        "Mat_PrimaryDark": "#EAB308",
        "Mat_Dark": "#1E293B",          # Bold charcoal-black stripes, crown, legs, antennae, stinger!
        "Mat_Belly": "#FEF08A",         # Fluffy pale-yellow pollen neck collar!
        "Mat_Wing": "#BAE6FD",          # Opaque bright pastel sky-blue insect wings!
        "Mat_Detail": "#0284C7",        # Crisp sky-blue wing veins
        "Mat_Glow": "#A3E635",          # Glowing lime venom drop on sharp stinger tip!
        "Mat_EyeIris": "#B45309",       # Determined amber bee eyes
    })

    # Plump fuzzy honey-gold bee abdomen with 2 bold 360-degree charcoal-black stripes!
    body_c = Vector((0.0, 0.02, 0.66))
    body_r = (0.265, 0.255, 0.245)
    body = make_ellipsoid("Bee_Abdomen", mats["Mat_Primary"], loc=body_c, radii=body_r, cuts=3)

    stripe_objs = []
    for idx, z_off in enumerate((+0.045, -0.075)):
        uz = z_off / body_r[2]
        rad_scale = math.sqrt(max(0.15, 1.0 - uz * uz))
        sx = body_r[0] * rad_scale + 0.006
        sy = body_r[1] * rad_scale + 0.006
        pts = [
            (math.cos(a) * sx, body_c.y + math.sin(a) * sy, body_c.z + z_off - 0.015 * math.sin(a))
            for a in [k * math.tau / 20.0 for k in range(20)]
        ]
        stripe_objs.append(
            make_tube(f"Bee_Stripe_{idx}", mats["Mat_Dark"], pts, 0.036, segs=8, scale_xy=(0.55, 1.15), closed=True, outline_weight=0.0)
        )

    # Fluffy pale-yellow pollen neck collar ring
    collar_objs = make_ruff_ring(
        "Bee_Collar",
        mats["Mat_Belly"],
        center=(0.0, -0.01, 0.875),
        rx=0.225,
        ry=0.195,
        n_lobes=9,
        lobe_r=(0.088, 0.082, 0.072),
        z_wave=0.014,
        outline_weight=0.90,
    )

    # Expressive golden bee head + cleanly elevated crown cap (crisp golden forehead above brows!)
    head_c = Vector((0.0, -0.035, 1.035))
    head_r = (0.225, 0.205, 0.180)
    head = make_ellipsoid("Bee_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)
    crown_patch = make_ellipsoid(
        "Bee_CrownPatch",
        mats["Mat_Dark"],
        loc=(0.0, -0.025, 1.196),
        radii=(0.135, 0.125, 0.038),
        cuts=2,
        outline_weight=0.0,
    )
    # Bobbing elbowed black antennae with round knobbed tips!
    ant_l = make_tube(
        "Bee_Antenna_L",
        mats["Mat_Dark"],
        [(+0.085, -0.07, 1.18), (+0.160, -0.10, 1.30), (+0.255, -0.11, 1.275)],
        [0.020, 0.018, 0.016],
        segs=7,
        outline_weight=0.85,
    )
    ant_knob_l = make_uv_sphere("Bee_AntKnob_L", mats["Mat_Dark"], loc=(+0.262, -0.112, 1.272), r=0.034, segs=10, rings=8, outline_weight=0.85)
    ant_r = mirror_x(ant_l, "Bee_Antenna_R")
    ant_knob_r = mirror_x(ant_knob_l, "Bee_AntKnob_R")

    eyes = make_surface_eyes(
        "Bee_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.106,
        eye_z_off=-0.004,
        radius=0.056,
        brow=True,
        brow_angle_deg=18.0,
        brow_height_mul=0.78,
        dark_mask=False,
    )
    # Buzzing zigzag mandible smirk
    mouth = make_tube(
        "Bee_Mouth",
        mats["Mat_Ink"],
        [(-0.082, -0.220, 0.942), (-0.036, -0.236, 0.926), (0.0, -0.240, 0.942), (+0.036, -0.236, 0.926), (+0.082, -0.220, 0.942)],
        0.012,
        segs=6,
        outline_weight=0.0,
    )

    # Perky twin pairs of opaque pastel sky-blue veined wings!
    wing_l_objs = _make_insect_wing_pair_l(
        "Bee_Wing",
        mats["Mat_Wing"],
        mats["Mat_Detail"],
        root_loc=(+0.18, 0.05, 0.86),
        fore_len=0.62,
        fore_h=0.25,
        hind_len=0.40,
        hind_h=0.15,
    )
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # Sharp prominent darting black stinger + glowing lime venom drop!
    stinger = make_horn_or_fang(
        "Bee_Stinger",
        mats["Mat_Dark"],
        (0.0, +0.08, 0.44),
        (0.0, +0.23, -0.185),
        base_r=0.075,
        tip_r=0.006,
        curve_mid=(0.0, +0.06, -0.02),
        segs=10,
        outline_weight=root_fade_weight((0.0, +0.08, 0.44), 0.02, 0.07),
    )
    venom_drop = make_uv_sphere(
        "Bee_VenomDrop",
        mats["Mat_Glow"],
        loc=(0.0, +0.315, 0.250),
        r=0.038,
        scale=(0.85, 0.85, 1.18),
        segs=10,
        rings=8,
        outline_weight=0.60,
    )

    # 4 nimble segmented charcoal bee legs tucked underneath
    leg_l_objs = [
        make_tube("Bee_LegFront_L", mats["Mat_Dark"], [(+0.14, -0.09, 0.56), (+0.23, -0.14, 0.47), (+0.18, -0.16, 0.37)], [0.022, 0.019, 0.015], segs=7, outline_weight=0.80),
        make_tube("Bee_LegMid_L", mats["Mat_Dark"], [(+0.16, +0.02, 0.52), (+0.25, +0.03, 0.43), (+0.20, +0.04, 0.34)], [0.022, 0.019, 0.015], segs=7, outline_weight=0.80),
    ]
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    arm = make_avian_armature(
        "SwiftBee_Armature",
        z_pelvis=0.60,
        z_spine=0.78,
        z_head=0.94,
        z_top=1.28,
        head_y=-0.04,
        wing_root=(0.18, 0.05, 0.85),
        wing_mid=(0.48, 0.08, 0.94),
        wing_tip=(0.76, 0.12, 0.96),
        leg_x=0.16,
        leg_y=-0.03,
        leg_top_z=0.54,
        leg_bot_z=0.34,
        tail_root=(0.0, 0.08, 0.45),
        tail_mid=(0.0, 0.16, 0.35),
        tail_tip=(0.0, 0.24, 0.25),
    )
    bind_chain(body, arm, ["Pelvis", "Spine"], softness=0.25)
    for st in stripe_objs:
        bind_chain(st, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_rigid(collar_objs, arm, "Spine")
    bind_rigid([head, crown_patch, ant_l, ant_knob_l, ant_r, ant_knob_r, *eyes, mouth], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.48, blend=0.16)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.48, blend=0.16)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    bind_chain(stinger, arm, ["Tail_0", "Tail_1"], softness=0.16)
    bind_rigid(venom_drop, arm, "Tail_1")

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.0, "flap_speed": 1.5})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# 11. BUMBLE BOMBER (`bumble-bomber.glb`) — Matches `bumble-bomber.webp`!
# ============================================================================

def build_bumble_bomber(out_path):
    """
    Matches `assets/enemies/bumble-bomber.webp` faithfully!
    Chunky fuzzy gold-and-black striped bumblebee head/thorax hovering forward with sky-blue
    double insect wings, 6 dangling black bee legs, curled antennae, mischievous grin, AND
    a round cast-iron cannonball bomb fused as its rear abdomen with a lit sizzling star-spark fuse!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#FACC15",       # Fuzzy golden-yellow bumblebee head & thorax
        "Mat_PrimaryDark": "#CA8A04",
        "Mat_Dark": "#1E293B",          # Jet-black bee stripes, legs & curled antennae
        "Mat_Armor": "#27272A",         # Round cast-iron cannonball bomb abdomen!
        "Mat_Secondary": "#3F3F46",     # Gunmetal bomb fuse nozzle collar!
        "Mat_Belly": "#FEF08A",         # Fuzzy pale-gold cheek/chest fluff
        "Mat_Wing": "#BAE6FD",          # Opaque pastel sky-blue insect wings!
        "Mat_Detail": "#7DD3FC",        # Sky-blue wing veins
        "Mat_Accent": "#FF9538",        # Braided fuse wick & orange spark flare
        "Mat_Glow": "#FFDE00",          # Blazing bright-yellow star-burst spark core!
        "Mat_Glow2": "#FF9538",         # Outer glowing orange star-burst spark!
        "Mat_EyeIris": "#B45309",       # Mischievous amber eyes
    })

    # Chunky horizontal-leaning fuzzy striped bumblebee thorax (centered cleanly around y=-0.02!)
    thorax_c = Vector((0.0, 0.00, 0.72))
    thorax_r = (0.275, 0.305, 0.255)
    thorax = make_ellipsoid("Bomber_Thorax", mats["Mat_Primary"], loc=thorax_c, radii=thorax_r, cuts=3)

    # Two bold jet-black bumblebee stripes wrapping vertically around the chunky horizontal thorax!
    stripe_objs = []
    for idx, y_off in enumerate((-0.075, +0.095)):
        uy = y_off / thorax_r[1]
        r_s = math.sqrt(max(0.18, 1.0 - uy * uy))
        sx = thorax_r[0] * r_s + 0.008
        sz = thorax_r[2] * r_s + 0.008
        pts = [
            (math.cos(a) * sx, thorax_c.y + y_off, thorax_c.z + math.sin(a) * sz)
            for a in [k * math.tau / 20.0 for k in range(20)]
        ]
        stripe_objs.append(
            make_tube(f"Bomber_Stripe_{idx}", mats["Mat_Dark"], pts, 0.044, segs=8, scale_xy=(0.55, 1.25), closed=True, outline_weight=0.0)
        )

    # Fluffy pale-yellow collar & fuzzy cheek ruffs at front of thorax
    chest_fluff = make_ellipsoid(
        "Bomber_ChestFluff",
        mats["Mat_Belly"],
        loc=(0.0, -0.22, 0.67),
        radii=(0.20, 0.12, 0.145),
        cuts=2,
        outline_weight=0.0,
    )

    # Expressive round golden bumblebee head leaning forward (-Y) with mischievous toothy grin!
    head_c = Vector((0.0, -0.255, 0.850))
    head_r = (0.225, 0.210, 0.200)
    head = make_ellipsoid("Bomber_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Cute curled-tip black antennae arching wide so the blazing bomb fuse pops cleanly in FRONT 0 deg!
    ant_l = make_tube(
        "Bomber_Ant_L",
        mats["Mat_Dark"],
        [(+0.110, -0.29, 1.005), (+0.185, -0.34, 1.135), (+0.265, -0.33, 1.190), (+0.295, -0.28, 1.140)],
        [0.018, 0.017, 0.015, 0.020],
        segs=7,
        smooth_subdivs=2,
        outline_weight=0.82,
    )
    ant_r = mirror_x(ant_l, "Bomber_Ant_R")

    eyes = make_surface_eyes(
        "Bomber_Eye",
        mats,
        head_c,
        head_r,
        eye_x=0.106,
        eye_z_off=0.022,
        radius=0.058,
        brow=True,
        brow_angle_deg=18.0,
        brow_height_mul=0.76,
        dark_mask=False,
    )
    # Mischievous confident white-toothed smirk (matching `bumble-bomber.webp`!)
    smirk_bg = make_tube(
        "Bomber_SmirkBg",
        mats["Mat_Ink"],
        [(-0.098, -0.428, 0.775), (0.0, -0.460, 0.742), (+0.098, -0.428, 0.775)],
        [0.016, 0.028, 0.016],
        segs=7,
        smooth_subdivs=2,
        outline_weight=0.0,
    )
    smirk_teeth = make_tube(
        "Bomber_SmirkTeeth",
        mats["Mat_EyeWhite"],
        [(-0.078, -0.440, 0.770), (0.0, -0.470, 0.748), (+0.078, -0.440, 0.770)],
        [0.013, 0.019, 0.013],
        segs=6,
        smooth_subdivs=2,
        outline_weight=0.0,
    )

    # Opaque pastel sky-blue double insect wings sprouting high off the striped thorax!
    wing_l_objs = _make_insect_wing_pair_l(
        "Bomber_Wing",
        mats["Mat_Wing"],
        mats["Mat_Detail"],
        root_loc=(+0.17, -0.02, 0.92),
        fore_len=0.56,
        fore_h=0.24,
        hind_len=0.38,
        hind_h=0.15,
    )
    wing_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in wing_l_objs]

    # 6 dangling segmented black bee legs underneath thorax (3 per side!)
    leg_l_objs = [
        make_tube("Bomber_Leg1_L", mats["Mat_Dark"], [(+0.15, -0.15, 0.56), (+0.20, -0.17, 0.45), (+0.16, -0.14, 0.36)], [0.022, 0.018, 0.014], segs=7, outline_weight=0.82),
        make_tube("Bomber_Leg2_L", mats["Mat_Dark"], [(+0.17, -0.02, 0.54), (+0.22, -0.01, 0.43), (+0.18, +0.02, 0.34)], [0.022, 0.018, 0.014], segs=7, outline_weight=0.82),
        make_tube("Bomber_Leg3_L", mats["Mat_Dark"], [(+0.15, +0.11, 0.55), (+0.20, +0.14, 0.45), (+0.16, +0.17, 0.36)], [0.021, 0.018, 0.014], segs=7, outline_weight=0.82),
    ]
    leg_r_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in leg_l_objs]

    # ICONIC ROUND CAST-IRON CANNONBALL BOMB ABDOMEN + WAIST COLLAR + LIT SIZZLING STAR-SPARK FUSE!
    bomb_c = Vector((0.0, +0.405, 0.695))
    bomb_r = 0.232
    # Cast-iron fusion waist ring joining bee thorax cleanly to cannonball bomb!
    bomb_waist = make_cylinder(
        "Bomber_BombWaist",
        mats["Mat_Secondary"],
        loc=(0.0, +0.235, 0.705),
        r_bot=0.165,
        r_top=0.155,
        depth=0.070,
        rot=(math.radians(90.0), 0.0, 0.0),
        segs=16,
        bevel=0.008,
        outline_weight=0.85,
    )
    bomb_sphere = make_ellipsoid(
        "Bomber_Cannonball",
        mats["Mat_Armor"],
        loc=bomb_c,
        radii=(bomb_r, bomb_r, bomb_r),
        cuts=3,
        outline_weight=1.0,
    )
    # Subtle 2D glossy cel specular shine patch on the cast-iron bomb (just like `bumble-bomber.webp`!)
    bomb_shine = make_ellipsoid(
        "Bomber_BombShine",
        mats["Mat_Secondary"],
        loc=bomb_c + Vector((-0.095, -0.065, +0.140)),
        radii=(0.068, 0.048, 0.042),
        rot=(math.radians(28.0), math.radians(-26.0), 0.0),
        cuts=2,
        outline_weight=0.0,
    )
    # Beveled cast-iron fuse nozzle cap angled UP-and-BACK (+Z/+Y) with subtle +X lean so the sizzling spark
    # curls heroically clear above & right of the head EVEN AT FRONT 0 DEG!
    nozzle_dir = Vector((+0.18, +0.46, +0.87)).normalized()
    nozzle_rot = Vector((0.0, 0.0, 1.0)).rotation_difference(nozzle_dir).to_euler("XYZ")
    nozzle_c = bomb_c + nozzle_dir * (bomb_r + 0.014)
    bomb_nozzle = make_cylinder(
        "Bomber_FuseNozzle",
        mats["Mat_Secondary"],
        loc=nozzle_c,
        r_bot=0.070,
        r_top=0.058,
        depth=0.078,
        rot=nozzle_rot,
        segs=14,
        bevel=0.008,
        outline_weight=0.92,
    )
    # Curved braided rope fuse arcing UP and to viewer's right (+X) clear of the head!
    fuse_tip = nozzle_c + Vector((+0.165, +0.115, +0.255))
    bomb_fuse = make_tube(
        "Bomber_FuseRope",
        mats["Mat_Accent"],
        [
            nozzle_c + nozzle_dir * 0.02,
            nozzle_c + Vector((+0.070, +0.065, +0.140)),
            fuse_tip,
        ],
        [0.025, 0.023, 0.019],
        segs=8,
        smooth_subdivs=2,
        outline_weight=0.88,
    )
    # BLAZING 3D MULTI-PLANE SIZZLING STAR-BURST SPARK (`Mat_Glow` yellow + `Mat_Glow2` orange!)
    spark_outer_xz = make_extruded_poly(
        "Bomber_SparkOutXZ",
        mats["Mat_Glow2"],
        star_pts(0.148, 0.058, tips=6),
        depth=0.030,
        plane="XZ",
        loc=fuse_tip,
        bevel=0.004,
        outline_weight=0.85,
    )
    spark_outer_yz = make_extruded_poly(
        "Bomber_SparkOutYZ",
        mats["Mat_Glow2"],
        star_pts(0.142, 0.056, tips=6),
        depth=0.030,
        plane="YZ",
        loc=fuse_tip,
        bevel=0.004,
        outline_weight=0.85,
    )
    spark_inner_xz = make_extruded_poly(
        "Bomber_SparkInXZ",
        mats["Mat_Glow"],
        star_pts(0.098, 0.040, tips=6, rot_offset=math.pi / 6.0),
        depth=0.044,
        plane="XZ",
        loc=fuse_tip,
        bevel=0.0,
        outline_weight=0.0,
    )
    spark_inner_yz = make_extruded_poly(
        "Bomber_SparkInYZ",
        mats["Mat_Glow"],
        star_pts(0.094, 0.038, tips=6, rot_offset=math.pi / 6.0),
        depth=0.044,
        plane="YZ",
        loc=fuse_tip,
        bevel=0.0,
        outline_weight=0.0,
    )
    spark_core = make_uv_sphere(
        "Bomber_SparkCore",
        mats["Mat_EyeWhite"],
        loc=fuse_tip,
        r=0.040,
        segs=10,
        rings=8,
        outline_weight=0.0,
    )

    arm = make_avian_armature(
        "BumbleBomber_Armature",
        z_pelvis=0.66,
        z_spine=0.78,
        z_head=0.84,
        z_top=1.22,
        head_y=-0.26,
        wing_root=(0.18, -0.02, 0.92),
        wing_mid=(0.46, 0.02, 1.02),
        wing_tip=(0.74, 0.06, 1.06),
        leg_x=0.16,
        leg_y=-0.02,
        leg_top_z=0.55,
        leg_bot_z=0.34,
        tail_root=(0.0, +0.24, 0.70),
        tail_mid=(0.0, +0.44, 0.74),
        tail_tip=(+0.18, +0.62, 1.12),
    )
    bind_chain(thorax, arm, ["Pelvis", "Spine"], softness=0.25)
    for st in stripe_objs:
        bind_chain(st, arm, ["Pelvis", "Spine"], softness=0.25)
    bind_rigid(chest_fluff, arm, "Spine")
    bind_rigid([head, ant_l, ant_r, *eyes, smirk_bg, smirk_teeth], arm, "Head")
    skin_wing_group(wing_l_objs, arm, "L", x_mid=0.46, blend=0.16)
    skin_wing_group(wing_r_objs, arm, "R", x_mid=0.46, blend=0.16)
    bind_rigid(leg_l_objs, arm, "Leg_L")
    bind_rigid(leg_r_objs, arm, "Leg_R")
    # Rigidly attach bomb sphere to Tail_0 so cannonball stays perfectly round while swinging, and spark to Tail_1!
    bind_rigid([bomb_waist, bomb_sphere, bomb_shine, bomb_nozzle], arm, "Tail_0")
    bind_chain(bomb_fuse, arm, ["Tail_0", "Tail_1"], softness=0.15)
    bind_rigid([spark_outer_xz, spark_outer_yz, spark_inner_xz, spark_inner_yz, spark_core], arm, "Tail_1")

    bake_enemy_animations(arm, body_plan="winged", hover=True, anim_cfg={"amp": 1.0, "flap_speed": 1.5})
    return export_enemy_glb(out_path, arm)


# ============================================================================
# FAMILY REGISTRY (`build_enemy_3d.py --family winged`)
# ============================================================================

BUILDERS = {
    "thieving-raven": build_thieving_raven,
    "magpie": build_magpie,
    "night-owl": build_night_owl,
    "wild-goose": build_wild_goose,
    "circling-vulture": build_circling_vulture,
    "diving-hawk": build_diving_hawk,
    "hunting-eagle": build_hunting_eagle,
    "shadow-bat": build_shadow_bat,
    "prism-moth": build_prism_moth,
    "swift-bee": build_swift_bee,
    "bumble-bomber": build_bumble_bomber,
}
