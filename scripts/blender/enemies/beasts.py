#!/usr/bin/env python3
"""
Beasts & Predators 3D 2D-Cel Enemy Sculptors for NShapes (12 Bespoke GLBs -> 18 Total Enemies).

Owns ONLY the 12 bespoke `beasts` family slugs (all grounded `quadruped` armatures):
  1.  stalking-wolf     (shared by Prowling Direwolf)
  2.  cackling-hyena    (shared by Pickpocket Hyena)
  3.  haggling-hyena    (bespoke merchant fez + brass monocle)
  4.  hyena-boss        (CHAPTER BOSS — hunched spotted raider, mohawk mane, bandit scarf)
  5.  charging-boar     (shared by Bully Boar)
  6.  armored-tusks     (bespoke riveted iron war-helm, pauldrons & steel-capped mega-tusks)
  7.  raging-bear       (shared by Polar Guardian — faceted shoulder crests & back shards)
  8.  fierce-wolverine  (bespoke low muscular mustelid, golden mask/stripe & triple steel claws)
  9.  ravenous-tapir    (shared by Lazy Tapir — Malayan saddle, prehensile trunk, naturally_sleepy=True)
  10. dusty-mammoth     (CHAPTER BOSS, shared by Mammoth — shaggy dome, sweeping tusks, S-trunk)
  11. feral-fangs       (bespoke Tier-3 sabertooth panther — glowing lavender stripes & huge fangs)
  12. savage-claws      (bespoke Tier-3 obsidian lion-beast — blazing crimson mane & triple slash-claws)

Coordinate convention (`enemy_3d_core.py`):
  +X = viewer right (creature left `_L`) | -Y = FRONT toward camera | +Z = UP (floor z = 0.0)
"""

import math
import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

from enemy_3d_core import (
    MOCHI_INK,
    _set_world_loc,
    _set_world_rot,
    bake_enemy_animations,
    bake_smooth_normals_and_weight,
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
    make_material,
    make_palette,
    make_tube,
    make_uv_sphere,
    mirror_x,
    root_fade_weight,
)


# ============================================================================
# SHARED ANATOMICAL & STORYBOOK SCULPTING HELPERS
# ============================================================================

def ellipsoid_front_y(center, radii, x, z, push=0.008):
    """Return front (-Y) surface Y coordinate on an ellipsoid for exact flush feature placement."""
    cx, cy, cz = center
    rx, ry, rz = radii
    dx = (x - cx) / max(1e-4, rx)
    dz = (z - cz) / max(1e-4, rz)
    rem = max(0.06, 1.0 - dx * dx - dz * dz)
    return cy - ry * math.sqrt(rem) - push


def make_surface_spot(name, mat, center, normal_dir, rx=0.045, rz=0.040, thickness=0.014, segs=8):
    """Create a flush curved oval spot/marking sitting cleanly on a surface with zero ink outline."""
    nrm = Vector(normal_dir).normalized()
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(nrm)
    return make_uv_sphere(
        name,
        mat,
        loc=Vector(center) + nrm * (thickness * 0.25),
        r=1.0,
        scale=(rx, rz, thickness),
        rot=q.to_euler("XYZ"),
        segs=segs,
        rings=5,
        outline_weight=0.0,
    )


def make_beast_eyes(
    prefix,
    mats,
    left_loc,
    radius=0.056,
    style="standard",
    brow=True,
    brow_angle_deg=15.0,
    brow_mat=None,
    dark_mask=False,
    look_dir=(0.0, -1.0, 0.0),
    sclera_outline=None,
):
    """
    Create crisp 2D-cel beast eyes with optional custom-colored brow bars (vital on darkMask faces
    so brows read clearly against midnight indigo, obsidian, or charcoal heads!).
    """
    if sclera_outline is None:
        sclera_outline = 0.0 if dark_mask else 0.36
    # Use make_eye_set for sclera/iris/pupil/catchlight; build custom brows if brow_mat is provided
    use_builtin_brow = brow and (brow_mat is None)
    objs = make_eye_set(
        prefix,
        mats,
        left_loc=left_loc,
        right_loc=(-left_loc[0], left_loc[1], left_loc[2]),
        radius=radius,
        style=style,
        brow=use_builtin_brow,
        brow_angle_deg=brow_angle_deg,
        highlight=True,
        look_dir=look_dir,
        sclera_outline=sclera_outline,
    )
    if brow and brow_mat is not None:
        fwd = Vector(look_dir).normalized()
        for tag, side in (("L", +1.0), ("R", -1.0)):
            center = Vector((left_loc[0] * side, left_loc[1], left_loc[2]))
            eye_fwd = (fwd + Vector((side * 0.16, 0.0, 0.0))).normalized()
            eq = Vector((0.0, 0.0, 1.0)).rotation_difference(eye_fwd)
            eu = (eq @ Vector((0.0, 1.0, 0.0))).normalized()
            bq = eq @ Quaternion((0.0, 0.0, 1.0), math.radians(brow_angle_deg) * side)
            objs.append(
                make_box(
                    f"{prefix}_CustomBrow_{tag}",
                    brow_mat,
                    loc=center + eu * (radius * 0.90) + eye_fwd * (radius * 0.44),
                    size=(radius * 2.20, radius * 0.34, radius * 0.24),
                    rot=bq.to_euler("XYZ"),
                    bevel=0.0,
                    outline_weight=0.0,
                )
            )
    return objs


def make_quadruped_torso(
    prefix,
    mat_body,
    mat_belly,
    spine_pts,
    radii_xy,
    segs=12,
    smooth_subdivs=1,
    belly_scale=0.84,
    belly_drop=-0.024,
):
    """
    Build a contoured organic quadruped torso (chest -> waist -> haunches) using a smooth swept
    elliptical tube, plus an optional flush contrasting underbelly strip (`outline_weight=0.0`).
    `radii_xy` is a list of `(rx, rz)` pairs matching `spine_pts`.
    """
    pts = [Vector(p) for p in spine_pts]
    n_raw = len(pts)
    # Build main torso mesh via custom elliptical sweep along Y-ish spine so X/Z radii stay exact
    from enemy_3d_core import _catmull_rom_resample

    s_pts = _catmull_rom_resample(pts, smooth_subdivs) if smooth_subdivs > 0 and n_raw >= 3 else pts
    n = len(s_pts)

    def _interp_r(idx):
        u = (idx / float(max(1, n - 1))) * (n_raw - 1)
        k = min(n_raw - 2, int(u))
        f = u - k
        rx = radii_xy[k][0] * (1.0 - f) + radii_xy[k + 1][0] * f
        rz = radii_xy[k][1] * (1.0 - f) + radii_xy[k + 1][1] * f
        return rx, rz

    # Add rounded hemisphere end-caps cleanly by tapering first/last rings
    cap_pts = []
    cap_r = []
    # Front cap (2 extra rings)
    t_front = (s_pts[0] - s_pts[1]).normalized()
    rx0, rz0 = _interp_r(0)
    cap_pts.append(s_pts[0] + t_front * (min(rx0, rz0) * 0.72))
    cap_r.append((rx0 * 0.34, rz0 * 0.34))
    cap_pts.append(s_pts[0] + t_front * (min(rx0, rz0) * 0.36))
    cap_r.append((rx0 * 0.78, rz0 * 0.78))
    for i in range(n):
        cap_pts.append(s_pts[i])
        cap_r.append(_interp_r(i))
    # Rear cap (2 extra rings)
    t_back = (s_pts[-1] - s_pts[-2]).normalized()
    rx1, rz1 = _interp_r(n - 1)
    cap_pts.append(s_pts[-1] + t_back * (min(rx1, rz1) * 0.36))
    cap_r.append((rx1 * 0.78, rz1 * 0.78))
    cap_pts.append(s_pts[-1] + t_back * (min(rx1, rz1) * 0.70))
    cap_r.append((rx1 * 0.34, rz1 * 0.34))

    bm = bmesh.new()
    rings = []
    for p, (rx, rz) in zip(cap_pts, cap_r):
        ring = []
        for s in range(segs):
            ang = math.tau * s / float(segs)
            # X = cos, Z = sin around spine centerline
            v = bm.verts.new(Vector((p.x + math.cos(ang) * rx, p.y, p.z + math.sin(ang) * rz)))
            ring.append(v)
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            s2 = (s + 1) % segs
            try:
                bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
            except ValueError:
                pass

    # Cap ends
    vf = bm.verts.new(cap_pts[0] + t_front * (min(rx0, rz0) * 0.14))
    vb = bm.verts.new(cap_pts[-1] + t_back * (min(rx1, rz1) * 0.14))
    for s in range(segs):
        s2 = (s + 1) % segs
        try:
            bm.faces.new((rings[0][s2], rings[0][s], vf))
            bm.faces.new((rings[-1][s], rings[-1][s2], vb))
        except ValueError:
            pass

    torso_obj = finish_bmesh(bm, f"{prefix}_Torso", mat_body, outline_weight=1.0, weld_dist=0.0005)

    belly_obj = None
    if mat_belly is not None:
        # Flush contoured belly patch hugging chest & underbelly (zero outline so no interior black ring!)
        mid_i = len(s_pts) // 2
        b_pts = [
            Vector((0.0, s_pts[0].y - min(rx0, rz0) * 0.56, s_pts[0].z - rz0 * 0.22)),
            Vector((0.0, s_pts[0].y, s_pts[0].z - rz0 * 0.52 + belly_drop)),
            Vector((0.0, s_pts[mid_i].y, s_pts[mid_i].z - _interp_r(mid_i)[1] * 0.52 + belly_drop)),
            Vector((0.0, s_pts[-1].y + min(rx1, rz1) * 0.12, s_pts[-1].z - rz1 * 0.44 + belly_drop)),
        ]
        b_rads = [
            min(rx0, rz0) * 0.44 * belly_scale,
            min(rx0, rz0) * 0.62 * belly_scale,
            min(_interp_r(mid_i)) * 0.58 * belly_scale,
            min(rx1, rz1) * 0.42 * belly_scale,
        ]
        belly_obj = make_tube(
            f"{prefix}_Belly",
            mat_belly,
            b_pts,
            b_rads,
            segs=10,
            scale_xy=(1.15, 0.72),
            smooth_subdivs=2,
            outline_weight=0.0,
        )

    return torso_obj, belly_obj


def make_quadruped_leg_pair(
    prefix,
    mat_leg,
    mat_paw,
    mat_claw,
    hip_pt,
    knee_pt,
    ankle_pt,
    paw_center,
    r_hip=0.115,
    r_knee=0.078,
    r_ankle=0.064,
    paw_radii=(0.082, 0.112, 0.052),
    claw_count=3,
    claw_len=0.046,
    claw_r=0.015,
    hoof_mode=False,
    segs=8,
):
    """
    Build a matched left (`+X`) and right (`-X`) bent quadruped leg with overlapping shoulder/hip
    root (`root_fade_weight`), firmly planted paw/hoof at `z = 0.002`, and claws or cloven hooves.
    Returns `(left_objs, right_objs)`.
    """
    hx, hy, hz = hip_pt
    kx, ky, kz = knee_pt
    ax, ay, az = ankle_pt
    px, py, pz = paw_center
    prx, pry, prz = paw_radii
    # Guarantee bottom of paw sits cleanly on floor z = 0.002!
    paw_z = max(prz + 0.002, pz)
    hip_v = Vector((hx, hy, hz))
    # Tuck upper root slightly inward/upward inside torso for zero detachment
    root_in = Vector((hx * 0.74, hy, hz + r_hip * 0.28))

    leg_l = make_tube(
        f"{prefix}_Shaft_L",
        mat_leg,
        [root_in, hip_v, Vector((kx, ky, kz)), Vector((ax, ay, az)), Vector((px, py, paw_z))],
        [r_hip * 0.85, r_hip, r_knee, r_ankle, r_ankle * 0.92],
        segs=segs,
        smooth_subdivs=1,
        outline_weight=root_fade_weight(root_in, inner_r=r_hip * 0.55, outer_r=r_hip * 1.45),
    )

    left_objs = [leg_l]

    if hoof_mode:
        # Cloven boar/tapir hoof firmly planted at z = 0.002
        h_depth = max(0.08, paw_z * 1.95)
        hoof_l = make_cylinder(
            f"{prefix}_Hoof_L",
            mat_paw,
            loc=(px, py - 0.010, h_depth * 0.5 + 0.002),
            r_bot=prx * 1.04,
            r_top=prx * 0.88,
            depth=h_depth,
            scale=(1.0, pry / max(1e-4, prx), 1.0),
            segs=12,
            bevel=0.008,
        )
        left_objs.append(hoof_l)
        if mat_claw is not None and claw_count > 0:
            # Cute tapir toes or cloven groove nails along front rim of hoof
            for k in range(claw_count):
                frac = 0.0 if claw_count == 1 else (k / float(claw_count - 1) - 0.5) * 2.0
                ang = frac * 0.58
                tx = px + math.sin(ang) * prx * 0.88
                ty = (py - 0.010) - math.cos(ang) * pry * 0.88
                left_objs.append(
                    make_uv_sphere(
                        f"{prefix}_Toe_{k}_L",
                        mat_claw,
                        loc=(tx, ty, 0.028),
                        r=claw_r,
                        scale=(1.0, 1.15, 0.88),
                        segs=8,
                        rings=6,
                        outline_weight=0.55,
                    )
                )
    else:
        # Grounded muscular paw ellipsoid with flattened bottom at z = 0.002
        def _flat_paw(p, _d):
            if p.z < -prz * 0.72:
                return Vector((p.x, p.y, -prz * 0.86))
            return p

        paw_l = make_ellipsoid(
            f"{prefix}_Paw_L",
            mat_paw,
            loc=(px, py - 0.022, prz * 0.86 + 0.002),
            radii=(prx, pry, prz),
            cuts=2,
            deform_fn=_flat_paw,
        )
        left_objs.append(paw_l)

        if mat_claw is not None and claw_count > 0:
            for k in range(claw_count):
                frac = 0.0 if claw_count == 1 else (k / float(claw_count - 1) - 0.5) * 2.0
                cx = px + frac * (prx * 0.62)
                cy = py - 0.022 - pry * 0.78
                cz = 0.036
                left_objs.append(
                    make_horn_or_fang(
                        f"{prefix}_Claw_{k}_L",
                        mat_claw,
                        (cx, cy, cz),
                        (frac * 0.015, -claw_len, -0.022),
                        base_r=claw_r,
                        tip_r=0.003,
                        curve_mid=(0.0, -claw_len * 0.35, 0.012),
                        segs=7,
                        steps=5,
                        outline_weight=0.75,
                    )
                )

    right_objs = [mirror_x(o, o.name.replace("_L", "_R")) for o in left_objs]
    return left_objs, right_objs


def make_pointed_ear_pair(
    prefix,
    mat_outer,
    mat_inner,
    base_loc,
    tip_offset,
    width=0.11,
    thickness=0.044,
    notched_left=False,
    yaw_deg=18.0,
):
    """Build pointed swept predator ears (wolf, boar, panther, lion) with contrasting inner ear cup."""
    bx, by, bz = base_loc
    tx, ty, tz = tip_offset
    h = max(0.08, Vector(tip_offset).length)
    # Build ear in local XZ pointing along +Z, then rotate toward tip_offset
    if notched_left:
        pts_l = [
            (-width * 0.52, 0.0),
            (-width * 0.42, h * 0.46),
            (-width * 0.08, h * 1.00),
            (+width * 0.24, h * 0.72),
            (+width * 0.06, h * 0.62),  # battle notch!
            (+width * 0.36, h * 0.48),
            (+width * 0.52, 0.0),
        ]
    else:
        pts_l = [
            (-width * 0.52, 0.0),
            (-width * 0.44, h * 0.45),
            (0.0, h * 1.00),
            (+width * 0.44, h * 0.45),
            (+width * 0.52, 0.0),
        ]
    inner_pts = [
        (-width * 0.30, h * 0.14),
        (0.0, h * 0.76),
        (+width * 0.30, h * 0.14),
    ]

    dir_v = Vector(tip_offset).normalized()
    q_aim = Vector((0.0, 0.0, 1.0)).rotation_difference(dir_v)
    q_yaw = Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
    rot_e = (q_aim @ q_yaw).to_euler("XYZ")

    outer_l = make_extruded_poly(
        f"{prefix}_Outer_L",
        mat_outer,
        pts_l,
        depth=thickness,
        plane="XZ",
        loc=(bx, by, bz),
        rot=rot_e,
        bevel=min(0.010, thickness * 0.25),
        outline_weight=root_fade_weight((bx, by, bz), inner_r=0.025, outer_r=0.085),
    )
    # Place inner cup slightly in front (-Y in local space) of ear face
    local_front = (q_aim @ q_yaw @ Vector((0.0, -thickness * 0.42, 0.0)))
    inner_l = make_extruded_poly(
        f"{prefix}_Inner_L",
        mat_inner,
        inner_pts,
        depth=thickness * 0.38,
        plane="XZ",
        loc=Vector((bx, by, bz)) + local_front,
        rot=rot_e,
        bevel=0.004,
        outline_weight=0.0,
    )

    if notched_left:
        # Un-notched mirrored right ear!
        pts_r = [
            (-width * 0.52, 0.0),
            (-width * 0.44, h * 0.45),
            (0.0, h * 1.00),
            (+width * 0.44, h * 0.45),
            (+width * 0.52, 0.0),
        ]
        dir_vr = Vector((-tx, ty, tz)).normalized()
        q_aim_r = Vector((0.0, 0.0, 1.0)).rotation_difference(dir_vr)
        q_yaw_r = Quaternion((0.0, 0.0, 1.0), math.radians(-yaw_deg))
        rot_er = (q_aim_r @ q_yaw_r).to_euler("XYZ")
        outer_r = make_extruded_poly(
            f"{prefix}_Outer_R",
            mat_outer,
            pts_r,
            depth=thickness,
            plane="XZ",
            loc=(-bx, by, bz),
            rot=rot_er,
            bevel=min(0.010, thickness * 0.25),
            outline_weight=root_fade_weight((-bx, by, bz), inner_r=0.025, outer_r=0.085),
        )
        local_front_r = (q_aim_r @ q_yaw_r @ Vector((0.0, -thickness * 0.42, 0.0)))
        inner_r = make_extruded_poly(
            f"{prefix}_Inner_R",
            mat_inner,
            inner_pts,
            depth=thickness * 0.38,
            plane="XZ",
            loc=Vector((-bx, by, bz)) + local_front_r,
            rot=rot_er,
            bevel=0.004,
            outline_weight=0.0,
        )
    else:
        outer_r = mirror_x(outer_l, f"{prefix}_Outer_R")
        inner_r = mirror_x(inner_l, f"{prefix}_Inner_R")

    return [outer_l, inner_l], [outer_r, inner_r]


def make_round_ear_pair(
    prefix,
    mat_outer,
    mat_inner,
    center_l,
    rx=0.095,
    ry=0.044,
    rz=0.105,
    yaw_deg=16.0,
    notched_left=False,
):
    """Build rounded bear / hyena / wolverine / tapir ears with contrasting inner cup."""
    cx, cy, cz = center_l
    rot_l = (0.0, 0.0, math.radians(yaw_deg))
    if notched_left:
        # Sculpted rounded ear polygon with crisp battle notch on outer rim!
        pts_l = []
        steps = 16
        for i in range(steps):
            ang = math.tau * i / float(steps)
            r_mod = 0.64 if (0.12 < ang < 0.58) else 1.0
            pts_l.append((math.cos(ang) * rx * r_mod, math.sin(ang) * rz * r_mod))
        outer_l = make_extruded_poly(
            f"{prefix}_Outer_L",
            mat_outer,
            pts_l,
            depth=ry * 1.75,
            plane="XZ",
            loc=(cx, cy, cz),
            rot=rot_l,
            bevel=min(0.012, ry * 0.32),
            outline_weight=root_fade_weight((cx - rx * 0.5, cy, cz - rz * 0.5), inner_r=0.02, outer_r=0.075),
        )
        outer_r = make_ellipsoid(
            f"{prefix}_Outer_R",
            mat_outer,
            loc=(-cx, cy, cz),
            radii=(rx, ry, rz),
            rot=(0.0, 0.0, math.radians(-yaw_deg)),
            cuts=2,
            outline_weight=root_fade_weight((-cx + rx * 0.5, cy, cz - rz * 0.5), inner_r=0.02, outer_r=0.075),
        )
    else:
        outer_l = make_ellipsoid(
            f"{prefix}_Outer_L",
            mat_outer,
            loc=(cx, cy, cz),
            radii=(rx, ry, rz),
            rot=rot_l,
            cuts=2,
            outline_weight=root_fade_weight((cx - rx * 0.5, cy, cz - rz * 0.5), inner_r=0.02, outer_r=0.075),
        )
        outer_r = mirror_x(outer_l, f"{prefix}_Outer_R")

    fwd_l = Euler(rot_l, "XYZ").to_matrix() @ Vector((0.0, -ry * 0.78, 0.0))
    inner_l = make_ellipsoid(
        f"{prefix}_Inner_L",
        mat_inner,
        loc=Vector((cx, cy, cz)) + fwd_l,
        radii=(rx * 0.60, ry * 0.42, rz * 0.62),
        rot=rot_l,
        cuts=2,
        outline_weight=0.0,
    )
    inner_r = mirror_x(inner_l, f"{prefix}_Inner_R")
    return [outer_l, inner_l], [outer_r, inner_r]


def make_dorsal_spikes(prefix, mat, spine_specs, width=0.052):
    """
    Build a bold jagged mohawk / bristle / dorsal mane ridge from a list of
    `(base_y, base_z, tip_y, tip_z, base_r)` specs!
    """
    objs = []
    for i, (by, bz, ty, tz, br) in enumerate(spine_specs):
        pts = [
            (by - br, bz - 0.025),
            (ty, tz),
            (by + br, bz - 0.025),
        ]
        objs.append(
            make_extruded_poly(
                f"{prefix}_Spike_{i}",
                mat,
                pts,
                depth=width,
                plane="YZ",
                bevel=min(0.010, width * 0.25),
                outline_weight=root_fade_weight((0.0, by, bz - 0.02), inner_r=0.015, outer_r=0.065),
            )
        )
    return objs


def make_fanged_snarl(
    prefix,
    mats,
    mouth_loc,
    width=0.14,
    fang_len=0.065,
    fang_r=0.017,
    open_jaw=True,
    jaw_drop=0.055,
    lower_fangs=True,
    upper_fangs=True,
):
    """
    Create a crisp storybook fanged predator mouth (`Mat_Ink`/`Mat_Blush` maw + `Mat_Bone` fangs).
    Returns `(upper_objs, lower_jaw_objs)` so lower jaw animates cleanly on `Jaw` bone!
    """
    mx, my, mz = mouth_loc
    mat_mouth = mats.get("Mat_Blush") or make_material("Mat_Blush", "#7F1D1D")
    mat_bone = mats.get("Mat_Bone") or make_material("Mat_Bone", "#FFFFFF")
    mat_ink = mats["Mat_Ink"]

    upper = []
    lower = []

    if open_jaw:
        # Dark red open maw interior tucked slightly behind front lip
        upper.append(
            make_ellipsoid(
                f"{prefix}_MawInner",
                mat_mouth,
                loc=(mx, my + 0.036, mz - jaw_drop * 0.36),
                radii=(width * 0.78, 0.058, jaw_drop * 0.62),
                cuts=2,
                outline_weight=0.0,
            )
        )
        # Rosy lower tongue tucked cleanly inside open jaw
        mat_tongue = make_material("Mat_Tongue_Unlit", "#F43F5E")
        lower.append(
            make_ellipsoid(
                f"{prefix}_Tongue",
                mat_tongue,
                loc=(mx, my + 0.026, mz - jaw_drop * 0.62),
                radii=(width * 0.44, 0.048, jaw_drop * 0.22),
                cuts=2,
                outline_weight=0.0,
            )
        )
    else:
        # Crisp grinning mouth line (`outline_weight=0.0`)
        upper.append(
            make_tube(
                f"{prefix}_MouthLine",
                mat_ink,
                [
                    (mx - width, my + 0.025, mz + 0.012),
                    (mx - width * 0.45, my - 0.005, mz - 0.008),
                    (mx, my - 0.012, mz + 0.006),
                    (mx + width * 0.45, my - 0.005, mz - 0.008),
                    (mx + width, my + 0.025, mz + 0.012),
                ],
                0.011,
                segs=6,
                outline_weight=0.0,
            )
        )

    # Twin upper & lower canine fangs!
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        if upper_fangs:
            upper.append(
                make_horn_or_fang(
                    f"{prefix}_UpperFang_{tag}",
                    mat_bone,
                    (mx + side * width * 0.62, my - 0.006, mz + 0.004),
                    (side * 0.006, -0.010, -fang_len),
                    base_r=fang_r,
                    tip_r=0.003,
                    curve_mid=(0.0, -0.012, -fang_len * 0.3),
                    segs=6,
                    steps=4,
                    outline_weight=0.45,
                )
            )
        if lower_fangs and open_jaw:
            lower.append(
                make_horn_or_fang(
                    f"{prefix}_LowerFang_{tag}",
                    mat_bone,
                    (mx + side * width * 0.42, my + 0.008, mz - jaw_drop * 0.80),
                    (side * 0.004, -0.010, +fang_len * 0.62),
                    base_r=fang_r * 0.80,
                    tip_r=0.003,
                    curve_mid=(0.0, -0.006, +fang_len * 0.2),
                    segs=6,
                    steps=4,
                    outline_weight=0.40,
                )
            )
    return upper, lower


def make_beast_pose_tuner(
    head_pitch_attack=-16.0,
    neck_pitch_attack=-10.0,
    chest_pitch_attack=10.0,
    swipe_fl=-54.0,
    swipe_fr=-18.0,
    trunk_windup=(-36.0, -24.0),
    trunk_attack=(-26.0, -22.0),
    jaw_attack=26.0,
    charge_mode=False,
    sleepy_trunk=False,
):
    """
    Returns a `custom_pose_fn(arm_obj, clip_name, t)` for `bake_enemy_animations` that tunes
    quadruped combat poses so faces/eyes/tusks/trunks stay bold, expressive, and forward-facing
    at `ATTACK PEAK (t=0.55)` instead of pitching 52° into the floor!
    """
    def _smooth01(u):
        u = max(0.0, min(1.0, float(u)))
        return u * u * (3.0 - 2.0 * u)

    def _bell(t, center, half_w):
        u = (t - center) / max(1e-4, half_w)
        return 0.0 if abs(u) >= 1.0 else 0.5 * (1.0 + math.cos(u * math.pi))

    def _tune(arm_obj, clip, t):
        ph = t * math.tau
        b = math.sin(ph)
        if clip == "attack":
            coil = _bell(t, 0.16, 0.16)
            if t < 0.24:
                strike = 0.0
            elif t < 0.42:
                s = (t - 0.24) / 0.18
                strike = 1.0 - (1.0 - s) ** 3
            elif t < 0.64:
                strike = 1.0
            else:
                strike = 1.0 - _smooth01((t - 0.64) / 0.36)

            if charge_mode:
                # Fierce forward bull/boar/mammoth gore lunge: head drives forward & slightly up at peak!
                _set_world_loc(arm_obj, "Root", dy=+0.06 * coil - 0.17 * strike, dz=0.03 * strike)
                _set_world_rot(arm_obj, "Pelvis", rx_deg=8.0 * coil - 10.0 * strike)
                _set_world_rot(arm_obj, "Spine", rx_deg=-6.0 * coil + 8.0 * strike)
                _set_world_rot(arm_obj, "Chest", rx_deg=-8.0 * coil + chest_pitch_attack * strike)
                _set_world_rot(arm_obj, "Neck", rx_deg=+14.0 * coil + neck_pitch_attack * strike)
                _set_world_rot(arm_obj, "Head", rx_deg=+10.0 * coil + head_pitch_attack * strike, rz_deg=5.0 * strike)
            else:
                # Ferocious predator pounce/swipe: raised chest, head aimed directly forward at camera/foe!
                _set_world_loc(arm_obj, "Root", dy=+0.07 * coil - 0.15 * strike, dz=0.05 * strike)
                _set_world_rot(arm_obj, "Pelvis", rx_deg=10.0 * coil - 14.0 * strike)
                _set_world_rot(arm_obj, "Spine", rx_deg=-8.0 * coil + 10.0 * strike)
                _set_world_rot(arm_obj, "Chest", rx_deg=-10.0 * coil + chest_pitch_attack * strike)
                _set_world_rot(arm_obj, "Neck", rx_deg=-8.0 * coil + neck_pitch_attack * strike)
                _set_world_rot(arm_obj, "Head", rx_deg=+8.0 * coil + head_pitch_attack * strike, rz_deg=7.0 * strike)

            _set_world_rot(arm_obj, "Jaw", rx_deg=8.0 * coil + jaw_attack * strike)
            _set_world_rot(arm_obj, "Leg_FL", rx_deg=+14.0 * coil + swipe_fl * strike)
            _set_world_rot(arm_obj, "Leg_FR", rx_deg=+14.0 * coil + swipe_fr * strike)
            _set_world_rot(arm_obj, "Leg_BL", rx_deg=+18.0 * strike)
            _set_world_rot(arm_obj, "Leg_BR", rx_deg=+18.0 * strike)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=+16.0 * strike, rz_deg=+16.0 * strike)
            _set_world_rot(
                arm_obj,
                "Trunk_0",
                rx_deg=trunk_windup[0] * coil + trunk_attack[0] * strike,
                rz_deg=8.0 * strike,
            )
            _set_world_rot(
                arm_obj,
                "Trunk_1",
                rx_deg=trunk_windup[1] * coil + trunk_attack[1] * strike,
            )
        elif clip == "windup":
            wu = _smooth01(min(1.0, t / 0.55)) * (1.0 - 0.15 * _smooth01(max(0.0, (t - 0.78) / 0.22)))
            _set_world_rot(arm_obj, "Trunk_0", rx_deg=trunk_windup[0] * wu)
            _set_world_rot(arm_obj, "Trunk_1", rx_deg=trunk_windup[1] * wu)
        elif clip == "sleepy" and sleepy_trunk:
            _set_world_rot(arm_obj, "Trunk_0", rx_deg=18.0 + 4.0 * b)
            _set_world_rot(arm_obj, "Trunk_1", rx_deg=14.0 + 4.0 * math.sin(ph - 0.4))

    return _tune


# ============================================================================
# 1. STALKING WOLF (`stalking-wolf.glb` — shared by `Prowling Direwolf`)
# ============================================================================

def build_stalking_wolf(out_path):
    """
    Sleek crouching lupine predator matching `stalking-wolf.webp` & `WolfRig`:
      - Athletic slate-grey torso (`Mat_Primary`), pale silver belly & paws (`Mat_Belly`)
      - Fluffy jagged neck ruff (`Mat_Secondary` -> jet-black ruff on Prowling Direwolf!)
      - Swept pointed lupine ears (`Mat_Accent` inner cups -> crimson on Direwolf!)
      - Subtle flush cheek battle-scar (`Mat_Detail`, `outline_weight=0.0` -> glowing crimson on Direwolf!)
      - Narrow lupine snout, angular dark nose, snarling fangs, amber eyes (`Mat_EyeIris` -> red on Direwolf!)
      - Bushy curved wolf tail with pale tip!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#64748B",
        "Mat_PrimaryDark": "#475569",
        "Mat_Secondary": "#E2E8F0",
        "Mat_Belly": "#E2E8F0",
        "Mat_Accent": "#CBD5E1",
        "Mat_Detail": "#64748B",      # Flush on Wolf, turns crimson battle-scar on Direwolf!
        "Mat_Dark": "#0F172A",
        "Mat_Bone": "#FFFFFF",
        "Mat_Blush": "#7F1D1D",
        "Mat_EyeIris": "#F59E0B",
    })

    # 1. Sleek crouched wolf torso (broad chest tapering cleanly to agile waist & haunches)
    torso, belly = make_quadruped_torso(
        "Wolf",
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        spine_pts=[
            (0.0, -0.32, 0.62),
            (0.0, -0.10, 0.60),
            (0.0, +0.16, 0.56),
            (0.0, +0.36, 0.55),
        ],
        radii_xy=[
            (0.245, 0.235),
            (0.215, 0.205),
            (0.195, 0.185),
            (0.210, 0.198),
        ],
        segs=14,
    )

    # Dorsal wolf saddle stripe (`Mat_PrimaryDark`, flush zero-outline)
    dorsal = make_tube(
        "Wolf_DorsalMantle",
        mats["Mat_PrimaryDark"],
        [(0.0, -0.26, 0.78), (0.0, +0.02, 0.75), (0.0, +0.30, 0.70)],
        [0.145, 0.125, 0.115],
        segs=10,
        scale_xy=(1.15, 0.42),
        smooth_subdivs=1,
        outline_weight=0.0,
    )

    # Dramatic fluffy jagged wolf neck ruff (`Mat_Secondary`: pale silver on Wolf, black jagged ruff on Direwolf!)
    ruff_objs = []
    ruff_specs = [
        (0.0, -0.44, 0.66, (0.20, 0.12, 0.22), (0.22, 0.0, 0.0)),
        (+0.18, -0.36, 0.70, (0.14, 0.11, 0.19), (0.14, -0.28, -0.35)),
        (-0.18, -0.36, 0.70, (0.14, 0.11, 0.19), (0.14, +0.28, +0.35)),
        (+0.22, -0.24, 0.74, (0.12, 0.12, 0.15), (0.0, -0.38, -0.55)),
        (-0.22, -0.24, 0.74, (0.12, 0.12, 0.15), (0.0, +0.38, +0.55)),
        (0.0, -0.22, 0.82, (0.18, 0.14, 0.13), (-0.25, 0.0, 0.0)),
    ]
    for i, (rx, ry, rz, rads, rot) in enumerate(ruff_specs):
        ruff_objs.append(
            make_ellipsoid(
                f"Wolf_Ruff_{i}",
                mats["Mat_Secondary"],
                loc=(rx, ry, rz),
                radii=rads,
                rot=rot,
                cuts=2,
                outline_weight=0.92,
            )
        )
    # Jagged downward chest ruff spikes (`Mat_Secondary`, curved smoothly against chest!)
    ruff_chest_pts = [
        (-0.21, +0.10), (-0.16, -0.09), (-0.08, -0.01),
        (0.00, -0.16), (+0.08, -0.01), (+0.16, -0.09), (+0.21, +0.10),
    ]
    ruff_objs.append(
        make_extruded_poly(
            "Wolf_RuffSpikes",
            mats["Mat_Secondary"],
            ruff_chest_pts,
            depth=0.068,
            plane="XZ",
            loc=(0.0, -0.435, 0.60),
            rot=(math.radians(24.0), 0.0, 0.0),
            bevel=0.012,
            deform_fn=lambda x, y, z: (x, y + (x * x) * 1.1, z),
        )
    )

    # 2. Sleek athletic lupine head + cheek fur tufts + tapered snout + dark nose + fanged jaw
    head_c = (0.0, -0.46, 0.90)
    head_r = (0.245, 0.240, 0.225)
    head_cranium = make_ellipsoid("Wolf_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Jagged wolf cheek fur tufts (iconic lupine silhouette!)
    cheek_pts = [(0.0, 0.08), (0.14, 0.04), (0.08, -0.01), (0.12, -0.09), (0.0, -0.10)]
    cheek_l = make_extruded_poly(
        "Wolf_CheekTuft_L",
        mats["Mat_Primary"],
        cheek_pts,
        depth=0.068,
        plane="XZ",
        loc=(+0.20, -0.44, 0.86),
        rot=(0.0, 0.0, math.radians(-16.0)),
        bevel=0.010,
        outline_weight=root_fade_weight((+0.20, -0.44, 0.86), inner_r=0.02, outer_r=0.07),
    )
    cheek_r = mirror_x(cheek_l, "Wolf_CheekTuft_R")

    # Forehead & lower cheek pale silver fur mask (`Mat_Belly`)
    cheek_mask_l = make_ellipsoid(
        "Wolf_CheekMask_L",
        mats["Mat_Belly"],
        loc=(+0.135, -0.57, 0.835),
        radii=(0.115, 0.115, 0.082),
        rot=(0.0, 0.0, math.radians(-15.0)),
        cuts=2,
        outline_weight=0.0,
    )
    cheek_mask_r = mirror_x(cheek_mask_l, "Wolf_CheekMask_R")

    # Tapered lupine muzzle bridge + upper snout (`Mat_Primary` top + `Mat_Belly` lower lip!)
    snout_top = make_tube(
        "Wolf_SnoutTop",
        mats["Mat_Primary"],
        [(0.0, -0.56, 0.875), (0.0, -0.71, 0.855), (0.0, -0.82, 0.838)],
        [0.128, 0.092, 0.056],
        segs=12,
        scale_xy=(1.12, 0.78),
        outline_weight=root_fade_weight((0.0, -0.55, 0.875), inner_r=0.04, outer_r=0.11),
    )
    snout_lip = make_ellipsoid(
        "Wolf_SnoutLip",
        mats["Mat_Belly"],
        loc=(0.0, -0.70, 0.818),
        radii=(0.102, 0.125, 0.052),
        cuts=2,
        outline_weight=0.72,
    )
    # Angular black lupine nose
    nose = make_ellipsoid(
        "Wolf_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.848, 0.848),
        radii=(0.050, 0.042, 0.036),
        cuts=2,
        outline_weight=0.55,
    )
    # Articulated lower jaw (`Jaw` bone)
    lower_jaw = make_ellipsoid(
        "Wolf_LowerJaw",
        mats["Mat_Belly"],
        loc=(0.0, -0.68, 0.755),
        radii=(0.088, 0.120, 0.040),
        cuts=2,
        outline_weight=0.88,
    )
    upper_maw, lower_maw = make_fanged_snarl(
        "Wolf",
        mats,
        mouth_loc=(0.0, -0.775, 0.798),
        width=0.100,
        fang_len=0.064,
        fang_r=0.017,
        open_jaw=True,
        jaw_drop=0.036,
    )

    # Bold diagonal eye-to-cheek battle scar (`Mat_Detail`, flush `outline_weight=0.0`!
    # Blends seamlessly on Stalking Wolf, ignites blazing crimson across Prowling Direwolf's right face!)
    scar_objs = [
        make_box(
            "Wolf_ScarMain",
            mats["Mat_Detail"],
            loc=(-0.132, ellipsoid_front_y(head_c, head_r, -0.132, 0.925, 0.010), 0.925),
            size=(0.028, 0.016, 0.195),
            rot=(0.12, -0.36, -0.42),
            bevel=0.0,
            outline_weight=0.0,
        ),
        make_box(
            "Wolf_ScarTick1",
            mats["Mat_Detail"],
            loc=(-0.112, ellipsoid_front_y(head_c, head_r, -0.112, 0.968, 0.010), 0.968),
            size=(0.065, 0.016, 0.019),
            rot=(0.12, -0.36, -0.42),
            bevel=0.0,
            outline_weight=0.0,
        ),
        make_box(
            "Wolf_ScarTick2",
            mats["Mat_Detail"],
            loc=(-0.145, ellipsoid_front_y(head_c, head_r, -0.145, 0.878, 0.010), 0.878),
            size=(0.062, 0.016, 0.019),
            rot=(0.12, -0.36, -0.42),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ]

    # Fierce hunter eyes (amber on Wolf, red on Direwolf!)
    eye_y = ellipsoid_front_y(head_c, head_r, 0.125, 0.945, 0.008)
    eyes = make_beast_eyes(
        "Wolf_Eye",
        mats,
        left_loc=(+0.125, eye_y, 0.945),
        radius=0.054,
        style="standard",
        brow=True,
        brow_angle_deg=17.0,
        dark_mask=False,
        sclera_outline=0.38,
    )

    # 3. Swept pointed lupine ears (left notched subtly for character!)
    ears_l, ears_r = make_pointed_ear_pair(
        "Wolf_Ear",
        mats["Mat_Primary"],
        mats["Mat_Accent"],
        base_loc=(+0.135, -0.43, 1.07),
        tip_offset=(+0.095, +0.06, +0.23),
        width=0.125,
        thickness=0.048,
        notched_left=True,
        yaw_deg=18.0,
    )

    # 4. Sleek athletic quadruped legs & pale clawed wolf paws (planted at z = 0.002!)
    fl_objs, fr_objs = make_quadruped_leg_pair(
        "Wolf_LegF",
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        mats["Mat_Dark"],
        hip_pt=(+0.185, -0.27, 0.56),
        knee_pt=(+0.195, -0.25, 0.31),
        ankle_pt=(+0.190, -0.30, 0.12),
        paw_center=(+0.190, -0.32, 0.05),
        r_hip=0.108,
        r_knee=0.070,
        r_ankle=0.058,
        paw_radii=(0.078, 0.108, 0.050),
        claw_count=3,
        claw_len=0.042,
        claw_r=0.013,
    )
    bl_objs, br_objs = make_quadruped_leg_pair(
        "Wolf_LegB",
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        mats["Mat_Dark"],
        hip_pt=(+0.195, +0.29, 0.53),
        knee_pt=(+0.205, +0.39, 0.30),
        ankle_pt=(+0.195, +0.34, 0.12),
        paw_center=(+0.195, +0.30, 0.05),
        r_hip=0.118,
        r_knee=0.074,
        r_ankle=0.058,
        paw_radii=(0.078, 0.108, 0.050),
        claw_count=3,
        claw_len=0.040,
        claw_r=0.013,
    )

    # 5. Bushy sweeping wolf tail with bright silver tip!
    tail_base = make_tube(
        "Wolf_TailBase",
        mats["Mat_Primary"],
        [(0.0, +0.42, 0.59), (0.0, +0.62, 0.62), (0.0, +0.79, 0.74), (0.0, +0.86, 0.89)],
        [0.075, 0.112, 0.118, 0.072],
        segs=11,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.42, 0.59), inner_r=0.03, outer_r=0.10),
    )
    tail_tip = make_tube(
        "Wolf_TailTip",
        mats["Mat_Belly"],
        [(0.0, +0.81, 0.78), (0.0, +0.87, 0.92), (0.0, +0.84, 1.04)],
        [0.088, 0.076, 0.014],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.81, 0.78), inner_r=0.02, outer_r=0.08),
    )

    # 6. Armature + skinning + tuned predator animation clips
    arm_obj = build_enemy_armature(
        "quadruped",
        name="StalkingWolf_Armature",
        joints={
            "Pelvis": ((0.0, +0.26, 0.55), (0.0, +0.06, 0.57)),
            "Spine": ((0.0, +0.06, 0.57), (0.0, -0.14, 0.60)),
            "Chest": ((0.0, -0.14, 0.60), (0.0, -0.34, 0.66)),
            "Neck": ((0.0, -0.34, 0.66), (0.0, -0.44, 0.84)),
            "Head": ((0.0, -0.44, 0.84), (0.0, -0.78, 0.86)),
            "Jaw": ((0.0, -0.56, 0.78), (0.0, -0.76, 0.74)),
            "Ear_L": ((+0.135, -0.43, 1.07), (+0.23, -0.37, 1.30)),
            "Ear_R": ((-0.135, -0.43, 1.07), (-0.23, -0.37, 1.30)),
            "Leg_FL": ((+0.185, -0.27, 0.56), (+0.19, -0.32, 0.02)),
            "Leg_FR": ((-0.185, -0.27, 0.56), (-0.19, -0.32, 0.02)),
            "Leg_BL": ((+0.195, +0.29, 0.53), (+0.195, +0.30, 0.02)),
            "Leg_BR": ((-0.195, +0.29, 0.53), (-0.195, +0.30, 0.02)),
            "Tail_0": ((0.0, +0.42, 0.59), (0.0, +0.62, 0.63)),
            "Tail_1": ((0.0, +0.62, 0.63), (0.0, +0.79, 0.75)),
            "Tail_2": ((0.0, +0.79, 0.75), (0.0, +0.86, 1.02)),
        },
        hover=False,
    )

    for m in (torso, belly, dorsal):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22)
    bind_rigid(ruff_objs, arm_obj, "Chest")
    bind_rigid(
        [head_cranium, cheek_l, cheek_r, cheek_mask_l, cheek_mask_r, snout_top, snout_lip, nose, *upper_maw, *scar_objs, *eyes],
        arm_obj,
        "Head",
    )
    bind_rigid([lower_jaw, *lower_maw], arm_obj, "Jaw")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    for t_obj in (tail_base, tail_tip):
        bind_chain(t_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 1.0},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-10.0,
            neck_pitch_attack=-4.0,
            chest_pitch_attack=12.0,
            swipe_fl=-52.0,
            swipe_fr=-22.0,
            jaw_attack=28.0,
        ),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# SHARED HYENA ANATOMY BUILDER (USED BY CACKLING, HAGGLING & HYENA BOSS)
# ============================================================================

def _build_hyena_core(
    prefix,
    mats,
    scale=1.0,
    boss=False,
    with_v_bib=False,
    with_fez_monocle=False,
    with_boss_scarf=False,
    notched_left_ear=False,
):
    """
    Build high-craft spotted hyena anatomy with authentic sloping back (high shoulders -> lower
    crouched haunches), spiky dark mohawk mane, rounded dark-cupped ears, dark snarling muzzle,
    scatter spots (`Mat_Detail`, `outline_weight=0.0`), and variant-specific props!
    """
    S = float(scale)

    # Classic sloped hyena spine: high muscular shoulders sloping down to agile crouched rump!
    torso, belly = make_quadruped_torso(
        prefix,
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        spine_pts=[
            (0.0, -0.30 * S, 0.66 * S),
            (0.0, -0.06 * S, 0.62 * S),
            (0.0, +0.18 * S, 0.54 * S),
            (0.0, +0.36 * S, 0.49 * S),
        ],
        radii_xy=[
            (0.255 * S, 0.255 * S),
            (0.225 * S, 0.215 * S),
            (0.205 * S, 0.195 * S),
            (0.215 * S, 0.200 * S),
        ],
        segs=14,
    )

    # Signature dark-brown hyena spots scattered cleanly on torso sides & haunches (`outline_weight=0.0`)
    spot_specs = [
        (+0.225, -0.14, 0.68, (+0.92, -0.12, 0.35), 0.048, 0.044),
        (+0.215, +0.04, 0.61, (+0.95, +0.05, 0.22), 0.042, 0.038),
        (+0.200, +0.20, 0.56, (+0.94, +0.15, 0.25), 0.046, 0.040),
        (+0.185, +0.32, 0.50, (+0.85, +0.42, 0.25), 0.038, 0.036),
        (+0.165, -0.02, 0.76, (+0.65, 0.0, 0.76), 0.044, 0.040),
        (+0.155, +0.26, 0.66, (+0.62, 0.20, 0.75), 0.040, 0.036),
    ]
    spot_objs = []
    for i, (sx, sy, sz, nrm, rx, rz) in enumerate(spot_specs):
        sp_l = make_surface_spot(
            f"{prefix}_Spot_{i}_L",
            mats["Mat_Detail"],
            (sx * S, sy * S, sz * S),
            nrm,
            rx=rx * S,
            rz=rz * S,
            thickness=0.016 * S,
        )
        sp_r = mirror_x(sp_l, f"{prefix}_Spot_{i}_R")
        spot_objs.extend([sp_l, sp_r])

    # Spiky dark dorsal mane running along hunched spine!
    if boss:
        # Dense serrated raider mohawk spine matching `hyena-boss.webp`!
        mane_ridge = make_tube(
            f"{prefix}_BackManeRidge",
            mats["Mat_Dark"],
            [(-0.0, -0.32 * S, 0.94 * S), (0.0, -0.06 * S, 0.86 * S), (0.0, +0.20 * S, 0.74 * S), (0.0, +0.38 * S, 0.64 * S)],
            [0.088 * S, 0.076 * S, 0.064 * S, 0.048 * S],
            segs=8,
            scale_xy=(0.75, 1.15),
            outline_weight=0.88,
        )
        back_mane_specs = [
            (-0.28 * S, 0.92 * S, -0.22 * S, 1.24 * S, 0.10 * S),
            (-0.15 * S, 0.88 * S, -0.06 * S, 1.19 * S, 0.10 * S),
            (-0.01 * S, 0.83 * S, +0.09 * S, 1.11 * S, 0.095 * S),
            (+0.13 * S, 0.75 * S, +0.24 * S, 1.00 * S, 0.09 * S),
            (+0.26 * S, 0.67 * S, +0.38 * S, 0.88 * S, 0.085 * S),
            (+0.37 * S, 0.60 * S, +0.49 * S, 0.75 * S, 0.075 * S),
        ]
        back_mane = [mane_ridge] + make_dorsal_spikes(f"{prefix}_BackMane", mats["Mat_Dark"], back_mane_specs, width=0.076 * S)
    else:
        back_mane_specs = [
            (-0.24 * S, 0.87 * S, -0.20 * S, 1.05 * S, 0.09 * S),
            (-0.09 * S, 0.82 * S, -0.02 * S, 0.98 * S, 0.085 * S),
            (+0.07 * S, 0.75 * S, +0.14 * S, 0.89 * S, 0.08 * S),
            (+0.22 * S, 0.67 * S, +0.30 * S, 0.78 * S, 0.07 * S),
        ]
        back_mane = make_dorsal_spikes(f"{prefix}_BackMane", mats["Mat_Dark"], back_mane_specs, width=0.056 * S)

    # Optional V-bib chest collar (`Mat_Accent`: blends cream on Cackling, turns bold crimson bandana on Pickpocket!)
    bib_objs = []
    if with_v_bib:
        # Sleek contoured neck wrap (`Mat_Accent`, `outline_weight=0.0` so Cackling has zero stray collar line!)
        ring_pts = []
        for k in range(12):
            ang = math.tau * k / 12.0
            ring_pts.append((
                math.cos(ang) * 0.215 * S,
                (-0.34 + math.sin(ang) * 0.145) * S,
                (0.75 + math.sin(ang) * 0.045) * S,
            ))
        bib_objs.append(
            make_tube(
                f"{prefix}_BibCollar",
                mats["Mat_Accent"],
                ring_pts,
                0.032 * S,
                segs=7,
                closed=True,
                outline_weight=0.0,
            )
        )
        # Triangular V-bandana bib draping cleanly over chest front (`Mat_Accent`)
        bib_pts = [
            (-0.20 * S, +0.10 * S),
            (+0.20 * S, +0.10 * S),
            (+0.13 * S, -0.07 * S),
            (0.00, -0.21 * S),
            (-0.13 * S, -0.07 * S),
        ]
        bib_objs.append(
            make_extruded_poly(
                f"{prefix}_BibTriangle",
                mats["Mat_Accent"],
                bib_pts,
                depth=0.042 * S,
                plane="XZ",
                loc=(0.0, -0.485 * S, 0.62 * S),
                rot=(math.radians(24.0), 0.0, 0.0),
                bevel=0.009 * S,
                deform_fn=lambda x, y, z: (x, y + (x * x) * 0.9, z),
                outline_weight=0.80,
            )
        )

    # Optional CHAPTER BOSS tattered crimson bandit bandana scarf with twin billowing rear tails!
    scarf_objs = []
    if with_boss_scarf:
        # Thick wrapped crimson scarf around muscular boss neck
        wrap_pts = []
        for k in range(16):
            ang = math.tau * k / 16.0
            wrap_pts.append((
                math.cos(ang) * 0.258 * S,
                (-0.35 + math.sin(ang) * 0.175) * S,
                (0.78 + math.sin(ang) * 0.045) * S,
            ))
        scarf_objs.append(
            make_tube(
                f"{prefix}_ScarfWrap",
                mats["Mat_Accent"],
                wrap_pts,
                0.068 * S,
                segs=10,
                closed=True,
                outline_weight=1.0,
            )
        )
        # Dramatic hanging front bandana triangle across chest!
        front_pts = [
            (-0.24 * S, +0.10 * S),
            (+0.24 * S, +0.10 * S),
            (+0.17 * S, -0.10 * S),
            (+0.05 * S, -0.22 * S),
            (0.00, -0.28 * S),
            (-0.07 * S, -0.19 * S),
            (-0.18 * S, -0.12 * S),
        ]
        scarf_objs.append(
            make_extruded_poly(
                f"{prefix}_ScarfBib",
                mats["Mat_Accent"],
                front_pts,
                depth=0.055 * S,
                plane="XZ",
                loc=(0.0, -0.525 * S, 0.64 * S),
                rot=(math.radians(22.0), 0.0, 0.0),
                bevel=0.010 * S,
                outline_weight=1.0,
            )
        )
        # Brighter crimson inner fold trim (`Mat_Secondary`)
        scarf_objs.append(
            make_tube(
                f"{prefix}_ScarfTrim",
                mats["Mat_Secondary"],
                [
                    (-0.19 * S, -0.51 * S, 0.72 * S),
                    (0.0, -0.555 * S, 0.66 * S),
                    (+0.19 * S, -0.51 * S, 0.72 * S),
                ],
                0.022 * S,
                segs=8,
                smooth_subdivs=1,
                outline_weight=0.0,
            )
        )
        # Back scarf knot & TWO dramatic tattered streaming scarf tails sweeping back & out!
        scarf_objs.append(
            make_uv_sphere(
                f"{prefix}_ScarfKnot",
                mats["Mat_Secondary"],
                loc=(+0.04 * S, -0.15 * S, 0.85 * S),
                r=0.072 * S,
                segs=10,
                rings=7,
            )
        )
        scarf_objs.append(
            make_tube(
                f"{prefix}_ScarfTail_L",
                mats["Mat_Accent"],
                [
                    (+0.07 * S, -0.12 * S, 0.86 * S),
                    (+0.28 * S, +0.08 * S, 0.96 * S),
                    (+0.42 * S, +0.34 * S, 0.90 * S),
                    (+0.48 * S, +0.54 * S, 0.98 * S),
                ],
                [0.052 * S, 0.068 * S, 0.056 * S, 0.014 * S],
                segs=7,
                scale_xy=(1.45, 0.36),
                smooth_subdivs=1,
            )
        )
        scarf_objs.append(
            make_tube(
                f"{prefix}_ScarfTail_R",
                mats["Mat_Secondary"],
                [
                    (-0.04 * S, -0.13 * S, 0.84 * S),
                    (-0.24 * S, +0.06 * S, 0.90 * S),
                    (-0.36 * S, +0.28 * S, 0.80 * S),
                    (-0.42 * S, +0.46 * S, 0.85 * S),
                ],
                [0.048 * S, 0.062 * S, 0.050 * S, 0.012 * S],
                segs=7,
                scale_xy=(1.40, 0.36),
                smooth_subdivs=1,
            )
        )

    # 2. Hunched blocky hyena head + dark snout saddle + crown mohawk + manic fanged grin
    head_c = (0.0, -0.45 * S, 0.94 * S)
    head_r = (0.255 * S, 0.245 * S, 0.235 * S)
    head_obj = make_ellipsoid(f"{prefix}_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Cheek spots (`outline_weight=0.0`)
    head_spots = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        head_spots.append(
            make_surface_spot(
                f"{prefix}_HeadSpot_{tag}",
                mats["Mat_Detail"],
                (side * 0.215 * S, -0.51 * S, 0.99 * S),
                (side * 0.82, -0.45, 0.35),
                rx=0.032 * S,
                rz=0.030 * S,
                thickness=0.014 * S,
            )
        )

    # Dark hyena muzzle saddle (`Mat_Dark`) + black nose + articulated snarling jaw
    snout_top = make_ellipsoid(
        f"{prefix}_Snout",
        mats["Mat_Dark"],
        loc=(0.0, -0.695 * S, 0.865 * S),
        radii=(0.145 * S, 0.148 * S, 0.095 * S),
        cuts=2,
        outline_weight=0.92,
    )
    nose = make_ellipsoid(
        f"{prefix}_Nose",
        mats["Mat_Ink"],
        loc=(0.0, -0.838 * S, 0.892 * S),
        radii=(0.054 * S, 0.042 * S, 0.038 * S),
        cuts=2,
        outline_weight=0.0,
    )
    lower_jaw = make_ellipsoid(
        f"{prefix}_LowerJaw",
        mats["Mat_Dark"],
        loc=(0.0, -0.68 * S, 0.758 * S),
        radii=(0.118 * S, 0.132 * S, 0.048 * S),
        cuts=2,
        outline_weight=0.92,
    )
    upper_maw, lower_maw = make_fanged_snarl(
        prefix,
        mats,
        mouth_loc=(0.0, -0.785 * S, 0.818 * S),
        width=0.118 * S,
        fang_len=(0.066 if boss else 0.056) * S,
        fang_r=(0.018 if boss else 0.015) * S,
        open_jaw=True,
        jaw_drop=(0.062 if boss else 0.052) * S,
    )
    # Extra grinning inner teeth for iconic cackling hyena toothy snarl!
    for tx in (-0.036, 0.0, +0.036):
        upper_maw.append(
            make_box(
                f"{prefix}_Tooth_{int(tx*100)}",
                mats["Mat_Bone"],
                loc=(tx * S, -0.805 * S, 0.802 * S),
                size=(0.024 * S, 0.018 * S, 0.026 * S),
                bevel=0.002,
                outline_weight=0.0,
            )
        )

    # Crown mohawk spikes (smaller or tucked behind fez on Haggling Hyena!)
    head_props = []
    if not with_fez_monocle:
        crown_specs = [
            (-0.56 * S, 1.13 * S, -0.58 * S, (1.36 if boss else 1.29) * S, 0.08 * S),
            (-0.44 * S, 1.14 * S, -0.42 * S, (1.42 if boss else 1.33) * S, 0.09 * S),
            (-0.31 * S, 1.07 * S, -0.25 * S, (1.33 if boss else 1.22) * S, 0.09 * S),
        ]
        head_props.extend(make_dorsal_spikes(f"{prefix}_CrownMohawk", mats["Mat_Dark"], crown_specs, width=(0.072 if boss else 0.058) * S))

    # Boss scar across right eye/brow (`outline_weight=0.0`) — crisp & unmistakably readable!
    if boss:
        head_props.extend([
            make_box(
                f"{prefix}_BossScar",
                mats["Mat_Secondary"],
                loc=(-0.145 * S, ellipsoid_front_y(head_c, head_r, -0.145 * S, 0.985 * S, 0.014 * S), 0.985 * S),
                size=(0.032 * S, 0.016 * S, 0.22 * S),
                rot=(0.10, -0.34, -0.44),
                bevel=0.0,
                outline_weight=0.0,
            ),
            make_box(
                f"{prefix}_BossScarCross",
                mats["Mat_Secondary"],
                loc=(-0.128 * S, ellipsoid_front_y(head_c, head_r, -0.128 * S, 1.045 * S, 0.014 * S), 1.045 * S),
                size=(0.072 * S, 0.016 * S, 0.020 * S),
                rot=(0.10, -0.34, -0.44),
                bevel=0.0,
                outline_weight=0.0,
            ),
            make_box(
                f"{prefix}_BossScarCross2",
                mats["Mat_Secondary"],
                loc=(-0.165 * S, ellipsoid_front_y(head_c, head_r, -0.165 * S, 0.925 * S, 0.014 * S), 0.925 * S),
                size=(0.064 * S, 0.016 * S, 0.020 * S),
                rot=(0.10, -0.34, -0.44),
                bevel=0.0,
                outline_weight=0.0,
            ),
        ])

    # Optional Haggling Hyena crimson Turkish Fez + golden tassel + BOLD gleaming brass monocle & chain!
    if with_fez_monocle:
        # Tall crimson Turkish Fez perched jauntily atop head
        fez_hat = make_cylinder(
            f"{prefix}_Fez",
            mats["Mat_Secondary"],
            loc=(0.0, -0.44 * S, 1.245 * S),
            r_bot=0.145 * S,
            r_top=0.112 * S,
            depth=0.22 * S,
            rot=(math.radians(-8.0), math.radians(5.0), 0.0),
            segs=14,
            bevel=0.014 * S,
        )
        # Golden tassel cord sweeping over the brim & dangling bob!
        tassel_cord = make_tube(
            f"{prefix}_TasselCord",
            mats["Mat_Accent"],
            [
                (0.0, -0.42 * S, 1.358 * S),
                (+0.11 * S, -0.44 * S, 1.345 * S),
                (+0.168 * S, -0.46 * S, 1.255 * S),
                (+0.185 * S, -0.47 * S, 1.155 * S),
            ],
            [0.018 * S, 0.016 * S, 0.015 * S, 0.018 * S],
            segs=7,
            smooth_subdivs=1,
        )
        tassel_bob = make_cylinder(
            f"{prefix}_TasselBob",
            mats["Mat_Accent"],
            loc=(+0.19 * S, -0.47 * S, 1.115 * S),
            r_bot=0.036 * S,
            r_top=0.016 * S,
            depth=0.082 * S,
            segs=10,
            bevel=0.005,
        )
        # BOLD gleaming brass-rimmed monocle proud in front of viewer-right (+X) eye!
        m_cx = +0.132 * S
        m_cz = 0.995 * S
        m_cy = ellipsoid_front_y(head_c, head_r, m_cx, m_cz, 0.048 * S)
        ring_pts = []
        for k in range(16):
            ang = math.tau * k / 16.0
            ring_pts.append((
                m_cx + math.cos(ang) * 0.096 * S,
                m_cy + math.cos(ang) * 0.014 * S,
                m_cz + math.sin(ang) * 0.096 * S,
            ))
        monocle_rim = make_tube(
            f"{prefix}_MonocleRim",
            mats["Mat_Armor"],
            ring_pts,
            0.022 * S,
            segs=7,
            closed=True,
            outline_weight=0.88,
        )
        # Crisp sky-blue glass sheen crescent inside upper-outer quadrant (does NOT block pupil!)
        monocle_glint = make_tube(
            f"{prefix}_MonocleGlint",
            mats["Mat_Detail2"],
            [
                (m_cx + 0.020 * S, m_cy - 0.006 * S, m_cz + 0.074 * S),
                (m_cx + 0.058 * S, m_cy + 0.000 * S, m_cz + 0.054 * S),
                (m_cx + 0.074 * S, m_cy + 0.005 * S, m_cz + 0.018 * S),
            ],
            0.016 * S,
            segs=6,
            outline_weight=0.0,
        )
        # Bold golden monocle clasp + dangling brass chain curving cleanly down cheek!
        monocle_clasp = make_uv_sphere(
            f"{prefix}_MonocleClasp",
            mats["Mat_Accent"],
            loc=(m_cx + 0.104 * S, m_cy + 0.014 * S, m_cz - 0.012 * S),
            r=0.026 * S,
            segs=8,
            rings=6,
            outline_weight=0.75,
        )
        monocle_chain = make_tube(
            f"{prefix}_MonocleChain",
            mats["Mat_Armor"],
            [
                (m_cx + 0.104 * S, m_cy + 0.016 * S, m_cz - 0.022 * S),
                (m_cx + 0.145 * S, m_cy + 0.055 * S, m_cz - 0.115 * S),
                (m_cx + 0.118 * S, m_cy + 0.105 * S, m_cz - 0.215 * S),
            ],
            0.017 * S,
            segs=6,
            smooth_subdivs=1,
            outline_weight=0.78,
        )
        head_props.extend([fez_hat, tassel_cord, tassel_bob, monocle_rim, monocle_glint, monocle_clasp, monocle_chain])

    # Fierce yellow hyena eyes
    eye_y = ellipsoid_front_y(head_c, head_r, 0.125 * S, 0.995 * S, 0.008 * S)
    eyes = make_beast_eyes(
        f"{prefix}_Eye",
        mats,
        left_loc=(+0.125 * S, eye_y, 0.995 * S),
        radius=0.058 * S,
        style="standard",
        brow=True,
        brow_angle_deg=(20.0 if boss else 15.0),
        dark_mask=False,
        sclera_outline=0.40,
    )

    # 3. Iconic BIG rounded dark-cupped hyena ears!
    ears_l, ears_r = make_round_ear_pair(
        f"{prefix}_Ear",
        mats["Mat_Primary"],
        mats["Mat_Dark"],
        center_l=(+0.195 * S, -0.41 * S, 1.155 * S),
        rx=0.102 * S,
        ry=0.044 * S,
        rz=0.118 * S,
        yaw_deg=18.0,
        notched_left=notched_left_ear,
    )

    # 4. Muscular hyena legs (taller front, crouched hind!) + dark clawed paws
    fl_objs, fr_objs = make_quadruped_leg_pair(
        f"{prefix}_LegF",
        mats["Mat_Primary"],
        mats["Mat_Dark"],
        mats["Mat_Bone"],
        hip_pt=(+0.20 * S, -0.26 * S, 0.60 * S),
        knee_pt=(+0.21 * S, -0.25 * S, 0.32 * S),
        ankle_pt=(+0.20 * S, -0.29 * S, 0.12 * S),
        paw_center=(+0.20 * S, -0.31 * S, 0.05 * S),
        r_hip=0.112 * S,
        r_knee=0.074 * S,
        r_ankle=0.060 * S,
        paw_radii=(0.082 * S, 0.106 * S, 0.050 * S),
        claw_count=3,
        claw_len=0.038 * S,
        claw_r=0.013 * S,
    )
    bl_objs, br_objs = make_quadruped_leg_pair(
        f"{prefix}_LegB",
        mats["Mat_Primary"],
        mats["Mat_Dark"],
        mats["Mat_Bone"],
        hip_pt=(+0.195 * S, +0.29 * S, 0.48 * S),
        knee_pt=(+0.205 * S, +0.39 * S, 0.27 * S),
        ankle_pt=(+0.195 * S, +0.33 * S, 0.11 * S),
        paw_center=(+0.195 * S, +0.30 * S, 0.05 * S),
        r_hip=0.118 * S,
        r_knee=0.074 * S,
        r_ankle=0.058 * S,
        paw_radii=(0.080 * S, 0.104 * S, 0.050 * S),
        claw_count=3,
        claw_len=0.036 * S,
        claw_r=0.012 * S,
    )

    # 5. Swishing dark brush hyena tail!
    tail_stalk = make_tube(
        f"{prefix}_TailStalk",
        mats["Mat_Primary"],
        [(0.0, +0.42 * S, 0.52 * S), (0.0, +0.60 * S, 0.54 * S), (0.0, +0.72 * S, 0.65 * S)],
        [0.058 * S, 0.048 * S, 0.044 * S],
        segs=9,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.42 * S, 0.52 * S), inner_r=0.025 * S, outer_r=0.08 * S),
    )
    tail_brush = make_tube(
        f"{prefix}_TailBrush",
        mats["Mat_Dark"],
        [(0.0, +0.67 * S, 0.60 * S), (0.0, +0.78 * S, 0.74 * S), (0.0, +0.79 * S, 0.90 * S)],
        [0.072 * S, 0.102 * S, 0.018 * S],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.67 * S, 0.60 * S), inner_r=0.02 * S, outer_r=0.07 * S),
    )

    # 6. Armature + skinning + lively cackling/prowling animation clips
    arm_obj = build_enemy_armature(
        "quadruped",
        name=f"{prefix}_Armature",
        joints={
            "Pelvis": ((0.0, +0.26 * S, 0.50 * S), (0.0, +0.06 * S, 0.56 * S)),
            "Spine": ((0.0, +0.06 * S, 0.56 * S), (0.0, -0.14 * S, 0.62 * S)),
            "Chest": ((0.0, -0.14 * S, 0.62 * S), (0.0, -0.34 * S, 0.70 * S)),
            "Neck": ((0.0, -0.34 * S, 0.70 * S), (0.0, -0.44 * S, 0.88 * S)),
            "Head": ((0.0, -0.44 * S, 0.88 * S), (0.0, -0.78 * S, 0.88 * S)),
            "Jaw": ((0.0, -0.56 * S, 0.80 * S), (0.0, -0.76 * S, 0.75 * S)),
            "Ear_L": ((+0.195 * S, -0.41 * S, 1.10 * S), (+0.24 * S, -0.41 * S, 1.28 * S)),
            "Ear_R": ((-0.195 * S, -0.41 * S, 1.10 * S), (-0.24 * S, -0.41 * S, 1.28 * S)),
            "Leg_FL": ((+0.20 * S, -0.26 * S, 0.60 * S), (+0.20 * S, -0.31 * S, 0.02)),
            "Leg_FR": ((-0.20 * S, -0.26 * S, 0.60 * S), (-0.20 * S, -0.31 * S, 0.02)),
            "Leg_BL": ((+0.195 * S, +0.29 * S, 0.48 * S), (+0.195 * S, +0.30 * S, 0.02)),
            "Leg_BR": ((-0.195 * S, +0.29 * S, 0.48 * S), (-0.195 * S, +0.30 * S, 0.02)),
            "Tail_0": ((0.0, +0.42 * S, 0.52 * S), (0.0, +0.60 * S, 0.56 * S)),
            "Tail_1": ((0.0, +0.60 * S, 0.56 * S), (0.0, +0.74 * S, 0.70 * S)),
            "Tail_2": ((0.0, +0.74 * S, 0.70 * S), (0.0, +0.80 * S, 0.90 * S)),
        },
        hover=False,
    )

    for m in (torso, belly, *spot_objs, *back_mane):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22 * S)
    if bib_objs:
        bind_rigid(bib_objs, arm_obj, "Chest")
    if scarf_objs:
        bind_rigid(scarf_objs, arm_obj, "Chest")
    bind_rigid(
        [head_obj, *head_spots, snout_top, nose, *upper_maw, *head_props, *eyes],
        arm_obj,
        "Head",
    )
    bind_rigid([lower_jaw, *lower_maw], arm_obj, "Jaw")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    for t_obj in (tail_stalk, tail_brush):
        bind_chain(t_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18 * S)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 1.05 if boss else 1.0},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-12.0 if boss else -10.0,
            neck_pitch_attack=-4.0,
            chest_pitch_attack=14.0 if boss else 11.0,
            swipe_fl=-58.0 if boss else -48.0,
            swipe_fr=-18.0,
            jaw_attack=34.0 if boss else 28.0,
        ),
    )
    return arm_obj


# ============================================================================
# 2. CACKLING HYENA (`cackling-hyena.glb` — shared by `Pickpocket Hyena`)
# ============================================================================

def build_cackling_hyena(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#D97706",
        "Mat_PrimaryDark": "#B45309",
        "Mat_Dark": "#292524",
        "Mat_Belly": "#FDE68A",
        "Mat_Accent": "#FDE68A",      # Cream bib on Cackling, crimson bandana on Pickpocket!
        "Mat_Detail": "#451A03",
        "Mat_Bone": "#FFFFFF",
        "Mat_Blush": "#7F1D1D",
        "Mat_EyeIris": "#FACC15",
    })
    arm_obj = _build_hyena_core(
        "CacklingHyena",
        mats,
        scale=0.98,
        boss=False,
        with_v_bib=True,
        with_fez_monocle=False,
        with_boss_scarf=False,
        notched_left_ear=False,
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 3. HAGGLING HYENA (`haggling-hyena.glb` — bespoke merchant fez + monocle)
# ============================================================================

def build_haggling_hyena(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#D97706",
        "Mat_PrimaryDark": "#B45309",
        "Mat_Secondary": "#DC2626",   # Crimson Turkish fez
        "Mat_Accent": "#FFDE00",      # Yellow tassel
        "Mat_Belly": "#FDE68A",
        "Mat_Dark": "#292524",
        "Mat_Detail": "#451A03",      # Spots
        "Mat_Detail2": "#BAE6FD",     # Pale-blue monocle glass glint
        "Mat_Armor": "#F59E0B",       # Brass monocle rim & chain
        "Mat_Bone": "#FFFFFF",
        "Mat_Blush": "#7F1D1D",
        "Mat_EyeIris": "#FACC15",
    })
    arm_obj = _build_hyena_core(
        "HagglingHyena",
        mats,
        scale=0.98,
        boss=False,
        with_v_bib=False,
        with_fez_monocle=True,
        with_boss_scarf=False,
        notched_left_ear=False,
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 4. HYENA BOSS (`hyena-boss.glb` — CHAPTER BOSS matching `hyena-boss.webp`!)
# ============================================================================

def build_hyena_boss(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#D97706",
        "Mat_PrimaryDark": "#92400E",
        "Mat_Belly": "#FBBF24",
        "Mat_Dark": "#292524",
        "Mat_Accent": "#B91C1C",      # Tattered crimson bandit scarf
        "Mat_Secondary": "#EF4444",   # Scarf fold/knot/scar highlight
        "Mat_Detail": "#451A03",      # Spots
        "Mat_Bone": "#FFFFFF",
        "Mat_Blush": "#7F1D1D",
        "Mat_EyeIris": "#FACC15",
    })
    arm_obj = _build_hyena_core(
        "HyenaBoss",
        mats,
        scale=1.10,
        boss=True,
        with_v_bib=False,
        with_fez_monocle=False,
        with_boss_scarf=True,
        notched_left_ear=True,
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# SHARED BOAR BUILDER (`charging-boar` & `armored-tusks`)
# ============================================================================

def _build_boar_core(prefix, mats, armored=False):
    """
    Stocky barrel-chested wild boar (`Charging Boar` / `Bully Boar`) or steel-plated juggernaut
    (`Armored Tusks` with riveted iron war-helm, tall crown spike, pauldrons & iron-capped mega-tusks!).
    """
    S = 1.05 if armored else 0.98

    # 1. Heavy barrel-chested boar torso (chunky front shoulders tapering to compact rump)
    torso, belly = make_quadruped_torso(
        prefix,
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        spine_pts=[
            (0.0, -0.28 * S, 0.59 * S),
            (0.0, -0.04 * S, 0.58 * S),
            (0.0, +0.20 * S, 0.55 * S),
            (0.0, +0.36 * S, 0.52 * S),
        ],
        radii_xy=[
            (0.320 * S, 0.305 * S),
            (0.315 * S, 0.295 * S),
            (0.280 * S, 0.265 * S),
            (0.245 * S, 0.235 * S),
        ],
        segs=14,
        belly_scale=0.88,
    )

    # Dark spiky bristle ridge along shoulders & spine (`Mat_Dark`)
    bristle_specs = [
        (-0.22 * S, 0.87 * S, -0.19 * S, 1.05 * S, 0.095 * S),
        (-0.06 * S, 0.85 * S, -0.01 * S, 1.02 * S, 0.095 * S),
        (+0.10 * S, 0.80 * S, +0.16 * S, 0.96 * S, 0.088 * S),
        (+0.25 * S, 0.74 * S, +0.32 * S, 0.87 * S, 0.080 * S),
    ]
    bristles = make_dorsal_spikes(f"{prefix}_Bristles", mats["Mat_Dark"], bristle_specs, width=0.064 * S)

    # Sculpted curved riveted steel shoulder pauldrons hugging the upper shoulders cleanly!
    armor_torso_objs = []
    if armored:
        # Sweeping beveled medieval shoulder plate curving over upper-front shoulder
        plate_pts = [
            (-0.18 * S, +0.11 * S),
            (+0.18 * S, +0.13 * S),
            (+0.22 * S, -0.05 * S),
            (+0.12 * S, -0.16 * S),
            (-0.12 * S, -0.15 * S),
            (-0.21 * S, -0.03 * S),
        ]
        pauldron_l = make_extruded_poly(
            f"{prefix}_Pauldron_L",
            mats["Mat_Secondary"],
            plate_pts,
            depth=0.062 * S,
            plane="YZ",
            loc=(+0.305 * S, -0.22 * S, 0.72 * S),
            rot=(math.radians(10.0), math.radians(-26.0), math.radians(-12.0)),
            bevel=0.014 * S,
            deform_fn=lambda x, y, z: (x - (y * y + z * z) * 0.95, y, z),
            outline_weight=0.95,
        )
        # Raised upper shoulder trim ridge (`Mat_Armor`) + metallic rivets + bold shoulder spike!
        pauldron_trim_l = make_box(
            f"{prefix}_PauldronTrim_L",
            mats["Mat_Armor"],
            loc=(+0.285 * S, -0.22 * S, 0.835 * S),
            size=(0.12 * S, 0.34 * S, 0.052 * S),
            rot=(math.radians(8.0), math.radians(-26.0), math.radians(-10.0)),
            bevel=0.010 * S,
        )
        pauldron_parts_l = [pauldron_l, pauldron_trim_l]
        for idx, (ry, rz) in enumerate([(-0.33, 0.71), (-0.22, 0.67), (-0.11, 0.71)]):
            pauldron_parts_l.append(
                make_uv_sphere(
                    f"{prefix}_PauldronRivet_{idx}_L",
                    mats["Mat_Detail"],
                    loc=(+0.365 * S, ry * S, rz * S),
                    r=0.022 * S,
                    segs=7,
                    rings=5,
                    outline_weight=0.45,
                )
            )
        pauldron_parts_l.append(
            make_horn_or_fang(
                f"{prefix}_PauldronSpike_L",
                mats["Mat_Detail"],
                (+0.315 * S, -0.22 * S, 0.81 * S),
                (+0.145 * S, -0.02 * S, +0.14 * S),
                base_r=0.044 * S,
                tip_r=0.004 * S,
                curve_mid=(0.02 * S, 0.0, 0.03 * S),
                segs=7,
                steps=4,
            )
        )
        pauldron_parts_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in pauldron_parts_l]
        armor_torso_objs.extend(pauldron_parts_l + pauldron_parts_r)

    # 2. Broad powerful boar head + flat pink snorting snout disc + curved ivory tusks!
    head_c = (0.0, -0.44 * S, 0.77 * S)
    head_r = (0.295 * S, 0.275 * S, 0.265 * S)
    head_obj = make_ellipsoid(f"{prefix}_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Crown bristle tuft (when unarmored) OR riveted iron war-helm + tall steel crown spike (Armored Tusks)!
    head_props = []
    if armored:
        # Heavy riveted iron dome war-helm hugging upper cranium + central nose-guard plate!
        helm_profile = [
            (0.308 * S, 0.79 * S),
            (0.312 * S, 0.87 * S),
            (0.285 * S, 0.96 * S),
            (0.215 * S, 1.035 * S),
            (0.115 * S, 1.070 * S),
        ]
        helm_dome = make_lathe(
            f"{prefix}_HelmDome",
            mats["Mat_Armor"],
            helm_profile,
            loc=(0.0, -0.44 * S, 0.0),
            segs=18,
            sx=1.01,
            sy=0.98,
            cap_bottom=False,
            cap_top=True,
        )
        # Central nose-guard vertical iron plate between the eyes
        nose_guard = make_box(
            f"{prefix}_NoseGuard",
            mats["Mat_Armor"],
            loc=(0.0, -0.715 * S, 0.805 * S),
            size=(0.088 * S, 0.055 * S, 0.165 * S),
            rot=(math.radians(16.0), 0.0, 0.0),
            bevel=0.010 * S,
        )
        # Tall bright steel crown spike atop helm!
        helm_spike = make_cylinder(
            f"{prefix}_HelmSpike",
            mats["Mat_Detail"],
            loc=(0.0, -0.44 * S, 1.205 * S),
            r_bot=0.068 * S,
            r_top=0.006 * S,
            depth=0.28 * S,
            segs=12,
        )
        helm_spike_collar = make_cylinder(
            f"{prefix}_HelmSpikeCollar",
            mats["Mat_Secondary"],
            loc=(0.0, -0.44 * S, 1.075 * S),
            r_bot=0.095 * S,
            r_top=0.080 * S,
            depth=0.048 * S,
            segs=12,
            bevel=0.006,
        )
        # Forged steel brow rim band framing the war-helm!
        brow_band = make_tube(
            f"{prefix}_HelmBrowBand",
            mats["Mat_Secondary"],
            [
                (-0.305 * S, -0.45 * S, 0.855 * S),
                (-0.245 * S, -0.665 * S, 0.862 * S),
                (0.0, -0.735 * S, 0.848 * S),
                (+0.245 * S, -0.665 * S, 0.862 * S),
                (+0.305 * S, -0.45 * S, 0.855 * S),
            ],
            0.026 * S,
            segs=7,
            smooth_subdivs=1,
            outline_weight=0.82,
        )
        head_props.extend([helm_dome, brow_band, nose_guard, helm_spike, helm_spike_collar])
        # Bright metallic rivets across helm brow!
        for rx in (-0.23, -0.14, +0.14, +0.23):
            ry_riv = ellipsoid_front_y(head_c, (0.312 * S, 0.305 * S, 0.285 * S), rx * S, 0.875 * S, 0.008 * S)
            head_props.append(
                make_uv_sphere(
                    f"{prefix}_HelmRivet_{int(rx*100)}",
                    mats["Mat_Detail"],
                    loc=(rx * S, ry_riv, 0.875 * S),
                    r=0.022 * S,
                    segs=8,
                    rings=6,
                    outline_weight=0.45,
                )
            )
    else:
        crown_specs = [
            (-0.56 * S, 0.99 * S, -0.58 * S, 1.15 * S, 0.08 * S),
            (-0.42 * S, 1.01 * S, -0.41 * S, 1.19 * S, 0.09 * S),
            (-0.29 * S, 0.96 * S, -0.25 * S, 1.11 * S, 0.08 * S),
        ]
        head_props.extend(make_dorsal_spikes(f"{prefix}_CrownBristle", mats["Mat_Dark"], crown_specs, width=0.062 * S))

    # Flat wide snorting pink boar snout disc (`Mat_Accent`) + twin dark vertical oval nostrils!
    snout_base = make_ellipsoid(
        f"{prefix}_SnoutBase",
        mats["Mat_Primary"],
        loc=(0.0, -0.685 * S, 0.695 * S),
        radii=(0.178 * S, 0.145 * S, 0.132 * S),
        cuts=2,
        outline_weight=root_fade_weight((0.0, -0.60 * S, 0.72 * S), inner_r=0.04 * S, outer_r=0.11 * S),
    )
    snout_disc = make_cylinder(
        f"{prefix}_SnoutDisc",
        mats["Mat_Accent"],
        loc=(0.0, -0.808 * S, 0.695 * S),
        r_bot=0.148 * S,
        r_top=0.142 * S,
        depth=0.068 * S,
        rot=(math.radians(90.0), 0.0, 0.0),
        scale=(1.18, 0.84, 1.0),
        segs=18,
        bevel=0.014 * S,
    )
    nostril_l = make_ellipsoid(
        f"{prefix}_Nostril_L",
        mats["Mat_Dark"],
        loc=(+0.062 * S, -0.844 * S, 0.695 * S),
        radii=(0.026 * S, 0.014 * S, 0.040 * S),
        cuts=2,
        outline_weight=0.0,
    )
    nostril_r = mirror_x(nostril_l, f"{prefix}_Nostril_R")

    # Lower jaw + twin HUGE upward-curving ivory tusks!
    lower_jaw = make_ellipsoid(
        f"{prefix}_LowerJaw",
        mats["Mat_Belly"],
        loc=(0.0, -0.665 * S, 0.568 * S),
        radii=(0.142 * S, 0.140 * S, 0.056 * S),
        cuts=2,
    )
    # Curved ivory tusks sweeping boldly outward, forward, and high upward!
    if armored:
        tusk_pts_l = [
            (+0.135 * S, -0.68 * S, 0.59 * S),
            (+0.275 * S, -0.78 * S, 0.63 * S),
            (+0.365 * S, -0.84 * S, 0.78 * S),
            (+0.325 * S, -0.83 * S, 0.96 * S),
        ]
        tusk_rads = [0.056 * S, 0.050 * S, 0.042 * S, 0.026 * S]
        tusk_l = make_tube(f"{prefix}_Tusk_L", mats["Mat_Bone"], tusk_pts_l, tusk_rads, segs=10, smooth_subdivs=2)
        # Riveted steel blade-cap sheathing the upper tip of the mega-tusk!
        cap_l = make_tube(
            f"{prefix}_TuskCap_L",
            mats["Mat_Secondary"],
            [
                (+0.358 * S, -0.838 * S, 0.81 * S),
                (+0.325 * S, -0.832 * S, 0.97 * S),
                (+0.275 * S, -0.820 * S, 1.07 * S),
            ],
            [0.048 * S, 0.036 * S, 0.005 * S],
            segs=10,
            smooth_subdivs=1,
        )
        tusk_parts_l = [tusk_l, cap_l]
    else:
        tusk_pts_l = [
            (+0.135 * S, -0.68 * S, 0.59 * S),
            (+0.255 * S, -0.77 * S, 0.64 * S),
            (+0.315 * S, -0.81 * S, 0.79 * S),
            (+0.275 * S, -0.80 * S, 0.92 * S),
        ]
        tusk_rads = [0.048 * S, 0.040 * S, 0.028 * S, 0.006 * S]
        tusk_parts_l = [make_tube(f"{prefix}_Tusk_L", mats["Mat_Bone"], tusk_pts_l, tusk_rads, segs=10, smooth_subdivs=2)]

    tusk_parts_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in tusk_parts_l]

    # Fierce glaring boar eyes peeking boldly from under brow/helm!
    eye_z = 0.815 * S if armored else 0.858 * S
    eye_x = 0.152 * S if armored else 0.158 * S
    eye_y = ellipsoid_front_y(head_c, head_r, eye_x, eye_z, 0.012 * S)
    eyes = make_beast_eyes(
        f"{prefix}_Eye",
        mats,
        left_loc=(+eye_x, eye_y, eye_z),
        radius=0.058 * S,
        style="standard",
        brow=True,
        brow_angle_deg=20.0,
        dark_mask=False,
        sclera_outline=0.40,
    )

    # 3. Flared pointed boar ears with pink inner cups
    ears_l, ears_r = make_pointed_ear_pair(
        f"{prefix}_Ear",
        mats["Mat_Primary"],
        mats["Mat_Accent"],
        base_loc=(+0.215 * S, -0.43 * S, 0.92 * S),
        tip_offset=(+0.195 * S, +0.04 * S, +0.155 * S),
        width=0.125 * S,
        thickness=0.046 * S,
        yaw_deg=14.0,
    )

    # 4. Stocky boar legs with cloven dark hooves (`hoof_mode=True`, firmly at z=0.002!)
    fl_objs, fr_objs = make_quadruped_leg_pair(
        f"{prefix}_LegF",
        mats["Mat_Primary"],
        mats["Mat_Dark"],
        None,
        hip_pt=(+0.22 * S, -0.25 * S, 0.48 * S),
        knee_pt=(+0.225 * S, -0.25 * S, 0.26 * S),
        ankle_pt=(+0.22 * S, -0.27 * S, 0.12 * S),
        paw_center=(+0.22 * S, -0.27 * S, 0.06 * S),
        r_hip=0.112 * S,
        r_knee=0.080 * S,
        r_ankle=0.068 * S,
        paw_radii=(0.080 * S, 0.095 * S, 0.056 * S),
        hoof_mode=True,
    )
    bl_objs, br_objs = make_quadruped_leg_pair(
        f"{prefix}_LegB",
        mats["Mat_Primary"],
        mats["Mat_Dark"],
        None,
        hip_pt=(+0.21 * S, +0.28 * S, 0.46 * S),
        knee_pt=(+0.22 * S, +0.34 * S, 0.25 * S),
        ankle_pt=(+0.21 * S, +0.30 * S, 0.12 * S),
        paw_center=(+0.21 * S, +0.29 * S, 0.06 * S),
        r_hip=0.112 * S,
        r_knee=0.080 * S,
        r_ankle=0.066 * S,
        paw_radii=(0.078 * S, 0.092 * S, 0.056 * S),
        hoof_mode=True,
    )

    # 5. Upturned tufted warthog tail!
    tail_stalk = make_tube(
        f"{prefix}_TailStalk",
        mats["Mat_Primary"],
        [(0.0, +0.46 * S, 0.56 * S), (0.0, +0.62 * S, 0.64 * S), (0.0, +0.67 * S, 0.82 * S)],
        [0.042 * S, 0.028 * S, 0.024 * S],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.46 * S, 0.56 * S), inner_r=0.02 * S, outer_r=0.06 * S),
    )
    tail_tuft = make_tube(
        f"{prefix}_TailTuft",
        mats["Mat_Dark"],
        [(0.0, +0.67 * S, 0.79 * S), (0.0, +0.68 * S, 0.90 * S), (0.0, +0.65 * S, 1.00 * S)],
        [0.048 * S, 0.068 * S, 0.012 * S],
        segs=9,
        smooth_subdivs=1,
    )

    # 6. Armature + skinning + charging tusk-gore animation clips
    arm_obj = build_enemy_armature(
        "quadruped",
        name=f"{prefix}_Armature",
        joints={
            "Pelvis": ((0.0, +0.26 * S, 0.52 * S), (0.0, +0.06 * S, 0.56 * S)),
            "Spine": ((0.0, +0.06 * S, 0.56 * S), (0.0, -0.14 * S, 0.58 * S)),
            "Chest": ((0.0, -0.14 * S, 0.58 * S), (0.0, -0.32 * S, 0.62 * S)),
            "Neck": ((0.0, -0.32 * S, 0.62 * S), (0.0, -0.42 * S, 0.75 * S)),
            "Head": ((0.0, -0.42 * S, 0.75 * S), (0.0, -0.80 * S, 0.72 * S)),
            "Jaw": ((0.0, -0.56 * S, 0.62 * S), (0.0, -0.76 * S, 0.58 * S)),
            "Ear_L": ((+0.215 * S, -0.43 * S, 0.92 * S), (+0.40 * S, -0.39 * S, 1.06 * S)),
            "Ear_R": ((-0.215 * S, -0.43 * S, 0.92 * S), (-0.40 * S, -0.39 * S, 1.06 * S)),
            "Leg_FL": ((+0.22 * S, -0.25 * S, 0.48 * S), (+0.22 * S, -0.27 * S, 0.02)),
            "Leg_FR": ((-0.22 * S, -0.25 * S, 0.48 * S), (-0.22 * S, -0.27 * S, 0.02)),
            "Leg_BL": ((+0.21 * S, +0.28 * S, 0.46 * S), (+0.21 * S, +0.29 * S, 0.02)),
            "Leg_BR": ((-0.21 * S, +0.28 * S, 0.46 * S), (-0.21 * S, +0.29 * S, 0.02)),
            "Tail_0": ((0.0, +0.46 * S, 0.56 * S), (0.0, +0.62 * S, 0.64 * S)),
            "Tail_1": ((0.0, +0.62 * S, 0.64 * S), (0.0, +0.67 * S, 0.82 * S)),
            "Tail_2": ((0.0, +0.67 * S, 0.82 * S), (0.0, +0.66 * S, 0.99 * S)),
        },
        hover=False,
    )

    for m in (torso, belly, *bristles):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22 * S)
    if armor_torso_objs:
        bind_rigid(armor_torso_objs, arm_obj, "Chest")
    bind_rigid(
        [head_obj, *head_props, snout_base, snout_disc, nostril_l, nostril_r, *eyes],
        arm_obj,
        "Head",
    )
    bind_rigid([lower_jaw, *tusk_parts_l, *tusk_parts_r], arm_obj, "Jaw")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    for t_obj in (tail_stalk, tail_tuft):
        bind_chain(t_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.16 * S)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 0.95},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-16.0,   # Fierce upward gore-hook!
            neck_pitch_attack=-6.0,
            chest_pitch_attack=10.0,
            swipe_fl=-38.0,
            swipe_fr=-18.0,
            jaw_attack=14.0,
            charge_mode=True,
        ),
    )
    return arm_obj


# ============================================================================
# 5. CHARGING BOAR (`charging-boar.glb` — shared by `Bully Boar`)
# ============================================================================

def build_charging_boar(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#853517",
        "Mat_PrimaryDark": "#5C210E",
        "Mat_Belly": "#A85532",
        "Mat_Dark": "#3B1306",
        "Mat_Accent": "#FCA5A5",      # Snout & inner ears (overrides to #F472B6 on Bully Boar!)
        "Mat_Bone": "#FEF3C7",        # Ivory tusks
        "Mat_EyeIris": "#F59E0B",     # Amber (overrides to #EF4444 on Bully Boar!)
    })
    arm_obj = _build_boar_core("ChargingBoar", mats, armored=False)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 6. ARMORED TUSKS (`armored-tusks.glb` — bespoke steel-plated war-boar)
# ============================================================================

def build_armored_tusks(out_path):
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#6C2A14",
        "Mat_PrimaryDark": "#3B1306",
        "Mat_Belly": "#A85532",
        "Mat_Armor": "#64748B",       # Riveted iron war-helm
        "Mat_Secondary": "#94A3B8",   # Shoulder pauldrons & tusk iron caps
        "Mat_Detail": "#CBD5E1",      # Tall steel crown spike & rivets
        "Mat_Bone": "#FEF3C7",        # Mega ivory tusks
        "Mat_Accent": "#FCA5A5",      # Pink snout & inner ears
        "Mat_Dark": "#3B1306",
        "Mat_EyeIris": "#EF4444",
    })
    arm_obj = _build_boar_core("ArmoredTusks", mats, armored=True)
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 7. RAGING BEAR (`raging-bear.glb` — shared by `Polar Guardian`)
# ============================================================================

def build_raging_bear(out_path):
    """
    Colossal broad-shouldered grizzly bear (`Raging Bear`) whose faceted jagged shoulder crests &
    radiating shards (`Mat_Armor`/`Mat_Accent`) seamlessly transform into Arctic ice-crystal armor
    & frost shards on `Polar Guardian`!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#5C3419",     # Grizzly brown -> snow-white #F8FAFC on Polar Guardian
        "Mat_PrimaryDark": "#3E210F", # -> #CBD5E1
        "Mat_Belly": "#B45309",       # Muzzle & chest -> icy #E0F2FE
        "Mat_Detail": "#B45309",      # Inner ear cups -> #BAE6FD
        "Mat_Armor": "#DC2626",       # Jagged shoulder crests -> glacier cyan #38BDF8!
        "Mat_Accent": "#EF4444",      # Back shards & chest crest -> frost #7DD3FC!
        "Mat_Bone": "#F8FAFC",        # Massive bear claws & fangs -> icy #BAE6FD!
        "Mat_Dark": "#0F172A",
        "Mat_Blush": "#7F1D1D",
        "Mat_EyeIris": "#EF4444",     # Scarlet -> sapphire #0284C7!
    })

    S = 1.04

    # 1. Colossal broad-shouldered grizzly torso with muscular shoulder hump!
    torso, belly = make_quadruped_torso(
        "Bear",
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        spine_pts=[
            (0.0, -0.28 * S, 0.72 * S),
            (0.0, -0.04 * S, 0.70 * S),
            (0.0, +0.20 * S, 0.64 * S),
            (0.0, +0.38 * S, 0.59 * S),
        ],
        radii_xy=[
            (0.365 * S, 0.355 * S),
            (0.340 * S, 0.325 * S),
            (0.305 * S, 0.295 * S),
            (0.290 * S, 0.280 * S),
        ],
        segs=14,
        belly_scale=0.86,
    )

    # Broad faceted shoulder crests (`Mat_Armor`) + radiating jagged back shards (`Mat_Accent`)!
    # Reads as crimson fury aura-armor on Raging Bear and glacier crystal pauldrons on Polar Guardian!
    crest_l = make_extruded_poly(
        "Bear_ShoulderCrest_L",
        mats["Mat_Armor"],
        [
            (0.00, -0.14 * S),
            (+0.22 * S, -0.06 * S),
            (+0.28 * S, +0.16 * S),
            (+0.11 * S, +0.24 * S),
            (-0.04 * S, +0.12 * S),
        ],
        depth=0.145 * S,
        plane="XZ",
        loc=(+0.27 * S, -0.24 * S, 0.80 * S),
        rot=(math.radians(-10.0), math.radians(-18.0), math.radians(-22.0)),
        bevel=0.012 * S,
        outline_weight=root_fade_weight((+0.27 * S, -0.24 * S, 0.80 * S), inner_r=0.04 * S, outer_r=0.11 * S),
    )
    shard_l1 = make_horn_or_fang(
        "Bear_ShardTop_L",
        mats["Mat_Accent"],
        (+0.26 * S, -0.16 * S, 0.96 * S),
        (+0.22 * S, +0.06 * S, +0.24 * S),
        base_r=0.068 * S,
        tip_r=0.008 * S,
        curve_mid=(0.02 * S, 0.0, 0.04 * S),
        segs=5,
        steps=4,
    )
    shard_l2 = make_horn_or_fang(
        "Bear_ShardSide_L",
        mats["Mat_Accent"],
        (+0.36 * S, -0.20 * S, 0.80 * S),
        (+0.24 * S, +0.08 * S, +0.10 * S),
        base_r=0.056 * S,
        tip_r=0.007 * S,
        curve_mid=(0.03 * S, 0.0, 0.02 * S),
        segs=5,
        steps=4,
    )
    crest_r = mirror_x(crest_l, "Bear_ShoulderCrest_R")
    shard_r1 = mirror_x(shard_l1, "Bear_ShardTop_R")
    shard_r2 = mirror_x(shard_l2, "Bear_ShardSide_R")

    # Central dorsal crest shard crowning the hump!
    shard_center = make_horn_or_fang(
        "Bear_ShardCenter",
        mats["Mat_Armor"],
        (0.0, -0.14 * S, 1.02 * S),
        (0.0, +0.12 * S, +0.26 * S),
        base_r=0.082 * S,
        tip_r=0.010 * S,
        curve_mid=(0.0, 0.04 * S, 0.06 * S),
        segs=5,
        steps=4,
    )
    # Chest slash / frost V-emblem (`Mat_Accent`, flush `outline_weight=0.0` tucked snugly on chest!)
    chest_marks = [
        make_box(
            "Bear_ChestSlash_1",
            mats["Mat_Accent"],
            loc=(-0.03 * S, -0.578 * S, 0.67 * S),
            size=(0.028 * S, 0.010 * S, 0.175 * S),
            rot=(0.18, 0.56, 0.0),
            bevel=0.0,
            outline_weight=0.0,
        ),
        make_box(
            "Bear_ChestSlash_2",
            mats["Mat_Accent"],
            loc=(+0.042 * S, -0.576 * S, 0.69 * S),
            size=(0.026 * S, 0.010 * S, 0.160 * S),
            rot=(0.18, 0.56, 0.0),
            bevel=0.0,
            outline_weight=0.0,
        ),
    ]

    # 2. Massive broad bear head + pale muzzle + big black nose + roaring fanged maw!
    head_c = (0.0, -0.45 * S, 0.99 * S)
    head_r = (0.315 * S, 0.285 * S, 0.275 * S)
    head_obj = make_ellipsoid("Bear_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    muzzle_top = make_ellipsoid(
        "Bear_MuzzleTop",
        mats["Mat_Belly"],
        loc=(0.0, -0.71 * S, 0.92 * S),
        radii=(0.175 * S, 0.148 * S, 0.108 * S),
        cuts=2,
        outline_weight=0.88,
    )
    nose = make_ellipsoid(
        "Bear_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.848 * S, 0.955 * S),
        radii=(0.072 * S, 0.052 * S, 0.048 * S),
        cuts=2,
        outline_weight=0.45,
    )
    lower_jaw = make_ellipsoid(
        "Bear_LowerJaw",
        mats["Mat_Belly"],
        loc=(0.0, -0.685 * S, 0.785 * S),
        radii=(0.138 * S, 0.135 * S, 0.056 * S),
        cuts=2,
    )
    upper_maw, lower_maw = make_fanged_snarl(
        "Bear",
        mats,
        mouth_loc=(0.0, -0.788 * S, 0.858 * S),
        width=0.132 * S,
        fang_len=0.068 * S,
        fang_r=0.019 * S,
        open_jaw=True,
        jaw_drop=0.068 * S,
    )

    eye_y = ellipsoid_front_y(head_c, head_r, 0.145 * S, 1.035 * S, 0.010 * S)
    eyes = make_beast_eyes(
        "Bear_Eye",
        mats,
        left_loc=(+0.145 * S, eye_y, 1.035 * S),
        radius=0.058 * S,
        style="standard",
        brow=True,
        brow_angle_deg=18.0,
        dark_mask=False,
        sclera_outline=0.42,
    )

    # 3. Iconic round bear ears (left slightly battle-notched!)
    ears_l, ears_r = make_round_ear_pair(
        "Bear_Ear",
        mats["Mat_Primary"],
        mats["Mat_Detail"],
        center_l=(+0.235 * S, -0.43 * S, 1.225 * S),
        rx=0.105 * S,
        ry=0.052 * S,
        rz=0.105 * S,
        yaw_deg=12.0,
        notched_left=True,
    )

    # 4. Massive heavy clawed bear legs & paws (`Mat_Bone` triple claws!)
    fl_objs, fr_objs = make_quadruped_leg_pair(
        "Bear_LegF",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.255 * S, -0.26 * S, 0.58 * S),
        knee_pt=(+0.270 * S, -0.25 * S, 0.31 * S),
        ankle_pt=(+0.260 * S, -0.29 * S, 0.12 * S),
        paw_center=(+0.260 * S, -0.31 * S, 0.06 * S),
        r_hip=0.145 * S,
        r_knee=0.112 * S,
        r_ankle=0.098 * S,
        paw_radii=(0.118 * S, 0.142 * S, 0.066 * S),
        claw_count=3,
        claw_len=0.078 * S,
        claw_r=0.022 * S,
    )
    bl_objs, br_objs = make_quadruped_leg_pair(
        "Bear_LegB",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.245 * S, +0.30 * S, 0.54 * S),
        knee_pt=(+0.255 * S, +0.38 * S, 0.29 * S),
        ankle_pt=(+0.245 * S, +0.33 * S, 0.12 * S),
        paw_center=(+0.245 * S, +0.31 * S, 0.06 * S),
        r_hip=0.145 * S,
        r_knee=0.108 * S,
        r_ankle=0.092 * S,
        paw_radii=(0.112 * S, 0.135 * S, 0.062 * S),
        claw_count=3,
        claw_len=0.065 * S,
        claw_r=0.020 * S,
    )

    # 5. Cute stubby round bear tail!
    tail_obj = make_ellipsoid(
        "Bear_Tail",
        mats["Mat_Primary"],
        loc=(0.0, +0.58 * S, 0.58 * S),
        radii=(0.092 * S, 0.095 * S, 0.088 * S),
        cuts=2,
        outline_weight=root_fade_weight((0.0, +0.49 * S, 0.58 * S), inner_r=0.02 * S, outer_r=0.07 * S),
    )

    # 6. Armature + skinning + powerful bear claw-swipe animation
    arm_obj = build_enemy_armature(
        "quadruped",
        name="RagingBear_Armature",
        joints={
            "Pelvis": ((0.0, +0.28 * S, 0.59 * S), (0.0, +0.06 * S, 0.65 * S)),
            "Spine": ((0.0, +0.06 * S, 0.65 * S), (0.0, -0.14 * S, 0.70 * S)),
            "Chest": ((0.0, -0.14 * S, 0.70 * S), (0.0, -0.34 * S, 0.76 * S)),
            "Neck": ((0.0, -0.34 * S, 0.76 * S), (0.0, -0.44 * S, 0.94 * S)),
            "Head": ((0.0, -0.44 * S, 0.94 * S), (0.0, -0.82 * S, 0.94 * S)),
            "Jaw": ((0.0, -0.58 * S, 0.84 * S), (0.0, -0.78 * S, 0.78 * S)),
            "Ear_L": ((+0.235 * S, -0.43 * S, 1.18 * S), (+0.29 * S, -0.43 * S, 1.32 * S)),
            "Ear_R": ((-0.235 * S, -0.43 * S, 1.18 * S), (-0.29 * S, -0.43 * S, 1.32 * S)),
            "Leg_FL": ((+0.255 * S, -0.26 * S, 0.58 * S), (+0.26 * S, -0.31 * S, 0.02)),
            "Leg_FR": ((-0.255 * S, -0.26 * S, 0.58 * S), (-0.26 * S, -0.31 * S, 0.02)),
            "Leg_BL": ((+0.245 * S, +0.30 * S, 0.54 * S), (+0.245 * S, +0.31 * S, 0.02)),
            "Leg_BR": ((-0.245 * S, +0.30 * S, 0.54 * S), (-0.245 * S, +0.31 * S, 0.02)),
            "Tail_0": ((0.0, +0.52 * S, 0.58 * S), (0.0, +0.65 * S, 0.59 * S)),
            "Tail_1": ((0.0, +0.65 * S, 0.59 * S), (0.0, +0.72 * S, 0.61 * S)),
            "Tail_2": ((0.0, +0.72 * S, 0.61 * S), (0.0, +0.76 * S, 0.62 * S)),
        },
        hover=False,
    )

    for m in (torso, belly):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.24 * S)
    bind_rigid([crest_l, crest_r, shard_l1, shard_l2, shard_r1, shard_r2, shard_center, *chest_marks], arm_obj, "Chest")
    bind_rigid([head_obj, muzzle_top, nose, *upper_maw, *eyes], arm_obj, "Head")
    bind_rigid([lower_jaw, *lower_maw], arm_obj, "Jaw")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    bind_rigid([tail_obj], arm_obj, "Tail_0")

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 0.96},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-12.0,
            neck_pitch_attack=-6.0,
            chest_pitch_attack=8.0,
            swipe_fl=-62.0,   # Massive bear paw swipe!
            swipe_fr=-22.0,
            jaw_attack=32.0,
        ),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 8. FIERCE WOLVERINE (`fierce-wolverine.glb` — low muscular + triple steel claws!)
# ============================================================================

def build_fierce_wolverine(out_path):
    """
    Stocky low-slung dark-umber wolverine (`WolverineRig`):
      - Low wide compact mustelid torso with sweeping golden-tan chest & flank racing stripes!
      - Signature golden-tan brow & cheek mask framing a dark central eye saddle!
      - Low-set rounded gold-lined ears & bushy dark tail!
      - GLEAMING OVERSIZED TRIPLE STEEL-BRIGHT SLASHING CLAWS extending from both forepaws!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#2E1E17",
        "Mat_PrimaryDark": "#1A100C",
        "Mat_Secondary": "#FBBF24",   # Golden-tan brow & cheek mask
        "Mat_Accent": "#F59E0B",      # Sweeping flank stripe & inner ears
        "Mat_Belly": "#F59E0B",       # Golden chest band
        "Mat_Armor": "#F8FAFC",       # Gleaming triple steel claws
        "Mat_Detail": "#E2E8F0",      # Center silver claw blade
        "Mat_Bone": "#FEF3C7",        # Fangs
        "Mat_Dark": "#0F172A",
        "Mat_Blush": "#7F1D1D",
        "Mat_EyeIris": "#F59E0B",
    })

    S = 1.14  # Bold chunky heroic scale so low muscular silhouette fills the frame cleanly!

    # 1. Low-slung wide muscular mustelid torso
    torso, belly = make_quadruped_torso(
        "Wolv",
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        spine_pts=[
            (0.0, -0.32 * S, 0.48 * S),
            (0.0, -0.05 * S, 0.50 * S),
            (0.0, +0.22 * S, 0.47 * S),
            (0.0, +0.42 * S, 0.43 * S),
        ],
        radii_xy=[
            (0.285 * S, 0.245 * S),
            (0.295 * S, 0.255 * S),
            (0.270 * S, 0.235 * S),
            (0.245 * S, 0.215 * S),
        ],
        segs=14,
        belly_scale=0.80,
    )

    # Signature bold golden-tan flank stripe wrapping seamlessly across front chest & down BOTH flanks to rump!
    stripe_l = make_tube(
        "Wolv_FlankStripe_L",
        mats["Mat_Accent"],
        [
            (0.0, -0.56 * S, 0.46 * S),
            (+0.18 * S, -0.49 * S, 0.48 * S),
            (+0.282 * S, -0.26 * S, 0.52 * S),
            (+0.296 * S, -0.02 * S, 0.55 * S),
            (+0.268 * S, +0.24 * S, 0.52 * S),
            (+0.185 * S, +0.44 * S, 0.48 * S),
            (0.0, +0.55 * S, 0.46 * S),
        ],
        [0.056 * S, 0.062 * S, 0.068 * S, 0.072 * S, 0.064 * S, 0.052 * S, 0.044 * S],
        segs=8,
        scale_xy=(0.45, 1.15),
        smooth_subdivs=1,
        outline_weight=0.0,
    )
    stripe_r = mirror_x(stripe_l, "Wolv_FlankStripe_R")

    # 2. Fierce broad mustelid head with golden-tan brow/cheek mask & dark central eye saddle!
    head_c = (0.0, -0.52 * S, 0.72 * S)
    head_r = (0.275 * S, 0.250 * S, 0.230 * S)
    head_obj = make_ellipsoid("Wolv_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Jagged cheek fur tufts
    cheek_l = make_extruded_poly(
        "Wolv_Cheek_L",
        mats["Mat_Primary"],
        [(0.0, 0.08 * S), (0.14 * S, 0.02 * S), (0.09 * S, -0.04 * S), (0.12 * S, -0.10 * S), (0.0, -0.09 * S)],
        depth=0.068 * S,
        plane="XZ",
        loc=(+0.23 * S, -0.50 * S, 0.68 * S),
        rot=(0.0, 0.0, math.radians(-12.0)),
        bevel=0.010 * S,
        outline_weight=root_fade_weight((+0.23 * S, -0.50 * S, 0.68 * S), inner_r=0.02 * S, outer_r=0.065 * S),
    )
    cheek_r = mirror_x(cheek_l, "Wolv_Cheek_R")

    # Signature golden-tan brow band curving across forehead & down both cheeks (`Mat_Secondary`, `outline_weight=0.0`)
    brow_mask = make_tube(
        "Wolv_GoldMask",
        mats["Mat_Secondary"],
        [
            (-0.245 * S, -0.58 * S, 0.66 * S),
            (-0.235 * S, -0.66 * S, 0.78 * S),
            (-0.145 * S, -0.71 * S, 0.855 * S),
            (0.0, -0.735 * S, 0.865 * S),
            (+0.145 * S, -0.71 * S, 0.855 * S),
            (+0.235 * S, -0.66 * S, 0.78 * S),
            (+0.245 * S, -0.58 * S, 0.66 * S),
        ],
        [0.056 * S, 0.062 * S, 0.056 * S, 0.048 * S, 0.056 * S, 0.062 * S, 0.056 * S],
        segs=7,
        scale_xy=(1.0, 0.58),
        smooth_subdivs=1,
        outline_weight=0.0,
    )

    # Stout wolverine muzzle + nose + fanged snarl
    snout = make_ellipsoid(
        "Wolv_Snout",
        mats["Mat_Primary"],
        loc=(0.0, -0.76 * S, 0.66 * S),
        radii=(0.135 * S, 0.128 * S, 0.088 * S),
        cuts=2,
        outline_weight=0.88,
    )
    nose = make_ellipsoid(
        "Wolv_Nose",
        mats["Mat_Dark"],
        loc=(0.0, -0.882 * S, 0.69 * S),
        radii=(0.052 * S, 0.038 * S, 0.036 * S),
        cuts=2,
        outline_weight=0.0,
    )
    lower_jaw = make_ellipsoid(
        "Wolv_LowerJaw",
        mats["Mat_Primary"],
        loc=(0.0, -0.74 * S, 0.562 * S),
        radii=(0.105 * S, 0.115 * S, 0.044 * S),
        cuts=2,
    )
    upper_maw, lower_maw = make_fanged_snarl(
        "Wolv",
        mats,
        mouth_loc=(0.0, -0.82 * S, 0.618 * S),
        width=0.105 * S,
        fang_len=0.055 * S,
        fang_r=0.015 * S,
        open_jaw=True,
        jaw_drop=0.044 * S,
    )

    # Bright amber eyes inside dark central saddle with crisp golden-tan brows!
    eye_y = ellipsoid_front_y(head_c, head_r, 0.128 * S, 0.745 * S, 0.008 * S)
    eyes = make_beast_eyes(
        "Wolv_Eye",
        mats,
        left_loc=(+0.128 * S, eye_y, 0.745 * S),
        radius=0.055 * S,
        style="standard",
        brow=True,
        brow_angle_deg=18.0,
        brow_mat=mats["Mat_Secondary"],
        dark_mask=True,
    )

    # 3. Low-set rounded gold-lined ears
    ears_l, ears_r = make_round_ear_pair(
        "Wolv_Ear",
        mats["Mat_Primary"],
        mats["Mat_Accent"],
        center_l=(+0.215 * S, -0.49 * S, 0.91 * S),
        rx=0.082 * S,
        ry=0.042 * S,
        rz=0.084 * S,
        yaw_deg=18.0,
    )

    # 4. Stocky low legs + MASSIVE gleaming triple steel-bright slashing claws on forepaws!
    fl_objs, fr_objs = make_quadruped_leg_pair(
        "Wolv_LegF",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        None,
        hip_pt=(+0.23 * S, -0.27 * S, 0.42 * S),
        knee_pt=(+0.25 * S, -0.28 * S, 0.22 * S),
        ankle_pt=(+0.24 * S, -0.34 * S, 0.10 * S),
        paw_center=(+0.24 * S, -0.36 * S, 0.05 * S),
        r_hip=0.112 * S,
        r_knee=0.084 * S,
        r_ankle=0.072 * S,
        paw_radii=(0.095 * S, 0.115 * S, 0.054 * S),
    )
    # Oversized gleaming triple steel slashing blades fanning forward & slightly outward!
    wolv_claws_l = []
    for idx, (dx, length, spread, cmat) in enumerate([
        (-0.056 * S, 0.220 * S, -0.025 * S, mats["Mat_Armor"]),
        (0.000,      0.255 * S, +0.020 * S, mats["Mat_Detail"]),
        (+0.056 * S, 0.215 * S, +0.068 * S, mats["Mat_Armor"]),
    ]):
        wolv_claws_l.append(
            make_horn_or_fang(
                f"Wolv_SteelClaw_{idx}_L",
                cmat,
                (+0.24 * S + dx, -0.44 * S, 0.070 * S),
                (spread, -length, -0.018 * S),
                base_r=0.024 * S,
                tip_r=0.003 * S,
                curve_mid=(spread * 0.4, -length * 0.45, +0.060 * S),
                segs=6,
                steps=5,
                outline_weight=0.92,
            )
        )
    wolv_claws_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in wolv_claws_l]
    fl_objs.extend(wolv_claws_l)
    fr_objs.extend(wolv_claws_r)

    bl_objs, br_objs = make_quadruped_leg_pair(
        "Wolv_LegB",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Armor"],
        hip_pt=(+0.22 * S, +0.34 * S, 0.40 * S),
        knee_pt=(+0.24 * S, +0.42 * S, 0.22 * S),
        ankle_pt=(+0.22 * S, +0.36 * S, 0.10 * S),
        paw_center=(+0.22 * S, +0.34 * S, 0.05 * S),
        r_hip=0.116 * S,
        r_knee=0.082 * S,
        r_ankle=0.068 * S,
        paw_radii=(0.090 * S, 0.110 * S, 0.052 * S),
        claw_count=3,
        claw_len=0.065 * S,
        claw_r=0.016 * S,
    )

    # 5. Bushy dark-umber arched tail
    tail_obj = make_tube(
        "Wolv_Tail",
        mats["Mat_Primary"],
        [(0.0, +0.52 * S, 0.46 * S), (0.0, +0.72 * S, 0.52 * S), (0.0, +0.86 * S, 0.68 * S), (0.0, +0.82 * S, 0.82 * S)],
        [0.082 * S, 0.128 * S, 0.118 * S, 0.032 * S],
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.52 * S, 0.46 * S), inner_r=0.03 * S, outer_r=0.10 * S),
    )

    # 6. Armature + skinning + vicious double-claw slash animation!
    arm_obj = build_enemy_armature(
        "quadruped",
        name="FierceWolverine_Armature",
        joints={
            "Pelvis": ((0.0, +0.30 * S, 0.45 * S), (0.0, +0.08 * S, 0.48 * S)),
            "Spine": ((0.0, +0.08 * S, 0.48 * S), (0.0, -0.14 * S, 0.49 * S)),
            "Chest": ((0.0, -0.14 * S, 0.49 * S), (0.0, -0.36 * S, 0.54 * S)),
            "Neck": ((0.0, -0.36 * S, 0.54 * S), (0.0, -0.50 * S, 0.68 * S)),
            "Head": ((0.0, -0.50 * S, 0.68 * S), (0.0, -0.84 * S, 0.68 * S)),
            "Jaw": ((0.0, -0.62 * S, 0.60 * S), (0.0, -0.82 * S, 0.56 * S)),
            "Ear_L": ((+0.215 * S, -0.49 * S, 0.87 * S), (+0.27 * S, -0.49 * S, 0.99 * S)),
            "Ear_R": ((-0.215 * S, -0.49 * S, 0.87 * S), (-0.27 * S, -0.49 * S, 0.99 * S)),
            "Leg_FL": ((+0.23 * S, -0.27 * S, 0.42 * S), (+0.24 * S, -0.36 * S, 0.02)),
            "Leg_FR": ((-0.23 * S, -0.27 * S, 0.42 * S), (-0.24 * S, -0.36 * S, 0.02)),
            "Leg_BL": ((+0.22 * S, +0.34 * S, 0.40 * S), (+0.22 * S, +0.34 * S, 0.02)),
            "Leg_BR": ((-0.22 * S, +0.34 * S, 0.40 * S), (-0.22 * S, +0.34 * S, 0.02)),
            "Tail_0": ((0.0, +0.52 * S, 0.46 * S), (0.0, +0.70 * S, 0.52 * S)),
            "Tail_1": ((0.0, +0.70 * S, 0.52 * S), (0.0, +0.84 * S, 0.66 * S)),
            "Tail_2": ((0.0, +0.84 * S, 0.66 * S), (0.0, +0.83 * S, 0.82 * S)),
        },
        hover=False,
    )

    for m in (torso, belly, stripe_l, stripe_r):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22 * S)
    bind_rigid([head_obj, cheek_l, cheek_r, brow_mask, snout, nose, *upper_maw, *eyes], arm_obj, "Head")
    bind_rigid([lower_jaw, *lower_maw], arm_obj, "Jaw")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    bind_chain(tail_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 1.05},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-10.0,
            neck_pitch_attack=-4.0,
            chest_pitch_attack=12.0,
            swipe_fl=-62.0,
            swipe_fr=-38.0,
            jaw_attack=26.0,
        ),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 9. RAVENOUS TAPIR (`ravenous-tapir.glb` — shared by `Lazy Tapir`, naturally_sleepy=True!)
# ============================================================================

def build_ravenous_tapir(out_path):
    """
    Iconic two-tone Malayan tapir (`TapirRig`) with `naturally_sleepy=True` for `Lazy Tapir`:
      - Charcoal-slate head, shoulders, forelegs & rear haunches (`Mat_Primary`)
      - Crisp snow-white mid-body saddle blanket wrapping 360° over back & belly (`Mat_Belly` -> warm cream on Lazy Tapir!)
      - White-rimmed oval tapir ears (`Mat_Secondary` rim + `Mat_Primary` center!)
      - Articulated flexible overhanging prehensile trunk snout (`Trunk_0` / `Trunk_1`) with rosy pink nostril tip (`Mat_Accent`)!
      - Three-toed white-nailed hooves (`Mat_Bone`) & stubby cute tail!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#1E293B",     # Deep charcoal-slate -> #334155 on Lazy Tapir
        "Mat_PrimaryDark": "#0F172A", # -> #1E293B
        "Mat_Belly": "#F8FAFC",       # Iconic crisp snow-white saddle blanket -> #FEF3C7 cream on Lazy Tapir!
        "Mat_Secondary": "#FFFFFF",   # Crisp white ear rims -> #FEF3C7 on Lazy Tapir!
        "Mat_Accent": "#FDA4AF",      # Rosy pink prehensile trunk tip
        "Mat_Bone": "#FFFFFF",        # 3 white toenails per hoof & fangs
        "Mat_Dark": "#0F172A",
        "Mat_EyeIris": "#F59E0B",     # Amber -> calm slate #94A3B8 on Lazy Tapir!
    })

    # 1. Iconic TWO-TONE Malayan tapir body: dark forequarters + crisp white mid-saddle + dark haunches!
    # Build 3 cleanly overlapping continuous ellipsoidal/tubular body sections skinned along the same spine!
    torso_front = make_ellipsoid(
        "Tapir_Forequarter",
        mats["Mat_Primary"],
        loc=(0.0, -0.25, 0.59),
        radii=(0.285, 0.255, 0.268),
        cuts=3,
    )
    # Crisp 360° snow-white Malayan saddle blanket wrapping smoothly around mid-body & belly!
    torso_saddle, _ = make_quadruped_torso(
        "Tapir_Saddle",
        mats["Mat_Belly"],
        None,
        spine_pts=[
            (0.0, -0.10, 0.61),
            (0.0, +0.08, 0.62),
            (0.0, +0.26, 0.59),
        ],
        radii_xy=[
            (0.312, 0.295),
            (0.322, 0.302),
            (0.296, 0.278),
        ],
        segs=12,
        smooth_subdivs=1,
    )
    torso_rump = make_ellipsoid(
        "Tapir_Rump",
        mats["Mat_Primary"],
        loc=(0.0, +0.36, 0.55),
        radii=(0.272, 0.238, 0.252),
        cuts=3,
    )

    # 2. Tapir neck + rounded charcoal head + articulated overhanging prehensile trunk snout!
    neck = make_tube(
        "Tapir_Neck",
        mats["Mat_Primary"],
        [(0.0, -0.28, 0.66), (0.0, -0.41, 0.77)],
        [0.215, 0.195],
        segs=12,
        outline_weight=root_fade_weight((0.0, -0.28, 0.66), inner_r=0.05, outer_r=0.14),
    )
    head_c = (0.0, -0.49, 0.85)
    head_r = (0.248, 0.255, 0.232)
    head_obj = make_ellipsoid("Tapir_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Articulated flexible overhanging prehensile trunk snout (`Trunk_0`, `Trunk_1`) with cute rosy nose tip!
    trunk_pts = [
        (0.0, -0.66, 0.85),
        (0.0, -0.84, 0.82),
        (0.0, -0.96, 0.72),
        (0.0, -0.95, 0.60),
    ]
    trunk_mesh = make_tube(
        "Tapir_Trunk",
        mats["Mat_Primary"],
        trunk_pts,
        [0.125, 0.095, 0.078, 0.070],
        segs=11,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, -0.66, 0.85), inner_r=0.04, outer_r=0.11),
    )
    # Rosy pink trunk tip pad angled forward so it shines cutely in FRONT 0° as well as 3/4 & Profile!
    trunk_tip = make_ellipsoid(
        "Tapir_TrunkTip",
        mats["Mat_Accent"],
        loc=(0.0, -0.968, 0.592),
        radii=(0.078, 0.056, 0.056),
        rot=(math.radians(18.0), 0.0, 0.0),
        cuts=2,
        outline_weight=0.72,
    )
    nostril_l = make_uv_sphere(
        "Tapir_Nostril_L",
        mats["Mat_PrimaryDark"],
        loc=(+0.030, -1.018, 0.588),
        r=0.017,
        segs=8,
        rings=6,
        outline_weight=0.0,
    )
    nostril_r = mirror_x(nostril_l, "Tapir_Nostril_R")

    # Small chin/jaw underneath overhanging trunk
    lower_jaw = make_ellipsoid(
        "Tapir_LowerJaw",
        mats["Mat_Primary"],
        loc=(0.0, -0.67, 0.695),
        radii=(0.115, 0.120, 0.055),
        cuts=2,
    )
    fang_l = make_horn_or_fang(
        "Tapir_Fang_L",
        mats["Mat_Bone"],
        (+0.078, -0.735, 0.725),
        (0.0, -0.012, -0.044),
        base_r=0.014,
        tip_r=0.003,
        curve_mid=(0.0, -0.008, -0.015),
        segs=7,
        steps=4,
        outline_weight=0.45,
    )
    fang_r = mirror_x(fang_l, "Tapir_Fang_R")

    # Bright amber eyes on dark charcoal head (crisp pale brows for darkMask readability!)
    eye_y = ellipsoid_front_y(head_c, head_r, 0.145, 0.895, 0.008)
    eyes = make_beast_eyes(
        "Tapir_Eye",
        mats,
        left_loc=(+0.145, eye_y, 0.895),
        radius=0.055,
        style="standard",
        brow=True,
        brow_angle_deg=10.0,
        brow_mat=mats["Mat_Secondary"],
        dark_mask=True,
    )

    # 3. Iconic WHITE-RIMMED oval tapir ears (`Mat_Secondary` rim + `Mat_Primary` center!)
    ears_l, ears_r = make_round_ear_pair(
        "Tapir_Ear",
        mats["Mat_Secondary"],
        mats["Mat_Primary"],
        center_l=(+0.185, -0.45, 1.08),
        rx=0.088,
        ry=0.042,
        rz=0.112,
        yaw_deg=18.0,
    )

    # 4. Chunky dark tapir legs with 3 cute white-nailed toes (`hoof_mode=True`)!
    fl_objs, fr_objs = make_quadruped_leg_pair(
        "Tapir_LegF",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.20, -0.25, 0.48),
        knee_pt=(+0.21, -0.25, 0.25),
        ankle_pt=(+0.20, -0.27, 0.12),
        paw_center=(+0.20, -0.27, 0.06),
        r_hip=0.105,
        r_knee=0.078,
        r_ankle=0.070,
        paw_radii=(0.086, 0.098, 0.056),
        claw_count=3,
        claw_r=0.022,
        hoof_mode=True,
    )
    bl_objs, br_objs = make_quadruped_leg_pair(
        "Tapir_LegB",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.20, +0.34, 0.46),
        knee_pt=(+0.21, +0.40, 0.24),
        ankle_pt=(+0.20, +0.36, 0.12),
        paw_center=(+0.20, +0.34, 0.06),
        r_hip=0.108,
        r_knee=0.078,
        r_ankle=0.068,
        paw_radii=(0.084, 0.095, 0.056),
        claw_count=3,
        claw_r=0.022,
        hoof_mode=True,
    )

    # 5. Cute stubby tapir rump tail!
    tail_obj = make_tube(
        "Tapir_Tail",
        mats["Mat_Primary"],
        [(0.0, +0.55, 0.54), (0.0, +0.66, 0.50), (0.0, +0.68, 0.42)],
        [0.052, 0.044, 0.024],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.55, 0.54), inner_r=0.02, outer_r=0.06),
    )

    # 6. Armature + skinning + 7 clips INCLUDING `sleepy` for Lazy Tapir!
    arm_obj = build_enemy_armature(
        "quadruped",
        name="RavenousTapir_Armature",
        joints={
            "Pelvis": ((0.0, +0.30, 0.55), (0.0, +0.08, 0.59)),
            "Spine": ((0.0, +0.08, 0.59), (0.0, -0.14, 0.60)),
            "Chest": ((0.0, -0.14, 0.60), (0.0, -0.34, 0.64)),
            "Neck": ((0.0, -0.34, 0.64), (0.0, -0.47, 0.82)),
            "Head": ((0.0, -0.47, 0.82), (0.0, -0.74, 0.82)),
            "Jaw": ((0.0, -0.58, 0.72), (0.0, -0.76, 0.69)),
            "Trunk_0": ((0.0, -0.68, 0.83), (0.0, -0.88, 0.74)),
            "Trunk_1": ((0.0, -0.88, 0.74), (0.0, -0.90, 0.58)),
            "Ear_L": ((+0.185, -0.45, 1.03), (+0.23, -0.45, 1.19)),
            "Ear_R": ((-0.185, -0.45, 1.03), (-0.23, -0.45, 1.19)),
            "Leg_FL": ((+0.20, -0.25, 0.48), (+0.20, -0.27, 0.02)),
            "Leg_FR": ((-0.20, -0.25, 0.48), (-0.20, -0.27, 0.02)),
            "Leg_BL": ((+0.20, +0.34, 0.46), (+0.20, +0.34, 0.02)),
            "Leg_BR": ((-0.20, +0.34, 0.46), (-0.20, +0.34, 0.02)),
            "Tail_0": ((0.0, +0.55, 0.54), (0.0, +0.67, 0.48)),
            "Tail_1": ((0.0, +0.67, 0.48), (0.0, +0.69, 0.41)),
            "Tail_2": ((0.0, +0.69, 0.41), (0.0, +0.70, 0.37)),
        },
        hover=False,
    )

    for m in (torso_front, torso_saddle, torso_rump):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22)
    bind_chain(neck, arm_obj, ["Chest", "Neck", "Head"], softness=0.16)
    bind_rigid([head_obj, fang_l, fang_r, *eyes], arm_obj, "Head")
    bind_rigid([lower_jaw], arm_obj, "Jaw")
    bind_chain(trunk_mesh, arm_obj, ["Head", "Trunk_0", "Trunk_1"], softness=0.14)
    bind_rigid([trunk_tip, nostril_l, nostril_r], arm_obj, "Trunk_1")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    bind_chain(tail_obj, arm_obj, ["Tail_0", "Tail_1"], softness=0.14)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=True,  # MANDATORY: exports `sleepy` clip for Lazy Tapir!
        anim_cfg={"amp": 0.95},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-10.0,
            neck_pitch_attack=-4.0,
            chest_pitch_attack=10.0,
            swipe_fl=-38.0,
            swipe_fr=-16.0,
            trunk_windup=(-22.0, -18.0),
            trunk_attack=(-28.0, -24.0),  # Flings trunk forward-up during chomp!
            jaw_attack=22.0,
            sleepy_trunk=True,
        ),
    )
    return export_enemy_glb(out_path, arm_obj, expected_clips=("neutral", "idle", "windup", "attack", "hurt", "defeat", "sleepy"))


# ============================================================================
# 10. DUSTY MAMMOTH (`dusty-mammoth.glb` — CHAPTER BOSS! Shared by `Mammoth`)
# ============================================================================

def build_dusty_mammoth(out_path):
    """
    CENTERPIECE CHAPTER BOSS matching `dusty-mammoth.webp` & `MammothRig` (shared by `Mammoth`):
      - Towering shaggy woolly mahogany body with high sloped shoulders & scalloped woolly skirt!
      - Iconic high domed tufted woolly crown (`Mat_Secondary` warm sunlit wool crest)!
      - COLOSSAL twin curved ivory tusks sweeping down, wide, then soaring boldly forward & upward!
      - Articulated raised muscular S-curled woolly trunk (`Trunk_0` / `Trunk_1`) trumpeting between tusks!
      - Small shaggy side ears, 4 colossal columnar stomping pillar legs with pale ivory toenails!
      - Warm canyon-dust gold shoulder streaks (`Mat_Accent` -> pale frost snow dusting on `Mammoth`!)
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#7C2D12",     # Shaggy canyon mahogany -> #6C280E on Mammoth
        "Mat_PrimaryDark": "#3B1306",
        "Mat_Secondary": "#B45309",   # Warm sunlit woolly dome & shoulder fluff -> #9A441A
        "Mat_Accent": "#FDE68A",      # Canyon dust gold streaks -> #CBD5E1 tundra snow on Mammoth!
        "Mat_Bone": "#FEF3C7",        # Colossal sweeping ivory tusks & toenails
        "Mat_Detail": "#FFFDF5",      # Bright ivory highlight tips
        "Mat_Dark": "#29120A",
        "Mat_EyeIris": "#F59E0B",     # Amber -> burnt-orange #EA580C on Mammoth!
    })

    S = 1.05

    # 1. Towering high-shouldered woolly mammoth torso sloping steeply down to compact rump!
    torso, _ = make_quadruped_torso(
        "Mammoth",
        mats["Mat_Primary"],
        None,
        spine_pts=[
            (0.0, -0.26 * S, 0.86 * S),
            (0.0, -0.02 * S, 0.82 * S),
            (0.0, +0.22 * S, 0.72 * S),
            (0.0, +0.42 * S, 0.62 * S),
        ],
        radii_xy=[
            (0.415 * S, 0.425 * S),
            (0.405 * S, 0.405 * S),
            (0.365 * S, 0.355 * S),
            (0.315 * S, 0.305 * S),
        ],
        segs=16,
    )

    # Shaggy shoulder wool cape (`Mat_Secondary`) crowning the massive sloping mammoth hump!
    shoulder_cape = make_ellipsoid(
        "Mammoth_ShoulderWool",
        mats["Mat_Secondary"],
        loc=(0.0, -0.18 * S, 1.12 * S),
        radii=(0.355 * S, 0.345 * S, 0.215 * S),
        rot=(math.radians(-16.0), 0.0, 0.0),
        cuts=3,
        outline_weight=0.90,
    )

    # Shaggy scalloped woolly fur skirt tufts hanging cleanly around flanks & belly!
    skirt_objs = []
    skirt_specs = [
        (+0.37, -0.14, 0.48), (+0.38, +0.04, 0.46), (+0.34, +0.20, 0.44),
        (0.00, -0.48, 0.49), (0.00, +0.52, 0.44),
    ]
    for i, (kx, ky, kz) in enumerate(skirt_specs):
        tuft_l = make_horn_or_fang(
            f"Mammoth_SkirtTuft_{i}_L",
            mats["Mat_Primary"],
            (kx * S, ky * S, (kz + 0.14) * S),
            (0.03 * S * (1 if kx > 0 else 0), 0.0, -0.24 * S),
            base_r=0.115 * S,
            tip_r=0.028 * S,
            curve_mid=(0.03 * S if kx > 0 else 0.0, 0.0, -0.06 * S),
            segs=8,
            steps=4,
            outline_weight=root_fade_weight((kx * S, ky * S, (kz + 0.14) * S), inner_r=0.03 * S, outer_r=0.11 * S),
        )
        skirt_objs.append(tuft_l)
        if kx > 0.01:
            skirt_objs.append(mirror_x(tuft_l, f"Mammoth_SkirtTuft_{i}_R"))

    # Windswept canyon-dust gold (or frost-tundra snow on `Mammoth`!) tapered flank wisps (`Mat_Accent`)
    dust_objs = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        dust_objs.append(
            make_tube(
                f"Mammoth_DustStreakA_{tag}",
                mats["Mat_Accent"],
                [
                    (side * 0.355 * S, -0.26 * S, 0.94 * S),
                    (side * 0.398 * S, -0.02 * S, 0.87 * S),
                    (side * 0.365 * S, +0.20 * S, 0.78 * S),
                    (side * 0.290 * S, +0.38 * S, 0.69 * S),
                ],
                [0.014 * S, 0.036 * S, 0.028 * S, 0.008 * S],
                segs=7,
                scale_xy=(0.45, 1.0),
                smooth_subdivs=1,
                outline_weight=0.0,
            )
        )
        dust_objs.append(
            make_tube(
                f"Mammoth_DustStreakB_{tag}",
                mats["Mat_Accent"],
                [
                    (side * 0.375 * S, -0.14 * S, 0.76 * S),
                    (side * 0.385 * S, +0.08 * S, 0.71 * S),
                    (side * 0.335 * S, +0.28 * S, 0.64 * S),
                ],
                [0.010 * S, 0.026 * S, 0.008 * S],
                segs=6,
                scale_xy=(0.45, 1.0),
                smooth_subdivs=1,
                outline_weight=0.0,
            )
        )
    # Dust/snow dusting on crown brow (`outline_weight=0.0`)
    crown_dust = make_tube(
        "Mammoth_CrownDust",
        mats["Mat_Accent"],
        [
            (-0.18 * S, -0.44 * S, 1.33 * S),
            (0.0, -0.48 * S, 1.38 * S),
            (+0.18 * S, -0.44 * S, 1.33 * S),
        ],
        [0.028 * S, 0.038 * S, 0.028 * S],
        segs=7,
        scale_xy=(1.0, 0.50),
        smooth_subdivs=1,
        outline_weight=0.0,
    )

    # 2. Iconic HIGH DOMED shaggy woolly mammoth cranium + spiky wool crown tuft!
    head_c = (0.0, -0.46 * S, 1.04 * S)
    head_r = (0.315 * S, 0.295 * S, 0.345 * S)
    head_obj = make_ellipsoid("Mammoth_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # High domed shaggy wool crown & jagged top-knot tufts (`Mat_Secondary`)!
    dome_cap = make_ellipsoid(
        "Mammoth_WoolDome",
        mats["Mat_Secondary"],
        loc=(0.0, -0.44 * S, 1.29 * S),
        radii=(0.255 * S, 0.240 * S, 0.195 * S),
        cuts=2,
        outline_weight=0.95,
    )
    crown_tufts = make_dorsal_spikes(
        "Mammoth_CrownTufts",
        mats["Mat_Secondary"],
        [
            (-0.54 * S, 1.36 * S, -0.58 * S, 1.54 * S, 0.08 * S),
            (-0.44 * S, 1.39 * S, -0.45 * S, 1.58 * S, 0.09 * S),
            (-0.34 * S, 1.35 * S, -0.32 * S, 1.51 * S, 0.08 * S),
        ],
        width=0.140 * S,
    )
    # Heavy overhanging shaggy brow ridge!
    brow_ridge = make_ellipsoid(
        "Mammoth_BrowRidge",
        mats["Mat_Secondary"],
        loc=(0.0, -0.66 * S, 1.155 * S),
        radii=(0.255 * S, 0.132 * S, 0.086 * S),
        cuts=2,
        outline_weight=0.88,
    )

    # Fierce amber eyes cleanly framed INSIDE the wide tusk sweep & right under the woolly brow!
    eye_z = 1.065 * S
    eye_x = 0.155 * S
    eye_y = ellipsoid_front_y(head_c, head_r, eye_x, eye_z, 0.014 * S)
    eyes = make_beast_eyes(
        "Mammoth_Eye",
        mats,
        left_loc=(+eye_x, eye_y, eye_z),
        radius=0.058 * S,
        style="standard",
        brow=True,
        brow_angle_deg=17.0,
        brow_mat=mats["Mat_PrimaryDark"],
        dark_mask=True,
    )

    # 3. COLOSSAL SWEEPING CURVED IVORY TUSKS!
    # Flared boldly wide so BOTH fierce amber eyes remain 100% unobstructed from FRONT 0° & 3/4!
    tusk_pts_l = [
        (+0.165 * S, -0.66 * S, 0.85 * S),
        (+0.315 * S, -0.84 * S, 0.67 * S),
        (+0.455 * S, -1.04 * S, 0.66 * S),
        (+0.495 * S, -1.16 * S, 0.88 * S),
        (+0.440 * S, -1.14 * S, 1.14 * S),
        (+0.355 * S, -1.06 * S, 1.32 * S),
    ]
    tusk_rads = [0.084 * S, 0.076 * S, 0.068 * S, 0.056 * S, 0.036 * S, 0.010 * S]
    tusk_l = make_tube(
        "Mammoth_Tusk_L",
        mats["Mat_Bone"],
        tusk_pts_l,
        tusk_rads,
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((+0.165 * S, -0.66 * S, 0.85 * S), inner_r=0.03 * S, outer_r=0.10 * S),
    )
    # Tusk root wool cuffs so tusks emerge organically from the cheeks!
    tusk_cuff_l = make_ellipsoid(
        "Mammoth_TuskCuff_L",
        mats["Mat_Primary"],
        loc=(+0.185 * S, -0.69 * S, 0.84 * S),
        radii=(0.112 * S, 0.105 * S, 0.115 * S),
        cuts=2,
        outline_weight=0.82,
    )
    tusk_r = mirror_x(tusk_l, "Mammoth_Tusk_R")
    tusk_cuff_r = mirror_x(tusk_cuff_l, "Mammoth_TuskCuff_R")

    # 4. ARTICULATED RAISED MUSCULAR S-CURLED WOOLLY TRUNK (`Trunk_0` & `Trunk_1`)!
    # Sweeps gracefully forward-down between the tusks, then curls proudly UP in a trumpeting S-curve!
    trunk_pts = [
        (0.0, -0.66 * S, 0.96 * S),
        (0.0, -0.84 * S, 0.82 * S),
        (0.0, -0.96 * S, 0.72 * S),
        (0.0, -1.08 * S, 0.78 * S),
        (0.0, -1.14 * S, 0.96 * S),
        (0.0, -1.07 * S, 1.12 * S),
        (0.0, -0.98 * S, 1.14 * S),
    ]
    trunk_rads = [0.142 * S, 0.112 * S, 0.092 * S, 0.082 * S, 0.072 * S, 0.062 * S, 0.048 * S]
    trunk_mesh = make_tube(
        "Mammoth_Trunk",
        mats["Mat_Primary"],
        trunk_pts,
        trunk_rads,
        segs=10,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, -0.66 * S, 0.96 * S), inner_r=0.05 * S, outer_r=0.14 * S),
    )
    # Subtle dark trunk wrinkle crease rings (`outline_weight=0.0`) for storybook woolly texture!
    trunk_wrinkles = []
    for wi, (wy, wz, wr) in enumerate([(-0.84, 0.82, 0.115), (-0.96, 0.72, 0.095), (-1.11, 0.87, 0.079)]):
        trunk_wrinkles.append(
            make_ellipsoid(
                f"Mammoth_TrunkRing_{wi}",
                mats["Mat_PrimaryDark"],
                loc=(0.0, wy * S, wz * S),
                radii=(wr * S, 0.018 * S, wr * 0.75 * S),
                cuts=2,
                outline_weight=0.0,
            )
        )
    # Flared dark nostril tip at the curled trunk apex!
    trunk_tip = make_ellipsoid(
        "Mammoth_TrunkTip",
        mats["Mat_PrimaryDark"],
        loc=(0.0, -0.965 * S, 1.14 * S),
        radii=(0.052 * S, 0.036 * S, 0.048 * S),
        cuts=2,
        outline_weight=0.55,
    )

    # 5. Small shaggy flapping mammoth side ears tucked behind brow!
    ear_pts = [
        (0.00, +0.10 * S),
        (+0.18 * S, +0.14 * S),
        (+0.22 * S, -0.04 * S),
        (+0.14 * S, -0.18 * S),
        (0.00, -0.14 * S),
    ]
    ear_l = make_extruded_poly(
        "Mammoth_Ear_L",
        mats["Mat_Primary"],
        ear_pts,
        depth=0.058 * S,
        plane="XZ",
        loc=(+0.275 * S, -0.34 * S, 1.02 * S),
        rot=(0.0, 0.0, math.radians(-32.0)),
        bevel=0.014 * S,
        outline_weight=root_fade_weight((+0.275 * S, -0.34 * S, 1.02 * S), inner_r=0.025 * S, outer_r=0.08 * S),
    )
    ear_r = mirror_x(ear_l, "Mammoth_Ear_R")

    # 6. FOUR COLOSSAL COLUMNAR STOMPING PILLAR LEGS with 3 pale ivory toenails each!
    fl_objs, fr_objs = make_quadruped_leg_pair(
        "Mammoth_LegF",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.255 * S, -0.24 * S, 0.62 * S),
        knee_pt=(+0.265 * S, -0.25 * S, 0.34 * S),
        ankle_pt=(+0.260 * S, -0.26 * S, 0.15 * S),
        paw_center=(+0.260 * S, -0.26 * S, 0.08 * S),
        r_hip=0.168 * S,
        r_knee=0.148 * S,
        r_ankle=0.142 * S,
        paw_radii=(0.148 * S, 0.155 * S, 0.072 * S),
        claw_count=3,
        claw_r=0.036 * S,
        hoof_mode=True,
    )
    bl_objs, br_objs = make_quadruped_leg_pair(
        "Mammoth_LegB",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.245 * S, +0.34 * S, 0.56 * S),
        knee_pt=(+0.250 * S, +0.36 * S, 0.31 * S),
        ankle_pt=(+0.245 * S, +0.35 * S, 0.14 * S),
        paw_center=(+0.245 * S, +0.35 * S, 0.08 * S),
        r_hip=0.160 * S,
        r_knee=0.140 * S,
        r_ankle=0.135 * S,
        paw_radii=(0.142 * S, 0.148 * S, 0.070 * S),
        claw_count=3,
        claw_r=0.034 * S,
        hoof_mode=True,
    )

    # 7. Short tufted woolly mammoth tail!
    tail_stalk = make_tube(
        "Mammoth_TailStalk",
        mats["Mat_Primary"],
        [(0.0, +0.62 * S, 0.64 * S), (0.0, +0.76 * S, 0.54 * S), (0.0, +0.80 * S, 0.38 * S)],
        [0.054 * S, 0.038 * S, 0.032 * S],
        segs=8,
        smooth_subdivs=1,
        outline_weight=root_fade_weight((0.0, +0.62 * S, 0.64 * S), inner_r=0.02 * S, outer_r=0.07 * S),
    )
    tail_tuft = make_tube(
        "Mammoth_TailTuft",
        mats["Mat_Secondary"],
        [(0.0, +0.79 * S, 0.42 * S), (0.0, +0.83 * S, 0.32 * S), (0.0, +0.86 * S, 0.22 * S)],
        [0.056 * S, 0.072 * S, 0.015 * S],
        segs=9,
        smooth_subdivs=1,
    )

    # 8. Armature + skinning + heroic trumpeting stomp-charge boss animation!
    arm_obj = build_enemy_armature(
        "quadruped",
        name="DustyMammoth_Armature",
        joints={
            "Pelvis": ((0.0, +0.32 * S, 0.64 * S), (0.0, +0.08 * S, 0.74 * S)),
            "Spine": ((0.0, +0.08 * S, 0.74 * S), (0.0, -0.14 * S, 0.82 * S)),
            "Chest": ((0.0, -0.14 * S, 0.82 * S), (0.0, -0.34 * S, 0.90 * S)),
            "Neck": ((0.0, -0.34 * S, 0.90 * S), (0.0, -0.44 * S, 1.02 * S)),
            "Head": ((0.0, -0.44 * S, 1.02 * S), (0.0, -0.78 * S, 1.02 * S)),
            "Jaw": ((0.0, -0.58 * S, 0.80 * S), (0.0, -0.74 * S, 0.76 * S)),
            "Trunk_0": ((0.0, -0.68 * S, 0.94 * S), (0.0, -0.98 * S, 0.74 * S)),
            "Trunk_1": ((0.0, -0.98 * S, 0.74 * S), (0.0, -1.06 * S, 1.12 * S)),
            "Ear_L": ((+0.275 * S, -0.34 * S, 1.02 * S), (+0.48 * S, -0.26 * S, 0.96 * S)),
            "Ear_R": ((-0.275 * S, -0.34 * S, 1.02 * S), (-0.48 * S, -0.26 * S, 0.96 * S)),
            "Leg_FL": ((+0.255 * S, -0.24 * S, 0.62 * S), (+0.26 * S, -0.26 * S, 0.02)),
            "Leg_FR": ((-0.255 * S, -0.24 * S, 0.62 * S), (-0.26 * S, -0.26 * S, 0.02)),
            "Leg_BL": ((+0.245 * S, +0.34 * S, 0.56 * S), (+0.245 * S, +0.35 * S, 0.02)),
            "Leg_BR": ((-0.245 * S, +0.34 * S, 0.56 * S), (-0.245 * S, +0.35 * S, 0.02)),
            "Tail_0": ((0.0, +0.62 * S, 0.64 * S), (0.0, +0.76 * S, 0.52 * S)),
            "Tail_1": ((0.0, +0.76 * S, 0.52 * S), (0.0, +0.82 * S, 0.34 * S)),
            "Tail_2": ((0.0, +0.82 * S, 0.34 * S), (0.0, +0.86 * S, 0.22 * S)),
        },
        hover=False,
    )

    for m in (torso, *skirt_objs, *dust_objs):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.26 * S)
    bind_rigid([shoulder_cape], arm_obj, "Chest")
    bind_rigid(
        [head_obj, dome_cap, *crown_tufts, crown_dust, brow_ridge, tusk_l, tusk_r, tusk_cuff_l, tusk_cuff_r, *eyes],
        arm_obj,
        "Head",
    )
    for m in (trunk_mesh, *trunk_wrinkles):
        bind_chain(m, arm_obj, ["Head", "Trunk_0", "Trunk_1"], softness=0.18 * S)
    bind_rigid([trunk_tip], arm_obj, "Trunk_1")
    bind_rigid([ear_l], arm_obj, "Ear_L")
    bind_rigid([ear_r], arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    for t_obj in (tail_stalk, tail_tuft):
        bind_chain(t_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.16 * S)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 0.92},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-16.0,      # Sweeping upward tusk gore & proud trumpeting brow!
            neck_pitch_attack=-6.0,
            chest_pitch_attack=8.0,
            swipe_fl=-34.0,               # Heavy stomping front leg raise!
            swipe_fr=-12.0,
            trunk_windup=(-28.0, -24.0),  # Rears trunk high in windup!
            trunk_attack=(-16.0, -18.0),  # Sweeps trunk boldly forward-up in attack!
            jaw_attack=0.0,
            charge_mode=True,
        ),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 11. FERAL FANGS (`feral-fangs.glb` — Tier-3 Apex Sabertooth Panther!)
# ============================================================================

def build_feral_fangs(out_path):
    """
    Tier-3 apex midnight-indigo sabertooth panther (`ApexPredatorRig variant='saber'`):
      - Sleek prowling midnight-indigo feline body (`#1E1B4B`) with deep violet chest (`#4C1D95`)
      - Glowing unlit lavender flank tiger-stripes, forehead diamond & tail flame brush (`Mat_Glow`)
      - Swept pointed panther ears with glowing violet inner cups
      - Fierce glowing lavender **vertical slit-pupil** eyes + crisp lavender brows
      - TWO HUGE GLEAMING CURVED WHITE SABER FANGS (`#F8FAFC`) sweeping far below the lower jaw!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#1E1B4B",
        "Mat_PrimaryDark": "#0F0D2E",
        "Mat_Belly": "#4C1D95",
        "Mat_Secondary": "#7C3AED",
        "Mat_Glow": "#C084FC",        # Unlit glowing lavender stripes, forehead rune, tail brush!
        "Mat_Accent": "#C084FC",
        "Mat_Bone": "#F8FAFC",        # HUGE curved white saber fangs & razor claws!
        "Mat_Blush": "#4C1D95",
        "Mat_EyeIris": "#C084FC",
    })

    S = 1.03

    # 1. Sleek muscular prowling sabertooth panther torso
    torso, belly = make_quadruped_torso(
        "Saber",
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        spine_pts=[
            (0.0, -0.32 * S, 0.64 * S),
            (0.0, -0.06 * S, 0.60 * S),
            (0.0, +0.20 * S, 0.58 * S),
            (0.0, +0.40 * S, 0.56 * S),
        ],
        radii_xy=[
            (0.255 * S, 0.245 * S),
            (0.215 * S, 0.202 * S),
            (0.200 * S, 0.195 * S),
            (0.225 * S, 0.215 * S),
        ],
        segs=14,
        belly_scale=0.80,
    )

    # Glowing lavender sleek backward-sweeping tiger flank stripes (`Mat_Glow`, `outline_weight=0.0`)!
    stripe_objs = []
    stripe_specs = [
        (-0.26, 0.74, -0.06, 0.56, 0.246),
        (-0.06, 0.70, +0.14, 0.52, 0.214),
        (+0.14, 0.67, +0.32, 0.50, 0.206),
        (+0.30, 0.64, +0.46, 0.48, 0.222),
    ]
    for i, (y0, z0, y1, z1, xr) in enumerate(stripe_specs):
        st_l = make_tube(
            f"Saber_Stripe_{i}_L",
            mats["Mat_Glow"],
            [
                (+xr * 0.55 * S, y0 * S, (z0 + 0.07) * S),
                (+xr * 1.00 * S, (y0 + y1) * 0.5 * S, (z0 + z1) * 0.5 * S),
                (+xr * 0.88 * S, y1 * S, z1 * S),
            ],
            [0.010 * S, 0.030 * S, 0.008 * S],
            segs=6,
            scale_xy=(0.45, 1.0),
            smooth_subdivs=1,
            outline_weight=0.0,
        )
        stripe_objs.extend([st_l, mirror_x(st_l, f"Saber_Stripe_{i}_R")])

    # 2. Fierce broad feline head + swept cheek tufts + glowing forehead rune + HUGE SABER FANGS!
    head_c = (0.0, -0.46 * S, 0.92 * S)
    head_r = (0.265 * S, 0.245 * S, 0.232 * S)
    head_obj = make_ellipsoid("Saber_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Swept razor feline cheek tufts
    cheek_l = make_extruded_poly(
        "Saber_Cheek_L",
        mats["Mat_Primary"],
        [(0.0, 0.09 * S), (0.17 * S, 0.03 * S), (0.10 * S, -0.02 * S), (0.15 * S, -0.10 * S), (0.0, -0.09 * S)],
        depth=0.068 * S,
        plane="XZ",
        loc=(+0.22 * S, -0.44 * S, 0.88 * S),
        rot=(0.0, 0.0, math.radians(-18.0)),
        bevel=0.010 * S,
        outline_weight=root_fade_weight((+0.22 * S, -0.44 * S, 0.88 * S), inner_r=0.02 * S, outer_r=0.07 * S),
    )
    cheek_r = mirror_x(cheek_l, "Saber_Cheek_R")

    # Glowing lavender forehead diamond dart (`Mat_Glow`, `outline_weight=0.0`)
    forehead_y = ellipsoid_front_y(head_c, head_r, 0.0, 1.06 * S, 0.008 * S)
    forehead_dart = make_extruded_poly(
        "Saber_ForeheadRune",
        mats["Mat_Glow"],
        diamond_pts(0.036 * S, 0.075 * S),
        depth=0.018 * S,
        plane="XZ",
        loc=(0.0, forehead_y, 1.055 * S),
        rot=(math.radians(-22.0), 0.0, 0.0),
        bevel=0.0,
        outline_weight=0.0,
    )

    # Feline snout + glowing lavender nose + articulated snarling jaw
    snout = make_ellipsoid(
        "Saber_Snout",
        mats["Mat_Primary"],
        loc=(0.0, -0.685 * S, 0.855 * S),
        radii=(0.145 * S, 0.132 * S, 0.092 * S),
        cuts=2,
        outline_weight=0.88,
    )
    nose = make_ellipsoid(
        "Saber_Nose",
        mats["Mat_Glow"],
        loc=(0.0, -0.810 * S, 0.882 * S),
        radii=(0.048 * S, 0.034 * S, 0.034 * S),
        cuts=2,
        outline_weight=0.0,
    )
    lower_jaw = make_ellipsoid(
        "Saber_LowerJaw",
        mats["Mat_Belly"],
        loc=(0.0, -0.665 * S, 0.752 * S),
        radii=(0.105 * S, 0.118 * S, 0.044 * S),
        cuts=2,
    )
    upper_maw, lower_maw = make_fanged_snarl(
        "Saber",
        mats,
        mouth_loc=(0.0, -0.76 * S, 0.808 * S),
        width=0.110 * S,
        fang_len=0.042 * S,
        fang_r=0.012 * S,
        open_jaw=True,
        jaw_drop=0.046 * S,
        lower_fangs=True,
        upper_fangs=False,  # Keep mouth crisp & clean so the twin giant saber fangs dominate!
    )

    # TWO ENORMOUS GLEAMING CURVED WHITE SABER FANGS sweeping cleanly far below the lower jaw!
    saber_l = make_tube(
        "Saber_MegaFang_L",
        mats["Mat_Bone"],
        [
            (+0.118 * S, -0.745 * S, 0.825 * S),
            (+0.134 * S, -0.788 * S, 0.720 * S),
            (+0.122 * S, -0.778 * S, 0.600 * S),
            (+0.098 * S, -0.740 * S, 0.495 * S),
        ],
        [0.046 * S, 0.039 * S, 0.026 * S, 0.005 * S],
        segs=9,
        scale_xy=(0.72, 1.25),
        smooth_subdivs=1,
        outline_weight=0.95,
    )
    saber_r = mirror_x(saber_l, "Saber_MegaFang_R")

    # Glowing lavender VERTICAL SLIT-PUPIL predator eyes + crisp glowing lavender brows!
    eye_y = ellipsoid_front_y(head_c, head_r, 0.132 * S, 0.965 * S, 0.008 * S)
    eyes = make_beast_eyes(
        "Saber_Eye",
        mats,
        left_loc=(+0.132 * S, eye_y, 0.965 * S),
        radius=0.058 * S,
        style="slit",
        brow=True,
        brow_angle_deg=20.0,
        brow_mat=mats["Mat_Glow"],
        dark_mask=True,
    )

    # 3. Tall swept pointed panther ears with glowing violet inner cups!
    ears_l, ears_r = make_pointed_ear_pair(
        "Saber_Ear",
        mats["Mat_Primary"],
        mats["Mat_Glow"],
        base_loc=(+0.145 * S, -0.43 * S, 1.10 * S),
        tip_offset=(+0.115 * S, +0.05 * S, +0.24 * S),
        width=0.135 * S,
        thickness=0.048 * S,
        notched_left=True,
        yaw_deg=16.0,
    )

    # 4. Agile muscular panther legs & white razor claws
    fl_objs, fr_objs = make_quadruped_leg_pair(
        "Saber_LegF",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.20 * S, -0.27 * S, 0.58 * S),
        knee_pt=(+0.21 * S, -0.26 * S, 0.32 * S),
        ankle_pt=(+0.20 * S, -0.31 * S, 0.12 * S),
        paw_center=(+0.20 * S, -0.33 * S, 0.055 * S),
        r_hip=0.115 * S,
        r_knee=0.078 * S,
        r_ankle=0.066 * S,
        paw_radii=(0.092 * S, 0.120 * S, 0.054 * S),
        claw_count=3,
        claw_len=0.070 * S,
        claw_r=0.017 * S,
    )
    bl_objs, br_objs = make_quadruped_leg_pair(
        "Saber_LegB",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.20 * S, +0.34 * S, 0.54 * S),
        knee_pt=(+0.21 * S, +0.44 * S, 0.30 * S),
        ankle_pt=(+0.20 * S, +0.38 * S, 0.12 * S),
        paw_center=(+0.20 * S, +0.34 * S, 0.055 * S),
        r_hip=0.125 * S,
        r_knee=0.080 * S,
        r_ankle=0.064 * S,
        paw_radii=(0.088 * S, 0.115 * S, 0.052 * S),
        claw_count=3,
        claw_len=0.060 * S,
        claw_r=0.016 * S,
    )

    # 5. Long sinuous whipping panther tail tipped with glowing lavender flame brush!
    tail_stalk = make_tube(
        "Saber_TailStalk",
        mats["Mat_Primary"],
        [
            (0.0, +0.52 * S, 0.58 * S),
            (0.0, +0.74 * S, 0.62 * S),
            (0.0, +0.90 * S, 0.80 * S),
            (0.0, +0.86 * S, 1.02 * S),
        ],
        [0.060 * S, 0.048 * S, 0.042 * S, 0.036 * S],
        segs=10,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.52 * S, 0.58 * S), inner_r=0.025 * S, outer_r=0.08 * S),
    )
    tail_brush = make_tube(
        "Saber_TailBrush",
        mats["Mat_Glow"],
        [(0.0, +0.88 * S, 0.96 * S), (0.0, +0.83 * S, 1.12 * S), (0.0, +0.76 * S, 1.24 * S)],
        [0.064 * S, 0.088 * S, 0.014 * S],
        segs=10,
        smooth_subdivs=1,
    )

    # 6. Armature + skinning + lethal sabertooth pounce-bite animation!
    arm_obj = build_enemy_armature(
        "quadruped",
        name="FeralFangs_Armature",
        joints={
            "Pelvis": ((0.0, +0.30 * S, 0.57 * S), (0.0, +0.08 * S, 0.59 * S)),
            "Spine": ((0.0, +0.08 * S, 0.59 * S), (0.0, -0.14 * S, 0.62 * S)),
            "Chest": ((0.0, -0.14 * S, 0.62 * S), (0.0, -0.34 * S, 0.68 * S)),
            "Neck": ((0.0, -0.34 * S, 0.68 * S), (0.0, -0.45 * S, 0.86 * S)),
            "Head": ((0.0, -0.45 * S, 0.86 * S), (0.0, -0.80 * S, 0.86 * S)),
            "Jaw": ((0.0, -0.58 * S, 0.78 * S), (0.0, -0.76 * S, 0.74 * S)),
            "Ear_L": ((+0.145 * S, -0.43 * S, 1.10 * S), (+0.26 * S, -0.38 * S, 1.34 * S)),
            "Ear_R": ((-0.145 * S, -0.43 * S, 1.10 * S), (-0.26 * S, -0.38 * S, 1.34 * S)),
            "Leg_FL": ((+0.20 * S, -0.27 * S, 0.58 * S), (+0.20 * S, -0.33 * S, 0.02)),
            "Leg_FR": ((-0.20 * S, -0.27 * S, 0.58 * S), (-0.20 * S, -0.33 * S, 0.02)),
            "Leg_BL": ((+0.20 * S, +0.34 * S, 0.54 * S), (+0.20 * S, +0.34 * S, 0.02)),
            "Leg_BR": ((-0.20 * S, +0.34 * S, 0.54 * S), (-0.20 * S, +0.34 * S, 0.02)),
            "Tail_0": ((0.0, +0.52 * S, 0.58 * S), (0.0, +0.74 * S, 0.64 * S)),
            "Tail_1": ((0.0, +0.74 * S, 0.64 * S), (0.0, +0.90 * S, 0.82 * S)),
            "Tail_2": ((0.0, +0.90 * S, 0.82 * S), (0.0, +0.80 * S, 1.20 * S)),
        },
        hover=False,
    )

    for m in (torso, belly, *stripe_objs):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22 * S)
    bind_rigid(
        [head_obj, cheek_l, cheek_r, forehead_dart, snout, nose, *upper_maw, saber_l, saber_r, *eyes],
        arm_obj,
        "Head",
    )
    bind_rigid([lower_jaw, *lower_maw], arm_obj, "Jaw")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    for t_obj in (tail_stalk, tail_brush):
        bind_chain(t_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18 * S)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 1.05},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-10.0,
            neck_pitch_attack=-4.0,
            chest_pitch_attack=14.0,
            swipe_fl=-54.0,
            swipe_fr=-24.0,
            jaw_attack=34.0,
        ),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# 12. SAVAGE CLAWS (`savage-claws.glb` — Tier-3 Obsidian Lion-Beast!)
# ============================================================================

def build_savage_claws(out_path):
    """
    Tier-3 apex obsidian lion-beast (`ApexPredatorRig` default):
      - Muscular obsidian-black feline body (`#18181B`) crowned by a DRAMATIC JAGGED BLAZING
        CRIMSON LION MANE radiating around the head, neck, and broad chest (`#DC2626`)!
      - Blazing crimson vertical **slit-pupil** eyes + glowing crimson forehead dart & tail flame!
      - MASSIVE EXTENDED GLOWING CRIMSON-AND-WHITE TRIPLE RAZOR SLASH-CLAWS (`Mat_Glow` outer +
        `Mat_Glow2` white razor inner core!) fanning boldly forward from both forepaws!
    """
    clear_scene()
    mats = make_palette({
        "Mat_Primary": "#18181B",
        "Mat_PrimaryDark": "#09090B",
        "Mat_Belly": "#27272A",
        "Mat_Secondary": "#DC2626",   # Blazing jagged crimson lion mane!
        "Mat_Accent": "#EF4444",
        "Mat_Glow": "#EF4444",        # Glowing crimson forehead dart, tail brush & outer slash-claws!
        "Mat_Glow2": "#FFFFFF",       # Razor-bright white core on oversized triple slash-claws!
        "Mat_Bone": "#FFFFFF",        # Snarling fangs & rear claws
        "Mat_Blush": "#7F1D1D",
        "Mat_EyeIris": "#EF4444",
    })

    S = 1.04

    # 1. Muscular obsidian lion-beast torso
    torso, belly = make_quadruped_torso(
        "Savage",
        mats["Mat_Primary"],
        mats["Mat_Belly"],
        spine_pts=[
            (0.0, -0.31 * S, 0.65 * S),
            (0.0, -0.05 * S, 0.61 * S),
            (0.0, +0.20 * S, 0.58 * S),
            (0.0, +0.40 * S, 0.56 * S),
        ],
        radii_xy=[
            (0.275 * S, 0.265 * S),
            (0.228 * S, 0.215 * S),
            (0.210 * S, 0.200 * S),
            (0.230 * S, 0.220 * S),
        ],
        segs=14,
        belly_scale=0.80,
    )

    # EXPLOSIVE JAGGED BLAZING CRIMSON LION MANE crowning the chest & radiating around the skull!
    chest_mane_pts = [
        (-0.34 * S, +0.20 * S),
        (-0.44 * S, +0.02 * S),
        (-0.32 * S, -0.05 * S),
        (-0.38 * S, -0.22 * S),
        (-0.18 * S, -0.16 * S),
        (0.00, -0.34 * S),
        (+0.18 * S, -0.16 * S),
        (+0.38 * S, -0.22 * S),
        (+0.32 * S, -0.05 * S),
        (+0.44 * S, +0.02 * S),
        (+0.34 * S, +0.20 * S),
    ]
    chest_mane = make_extruded_poly(
        "Savage_ChestMane",
        mats["Mat_Secondary"],
        chest_mane_pts,
        depth=0.14 * S,
        plane="XZ",
        loc=(0.0, -0.42 * S, 0.74 * S),
        rot=(math.radians(16.0), 0.0, 0.0),
        bevel=0.014 * S,
    )
    # Voluminous crimson neck mane collar so Profile +90° and Back 180° look lush and lion-like!
    neck_mane_back = make_ellipsoid(
        "Savage_NeckMane",
        mats["Mat_Secondary"],
        loc=(0.0, -0.30 * S, 0.84 * S),
        radii=(0.335 * S, 0.245 * S, 0.295 * S),
        cuts=3,
        outline_weight=0.95,
    )
    # Jagged crimson mane crest spikes sweeping backward from top of shoulders!
    shoulder_mane_spikes = make_dorsal_spikes(
        "Savage_ManeBackSpikes",
        mats["Mat_Secondary"],
        [
            (-0.32 * S, 1.04 * S, -0.22 * S, 1.28 * S, 0.11 * S),
            (-0.16 * S, 0.96 * S, -0.04 * S, 1.18 * S, 0.11 * S),
            (-0.02 * S, 0.86 * S, +0.10 * S, 1.04 * S, 0.095 * S),
        ],
        width=0.145 * S,
    )

    # 2. Fierce obsidian lion head framed by radiating star-spike crimson cheek-mane halo!
    head_c = (0.0, -0.47 * S, 0.94 * S)
    head_r = (0.258 * S, 0.242 * S, 0.232 * S)
    head_obj = make_ellipsoid("Savage_Head", mats["Mat_Primary"], loc=head_c, radii=head_r, cuts=3)

    # Star-burst crimson head mane halo swept gracefully backward so 3D profile flows seamlessly!
    halo_pts = []
    n_tips = 10
    for i in range(n_tips * 2):
        ang = math.pi * 0.5 + math.pi * i / float(n_tips)
        r_out = 0.415 * S if i % 2 == 0 else 0.285 * S
        halo_pts.append((math.cos(ang) * r_out, math.sin(ang) * r_out * 0.96))
    head_mane_halo = make_extruded_poly(
        "Savage_HeadManeHalo",
        mats["Mat_Secondary"],
        halo_pts,
        depth=0.125 * S,
        plane="XZ",
        loc=(0.0, -0.40 * S, 0.95 * S),
        bevel=0.014 * S,
        deform_fn=lambda x, y, z: (x, y + min(0.16, (x * x + z * z) * 0.85), z),
    )

    # Glowing crimson forehead dart (`Mat_Glow`, `outline_weight=0.0`)
    forehead_y = ellipsoid_front_y(head_c, head_r, 0.0, 1.08 * S, 0.008 * S)
    forehead_dart = make_extruded_poly(
        "Savage_ForeheadDart",
        mats["Mat_Glow"],
        diamond_pts(0.038 * S, 0.075 * S),
        depth=0.018 * S,
        plane="XZ",
        loc=(0.0, forehead_y, 1.075 * S),
        rot=(math.radians(-22.0), 0.0, 0.0),
        bevel=0.0,
        outline_weight=0.0,
    )

    # Snarling obsidian lion muzzle + crimson nose + wide roaring fanged jaw!
    snout = make_ellipsoid(
        "Savage_Snout",
        mats["Mat_Primary"],
        loc=(0.0, -0.695 * S, 0.875 * S),
        radii=(0.148 * S, 0.132 * S, 0.095 * S),
        cuts=2,
        outline_weight=0.88,
    )
    nose = make_ellipsoid(
        "Savage_Nose",
        mats["Mat_Glow"],
        loc=(0.0, -0.822 * S, 0.902 * S),
        radii=(0.052 * S, 0.036 * S, 0.036 * S),
        cuts=2,
        outline_weight=0.0,
    )
    lower_jaw = make_ellipsoid(
        "Savage_LowerJaw",
        mats["Mat_Primary"],
        loc=(0.0, -0.675 * S, 0.768 * S),
        radii=(0.112 * S, 0.120 * S, 0.048 * S),
        cuts=2,
    )
    upper_maw, lower_maw = make_fanged_snarl(
        "Savage",
        mats,
        mouth_loc=(0.0, -0.775 * S, 0.828 * S),
        width=0.122 * S,
        fang_len=0.068 * S,
        fang_r=0.018 * S,
        open_jaw=True,
        jaw_drop=0.062 * S,
        lower_fangs=True,
    )

    # Blazing crimson VERTICAL SLIT-PUPIL eyes + crisp blazing crimson brows!
    eye_y = ellipsoid_front_y(head_c, head_r, 0.132 * S, 0.985 * S, 0.008 * S)
    eyes = make_beast_eyes(
        "Savage_Eye",
        mats,
        left_loc=(+0.132 * S, eye_y, 0.985 * S),
        radius=0.058 * S,
        style="slit",
        brow=True,
        brow_angle_deg=22.0,
        brow_mat=mats["Mat_Glow"],
        dark_mask=True,
    )

    # 3. Swept pointed obsidian predator ears poking boldly out of the crimson mane!
    ears_l, ears_r = make_pointed_ear_pair(
        "Savage_Ear",
        mats["Mat_Primary"],
        mats["Mat_Glow"],
        base_loc=(+0.165 * S, -0.45 * S, 1.12 * S),
        tip_offset=(+0.125 * S, +0.04 * S, +0.23 * S),
        width=0.135 * S,
        thickness=0.050 * S,
        notched_left=True,
        yaw_deg=15.0,
    )

    # 4. Powerful obsidian legs + MASSIVE GLOWING CRIMSON-AND-WHITE TRIPLE RAZOR SLASH-CLAWS!
    fl_objs, fr_objs = make_quadruped_leg_pair(
        "Savage_LegF",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        None,   # Build iconic glowing crimson/white triple razor slash-claws below!
        hip_pt=(+0.215 * S, -0.27 * S, 0.59 * S),
        knee_pt=(+0.225 * S, -0.27 * S, 0.32 * S),
        ankle_pt=(+0.215 * S, -0.33 * S, 0.12 * S),
        paw_center=(+0.215 * S, -0.35 * S, 0.055 * S),
        r_hip=0.122 * S,
        r_knee=0.086 * S,
        r_ankle=0.072 * S,
        paw_radii=(0.102 * S, 0.125 * S, 0.058 * S),
    )
    # Huge dramatic glowing crimson-and-white triple razor slash-claws fanning forward-outward from BOTH forepaws!
    slash_claws_l = []
    for idx, (dx, length, spread, lift) in enumerate([
        (-0.055 * S, 0.255 * S, +0.025 * S, +0.036 * S),
        (0.000,      0.295 * S, +0.085 * S, +0.056 * S),
        (+0.058 * S, 0.250 * S, +0.140 * S, +0.030 * S),
    ]):
        base = (+0.215 * S + dx, -0.44 * S, 0.080 * S)
        # Outer blazing crimson energy claw blade (`Mat_Glow`, bold outline!)
        slash_claws_l.append(
            make_horn_or_fang(
                f"Savage_CrimsonClaw_{idx}_L",
                mats["Mat_Glow"],
                base,
                (spread, -length, -0.024 * S),
                base_r=0.030 * S,
                tip_r=0.004 * S,
                curve_mid=(spread * 0.42, -length * 0.45, lift + 0.052 * S),
                segs=6,
                steps=5,
                outline_weight=0.92,
            )
        )
        # Razor-bright white core edge riding cleanly along top ridge (`Mat_Glow2`, `outline_weight=0.0`!)
        slash_claws_l.append(
            make_horn_or_fang(
                f"Savage_WhiteCore_{idx}_L",
                mats["Mat_Glow2"],
                (base[0], base[1] - 0.008 * S, base[2] + 0.016 * S),
                (spread * 0.95, -length * 0.92, -0.024 * S),
                base_r=0.015 * S,
                tip_r=0.002 * S,
                curve_mid=(spread * 0.42, -length * 0.43, lift + 0.064 * S),
                segs=5,
                steps=4,
                outline_weight=0.0,
            )
        )
    slash_claws_r = [mirror_x(o, o.name.replace("_L", "_R")) for o in slash_claws_l]
    fl_objs.extend(slash_claws_l)
    fr_objs.extend(slash_claws_r)

    bl_objs, br_objs = make_quadruped_leg_pair(
        "Savage_LegB",
        mats["Mat_Primary"],
        mats["Mat_PrimaryDark"],
        mats["Mat_Bone"],
        hip_pt=(+0.205 * S, +0.34 * S, 0.55 * S),
        knee_pt=(+0.215 * S, +0.44 * S, 0.30 * S),
        ankle_pt=(+0.205 * S, +0.38 * S, 0.12 * S),
        paw_center=(+0.205 * S, +0.34 * S, 0.055 * S),
        r_hip=0.128 * S,
        r_knee=0.084 * S,
        r_ankle=0.068 * S,
        paw_radii=(0.094 * S, 0.118 * S, 0.054 * S),
        claw_count=3,
        claw_len=0.068 * S,
        claw_r=0.017 * S,
    )

    # 5. Whipping obsidian lion tail with blazing crimson flame brush tip!
    tail_stalk = make_tube(
        "Savage_TailStalk",
        mats["Mat_Primary"],
        [
            (0.0, +0.52 * S, 0.58 * S),
            (0.0, +0.74 * S, 0.62 * S),
            (0.0, +0.90 * S, 0.80 * S),
            (0.0, +0.86 * S, 1.02 * S),
        ],
        [0.060 * S, 0.048 * S, 0.042 * S, 0.036 * S],
        segs=10,
        smooth_subdivs=2,
        outline_weight=root_fade_weight((0.0, +0.52 * S, 0.58 * S), inner_r=0.025 * S, outer_r=0.08 * S),
    )
    tail_brush = make_tube(
        "Savage_TailBrush",
        mats["Mat_Glow"],
        [(0.0, +0.88 * S, 0.96 * S), (0.0, +0.83 * S, 1.13 * S), (0.0, +0.76 * S, 1.26 * S)],
        [0.068 * S, 0.095 * S, 0.015 * S],
        segs=10,
        smooth_subdivs=1,
    )

    # 6. Armature + skinning + vicious double-razor claw-rend attack!
    arm_obj = build_enemy_armature(
        "quadruped",
        name="SavageClaws_Armature",
        joints={
            "Pelvis": ((0.0, +0.30 * S, 0.57 * S), (0.0, +0.08 * S, 0.59 * S)),
            "Spine": ((0.0, +0.08 * S, 0.59 * S), (0.0, -0.14 * S, 0.63 * S)),
            "Chest": ((0.0, -0.14 * S, 0.63 * S), (0.0, -0.34 * S, 0.70 * S)),
            "Neck": ((0.0, -0.34 * S, 0.70 * S), (0.0, -0.45 * S, 0.88 * S)),
            "Head": ((0.0, -0.45 * S, 0.88 * S), (0.0, -0.80 * S, 0.88 * S)),
            "Jaw": ((0.0, -0.58 * S, 0.80 * S), (0.0, -0.76 * S, 0.75 * S)),
            "Ear_L": ((+0.165 * S, -0.45 * S, 1.12 * S), (+0.29 * S, -0.41 * S, 1.35 * S)),
            "Ear_R": ((-0.165 * S, -0.45 * S, 1.12 * S), (-0.29 * S, -0.41 * S, 1.35 * S)),
            "Leg_FL": ((+0.215 * S, -0.27 * S, 0.59 * S), (+0.215 * S, -0.35 * S, 0.02)),
            "Leg_FR": ((-0.215 * S, -0.27 * S, 0.59 * S), (-0.215 * S, -0.35 * S, 0.02)),
            "Leg_BL": ((+0.205 * S, +0.34 * S, 0.55 * S), (+0.205 * S, +0.34 * S, 0.02)),
            "Leg_BR": ((-0.205 * S, +0.34 * S, 0.55 * S), (-0.205 * S, +0.34 * S, 0.02)),
            "Tail_0": ((0.0, +0.52 * S, 0.58 * S), (0.0, +0.74 * S, 0.64 * S)),
            "Tail_1": ((0.0, +0.74 * S, 0.64 * S), (0.0, +0.90 * S, 0.82 * S)),
            "Tail_2": ((0.0, +0.90 * S, 0.82 * S), (0.0, +0.80 * S, 1.22 * S)),
        },
        hover=False,
    )

    for m in (torso, belly):
        bind_chain(m, arm_obj, ["Pelvis", "Spine", "Chest"], softness=0.22 * S)
    bind_rigid([chest_mane, neck_mane_back, *shoulder_mane_spikes], arm_obj, "Chest")
    bind_rigid(
        [head_obj, head_mane_halo, forehead_dart, snout, nose, *upper_maw, *eyes],
        arm_obj,
        "Head",
    )
    bind_rigid([lower_jaw, *lower_maw], arm_obj, "Jaw")
    bind_rigid(ears_l, arm_obj, "Ear_L")
    bind_rigid(ears_r, arm_obj, "Ear_R")
    bind_rigid(fl_objs, arm_obj, "Leg_FL")
    bind_rigid(fr_objs, arm_obj, "Leg_FR")
    bind_rigid(bl_objs, arm_obj, "Leg_BL")
    bind_rigid(br_objs, arm_obj, "Leg_BR")
    for t_obj in (tail_stalk, tail_brush):
        bind_chain(t_obj, arm_obj, ["Tail_0", "Tail_1", "Tail_2"], softness=0.18 * S)

    bake_enemy_animations(
        arm_obj,
        body_plan="quadruped",
        hover=False,
        naturally_sleepy=False,
        anim_cfg={"amp": 1.05},
        custom_pose_fn=make_beast_pose_tuner(
            head_pitch_attack=-12.0,
            neck_pitch_attack=-5.0,
            chest_pitch_attack=10.0,
            swipe_fl=-68.0,   # Dramatic blazing triple-claw slash!
            swipe_fr=-42.0,
            jaw_attack=32.0,
        ),
    )
    return export_enemy_glb(out_path, arm_obj)


# ============================================================================
# FAMILY REGISTRY CONTRACT FOR `build_enemy_3d.py`
# ============================================================================

BUILDERS = {
    "stalking-wolf": build_stalking_wolf,
    "cackling-hyena": build_cackling_hyena,
    "haggling-hyena": build_haggling_hyena,
    "hyena-boss": build_hyena_boss,
    "charging-boar": build_charging_boar,
    "armored-tusks": build_armored_tusks,
    "raging-bear": build_raging_bear,
    "fierce-wolverine": build_fierce_wolverine,
    "ravenous-tapir": build_ravenous_tapir,
    "dusty-mammoth": build_dusty_mammoth,
    "feral-fangs": build_feral_fangs,
    "savage-claws": build_savage_claws,
}
