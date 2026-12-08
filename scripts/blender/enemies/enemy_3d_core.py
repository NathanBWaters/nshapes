#!/usr/bin/env python3
"""
Shared Blender 5.3+ 2D-Cel 3D Enemy Sculpting, Rigging & Animation Core for NShapes.

Coordinate Convention (matches `mochi_3d_core.py` & Three.js `export_yup=True`):
  - Blender `+X` -> Three.js `+X` (viewer's right)
  - Blender `-Y` -> Three.js `+Z` (FRONT toward camera — enemies MUST face `-Y`!)
  - Blender `+Y` -> Three.js `-Z` (BACK behind enemy)
  - Blender `+Z` -> Three.js `+Y` (UP, ground plane `z = 0.0`)

Target Proportions:
  - Standard grounded enemies: feet at `z = 0.0`, top height ~`1.25 - 1.45` (target ~`1.35`), centered at `x = 0, y = 0`.
  - Boss enemies: feet at `z = 0.0`, top height ~`1.45 - 1.65` (target ~`1.55`).
  - Hovering enemies (`hover=True`): bottom at `z = 0.22 - 0.35`, top height ~`1.35 - 1.50`.

Semantic Material Roles (automatically styled by `src/three/enemyToonRenderer.ts`):
  - 2-Tone Cel-Shaded Roles (recolorable via `paletteOverrides` in `enemy3DProfiles.ts`):
      `Mat_Primary`, `Mat_PrimaryDark`, `Mat_Secondary`, `Mat_Accent`, `Mat_Belly`,
      `Mat_Armor`, `Mat_Bone`, `Mat_Wing`, `Mat_Dark`, `Mat_Detail`, `Mat_Detail2`
      (plus ANY custom hex-colored Blender material!)
  - Pure Unlit Flat 2D Roles (ZERO cel-shadow dimming):
      `Mat_EyeWhite`, `Mat_EyePupil`, `Mat_EyeIris`, `Mat_EyeHighlight`, `Mat_Ink`, `Mat_Blush`
  - Pure Emissive Glow Roles:
      `Mat_Glow`, `Mat_Glow2`

Outline Weight Convention:
  - Every mesh bakes averaged smooth vertex normals into `SmoothNormal` (`FLOAT_COLOR`, `POINT` domain)
    with RGB = normal * 0.5 + 0.5 and A = `outline_weight` in [0.0, 1.0].
  - Use `outline_weight=0.0` on pupils, irises, catchlights, blush, brows, scars, stitches, and flat
    interior markings so faces stay razor-sharp 2D!
  - Use `root_fade_weight(anchor, inner_r, outer_r)` on ears, limbs, horns, and tails so buried roots
    melt smoothly into torsos without harsh interior outline rings.

Body Plans (all export 6 required NLA clips: `neutral`, `idle`, `windup`, `attack`, `hurt`, `defeat`,
plus `sleepy` when `naturally_sleepy=True`):
  - `biped_chibi` (alias: `dummy`)
  - `quadruped`
  - `winged` (aliases: `winged_bird`, `winged_bug`)
  - `serpent`
  - `pincer_bug` (alias: `arachnid_crab`)
  - `cephalopod`
  - `boss_dragon` (alias: `dragon_boss`)
  - `boss_hydra` (alias: `hydra_boss`)
  - `boss_floating` (alias: `floating_arcane`)
  - `boss_golem` (alias: `golem_boss`)
"""

import math
import os
import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


MOCHI_INK = "#231A16"

REQUIRED_CLIPS = ("neutral", "idle", "windup", "attack", "hurt", "defeat")

UNLIT_ROLES = frozenset({
    "Mat_EyeWhite",
    "Mat_EyePupil",
    "Mat_EyeIris",
    "Mat_EyeHighlight",
    "Mat_Ink",
    "Mat_Blush",
    "Mat_Glow",
    "Mat_Glow2",
})

BODY_PLAN_ALIASES = {
    "biped_chibi": "biped_chibi",
    "dummy": "biped_chibi",
    "quadruped": "quadruped",
    "winged": "winged",
    "winged_bird": "winged",
    "winged_bug": "winged",
    "serpent": "serpent",
    "pincer_bug": "pincer_bug",
    "arachnid_crab": "pincer_bug",
    "cephalopod": "cephalopod",
    "boss_dragon": "boss_dragon",
    "dragon_boss": "boss_dragon",
    "boss_hydra": "boss_hydra",
    "hydra_boss": "boss_hydra",
    "boss_floating": "boss_floating",
    "floating_arcane": "boss_floating",
    "boss_golem": "boss_golem",
    "golem_boss": "boss_golem",
}


# ============================================================================
# 1. SCENE, COLOR, MATERIAL & SMOOTH-NORMAL UTILITIES
# ============================================================================

def clear_scene():
    """Reset Blender to a clean empty 30fps metric scene."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = 60


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgb01(hex_str):
    h = hex_str.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    return (
        int(h[0:2], 16) / 255.0,
        int(h[2:4], 16) / 255.0,
        int(h[4:6], 16) / 255.0,
    )


def hex_to_rgba_linear(hex_str, alpha=1.0):
    r, g, b = hex_to_rgb01(hex_str)
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), float(alpha))


def make_material(role_name, hex_color="#D6B483", alpha=1.0, emission_strength=0.0):
    """Create or update a flat 2D-cel Blender material with semantic role name."""
    mat = bpy.data.materials.get(role_name)
    if mat is None:
        mat = bpy.data.materials.new(name=role_name)
    mat.use_nodes = True
    rgba = hex_to_rgba_linear(hex_color, alpha)
    mat.diffuse_color = rgba

    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.02
    if alpha < 0.999 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = float(alpha)
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"

    is_glow = role_name in ("Mat_Glow", "Mat_Glow2") or role_name.endswith("_Glow") or emission_strength > 0.0
    if is_glow and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = rgba
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = float(emission_strength if emission_strength > 0 else 1.0)

    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_palette(color_map):
    """Build a dict of role_name -> Material from `{role_name: hex_color}`."""
    mats = {}
    for role, hex_col in color_map.items():
        if isinstance(hex_col, tuple):
            mats[role] = make_material(role, hex_col[0], alpha=hex_col[1])
        else:
            mats[role] = make_material(role, hex_col)
    if "Mat_Ink" not in mats:
        mats["Mat_Ink"] = make_material("Mat_Ink", MOCHI_INK)
    if "Mat_EyeWhite" not in mats:
        mats["Mat_EyeWhite"] = make_material("Mat_EyeWhite", "#FFFFFF")
    if "Mat_EyePupil" not in mats:
        mats["Mat_EyePupil"] = make_material("Mat_EyePupil", "#1A120E")
    if "Mat_EyeHighlight" not in mats:
        mats["Mat_EyeHighlight"] = make_material("Mat_EyeHighlight", "#FFFFFF")
    return mats


def root_fade_weight(anchor, inner_r=0.04, outer_r=0.10, min_w=0.0, max_w=1.0):
    """Return a `weight_fn(co)` that smoothly fades outline weight from `min_w` to `max_w` outside `anchor`."""
    anc = Vector(anchor)
    span = max(1e-5, float(outer_r) - float(inner_r))

    def _fn(co):
        d = (co - anc).length
        t = max(0.0, min(1.0, (d - inner_r) / span))
        t = t * t * (3.0 - 2.0 * t)
        return min_w + (max_w - min_w) * t

    return _fn


def bake_smooth_normals_and_weight(obj, outline_weight=1.0, attr_name="SmoothNormal"):
    """
    Bake position-welded smooth vertex normals into `SmoothNormal` FLOAT_COLOR attribute (POINT domain).
    RGB = smooth normal mapped to [0, 1] in Blender Z-up space; A = outline weight in [0, 1].
    `outline_weight` may be a float (e.g., 1.0, 0.85, 0.0) or callable `fn(Vector) -> float`.
    """
    mesh = obj.data
    if not mesh or len(mesh.vertices) == 0:
        return
    if len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()

    buckets = {}
    for v in mesh.vertices:
        key = (round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4))
        acc = buckets.get(key)
        if acc is None:
            buckets[key] = v.normal.copy()
        else:
            acc += v.normal

    for k, acc in buckets.items():
        buckets[k] = acc.normalized() if acc.length > 1e-6 else Vector((0.0, 0.0, 1.0))

    if attr_name in mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[attr_name])
    col_attr = mesh.color_attributes.new(name=attr_name, type="FLOAT_COLOR", domain="POINT")
    mesh.color_attributes.active_color = col_attr
    mesh.color_attributes.render_color_index = 0

    is_fn = callable(outline_weight)
    const_w = 0.0 if is_fn else max(0.0, min(1.0, float(outline_weight)))
    data = [0.0] * (len(mesh.vertices) * 4)
    for i, v in enumerate(mesh.vertices):
        key = (round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4))
        n = buckets[key]
        w = max(0.0, min(1.0, float(outline_weight(v.co)))) if is_fn else const_w
        idx = i * 4
        data[idx] = n.x * 0.5 + 0.5
        data[idx + 1] = n.y * 0.5 + 0.5
        data[idx + 2] = n.z * 0.5 + 0.5
        data[idx + 3] = w
    col_attr.data.foreach_set("color", data)


def _ensure_bm_uv(bm):
    """Ensure bmesh has a clean front-centered spherical/planar UVMap so TEXCOORD_0 always exists."""
    uv_layer = bm.loops.layers.uv.active
    if uv_layer is not None:
        return
    uv_layer = bm.loops.layers.uv.new("UVMap")
    if len(bm.verts) == 0:
        return
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    zmin, zmax = min(zs), max(zs)
    zspan = max(1e-4, zmax - zmin)
    for f in bm.faces:
        for lp in f.loops:
            p = lp.vert.co
            u = (math.atan2(p.x - cx, -(p.y - cy)) / math.tau + 0.5) % 1.0
            v = max(0.0, min(1.0, (p.z - zmin) / zspan))
            lp[uv_layer].uv = (u, v)


def _xform_matrix(loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0)):
    mat_t = Matrix.Translation(Vector(loc))
    mat_r = Euler(rot, "XYZ").to_matrix().to_4x4()
    mat_s = Matrix.Diagonal((float(scale[0]), float(scale[1]), float(scale[2]), 1.0))
    return mat_t @ mat_r @ mat_s


def finish_bmesh(bm, name, mat, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0), outline_weight=1.0, weld_dist=0.0):
    """
    Bake world transform directly into bmesh vertices (so obj stays at identity transform),
    recalculate normals, ensure UVMap, attach material, and bake SmoothNormal + outline_weight.
    """
    if weld_dist > 0.0 and len(bm.verts) > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=weld_dist)
    xf = _xform_matrix(loc, rot, scale)
    if xf != Matrix.Identity(4):
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    _ensure_bm_uv(bm)

    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    bake_smooth_normals_and_weight(obj, outline_weight=outline_weight)
    return obj


# ============================================================================
# 2. RICH SCULPTING PRIMITIVES (ALL BAKED TO WORLD SPACE AT IDENTITY TRANSFORM)
# ============================================================================

def make_ellipsoid(name, mat, loc=(0.0, 0.0, 0.0), radii=(0.2, 0.2, 0.2), rot=(0.0, 0.0, 0.0), cuts=5, outline_weight=1.0, deform_fn=None):
    """
    Create a pinch-free quad-sphere ellipsoid with optional `deform_fn(pos_vec, unit_dir_vec) -> Vector`.
    Great for organic heads, plump torsos, snouts, cheeks, and rounded limbs.
    """
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=max(1, int(cuts)), use_grid_fill=True)
    rx, ry, rz = float(radii[0]), float(radii[1]), float(radii[2])
    for v in bm.verts:
        d = v.co.normalized()
        p = Vector((d.x * rx, d.y * ry, d.z * rz))
        if deform_fn is not None:
            p = Vector(deform_fn(p, d))
        v.co = p
    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, outline_weight=outline_weight)


def make_uv_sphere(name, mat, loc=(0.0, 0.0, 0.0), r=0.15, scale=(1.0, 1.0, 1.0), rot=(0.0, 0.0, 0.0), segs=18, rings=12, outline_weight=1.0):
    """Lightweight UV sphere/ellipsoid for eyes, noses, beads, joints, balls, and bubbles."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=float(r))
    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, scale=scale, outline_weight=outline_weight)


def make_box(name, mat, loc=(0.0, 0.0, 0.0), size=(0.2, 0.2, 0.2), rot=(0.0, 0.0, 0.0), bevel=0.015, bevel_segs=1, outline_weight=1.0, deform_fn=None):
    """Crisp beveled box/slab for armor plates, stone blocks, timber posts, patches, and crates."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel > 0.0 and min(sx, sy, sz) > bevel * 2.2:
        bmesh.ops.bevel(
            bm,
            geom=bm.edges[:],
            offset=float(bevel),
            segments=int(bevel_segs),
            affect="EDGES",
            clamp_overlap=True,
        )
    if deform_fn is not None:
        for v in bm.verts:
            v.co = Vector(deform_fn(v.co))
    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, outline_weight=outline_weight)


def make_cylinder(name, mat, loc=(0.0, 0.0, 0.0), r_bot=0.08, r_top=0.08, depth=0.3, rot=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0), segs=16, cap=True, bevel=0.0, outline_weight=1.0):
    """Cylinder, tapered cone, post, spike, or shield disc centered at `loc` along local Z."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap,
        cap_tris=False,
        segments=int(segs),
        radius1=float(r_bot),
        radius2=float(r_top),
        depth=float(depth),
    )
    if bevel > 0.0 and cap and depth > bevel * 2.5:
        cap_edges = [
            e for e in bm.edges
            if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4 and abs(abs(e.verts[0].co.z) - depth * 0.5) < 1e-3
        ]
        if cap_edges:
            bmesh.ops.bevel(
                bm,
                geom=cap_edges,
                offset=float(bevel),
                segments=2,
                affect="EDGES",
                clamp_overlap=True,
            )
    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, scale=scale, outline_weight=outline_weight)


def _catmull_rom_resample(points, subdivs):
    """Smoothly resample a 3D polyline via centripetal Catmull-Rom interpolation."""
    pts = [Vector(p) for p in points]
    if subdivs <= 0 or len(pts) < 3:
        return pts
    out = []
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(n - 1, i + 2)]
        steps = subdivs + 1
        for s in range(steps):
            t = s / float(steps)
            t2 = t * t
            t3 = t2 * t
            q = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(q)
    out.append(pts[-1].copy())
    return out


def make_tube(
    name,
    mat,
    points,
    radii,
    segs=12,
    closed=False,
    cap_ends=True,
    scale_xy=(1.0, 1.0),
    smooth_subdivs=0,
    loc=(0.0, 0.0, 0.0),
    rot=(0.0, 0.0, 0.0),
    outline_weight=1.0,
    deform_fn=None,
):
    """
    Sweep an elliptical cross-section along a 3D polyline with twist-free parallel-transport frames.
    - `radii`: float, list matching `points`, or callable `fn(t) -> float` for `t in [0, 1]`.
    - `smooth_subdivs > 0`: applies smooth Catmull-Rom curve interpolation before sweeping.
    Perfect for tails, tentacles, necks, snakes, horns, trunks, claws, whiskers, and limbs!
    """
    raw_pts = [Vector(p) for p in points]
    pts = _catmull_rom_resample(raw_pts, smooth_subdivs) if (smooth_subdivs > 0 and not closed) else raw_pts
    n = len(pts)
    if n < 2:
        raise ValueError(f"make_tube('{name}') needs at least 2 points")

    if callable(radii):
        rads = [float(radii(i / max(1, n - 1))) for i in range(n)]
    elif isinstance(radii, (int, float)):
        rads = [float(radii)] * n
    else:
        src_r = [float(r) for r in radii]
        if len(src_r) == n:
            rads = src_r
        else:
            rads = []
            for i in range(n):
                u = (i / max(1, n - 1)) * (len(src_r) - 1)
                k = min(len(src_r) - 2, int(u))
                frac = u - k
                rads.append(src_r[k] * (1.0 - frac) + src_r[k + 1] * frac)

    tangents = []
    for i in range(n):
        if closed:
            t = pts[(i + 1) % n] - pts[(i - 1) % n]
        elif i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        tangents.append(t.normalized() if t.length > 1e-6 else Vector((0.0, 0.0, 1.0)))

    t0 = tangents[0]
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    n_vec = t0.cross(ref).normalized()
    b_vec = t0.cross(n_vec).normalized()

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rings = []
    uv_map = {}

    for i in range(n):
        ti = tangents[i]
        if i > 0:
            rot_q = tangents[i - 1].rotation_difference(ti)
            n_vec = (rot_q @ n_vec).normalized()
            b_vec = ti.cross(n_vec).normalized()
        r = max(0.001, rads[i])
        v_t = i / float(max(1, n - 1))
        ring = []
        for s in range(segs):
            ang = math.tau * s / segs
            offset = n_vec * (math.cos(ang) * r * scale_xy[0]) + b_vec * (math.sin(ang) * r * scale_xy[1])
            p = pts[i] + offset
            if deform_fn is not None:
                p = Vector(deform_fn(p, v_t, ang))
            v = bm.verts.new(p)
            ring.append(v)
            uv_map[v] = (s / float(segs), v_t)
        rings.append(ring)

    def _face(vs):
        try:
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_layer].uv = uv_map.get(lp.vert, (0.5, 0.5))
        except ValueError:
            pass

    seg_count = n if closed else n - 1
    for i in range(seg_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for s in range(segs):
            s2 = (s + 1) % segs
            _face((r0[s], r0[s2], r1[s2], r1[s]))

    if not closed and cap_ends:
        v_start = bm.verts.new(pts[0])
        v_end = bm.verts.new(pts[-1])
        uv_map[v_start] = (0.5, 0.0)
        uv_map[v_end] = (0.5, 1.0)
        for s in range(segs):
            s2 = (s + 1) % segs
            _face((rings[0][s2], rings[0][s], v_start))
            _face((rings[-1][s], rings[-1][s2], v_end))

    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, outline_weight=outline_weight, weld_dist=0.0004)


def make_lathe(
    name,
    mat,
    profile_rz,
    loc=(0.0, 0.0, 0.0),
    rot=(0.0, 0.0, 0.0),
    segs=24,
    sx=1.0,
    sy=1.0,
    cap_bottom=True,
    cap_top=True,
    angle_start=0.0,
    angle_end=math.tau,
    deform_fn=None,
    outline_weight=1.0,
):
    """Revolve `[(r, z), ...]` around local Z. Ideal for burlap sacks, bells, domes, robes, shells, mantles."""
    bm = bmesh.new()
    full_circle = abs((angle_end - angle_start) - math.tau) < 1e-4
    n_u = segs if full_circle else segs + 1
    rings = []
    for (r, z) in profile_rz:
        ring = []
        for i in range(n_u):
            t = i / float(segs)
            ang = angle_start + (angle_end - angle_start) * t
            p = Vector((math.cos(ang) * r * sx, math.sin(ang) * r * sy, z))
            if deform_fn is not None:
                p = Vector(deform_fn(p.x, p.y, p.z, ang))
            ring.append(bm.verts.new(p))
        rings.append(ring)

    for j in range(len(rings) - 1):
        r0, r1 = rings[j], rings[j + 1]
        for i in range(segs):
            i2 = (i + 1) % segs if full_circle else i + 1
            try:
                bm.faces.new((r0[i], r0[i2], r1[i2], r1[i]))
            except ValueError:
                pass

    if full_circle:
        if cap_bottom and profile_rz[0][0] > 1e-4:
            cb = Vector((0.0, 0.0, profile_rz[0][1]))
            if deform_fn is not None:
                cb = Vector(deform_fn(0.0, 0.0, profile_rz[0][1], 0.0))
            vb = bm.verts.new(cb)
            for i in range(segs):
                i2 = (i + 1) % segs
                try:
                    bm.faces.new((rings[0][i2], rings[0][i], vb))
                except ValueError:
                    pass
        if cap_top and profile_rz[-1][0] > 1e-4:
            ct = Vector((0.0, 0.0, profile_rz[-1][1]))
            if deform_fn is not None:
                ct = Vector(deform_fn(0.0, 0.0, profile_rz[-1][1], 0.0))
            vt = bm.verts.new(ct)
            for i in range(segs):
                i2 = (i + 1) % segs
                try:
                    bm.faces.new((rings[-1][i], rings[-1][i2], vt))
                except ValueError:
                    pass

    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, outline_weight=outline_weight, weld_dist=0.0005)


def make_extruded_poly(
    name,
    mat,
    pts_2d,
    depth=0.036,
    plane="XZ",
    loc=(0.0, 0.0, 0.0),
    rot=(0.0, 0.0, 0.0),
    bevel=0.006,
    deform_fn=None,
    outline_weight=1.0,
):
    """
    Extrude a 2D polygon (`pts_2d`) along the plane's normal axis with clean bevel & optional bend.
    - `plane="XZ"`: polygon in `(x, z)`, extruded along `Y in [-depth/2, +depth/2]`.
    - `plane="XY"`: polygon in `(x, y)`, extruded along `Z in [-depth/2, +depth/2]`.
    - `plane="YZ"`: polygon in `(y, z)`, extruded along `X in [-depth/2, +depth/2]`.
    """
    bm = bmesh.new()
    hd = float(depth) * 0.5
    pts = [(float(a), float(b)) for (a, b) in pts_2d]
    n = len(pts)
    if n < 3:
        raise ValueError(f"make_extruded_poly('{name}') requires >= 3 points")

    def _to_3d(a, b, s):
        if plane == "XY":
            return Vector((a, b, s))
        if plane == "YZ":
            return Vector((s, a, b))
        return Vector((a, s, b))

    front_vs = [bm.verts.new(_to_3d(a, b, -hd)) for (a, b) in pts]
    back_vs = [bm.verts.new(_to_3d(a, b, +hd)) for (a, b) in pts]

    # Use Blender's ear-clipping triangulation on concave 2D polygons (works for star, tufts, wings, crests!)
    f_front = bm.faces.new(front_vs)
    f_back = bm.faces.new(list(reversed(back_vs)))
    side_faces = []
    for i in range(n):
        i2 = (i + 1) % n
        side_faces.append(bm.faces.new((front_vs[i2], front_vs[i], back_vs[i], back_vs[i2])))
    bmesh.ops.triangulate(bm, faces=[f_front, f_back])

    if bevel > 0.0 and depth > bevel * 2.2:
        rim_edges = []
        for e in bm.edges:
            if len(e.link_faces) == 2:
                if plane == "XY":
                    same_side = abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4 and abs(abs(e.verts[0].co.z) - hd) < 1e-3
                elif plane == "YZ":
                    same_side = abs(e.verts[0].co.x - e.verts[1].co.x) < 1e-4 and abs(abs(e.verts[0].co.x) - hd) < 1e-3
                else:
                    same_side = abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-4 and abs(abs(e.verts[0].co.y) - hd) < 1e-3
                if same_side:
                    rim_edges.append(e)
        if rim_edges:
            bmesh.ops.bevel(
                bm,
                geom=rim_edges,
                offset=float(bevel),
                segments=2,
                affect="EDGES",
                clamp_overlap=True,
            )

    if deform_fn is not None:
        for v in bm.verts:
            v.co = Vector(deform_fn(v.co.x, v.co.y, v.co.z))

    return finish_bmesh(bm, name, mat, loc=loc, rot=rot, outline_weight=outline_weight)


def mb_ell(co, radius, sx=1.0, sy=1.0, sz=1.0, rot=(0.0, 0.0, 0.0), neg=False, stiff=2.0):
    return ("ell", co, radius, sx, sy, sz, rot, neg, stiff)


def mb_cap(p0, p1, radius, stiff=2.2):
    return ("cap", p0, p1, radius, stiff)


def make_metaball_mesh(
    name,
    mat,
    elements,
    resolution=0.022,
    threshold=0.55,
    smooth_iters=2,
    target_tris=1400,
    ground_flatten_z=None,
    outline_weight=1.0,
):
    """Build a seamless sculpted organic mesh from metaball `mb_ell(...)` / `mb_cap(...)` primitives."""
    mb = bpy.data.metaballs.new(f"{name}_MB")
    mb.resolution = float(resolution)
    mb.render_resolution = float(resolution)
    mb.threshold = float(threshold)

    for el_spec in elements:
        kind = el_spec[0]
        if kind == "ell":
            _, co, radius, sx, sy, sz, rot, neg, stiff = el_spec
            el = mb.elements.new(type="ELLIPSOID")
            el.co = co
            el.radius = float(radius)
            el.size_x = float(sx)
            el.size_y = float(sy)
            el.size_z = float(sz)
            el.rotation = Euler(rot, "XYZ").to_quaternion()
            el.use_negative = bool(neg)
            el.stiffness = float(stiff)
        elif kind == "cap":
            _, p0, p1, radius, stiff = el_spec
            v0, v1 = Vector(p0), Vector(p1)
            diff = v1 - v0
            el = mb.elements.new(type="CAPSULE")
            el.co = (v0 + v1) * 0.5
            el.radius = float(radius)
            el.size_x = diff.length * 0.5
            el.stiffness = float(stiff)
            if diff.length > 1e-5:
                el.rotation = Vector((1.0, 0.0, 0.0)).rotation_difference(diff.normalized())

    mb_obj = bpy.data.objects.new(f"{name}_MB_Obj", mb)
    bpy.context.scene.collection.objects.link(mb_obj)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = mb_obj
    mb_obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.name = name

    if smooth_iters > 0:
        ms = obj.modifiers.new("Smooth", "SMOOTH")
        ms.factor = 0.48
        ms.iterations = int(smooth_iters)
        bpy.ops.object.modifier_apply(modifier="Smooth")
    if target_tris and len(obj.data.polygons) > target_tris:
        md = obj.modifiers.new("Decimate", "DECIMATE")
        md.decimate_type = "COLLAPSE"
        md.ratio = min(1.0, float(target_tris) / max(1, len(obj.data.polygons)))
        bpy.ops.object.modifier_apply(modifier="Decimate")

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0018)
    if ground_flatten_z is not None and len(bm.verts) > 0:
        min_z = min(v.co.z for v in bm.verts)
        shift = float(ground_flatten_z) - min_z
        for v in bm.verts:
            v.co.z += shift
            if v.co.z < float(ground_flatten_z) + 0.014:
                v.co.z = float(ground_flatten_z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    _ensure_bm_uv(bm)
    bm.to_mesh(obj.data)
    bm.free()

    if mat is not None:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    bake_smooth_normals_and_weight(obj, outline_weight=outline_weight)
    return obj


# ============================================================================
# 3. EXPRESSIVE ANATOMY & DETAIL HELPERS (EYES, HORNS, WINGS, SYMMETRY, POLYS)
# ============================================================================

def star_pts(outer_r, inner_r, tips=5, rot_offset=math.pi / 2.0):
    pts = []
    for i in range(tips * 2):
        ang = rot_offset + math.pi * i / tips
        r = outer_r if i % 2 == 0 else inner_r
        pts.append((math.cos(ang) * r, math.sin(ang) * r))
    return pts


def diamond_pts(rx=0.06, rz=0.10):
    return [(0.0, rz), (rx, 0.0), (0.0, -rz), (-rx, 0.0)]


def make_horn_or_fang(name, mat, base_loc, tip_offset, base_r=0.042, tip_r=0.004, curve_mid=(0.0, 0.0, 0.05), segs=10, steps=8, outline_weight=0.95):
    """Build a smoothly curved tapered horn, fang, tusk, claw, or quill from `base_loc`."""
    p0 = Vector(base_loc)
    p2 = p0 + Vector(tip_offset)
    p1 = (p0 + p2) * 0.5 + Vector(curve_mid)
    pts = []
    rads = []
    for i in range(steps + 1):
        t = i / float(steps)
        c = ((1.0 - t) ** 2) * p0 + 2.0 * (1.0 - t) * t * p1 + (t ** 2) * p2
        r = base_r * ((1.0 - t) ** 1.15) + tip_r * t
        pts.append(c)
        rads.append(max(0.002, r))
    return make_tube(name, mat, pts, rads, segs=segs, cap_ends=True, outline_weight=outline_weight)


def make_eye_set(
    prefix,
    mats,
    left_loc=(0.13, -0.26, 0.96),
    right_loc=None,
    radius=0.062,
    style="standard",
    brow=False,
    brow_angle_deg=15.0,
    highlight=True,
    look_dir=(0.0, -1.0, 0.0),
    sclera_outline=0.45,
    cyclops=False,
):
    """
    Build razor-sharp 2D-cel 3D eyes (`Mat_EyeWhite`, `Mat_EyeIris`, `Mat_EyePupil`, `Mat_EyeHighlight`, `Mat_Ink`).
    Pupils/irises/highlights/brows use `outline_weight=0.0` so interior faces stay ultra-clean!
    - `style`: `"standard"` | `"slit"` | `"angry"` | `"sleepy"` | `"glow"` | `"button"` | `"dot"`
    """
    objs = []
    fwd = Vector(look_dir).normalized()
    # Local +Z of cylinder/disc aligned to `fwd`
    rot_q = Vector((0.0, 0.0, 1.0)).rotation_difference(fwd)
    rot_e = rot_q.to_euler("XYZ")
    right_axis = (rot_q @ Vector((1.0, 0.0, 0.0))).normalized()
    up_axis = (rot_q @ Vector((0.0, 1.0, 0.0))).normalized()

    if cyclops:
        centers = [("C", Vector(left_loc), 0.0)]
    else:
        l_vec = Vector(left_loc)
        r_vec = Vector(right_loc) if right_loc is not None else Vector((-l_vec.x, l_vec.y, l_vec.z))
        centers = [("L", l_vec, +1.0), ("R", r_vec, -1.0)]

    mat_white = mats.get("Mat_EyeWhite") or make_material("Mat_EyeWhite", "#FFFFFF")
    mat_iris = mats.get("Mat_EyeIris") or mats.get("Mat_Accent") or make_material("Mat_EyeIris", "#F59E0B")
    mat_pupil = mats.get("Mat_EyePupil") or make_material("Mat_EyePupil", "#1A120E")
    mat_hi = mats.get("Mat_EyeHighlight") or make_material("Mat_EyeHighlight", "#FFFFFF")
    mat_ink = mats.get("Mat_Ink") or make_material("Mat_Ink", MOCHI_INK)
    mat_glow = mats.get("Mat_Glow") or mat_iris

    for tag, center, side in centers:
        # Subtle outward yaw on side-set eyes when non-cyclops
        eye_fwd = fwd
        if not cyclops and abs(center.x) > 0.04:
            eye_fwd = (fwd + Vector((side * 0.16, 0.0, 0.0))).normalized()
        eq = Vector((0.0, 0.0, 1.0)).rotation_difference(eye_fwd)
        ee = eq.to_euler("XYZ")
        er = (eq @ Vector((1.0, 0.0, 0.0))).normalized()
        eu = (eq @ Vector((0.0, 1.0, 0.0))).normalized()

        if style == "dot":
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Dot_{tag}",
                    mat_pupil,
                    loc=center + eye_fwd * 0.008,
                    r=radius * 0.72,
                    scale=(1.0, 1.0, 0.48),
                    rot=ee,
                    segs=14,
                    rings=10,
                    outline_weight=0.0,
                )
            )
            if highlight:
                objs.append(
                    make_uv_sphere(
                        f"{prefix}_Hi_{tag}",
                        mat_hi,
                        loc=center + eye_fwd * (0.008 + radius * 0.36) - er * (radius * 0.22) + eu * (radius * 0.24),
                        r=radius * 0.24,
                        scale=(1.0, 1.0, 0.45),
                        rot=ee,
                        segs=10,
                        rings=8,
                        outline_weight=0.0,
                    )
                )
        elif style == "button":
            # Stitched X-button / dummy eye
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Btn_{tag}",
                    mat_white,
                    loc=center + eye_fwd * 0.005,
                    r=radius,
                    scale=(1.0, 1.0, 0.38),
                    rot=ee,
                    segs=16,
                    rings=10,
                    outline_weight=sclera_outline,
                )
            )
            for ang_d in (45.0, -45.0):
                xq = eq @ Quaternion((0.0, 0.0, 1.0), math.radians(ang_d))
                objs.append(
                    make_box(
                        f"{prefix}_X_{tag}_{int(ang_d)}",
                        mat_ink,
                        loc=center + eye_fwd * (0.008 + radius * 0.34),
                        size=(radius * 1.25, radius * 0.26, radius * 0.16),
                        rot=xq.to_euler("XYZ"),
                        bevel=0.002,
                        outline_weight=0.0,
                    )
                )
        elif style == "glow":
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Glow_{tag}",
                    mat_glow,
                    loc=center + eye_fwd * 0.008,
                    r=radius,
                    scale=(1.12, 0.76, 0.40),
                    rot=ee,
                    segs=14,
                    rings=10,
                    outline_weight=0.0,
                )
            )
        elif style == "sleepy":
            # Curved closed/half-closed sleepy eyelid bar
            objs.append(
                make_box(
                    f"{prefix}_SleepLid_{tag}",
                    mat_ink,
                    loc=center + eye_fwd * 0.010,
                    size=(radius * 1.85, radius * 0.34, radius * 0.22),
                    rot=ee,
                    bevel=0.004,
                    outline_weight=0.0,
                )
            )
        else:
            # Sclera + Iris + Pupil + Catchlight
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Sclera_{tag}",
                    mat_white,
                    loc=center + eye_fwd * 0.004,
                    r=radius,
                    scale=(1.0, 1.04, 0.36),
                    rot=ee,
                    segs=12,
                    rings=8,
                    outline_weight=sclera_outline,
                )
            )
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Iris_{tag}",
                    mat_iris,
                    loc=center + eye_fwd * (0.004 + radius * 0.26),
                    r=radius * 0.72,
                    scale=(1.0, 1.0, 0.30),
                    rot=ee,
                    segs=12,
                    rings=6,
                    outline_weight=0.0,
                )
            )
            pupil_sx = 0.42 if style == "slit" else 0.98
            pupil_sy = 1.18 if style == "slit" else 0.98
            objs.append(
                make_uv_sphere(
                    f"{prefix}_Pupil_{tag}",
                    mat_pupil,
                    loc=center + eye_fwd * (0.004 + radius * 0.39),
                    r=radius * 0.44,
                    scale=(pupil_sx, pupil_sy, 0.28),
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
                        loc=center + eye_fwd * (0.004 + radius * 0.48) - er * (radius * 0.26) + eu * (radius * 0.26),
                        r=radius * 0.22,
                        scale=(1.0, 1.0, 0.28),
                        rot=ee,
                        segs=8,
                        rings=6,
                        outline_weight=0.0,
                    )
                )

        if brow or style == "angry":
            ang = math.radians(brow_angle_deg) * (side if not cyclops else 0.0)
            bq = eq @ Quaternion((0.0, 0.0, 1.0), ang)
            objs.append(
                make_box(
                    f"{prefix}_Brow_{tag}",
                    mat_ink,
                    loc=center + eu * (radius * 0.88) + eye_fwd * (radius * 0.42),
                    size=(radius * 2.15, radius * 0.34, radius * 0.24),
                    rot=bq.to_euler("XYZ"),
                    bevel=0.0,
                    outline_weight=0.0,
                )
            )

    return objs


def make_wing_pair(
    prefix,
    mat_wing,
    root_x=0.22,
    root_y=0.05,
    root_z=0.78,
    span=0.64,
    chord=0.34,
    style="feather",
    sweep_back=0.14,
    arch_z=0.10,
    thickness=0.038,
):
    """
    Build matched sculpted left & right 3D wings (`style`: 'feather' | 'bat' | 'moth' | 'bee' | 'dragon').
    Returns `(wing_l_obj, wing_r_obj)` ready to skin onto `Wing_L_0/1` and `Wing_R_0/1`.
    """
    if style == "bat" or style == "dragon":
        pts = [
            (0.0, 0.08 * chord),
            (0.32 * span, 0.56 * chord),
            (0.68 * span, 0.62 * chord),
            (1.00 * span, 0.42 * chord),
            (0.84 * span, -0.05 * chord),
            (0.72 * span, -0.44 * chord),
            (0.54 * span, -0.18 * chord),
            (0.36 * span, -0.48 * chord),
            (0.18 * span, -0.22 * chord),
            (0.0, -0.34 * chord),
        ]
    elif style == "moth":
        pts = [
            (0.0, 0.14 * chord),
            (0.36 * span, 0.64 * chord),
            (0.84 * span, 0.68 * chord),
            (1.00 * span, 0.32 * chord),
            (0.82 * span, -0.02 * chord),
            (0.74 * span, -0.48 * chord),
            (0.42 * span, -0.62 * chord),
            (0.14 * span, -0.42 * chord),
            (0.0, -0.18 * chord),
        ]
    elif style == "bee":
        pts = [
            (0.0, 0.05 * chord),
            (0.28 * span, 0.44 * chord),
            (0.72 * span, 0.48 * chord),
            (1.00 * span, 0.22 * chord),
            (0.92 * span, -0.16 * chord),
            (0.55 * span, -0.34 * chord),
            (0.18 * span, -0.22 * chord),
            (0.0, -0.08 * chord),
        ]
    else:  # feather
        pts = [
            (0.0, 0.18 * chord),
            (0.34 * span, 0.48 * chord),
            (0.76 * span, 0.44 * chord),
            (1.00 * span, 0.24 * chord),
            (0.90 * span, 0.02 * chord),
            (0.96 * span, -0.10 * chord),
            (0.74 * span, -0.22 * chord),
            (0.78 * span, -0.32 * chord),
            (0.48 * span, -0.36 * chord),
            (0.22 * span, -0.30 * chord),
            (0.0, -0.22 * chord),
        ]

    def _deform_wing(x, y, z, side=1.0):
        u = max(0.0, min(1.0, abs(x) / max(1e-4, span)))
        y_sweep = y + sweep_back * (u ** 1.35)
        z_curve = z + arch_z * math.sin(u * math.pi * 0.85)
        # Taper thickness cleanly toward outer wingtip
        y_taper = y_sweep
        return (x * side, y_taper, z_curve)

    w_l = make_extruded_poly(
        f"{prefix}_Wing_L",
        mat_wing,
        pts,
        depth=thickness,
        plane="XZ",
        loc=(+root_x, root_y, root_z),
        bevel=min(0.008, thickness * 0.28),
        deform_fn=lambda x, y, z: _deform_wing(x, y, z, +1.0),
        outline_weight=root_fade_weight((+root_x, root_y, root_z), inner_r=0.03, outer_r=0.12),
    )
    w_r = mirror_x(w_l, f"{prefix}_Wing_R")
    return w_l, w_r


def mirror_x(obj, new_name=None):
    """Duplicate a baked world-space mesh mirrored across X=0 with clean normals & SmoothNormal."""
    name = new_name or (obj.name.replace("_L", "_R") if "_L" in obj.name else f"{obj.name}_R")
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for v in bm.verts:
        v.co.x = -v.co.x
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    dup = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(dup)
    for m in obj.data.materials:
        dup.data.materials.append(m)

    # Preserve outline weights from source object!
    src_col = obj.data.color_attributes.get("SmoothNormal")
    if src_col and len(src_col.data) == len(mesh.vertices):
        weights = [src_col.data[i].color[3] for i in range(len(mesh.vertices))]
        idx_map = {i: weights[i] for i in range(len(weights))}
        bake_smooth_normals_and_weight(dup, outline_weight=1.0)
        dst_col = dup.data.color_attributes.get("SmoothNormal")
        if dst_col:
            for i in range(len(mesh.vertices)):
                c = dst_col.data[i].color
                dst_col.data[i].color = (c[0], c[1], c[2], idx_map[i])
    else:
        bake_smooth_normals_and_weight(dup, outline_weight=1.0)
    return dup


def join_objects(objs, name):
    """Join a list of mesh objects cleanly while preserving materials and SmoothNormal weights."""
    valid = [o for o in objs if o is not None and o.type == "MESH"]
    if not valid:
        raise ValueError(f"join_objects('{name}'): no valid mesh objects")
    if len(valid) == 1:
        valid[0].name = name
        return valid[0]

    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


# ============================================================================
# 4. MODULAR ARMATURE TEMPLATES (ALL 10 BODY PLANS) + SKINNING HELPERS
# ============================================================================

def _default_skeleton_spec(body_plan, hover=False):
    """Return ordered list of `(bone_name, parent_name, head_xyz, tail_xyz)` for a body plan."""
    plan = BODY_PLAN_ALIASES.get(body_plan, body_plan)
    z0 = 0.24 if hover else 0.0

    if plan == "biped_chibi":
        return [
            ("Root", None, (0.0, 0.0, z0), (0.0, 0.0, z0 + 0.16)),
            ("Pelvis", "Root", (0.0, 0.0, z0 + 0.22), (0.0, 0.0, z0 + 0.44)),
            ("Spine", "Pelvis", (0.0, 0.0, z0 + 0.44), (0.0, 0.0, z0 + 0.74)),
            ("Head", "Spine", (0.0, 0.0, z0 + 0.74), (0.0, 0.0, z0 + 1.24)),
            ("Ear_L", "Head", (+0.18, 0.0, z0 + 1.18), (+0.26, 0.02, z0 + 1.44)),
            ("Ear_R", "Head", (-0.18, 0.0, z0 + 1.18), (-0.26, 0.02, z0 + 1.44)),
            ("Arm_L", "Spine", (+0.28, -0.02, z0 + 0.64), (+0.48, -0.10, z0 + 0.46)),
            ("Arm_R", "Spine", (-0.28, -0.02, z0 + 0.64), (-0.48, -0.10, z0 + 0.46)),
            ("Leg_L", "Pelvis", (+0.16, 0.0, z0 + 0.22), (+0.18, -0.04, z0 + 0.02)),
            ("Leg_R", "Pelvis", (-0.16, 0.0, z0 + 0.22), (-0.18, -0.04, z0 + 0.02)),
            ("Tail_0", "Pelvis", (0.0, +0.20, z0 + 0.26), (0.0, +0.38, z0 + 0.30)),
            ("Tail_1", "Tail_0", (0.0, +0.38, z0 + 0.30), (0.0, +0.56, z0 + 0.40)),
            ("Tail_2", "Tail_1", (0.0, +0.56, z0 + 0.40), (0.0, +0.70, z0 + 0.56)),
        ]

    if plan == "quadruped":
        return [
            ("Root", None, (0.0, 0.0, z0), (0.0, 0.0, z0 + 0.16)),
            ("Pelvis", "Root", (0.0, +0.24, z0 + 0.46), (0.0, +0.06, z0 + 0.48)),
            ("Spine", "Pelvis", (0.0, +0.06, z0 + 0.48), (0.0, -0.14, z0 + 0.52)),
            ("Chest", "Spine", (0.0, -0.14, z0 + 0.52), (0.0, -0.32, z0 + 0.60)),
            ("Neck", "Chest", (0.0, -0.32, z0 + 0.60), (0.0, -0.44, z0 + 0.78)),
            ("Head", "Neck", (0.0, -0.44, z0 + 0.78), (0.0, -0.70, z0 + 0.88)),
            ("Jaw", "Head", (0.0, -0.52, z0 + 0.72), (0.0, -0.72, z0 + 0.68)),
            ("Ear_L", "Head", (+0.16, -0.44, z0 + 0.96), (+0.22, -0.40, z0 + 1.18)),
            ("Ear_R", "Head", (-0.16, -0.44, z0 + 0.96), (-0.22, -0.40, z0 + 1.18)),
            ("Trunk_0", "Head", (0.0, -0.68, z0 + 0.76), (0.0, -0.86, z0 + 0.58)),
            ("Trunk_1", "Trunk_0", (0.0, -0.86, z0 + 0.58), (0.0, -0.96, z0 + 0.44)),
            ("Leg_FL", "Chest", (+0.20, -0.24, z0 + 0.46), (+0.22, -0.26, z0 + 0.02)),
            ("Leg_FR", "Chest", (-0.20, -0.24, z0 + 0.46), (-0.22, -0.26, z0 + 0.02)),
            ("Leg_BL", "Pelvis", (+0.20, +0.26, z0 + 0.44), (+0.22, +0.26, z0 + 0.02)),
            ("Leg_BR", "Pelvis", (-0.20, +0.26, z0 + 0.44), (-0.22, +0.26, z0 + 0.02)),
            ("Tail_0", "Pelvis", (0.0, +0.36, z0 + 0.50), (0.0, +0.56, z0 + 0.58)),
            ("Tail_1", "Tail_0", (0.0, +0.56, z0 + 0.58), (0.0, +0.74, z0 + 0.72)),
            ("Tail_2", "Tail_1", (0.0, +0.74, z0 + 0.72), (0.0, +0.86, z0 + 0.88)),
        ]

    if plan == "winged":
        zh = 0.28 if hover else 0.0
        return [
            ("Root", None, (0.0, 0.0, zh), (0.0, 0.0, zh + 0.16)),
            ("Pelvis", "Root", (0.0, 0.02, zh + 0.34), (0.0, 0.0, zh + 0.54)),
            ("Spine", "Pelvis", (0.0, 0.0, zh + 0.54), (0.0, -0.04, zh + 0.78)),
            ("Head", "Spine", (0.0, -0.04, zh + 0.78), (0.0, -0.10, zh + 1.12)),
            ("Wing_L_0", "Spine", (+0.20, +0.02, zh + 0.70), (+0.52, +0.06, zh + 0.78)),
            ("Wing_L_1", "Wing_L_0", (+0.52, +0.06, zh + 0.78), (+0.86, +0.12, zh + 0.74)),
            ("Wing_R_0", "Spine", (-0.20, +0.02, zh + 0.70), (-0.52, +0.06, zh + 0.78)),
            ("Wing_R_1", "Wing_R_0", (-0.52, +0.06, zh + 0.78), (-0.86, +0.12, zh + 0.74)),
            ("Leg_L", "Pelvis", (+0.12, -0.02, zh + 0.30), (+0.14, -0.04, zh + 0.02)),
            ("Leg_R", "Pelvis", (-0.12, -0.02, zh + 0.30), (-0.14, -0.04, zh + 0.02)),
            ("Tail_0", "Pelvis", (0.0, +0.18, zh + 0.42), (0.0, +0.42, zh + 0.36)),
            ("Tail_1", "Tail_0", (0.0, +0.42, zh + 0.36), (0.0, +0.62, zh + 0.30)),
        ]

    if plan == "serpent":
        return [
            ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            ("Spine_0", "Root", (0.0, +0.10, 0.14), (0.0, +0.18, 0.36)),
            ("Spine_1", "Spine_0", (0.0, +0.18, 0.36), (0.0, +0.08, 0.64)),
            ("Spine_2", "Spine_1", (0.0, +0.08, 0.64), (0.0, -0.08, 0.92)),
            ("Spine_3", "Spine_2", (0.0, -0.08, 0.92), (0.0, -0.22, 1.12)),
            ("Head", "Spine_3", (0.0, -0.22, 1.12), (0.0, -0.46, 1.14)),
            ("Jaw", "Head", (0.0, -0.26, 1.04), (0.0, -0.44, 1.00)),
            ("Hood_L", "Spine_3", (+0.10, -0.10, 1.02), (+0.34, -0.06, 1.02)),
            ("Hood_R", "Spine_3", (-0.10, -0.10, 1.02), (-0.34, -0.06, 1.02)),
            ("Tail_0", "Spine_0", (+0.22, +0.02, 0.12), (+0.42, -0.10, 0.18)),
            ("Tail_1", "Tail_0", (+0.42, -0.10, 0.18), (+0.52, -0.04, 0.42)),
        ]

    if plan == "pincer_bug":
        return [
            ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.14)),
            ("Body", "Root", (0.0, +0.06, 0.32), (0.0, -0.22, 0.38)),
            ("Head", "Body", (0.0, -0.22, 0.38), (0.0, -0.44, 0.44)),
            ("Pincer_L_0", "Body", (+0.22, -0.18, 0.36), (+0.46, -0.34, 0.46)),
            ("Pincer_L_1", "Pincer_L_0", (+0.46, -0.34, 0.46), (+0.54, -0.56, 0.62)),
            ("Pincer_R_0", "Body", (-0.22, -0.18, 0.36), (-0.46, -0.34, 0.46)),
            ("Pincer_R_1", "Pincer_R_0", (-0.46, -0.34, 0.46), (-0.54, -0.56, 0.62)),
            ("Leg_L0", "Body", (+0.22, -0.10, 0.28), (+0.44, -0.16, 0.02)),
            ("Leg_L1", "Body", (+0.24, +0.06, 0.28), (+0.48, +0.06, 0.02)),
            ("Leg_L2", "Body", (+0.20, +0.22, 0.28), (+0.42, +0.30, 0.02)),
            ("Leg_R0", "Body", (-0.22, -0.10, 0.28), (-0.44, -0.16, 0.02)),
            ("Leg_R1", "Body", (-0.24, +0.06, 0.28), (-0.48, +0.06, 0.02)),
            ("Leg_R2", "Body", (-0.20, +0.22, 0.28), (-0.42, +0.30, 0.02)),
            ("Tail_0", "Body", (0.0, +0.24, 0.36), (0.0, +0.44, 0.60)),
            ("Tail_1", "Tail_0", (0.0, +0.44, 0.60), (0.0, +0.36, 0.88)),
            ("Tail_2", "Tail_1", (0.0, +0.36, 0.88), (0.0, +0.16, 1.04)),
            ("Tail_3", "Tail_2", (0.0, +0.16, 1.04), (0.0, -0.04, 1.02)),
            ("Wing_L", "Body", (+0.14, +0.04, 0.42), (+0.50, +0.20, 0.56)),
            ("Wing_R", "Body", (-0.14, +0.04, 0.42), (-0.50, +0.20, 0.56)),
        ]

    if plan == "cephalopod":
        zh = 0.24 if hover else 0.0
        spec = [
            ("Root", None, (0.0, 0.0, zh), (0.0, 0.0, zh + 0.16)),
            ("Mantle", "Root", (0.0, 0.0, zh + 0.56), (0.0, 0.0, zh + 1.18)),
        ]
        for k in range(8):
            ang = (k / 8.0) * math.tau + math.pi / 8.0
            ca, sa = math.cos(ang), math.sin(ang)
            r0, r1, r2 = 0.18, 0.42, 0.62
            spec.append((f"Tent_{k}_0", "Mantle", (ca * r0, sa * r0, zh + 0.52), (ca * r1, sa * r1, zh + 0.26)))
            spec.append((f"Tent_{k}_1", f"Tent_{k}_0", (ca * r1, sa * r1, zh + 0.26), (ca * r2, sa * r2, zh + 0.06)))
        return spec

    if plan == "boss_dragon":
        return [
            ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            ("Pelvis", "Root", (0.0, +0.16, 0.46), (0.0, +0.02, 0.54)),
            ("Spine", "Pelvis", (0.0, +0.02, 0.54), (0.0, -0.12, 0.72)),
            ("Chest", "Spine", (0.0, -0.12, 0.72), (0.0, -0.22, 0.90)),
            ("Neck_0", "Chest", (0.0, -0.22, 0.90), (0.0, -0.28, 1.14)),
            ("Neck_1", "Neck_0", (0.0, -0.28, 1.14), (0.0, -0.36, 1.32)),
            ("Head", "Neck_1", (0.0, -0.36, 1.32), (0.0, -0.68, 1.36)),
            ("Jaw", "Head", (0.0, -0.40, 1.24), (0.0, -0.64, 1.18)),
            ("Wing_L_0", "Chest", (+0.24, +0.02, 0.88), (+0.68, +0.18, 1.16)),
            ("Wing_L_1", "Wing_L_0", (+0.68, +0.18, 1.16), (+1.08, +0.28, 1.00)),
            ("Wing_R_0", "Chest", (-0.24, +0.02, 0.88), (-0.68, +0.18, 1.16)),
            ("Wing_R_1", "Wing_R_0", (-0.68, +0.18, 1.16), (-1.08, +0.28, 1.00)),
            ("Arm_L", "Chest", (+0.26, -0.18, 0.76), (+0.44, -0.38, 0.46)),
            ("Arm_R", "Chest", (-0.26, -0.18, 0.76), (-0.44, -0.38, 0.46)),
            ("Leg_L", "Pelvis", (+0.26, +0.12, 0.46), (+0.30, +0.02, 0.02)),
            ("Leg_R", "Pelvis", (-0.26, +0.12, 0.46), (-0.30, +0.02, 0.02)),
            ("Tail_0", "Pelvis", (0.0, +0.28, 0.42), (0.0, +0.58, 0.36)),
            ("Tail_1", "Tail_0", (0.0, +0.58, 0.36), (+0.16, +0.86, 0.38)),
            ("Tail_2", "Tail_1", (+0.16, +0.86, 0.38), (+0.34, +1.06, 0.54)),
            ("Tail_3", "Tail_2", (+0.34, +1.06, 0.54), (+0.44, +1.18, 0.72)),
        ]

    if plan == "boss_hydra":
        return [
            ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            ("Pelvis", "Root", (0.0, +0.14, 0.36), (0.0, 0.0, 0.50)),
            ("Spine", "Pelvis", (0.0, 0.0, 0.50), (0.0, -0.12, 0.68)),
            ("Chest", "Spine", (0.0, -0.12, 0.68), (0.0, -0.18, 0.84)),
            ("Neck_C_0", "Chest", (0.0, -0.14, 0.84), (0.0, -0.18, 1.14)),
            ("Neck_C_1", "Neck_C_0", (0.0, -0.18, 1.14), (0.0, -0.26, 1.40)),
            ("Head_C", "Neck_C_1", (0.0, -0.26, 1.40), (0.0, -0.54, 1.44)),
            ("Neck_L_0", "Chest", (+0.20, -0.12, 0.80), (+0.38, -0.16, 1.04)),
            ("Neck_L_1", "Neck_L_0", (+0.38, -0.16, 1.04), (+0.48, -0.26, 1.24)),
            ("Head_L", "Neck_L_1", (+0.48, -0.26, 1.24), (+0.52, -0.52, 1.24)),
            ("Neck_R_0", "Chest", (-0.20, -0.12, 0.80), (-0.38, -0.16, 1.04)),
            ("Neck_R_1", "Neck_R_0", (-0.38, -0.16, 1.04), (-0.48, -0.26, 1.24)),
            ("Head_R", "Neck_R_1", (-0.48, -0.26, 1.24), (-0.52, -0.52, 1.24)),
            ("Tail_0", "Pelvis", (0.0, +0.28, 0.32), (+0.18, +0.58, 0.28)),
            ("Tail_1", "Tail_0", (+0.18, +0.58, 0.28), (+0.42, +0.80, 0.38)),
            ("Tail_2", "Tail_1", (+0.42, +0.80, 0.38), (+0.62, +0.92, 0.56)),
        ]

    if plan == "boss_floating":
        zh = 0.24 if hover else 0.0
        return [
            ("Root", None, (0.0, 0.0, zh), (0.0, 0.0, zh + 0.16)),
            ("Body", "Root", (0.0, 0.0, zh + 0.46), (0.0, 0.0, zh + 0.88)),
            ("Head", "Body", (0.0, -0.02, zh + 0.88), (0.0, -0.06, zh + 1.24)),
            ("Arm_L", "Body", (+0.30, -0.04, zh + 0.78), (+0.58, -0.22, zh + 0.54)),
            ("Scythe", "Arm_L", (+0.58, -0.22, zh + 0.54), (+0.78, -0.34, zh + 1.12)),
            ("Arm_R", "Body", (-0.30, -0.04, zh + 0.78), (-0.58, -0.22, zh + 0.54)),
            ("Cloak_0", "Body", (0.0, +0.06, zh + 0.46), (0.0, +0.10, zh + 0.20)),
            ("Cloak_1", "Cloak_0", (0.0, +0.10, zh + 0.20), (0.0, +0.14, zh + 0.02)),
            ("Ring_Inner", "Body", (0.0, 0.0, zh + 0.66), (0.0, 0.0, zh + 0.86)),
            ("Ring_Outer", "Body", (0.0, 0.0, zh + 0.66), (0.0, 0.0, zh + 0.96)),
        ]

    if plan == "boss_golem":
        return [
            ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.18)),
            ("Pelvis", "Root", (0.0, 0.0, 0.44), (0.0, 0.0, 0.64)),
            ("Spine", "Pelvis", (0.0, 0.0, 0.64), (0.0, 0.0, 1.06)),
            ("Head", "Spine", (0.0, -0.02, 1.08), (0.0, -0.04, 1.44)),
            ("Core", "Spine", (0.0, -0.20, 0.86), (0.0, -0.26, 0.86)),
            ("Shoulder_L", "Spine", (+0.34, 0.0, 1.04), (+0.52, 0.0, 1.04)),
            ("Arm_L", "Shoulder_L", (+0.52, 0.0, 1.04), (+0.58, -0.14, 0.48)),
            ("Shoulder_R", "Spine", (-0.34, 0.0, 1.04), (-0.52, 0.0, 1.04)),
            ("Arm_R", "Shoulder_R", (-0.52, 0.0, 1.04), (-0.58, -0.14, 0.48)),
            ("Shard_L", "Spine", (+0.54, +0.14, 1.24), (+0.62, +0.14, 1.42)),
            ("Shard_R", "Spine", (-0.54, +0.14, 1.24), (-0.62, +0.14, 1.42)),
            ("Leg_L", "Pelvis", (+0.24, 0.0, 0.46), (+0.26, -0.04, 0.02)),
            ("Leg_R", "Pelvis", (-0.24, 0.0, 0.46), (-0.26, -0.04, 0.02)),
        ]

    raise ValueError(f"Unknown body_plan '{body_plan}'. Valid: {sorted(BODY_PLAN_ALIASES.keys())}")


def build_enemy_armature(body_plan="biped_chibi", name="EnemyArmature", joints=None, extra_bones=None, hover=False):
    """
    Create a modular Blender armature for any of the 10 enemy body plans.
    - `joints`: optional dict `{bone_name: (head_xyz, tail_xyz)}` overriding default bone positions!
    - `extra_bones`: optional list of `(bone_name, parent_name, head_xyz, tail_xyz)` for bespoke props.
    """
    joints = joints or {}
    spec = list(_default_skeleton_spec(body_plan, hover=hover))
    if extra_bones:
        spec.extend(extra_bones)

    arm_data = bpy.data.armatures.new(f"{name}_Data")
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for bname, parent_name, h_def, t_def in spec:
        head_co, tail_co = joints.get(bname, (h_def, t_def))
        hv, tv = Vector(head_co), Vector(tail_co)
        if (tv - hv).length < 1e-4:
            tv = hv + Vector((0.0, 0.0, 0.12))
        eb = arm_data.edit_bones.new(bname)
        eb.head = hv
        eb.tail = tv
        if parent_name and parent_name in ebones:
            eb.parent = ebones[parent_name]
            eb.use_connect = False
        ebones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"

    arm_obj["body_plan"] = BODY_PLAN_ALIASES.get(body_plan, body_plan)
    arm_obj["hover"] = bool(hover)
    return arm_obj


def _attach_armature_modifier(obj, arm_obj):
    obj.parent = arm_obj
    for m in list(obj.modifiers):
        if m.type == "ARMATURE":
            obj.modifiers.remove(m)
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    mod.use_vertex_groups = True


def bind_rigid(objs, arm_obj, bone_name):
    """Skin one mesh object (or list of mesh objects) rigidly 100% to `bone_name`."""
    if not isinstance(objs, (list, tuple)):
        objs = [objs]
    if bone_name not in arm_obj.data.bones:
        raise ValueError(f"Bone '{bone_name}' not found in armature '{arm_obj.name}'")
    for obj in objs:
        if obj is None or obj.type != "MESH":
            continue
        _attach_armature_modifier(obj, arm_obj)
        obj.vertex_groups.clear()
        vg = obj.vertex_groups.new(name=bone_name)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def _dist_point_to_segment(p, a, b):
    ab = b - a
    len2 = ab.length_squared
    if len2 < 1e-8:
        return (p - a).length, 0.0
    t = max(0.0, min(1.0, (p - a).dot(ab) / len2))
    proj = a + ab * t
    return (p - proj).length, t


def bind_chain(obj, arm_obj, bone_names, softness=0.22):
    """
    Smoothly skin a continuous mesh along an ordered bone chain (e.g. snake spine, tail, neck, tentacle).
    Clamps to top-4 bone weights per vertex and normalizes strictly to 1.0.
    """
    if obj is None or obj.type != "MESH":
        return
    segs = []
    for bn in bone_names:
        if bn not in arm_obj.data.bones:
            raise ValueError(f"Bone '{bn}' not found in armature '{arm_obj.name}'")
        b = arm_obj.data.bones[bn]
        segs.append((bn, b.head_local.copy(), b.tail_local.copy()))

    _attach_armature_modifier(obj, arm_obj)
    obj.vertex_groups.clear()
    vgs = {bn: obj.vertex_groups.new(name=bn) for bn, _, _ in segs}
    inv_s = 1.0 / max(1e-4, float(softness))

    for v in obj.data.vertices:
        p = v.co
        cands = []
        for bn, a, b in segs:
            d, _ = _dist_point_to_segment(p, a, b)
            w = math.exp(-((d * inv_s) ** 2))
            cands.append((bn, w))
        cands.sort(key=lambda pair: pair[1], reverse=True)
        top4 = cands[:4]
        tot = sum(w for _, w in top4)
        if tot < 1e-8:
            vgs[top4[0][0]].add([v.index], 1.0, "REPLACE")
        else:
            for bn, w in top4:
                nw = w / tot
                if nw > 1e-4:
                    vgs[bn].add([v.index], nw, "REPLACE")


def bind_auto_proximity(obj, arm_obj, bone_names=None, softness=0.18):
    """Smoothly skin `obj` to the closest bone segments (defaults to all non-Root bones)."""
    if bone_names is None:
        bone_names = [b.name for b in arm_obj.data.bones if b.name != "Root"]
    bind_chain(obj, arm_obj, bone_names, softness=softness)


def bind_by_fn(obj, arm_obj, weight_dict_fn):
    """Skin `obj` using a custom `fn(co: Vector) -> dict[bone_name, float]` (top-4 normalized)."""
    if obj is None or obj.type != "MESH":
        return
    _attach_armature_modifier(obj, arm_obj)
    obj.vertex_groups.clear()
    vgs = {}
    for v in obj.data.vertices:
        raw = weight_dict_fn(v.co)
        cands = [(bn, float(w)) for bn, w in raw.items() if float(w) > 1e-5]
        if not cands:
            continue
        cands.sort(key=lambda pair: pair[1], reverse=True)
        top4 = cands[:4]
        tot = sum(w for _, w in top4) or 1.0
        for bn, w in top4:
            if bn not in vgs:
                vgs[bn] = obj.vertex_groups.new(name=bn)
            vgs[bn].add([v.index], w / tot, "REPLACE")


# ============================================================================
# 5. UNIVERSAL 6-CLIP NLA ANIMATION BAKER (ALL 10 BODY PLANS + GROUND CLAMP)
# ============================================================================

def _set_world_rot(arm_obj, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    if bone_name not in arm_obj.pose.bones:
        return
    pb = arm_obj.pose.bones[bone_name]
    pb.rotation_mode = "QUATERNION"
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    r_world = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
    pb.rotation_quaternion = (m_rest.inverted() @ r_world @ m_rest).to_quaternion()


def _add_world_rot(arm_obj, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    if bone_name not in arm_obj.pose.bones:
        return
    pb = arm_obj.pose.bones[bone_name]
    pb.rotation_mode = "QUATERNION"
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    r_world = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
    q_delta = (m_rest.inverted() @ r_world @ m_rest).to_quaternion()
    pb.rotation_quaternion = (pb.rotation_quaternion @ q_delta).normalized()


def _set_world_loc(arm_obj, bone_name, dx=0.0, dy=0.0, dz=0.0):
    if bone_name not in arm_obj.pose.bones:
        return
    pb = arm_obj.pose.bones[bone_name]
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    pb.location = m_rest.inverted() @ Vector((dx, dy, dz))


def _add_world_loc(arm_obj, bone_name, dx=0.0, dy=0.0, dz=0.0):
    if bone_name not in arm_obj.pose.bones:
        return
    pb = arm_obj.pose.bones[bone_name]
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    pb.location = pb.location + (m_rest.inverted() @ Vector((dx, dy, dz)))


def _set_root_squash(arm_obj, sx, sy, sz=None):
    """Apply volume-preserving squash/stretch in world axes (`sx, sy` horizontal, `sz` vertical)."""
    if "Root" not in arm_obj.pose.bones:
        return
    if sz is None:
        sz = sy
        sy = sx
    # Root bone points straight along +Z so bone local Y == world +Z!
    arm_obj.pose.bones["Root"].scale = (float(sx), float(sz), float(sy))


def _reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.scale = (1.0, 1.0, 1.0)


def _set_action_linear(act):
    """Blender 5.3 layered Action + legacy fallback: set all keyframes LINEAR for clean glTF sampling."""
    fcurves = []
    if hasattr(act, "layers"):
        for layer in act.layers:
            for strip in layer.strips:
                if hasattr(strip, "channelbags"):
                    for cb in strip.channelbags:
                        fcurves.extend(cb.fcurves)
    elif hasattr(act, "fcurves"):
        fcurves.extend(act.fcurves)
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


def _smooth01(u):
    u = max(0.0, min(1.0, float(u)))
    return u * u * (3.0 - 2.0 * u)


def _bell(t, center, half_w):
    u = (t - center) / max(1e-4, half_w)
    return 0.0 if abs(u) >= 1.0 else 0.5 * (1.0 + math.cos(u * math.pi))


def _pose_by_plan(arm_obj, plan, clip, t, hover=False, anim_cfg=None):
    """
    Evaluate an expressive, body-plan-specific pose for clip in
    {'neutral', 'idle', 'windup', 'attack', 'hurt', 'defeat', 'sleepy'} at normalized `t in [0, 1]`.
    CRITICAL: Never translates any child bone (ONLY `Root` translates) -> 0.000m limb detachment!
    """
    cfg = anim_cfg or {}
    amp = float(cfg.get("amp", 1.0))
    flap_speed = float(cfg.get("flap_speed", 1.0))
    is_rigid_post = bool(cfg.get("rigid_post", False))  # e.g., Training Dummy post tilts from base!
    ph = t * math.tau
    b = math.sin(ph)
    b2 = math.sin(ph * 2.0)

    # Hover base bob
    if hover and clip in ("neutral", "idle", "sleepy"):
        bob = 0.035 * b if clip == "neutral" else (0.065 * b if clip == "idle" else 0.025 * b)
        _set_world_loc(arm_obj, "Root", dz=bob)

    # Shared envelope curves for combat clips (attack peaks cleanly at t = 0.50..0.58!)
    if clip == "windup":
        wu = _smooth01(min(1.0, t / 0.55)) * (1.0 - 0.15 * _smooth01(max(0.0, (t - 0.78) / 0.22)))
        quiv = math.sin(t * 14.0 * math.pi) * wu * 0.6
    elif clip == "attack":
        coil = _bell(t, 0.16, 0.16)
        # Sharp lunge peaking right across t=0.45..0.62 (audit captures t=0.55!)
        if t < 0.24:
            strike = 0.0
        elif t < 0.42:
            s = (t - 0.24) / 0.18
            strike = 1.0 - (1.0 - s) ** 3
        elif t < 0.64:
            strike = 1.0
        else:
            strike = 1.0 - _smooth01((t - 0.64) / 0.36)
    elif clip == "hurt":
        hit = 1.0 - (1.0 - min(1.0, t / 0.16)) ** 3 if t < 0.16 else (1.0 if t < 0.68 else 1.0 - _smooth01((t - 0.68) / 0.32))
        shake = math.sin(t * 16.0 * math.pi) * hit
    elif clip == "defeat":
        ko = _smooth01(min(1.0, t / 0.52))
        wobble = math.sin(t * 6.0 * math.pi) * (1.0 - ko) * 0.5

    # ------------------------------------------------------------------
    # PLAN: BIPED_CHIBI (and Training Dummy)
    # ------------------------------------------------------------------
    if plan == "biped_chibi":
        if clip == "neutral":
            _set_root_squash(arm_obj, 1.0 + 0.014 * b * amp, 1.0 + 0.014 * b * amp, 1.0 - 0.018 * b * amp)
            _set_world_rot(arm_obj, "Spine", rx_deg=1.5 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-1.8 * b * amp, ry_deg=2.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=3.0 * b * amp, ry_deg=-3.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=3.0 * b * amp, ry_deg=+3.0 * b * amp)
            _set_world_rot(arm_obj, "Ear_L", ry_deg=-4.0 * b * amp)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=+4.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=10.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=12.0 * math.sin(ph - 0.5) * amp)
        elif clip == "idle":
            _set_root_squash(arm_obj, 1.0 - 0.022 * b * amp, 1.0 - 0.022 * b * amp, 1.0 + 0.028 * b * amp)
            _set_world_rot(arm_obj, "Pelvis", ry_deg=3.5 * b * amp)
            _set_world_rot(arm_obj, "Spine", rx_deg=3.0 * abs(b) * amp, ry_deg=-4.5 * b * amp, rz_deg=3.5 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-3.0 * abs(b) * amp, ry_deg=7.5 * b * amp, rz_deg=-4.5 * b * amp)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-6.0 * b * amp, ry_deg=-7.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=+6.0 * b * amp, ry_deg=+7.0 * b * amp)
            _set_world_rot(arm_obj, "Ear_L", ry_deg=-7.0 * b2 * amp)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=+7.0 * b2 * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=16.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=16.0 * math.sin(ph - 0.55) * amp)
            _set_world_rot(arm_obj, "Tail_2", rz_deg=14.0 * math.sin(ph - 1.0) * amp)
        elif clip == "windup":
            _set_root_squash(arm_obj, 1.0 + 0.07 * wu, 1.0 + 0.07 * wu, 1.0 - 0.09 * wu)
            _set_world_loc(arm_obj, "Root", dy=0.0 if is_rigid_post else +0.06 * wu)
            _set_world_rot(arm_obj, "Spine", rx_deg=-14.0 * wu, rz_deg=+14.0 * wu + 2.5 * quiv)
            _set_world_rot(arm_obj, "Head", rx_deg=10.0 * wu, rz_deg=-10.0 * wu)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-18.0 * wu, ry_deg=-22.0 * wu, rz_deg=+28.0 * wu)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=+12.0 * wu, ry_deg=+16.0 * wu, rz_deg=-18.0 * wu)
            _set_world_rot(arm_obj, "Ear_L", rx_deg=-14.0 * wu)
            _set_world_rot(arm_obj, "Ear_R", rx_deg=-14.0 * wu)
        elif clip == "attack":
            _set_root_squash(arm_obj, 1.0 + 0.07 * coil - 0.04 * strike, 1.0 + 0.07 * coil - 0.04 * strike, 1.0 - 0.08 * coil + 0.06 * strike)
            _set_world_loc(arm_obj, "Root", dy=0.0 if is_rigid_post else (+0.05 * coil - 0.14 * strike), dz=0.0 if is_rigid_post else 0.06 * strike)
            if not is_rigid_post:
                _set_world_rot(arm_obj, "Pelvis", rx_deg=-8.0 * coil + 16.0 * strike, rz_deg=+14.0 * coil - 20.0 * strike)
            else:
                _set_world_rot(arm_obj, "Pelvis", rx_deg=-3.0 * coil + 5.0 * strike, rz_deg=+6.0 * coil - 10.0 * strike)
            _set_world_rot(arm_obj, "Spine", rx_deg=-12.0 * coil + 20.0 * strike, rz_deg=+10.0 * coil - 18.0 * strike)
            _set_world_rot(arm_obj, "Head", rx_deg=8.0 * coil - 14.0 * strike, rz_deg=+12.0 * strike)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-16.0 * coil - 24.0 * strike, ry_deg=-18.0 * coil + 12.0 * strike, rz_deg=+26.0 * coil - 48.0 * strike)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=+10.0 * coil + 14.0 * strike, ry_deg=+14.0 * coil - 12.0 * strike, rz_deg=-16.0 * coil - 24.0 * strike)
            if not is_rigid_post:
                _set_world_rot(arm_obj, "Leg_R", rx_deg=+20.0 * strike)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=-18.0 * strike, rz_deg=-24.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.020 * shake, dy=+0.09 * hit)
            _set_root_squash(arm_obj, 1.0 + 0.06 * hit, 1.0 + 0.06 * hit, 1.0 - 0.08 * hit)
            _set_world_rot(arm_obj, "Spine", rx_deg=-18.0 * hit, ry_deg=8.0 * shake)
            _set_world_rot(arm_obj, "Head", rx_deg=-14.0 * hit, ry_deg=-12.0 * hit + 6.0 * shake)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-32.0 * hit, ry_deg=-28.0 * hit)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-32.0 * hit, ry_deg=+28.0 * hit)
            _set_world_rot(arm_obj, "Ear_L", ry_deg=+18.0 * hit)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=-18.0 * hit)
        elif clip == "defeat":
            _set_root_squash(arm_obj, 1.0 + 0.08 * ko, 1.0 + 0.08 * ko, 1.0 - 0.14 * ko)
            _set_world_rot(arm_obj, "Root", rx_deg=-68.0 * ko if is_rigid_post else 0.0, ry_deg=18.0 * wobble)
            if not is_rigid_post:
                _set_world_rot(arm_obj, "Pelvis", rx_deg=-42.0 * ko, ry_deg=22.0 * ko)
                _set_world_rot(arm_obj, "Spine", rx_deg=-24.0 * ko, ry_deg=14.0 * ko)
            _set_world_rot(arm_obj, "Head", rx_deg=28.0 * ko, ry_deg=-18.0 * ko)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=26.0 * ko, ry_deg=+24.0 * ko)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=26.0 * ko, ry_deg=-24.0 * ko)
        elif clip == "sleepy":
            _set_root_squash(arm_obj, 1.0 + 0.025 * (1.0 - b) * 0.5, 1.0 + 0.025 * (1.0 - b) * 0.5, 1.0 - 0.032 * (1.0 - b) * 0.5)
            _set_world_rot(arm_obj, "Spine", rx_deg=10.0 + 2.5 * b)
            _set_world_rot(arm_obj, "Head", rx_deg=14.0 - 3.5 * b, ry_deg=4.0 * math.sin(ph * 0.5))
            _set_world_rot(arm_obj, "Ear_L", ry_deg=+18.0 + 4.0 * b)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=-18.0 - 4.0 * b)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=12.0, ry_deg=+8.0)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=12.0, ry_deg=-8.0)

    # ------------------------------------------------------------------
    # PLAN: QUADRUPED (wolves, hyenas, boars, bears, mammoth, tapir, cats, frogs, lizards, turtles)
    # ------------------------------------------------------------------
    elif plan == "quadruped":
        if clip == "neutral":
            _set_root_squash(arm_obj, 1.0 + 0.012 * b * amp, 1.0 + 0.010 * b * amp, 1.0 - 0.016 * b * amp)
            _set_world_rot(arm_obj, "Chest", rx_deg=2.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-2.5 * b * amp, ry_deg=2.0 * b * amp)
            _set_world_rot(arm_obj, "Trunk_0", rx_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Trunk_1", rx_deg=8.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Ear_L", ry_deg=-4.0 * b * amp)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=+4.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=12.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=14.0 * math.sin(ph - 0.5) * amp)
        elif clip == "idle":
            _set_root_squash(arm_obj, 1.0 - 0.018 * b * amp, 1.0 - 0.014 * b * amp, 1.0 + 0.024 * b * amp)
            _set_world_rot(arm_obj, "Spine", rx_deg=3.0 * b * amp, rz_deg=3.5 * b * amp)
            _set_world_rot(arm_obj, "Chest", rx_deg=-3.0 * b * amp)
            _set_world_rot(arm_obj, "Neck", rx_deg=-3.5 * abs(b) * amp, rz_deg=5.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=3.0 * b * amp, rz_deg=8.0 * b * amp, ry_deg=4.0 * b * amp)
            _set_world_rot(arm_obj, "Jaw", rx_deg=5.0 * max(0.0, b) * amp)
            _set_world_rot(arm_obj, "Trunk_0", rx_deg=10.0 * b * amp, rz_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Trunk_1", rx_deg=12.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Ear_L", ry_deg=-8.0 * b2 * amp)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=+8.0 * b2 * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=18.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=18.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Tail_2", rz_deg=14.0 * math.sin(ph - 1.0) * amp)
        elif clip == "windup":
            _set_root_squash(arm_obj, 1.0 + 0.06 * wu, 1.0 + 0.05 * wu, 1.0 - 0.09 * wu)
            _set_world_loc(arm_obj, "Root", dy=+0.08 * wu)
            _set_world_rot(arm_obj, "Pelvis", rx_deg=10.0 * wu)
            _set_world_rot(arm_obj, "Chest", rx_deg=-14.0 * wu)
            _set_world_rot(arm_obj, "Neck", rx_deg=-12.0 * wu)
            _set_world_rot(arm_obj, "Head", rx_deg=14.0 * wu, ry_deg=3.5 * quiv)
            _set_world_rot(arm_obj, "Jaw", rx_deg=18.0 * wu)
            _set_world_rot(arm_obj, "Trunk_0", rx_deg=-26.0 * wu)
            _set_world_rot(arm_obj, "Leg_FL", rx_deg=+18.0 * wu)
            _set_world_rot(arm_obj, "Leg_FR", rx_deg=+18.0 * wu)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=22.0 * wu)
        elif clip == "attack":
            _set_root_squash(arm_obj, 1.0 + 0.06 * coil - 0.04 * strike, 1.0 + 0.05 * coil + 0.06 * strike, 1.0 - 0.08 * coil + 0.05 * strike)
            _set_world_loc(arm_obj, "Root", dy=+0.07 * coil - 0.16 * strike, dz=0.05 * strike)
            _set_world_rot(arm_obj, "Pelvis", rx_deg=12.0 * coil - 16.0 * strike)
            _set_world_rot(arm_obj, "Spine", rx_deg=-8.0 * coil + 14.0 * strike)
            _set_world_rot(arm_obj, "Chest", rx_deg=-12.0 * coil + 18.0 * strike)
            _set_world_rot(arm_obj, "Neck", rx_deg=-14.0 * coil + 24.0 * strike)
            _set_world_rot(arm_obj, "Head", rx_deg=10.0 * coil + 12.0 * strike, rz_deg=10.0 * strike)
            _set_world_rot(arm_obj, "Jaw", rx_deg=10.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Trunk_0", rx_deg=-28.0 * coil + 36.0 * strike)
            _set_world_rot(arm_obj, "Trunk_1", rx_deg=-18.0 * coil + 26.0 * strike)
            _set_world_rot(arm_obj, "Leg_FL", rx_deg=+16.0 * coil - 42.0 * strike)
            _set_world_rot(arm_obj, "Leg_FR", rx_deg=+16.0 * coil - 26.0 * strike)
            _set_world_rot(arm_obj, "Leg_BL", rx_deg=+22.0 * strike)
            _set_world_rot(arm_obj, "Leg_BR", rx_deg=+22.0 * strike)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=24.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.022 * shake, dy=+0.10 * hit)
            _set_root_squash(arm_obj, 1.0 + 0.06 * hit, 1.0 - 0.04 * hit, 1.0 - 0.07 * hit)
            _set_world_rot(arm_obj, "Spine", rx_deg=-12.0 * hit, ry_deg=7.0 * shake)
            _set_world_rot(arm_obj, "Neck", rx_deg=-16.0 * hit)
            _set_world_rot(arm_obj, "Head", rx_deg=-14.0 * hit, rz_deg=14.0 * hit)
            _set_world_rot(arm_obj, "Ear_L", ry_deg=+22.0 * hit)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=-22.0 * hit)
        elif clip == "defeat":
            _set_root_squash(arm_obj, 1.0 + 0.09 * ko, 1.0 + 0.06 * ko, 1.0 - 0.18 * ko)
            _set_world_rot(arm_obj, "Pelvis", ry_deg=28.0 * ko, rx_deg=10.0 * ko)
            _set_world_rot(arm_obj, "Neck", rx_deg=26.0 * ko)
            _set_world_rot(arm_obj, "Head", rx_deg=24.0 * ko, ry_deg=-18.0 * ko)
            _set_world_rot(arm_obj, "Leg_FL", ry_deg=-28.0 * ko)
            _set_world_rot(arm_obj, "Leg_FR", ry_deg=+28.0 * ko)
            _set_world_rot(arm_obj, "Leg_BL", ry_deg=-24.0 * ko)
            _set_world_rot(arm_obj, "Leg_BR", ry_deg=+24.0 * ko)
        elif clip == "sleepy":
            _set_root_squash(arm_obj, 1.0 + 0.03 * (1.0 - b) * 0.5, 1.0 + 0.03 * (1.0 - b) * 0.5, 1.0 - 0.04 * (1.0 - b) * 0.5)
            _set_world_rot(arm_obj, "Neck", rx_deg=16.0 - 3.0 * b)
            _set_world_rot(arm_obj, "Head", rx_deg=14.0 - 2.5 * b)
            _set_world_rot(arm_obj, "Ear_L", ry_deg=+16.0)
            _set_world_rot(arm_obj, "Ear_R", ry_deg=-16.0)

    # ------------------------------------------------------------------
    # PLAN: WINGED (birds, owls, bats, moths, bees)
    # ------------------------------------------------------------------
    elif plan == "winged":
        flap_ph = ph * max(1.0, round(flap_speed * 2.0))
        fl = math.sin(flap_ph)
        fl_tip = math.sin(flap_ph - 0.55)
        if clip == "neutral":
            wing_amp = 24.0 if hover else 10.0
            _set_world_rot(arm_obj, "Spine", rx_deg=3.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-3.0 * b * amp, rz_deg=3.0 * b * amp)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-wing_amp * fl * amp)
            _set_world_rot(arm_obj, "Wing_L_1", ry_deg=-wing_amp * 0.65 * fl_tip * amp)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+wing_amp * fl * amp)
            _set_world_rot(arm_obj, "Wing_R_1", ry_deg=+wing_amp * 0.65 * fl_tip * amp)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=6.0 * b * amp)
        elif clip == "idle":
            wing_amp = 34.0 if hover else 18.0
            _set_world_rot(arm_obj, "Spine", rx_deg=5.0 * b * amp, ry_deg=4.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-4.0 * b * amp, rz_deg=9.0 * b * amp)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-wing_amp * fl * amp, rz_deg=6.0 * fl * amp)
            _set_world_rot(arm_obj, "Wing_L_1", ry_deg=-wing_amp * 0.75 * fl_tip * amp)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+wing_amp * fl * amp, rz_deg=-6.0 * fl * amp)
            _set_world_rot(arm_obj, "Wing_R_1", ry_deg=+wing_amp * 0.75 * fl_tip * amp)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=10.0 * fl * amp)
        elif clip == "windup":
            _set_world_loc(arm_obj, "Root", dy=+0.08 * wu, dz=(0.08 if hover else 0.0) * wu)
            _set_world_rot(arm_obj, "Spine", rx_deg=-18.0 * wu)
            _set_world_rot(arm_obj, "Head", rx_deg=14.0 * wu)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-42.0 * wu, rz_deg=-22.0 * wu)
            _set_world_rot(arm_obj, "Wing_L_1", ry_deg=-24.0 * wu)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+42.0 * wu, rz_deg=+22.0 * wu)
            _set_world_rot(arm_obj, "Wing_R_1", ry_deg=+24.0 * wu)
        elif clip == "attack":
            _set_world_loc(arm_obj, "Root", dy=+0.06 * coil - 0.18 * strike, dz=0.10 * coil - 0.04 * strike)
            _set_world_rot(arm_obj, "Spine", rx_deg=-16.0 * coil + 32.0 * strike)
            _set_world_rot(arm_obj, "Head", rx_deg=12.0 * coil - 10.0 * strike)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-44.0 * coil + 36.0 * strike, rz_deg=-22.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Wing_L_1", ry_deg=-24.0 * coil + 24.0 * strike)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+44.0 * coil - 36.0 * strike, rz_deg=+22.0 * coil - 28.0 * strike)
            _set_world_rot(arm_obj, "Wing_R_1", ry_deg=+24.0 * coil - 24.0 * strike)
            _set_world_rot(arm_obj, "Leg_L", rx_deg=-28.0 * strike)
            _set_world_rot(arm_obj, "Leg_R", rx_deg=-28.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.025 * shake, dy=+0.10 * hit)
            _set_world_rot(arm_obj, "Spine", rx_deg=-20.0 * hit, ry_deg=10.0 * shake)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-32.0 * hit)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+32.0 * hit)
        elif clip == "defeat":
            _set_world_loc(arm_obj, "Root", dz=(-0.22 if hover else 0.0) * ko)
            _set_world_rot(arm_obj, "Pelvis", rx_deg=34.0 * ko, ry_deg=24.0 * ko)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=+36.0 * ko, rz_deg=-20.0 * ko)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=-36.0 * ko, rz_deg=+20.0 * ko)
            _set_world_rot(arm_obj, "Head", rx_deg=28.0 * ko)
        elif clip == "sleepy":
            _set_world_rot(arm_obj, "Head", rx_deg=18.0 - 3.0 * b)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=+24.0)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=-24.0)

    # ------------------------------------------------------------------
    # PLAN: SERPENT (viper, cobra, snake)
    # ------------------------------------------------------------------
    elif plan == "serpent":
        if clip == "neutral":
            _set_world_rot(arm_obj, "Spine_1", ry_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Spine_2", ry_deg=-8.0 * math.sin(ph - 0.6) * amp, rx_deg=3.0 * b * amp)
            _set_world_rot(arm_obj, "Spine_3", ry_deg=6.0 * math.sin(ph - 1.1) * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-3.0 * b * amp, rz_deg=-4.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=14.0 * b2 * amp)
        elif clip == "idle":
            _set_world_rot(arm_obj, "Spine_0", rz_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Spine_1", ry_deg=11.0 * b * amp, rx_deg=4.0 * b * amp)
            _set_world_rot(arm_obj, "Spine_2", ry_deg=-13.0 * math.sin(ph - 0.6) * amp, rx_deg=-5.0 * b * amp)
            _set_world_rot(arm_obj, "Spine_3", ry_deg=10.0 * math.sin(ph - 1.2) * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-4.0 * b * amp, rz_deg=8.0 * b * amp)
            _set_world_rot(arm_obj, "Hood_L", rz_deg=-8.0 * abs(b) * amp)
            _set_world_rot(arm_obj, "Hood_R", rz_deg=+8.0 * abs(b) * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=12.0 * b2 * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=22.0 * math.sin(ph * 3.0) * amp)
        elif clip == "windup":
            _set_world_rot(arm_obj, "Spine_1", rx_deg=-24.0 * wu)
            _set_world_rot(arm_obj, "Spine_2", rx_deg=-22.0 * wu, ry_deg=6.0 * quiv)
            _set_world_rot(arm_obj, "Spine_3", rx_deg=+28.0 * wu)
            _set_world_rot(arm_obj, "Head", rx_deg=+18.0 * wu)
            _set_world_rot(arm_obj, "Jaw", rx_deg=26.0 * wu)
            _set_world_rot(arm_obj, "Hood_L", rz_deg=-22.0 * wu)
            _set_world_rot(arm_obj, "Hood_R", rz_deg=+22.0 * wu)
        elif clip == "attack":
            _set_world_loc(arm_obj, "Root", dy=-0.10 * strike)
            _set_world_rot(arm_obj, "Spine_1", rx_deg=-22.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Spine_2", rx_deg=-20.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Spine_3", rx_deg=+24.0 * coil - 18.0 * strike)
            _set_world_rot(arm_obj, "Head", rx_deg=+14.0 * coil - 18.0 * strike)
            _set_world_rot(arm_obj, "Jaw", rx_deg=18.0 * coil + 36.0 * strike)
            _set_world_rot(arm_obj, "Hood_L", rz_deg=-24.0 * max(coil, strike))
            _set_world_rot(arm_obj, "Hood_R", rz_deg=+24.0 * max(coil, strike))
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.025 * shake, dy=+0.08 * hit)
            _set_world_rot(arm_obj, "Spine_1", rx_deg=-22.0 * hit, ry_deg=12.0 * shake)
            _set_world_rot(arm_obj, "Spine_2", rx_deg=-18.0 * hit)
            _set_world_rot(arm_obj, "Head", rx_deg=-16.0 * hit, rz_deg=16.0 * hit)
        elif clip == "defeat":
            _set_root_squash(arm_obj, 1.12 * ko + (1.0 - ko), 1.12 * ko + (1.0 - ko), 1.0 - 0.35 * ko)
            _set_world_rot(arm_obj, "Spine_1", rx_deg=32.0 * ko, ry_deg=26.0 * ko)
            _set_world_rot(arm_obj, "Spine_2", rx_deg=34.0 * ko)
            _set_world_rot(arm_obj, "Head", rx_deg=24.0 * ko, ry_deg=-20.0 * ko)
        elif clip == "sleepy":
            _set_world_rot(arm_obj, "Spine_1", rx_deg=16.0)
            _set_world_rot(arm_obj, "Spine_2", rx_deg=20.0 - 3.0 * b)
            _set_world_rot(arm_obj, "Head", rx_deg=14.0)

    # ------------------------------------------------------------------
    # PLAN: PINCER_BUG (crab, scorpion, spider, ants)
    # ------------------------------------------------------------------
    elif plan == "pincer_bug":
        if clip == "neutral":
            _set_root_squash(arm_obj, 1.0 + 0.015 * b * amp, 1.0 + 0.015 * b * amp, 1.0 - 0.020 * b * amp)
            _set_world_rot(arm_obj, "Pincer_L_0", rx_deg=-5.0 * b * amp, rz_deg=4.0 * b * amp)
            _set_world_rot(arm_obj, "Pincer_R_0", rx_deg=-5.0 * b * amp, rz_deg=-4.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=5.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rx_deg=6.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Tail_3", rx_deg=6.0 * math.sin(ph - 1.0) * amp)
            _set_world_rot(arm_obj, "Wing_L", ry_deg=-10.0 * b2 * amp)
            _set_world_rot(arm_obj, "Wing_R", ry_deg=+10.0 * b2 * amp)
        elif clip == "idle":
            _set_world_loc(arm_obj, "Root", dx=0.028 * b * amp)
            _set_world_rot(arm_obj, "Body", ry_deg=5.0 * b * amp)
            _set_world_rot(arm_obj, "Pincer_L_0", rx_deg=-10.0 * b * amp, rz_deg=10.0 * b2 * amp)
            _set_world_rot(arm_obj, "Pincer_L_1", rz_deg=-14.0 * abs(b2) * amp)
            _set_world_rot(arm_obj, "Pincer_R_0", rx_deg=+10.0 * b * amp, rz_deg=-10.0 * b2 * amp)
            _set_world_rot(arm_obj, "Pincer_R_1", rz_deg=+14.0 * abs(b2) * amp)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=10.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rx_deg=12.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Tail_2", rx_deg=14.0 * math.sin(ph - 1.0) * amp)
            _set_world_rot(arm_obj, "Tail_3", rx_deg=12.0 * math.sin(ph - 1.4) * amp)
            _set_world_rot(arm_obj, "Wing_L", ry_deg=-22.0 * math.sin(ph * 3.0) * amp)
            _set_world_rot(arm_obj, "Wing_R", ry_deg=+22.0 * math.sin(ph * 3.0) * amp)
        elif clip == "windup":
            _set_root_squash(arm_obj, 1.0 + 0.06 * wu, 1.0 + 0.06 * wu, 1.0 - 0.08 * wu)
            _set_world_loc(arm_obj, "Root", dy=+0.07 * wu)
            _set_world_rot(arm_obj, "Body", rx_deg=-12.0 * wu)
            _set_world_rot(arm_obj, "Pincer_L_0", rx_deg=-22.0 * wu, rz_deg=+28.0 * wu)
            _set_world_rot(arm_obj, "Pincer_R_0", rx_deg=-22.0 * wu, rz_deg=-28.0 * wu)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=-18.0 * wu)
            _set_world_rot(arm_obj, "Tail_1", rx_deg=-22.0 * wu)
            _set_world_rot(arm_obj, "Tail_2", rx_deg=-18.0 * wu)
            _set_world_rot(arm_obj, "Tail_3", rx_deg=-16.0 * wu)
            _set_world_rot(arm_obj, "Wing_L", ry_deg=-34.0 * wu)
            _set_world_rot(arm_obj, "Wing_R", ry_deg=+34.0 * wu)
        elif clip == "attack":
            _set_world_loc(arm_obj, "Root", dy=+0.05 * coil - 0.14 * strike)
            _set_world_rot(arm_obj, "Body", rx_deg=-10.0 * coil + 16.0 * strike)
            _set_world_rot(arm_obj, "Pincer_L_0", rx_deg=-20.0 * coil + 18.0 * strike, rz_deg=+26.0 * coil - 34.0 * strike)
            _set_world_rot(arm_obj, "Pincer_L_1", rz_deg=-26.0 * strike)
            _set_world_rot(arm_obj, "Pincer_R_0", rx_deg=-20.0 * coil + 18.0 * strike, rz_deg=-26.0 * coil + 34.0 * strike)
            _set_world_rot(arm_obj, "Pincer_R_1", rz_deg=+26.0 * strike)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=-16.0 * coil + 32.0 * strike)
            _set_world_rot(arm_obj, "Tail_1", rx_deg=-18.0 * coil + 36.0 * strike)
            _set_world_rot(arm_obj, "Tail_2", rx_deg=-14.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Tail_3", rx_deg=-12.0 * coil + 26.0 * strike)
            _set_world_rot(arm_obj, "Wing_L", ry_deg=-32.0 * coil + 24.0 * strike)
            _set_world_rot(arm_obj, "Wing_R", ry_deg=+32.0 * coil - 24.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.025 * shake, dy=+0.09 * hit)
            _set_world_rot(arm_obj, "Body", rx_deg=-18.0 * hit, ry_deg=9.0 * shake)
            _set_world_rot(arm_obj, "Pincer_L_0", rx_deg=-28.0 * hit)
            _set_world_rot(arm_obj, "Pincer_R_0", rx_deg=-28.0 * hit)
        elif clip == "defeat":
            _set_world_rot(arm_obj, "Body", rx_deg=-26.0 * ko, ry_deg=22.0 * ko)
            _set_root_squash(arm_obj, 1.0 + 0.08 * ko, 1.0 + 0.08 * ko, 1.0 - 0.16 * ko)
            _set_world_rot(arm_obj, "Pincer_L_0", rx_deg=+28.0 * ko)
            _set_world_rot(arm_obj, "Pincer_R_0", rx_deg=+28.0 * ko)
            _set_world_rot(arm_obj, "Tail_0", rx_deg=-24.0 * ko)
        elif clip == "sleepy":
            _set_root_squash(arm_obj, 1.0 + 0.03 * (1.0 - b) * 0.5, 1.0 + 0.03 * (1.0 - b) * 0.5, 1.0 - 0.04 * (1.0 - b) * 0.5)

    # ------------------------------------------------------------------
    # PLAN: CEPHALOPOD (octopus, squid, kraken, jellyfish)
    # ------------------------------------------------------------------
    elif plan == "cephalopod":
        def _wave_tentacles(base_amp, lift_deg=0.0, curl_deg=0.0, speed=1.0):
            for k in range(8):
                ang = (k / 8.0) * math.tau
                w0 = math.sin(ph * speed + ang) * base_amp * amp
                w1 = math.sin(ph * speed + ang - 0.7) * base_amp * 1.25 * amp
                _set_world_rot(arm_obj, f"Tent_{k}_0", rx_deg=w0 + lift_deg * math.sin(ang), ry_deg=w0 * 0.6 - lift_deg * math.cos(ang))
                _set_world_rot(arm_obj, f"Tent_{k}_1", rx_deg=w1 + curl_deg * math.sin(ang), ry_deg=w1 * 0.6 - curl_deg * math.cos(ang))

        if clip == "neutral":
            _set_root_squash(arm_obj, 1.0 + 0.025 * b * amp, 1.0 + 0.025 * b * amp, 1.0 - 0.032 * b * amp)
            _set_world_rot(arm_obj, "Mantle", ry_deg=3.0 * b * amp)
            _wave_tentacles(8.0)
        elif clip == "idle":
            _set_root_squash(arm_obj, 1.0 + 0.045 * b * amp, 1.0 + 0.045 * b * amp, 1.0 - 0.055 * b * amp)
            _set_world_rot(arm_obj, "Mantle", rx_deg=5.0 * b * amp, ry_deg=6.0 * math.sin(ph * 0.5) * amp)
            _wave_tentacles(14.0, speed=1.0)
        elif clip == "windup":
            _set_root_squash(arm_obj, 1.0 + 0.10 * wu, 1.0 + 0.10 * wu, 1.0 - 0.12 * wu)
            _set_world_rot(arm_obj, "Mantle", rx_deg=-14.0 * wu)
            _wave_tentacles(8.0, lift_deg=-26.0 * wu, curl_deg=-18.0 * wu)
        elif clip == "attack":
            _set_root_squash(arm_obj, 1.0 + 0.08 * coil - 0.06 * strike, 1.0 + 0.08 * coil - 0.06 * strike, 1.0 - 0.10 * coil + 0.10 * strike)
            _set_world_loc(arm_obj, "Root", dy=+0.06 * coil - 0.15 * strike, dz=0.06 * strike)
            _set_world_rot(arm_obj, "Mantle", rx_deg=-14.0 * coil + 22.0 * strike)
            _wave_tentacles(10.0, lift_deg=-24.0 * coil + 34.0 * strike, curl_deg=+28.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.025 * shake, dy=+0.10 * hit)
            _set_root_squash(arm_obj, 1.0 + 0.09 * hit, 1.0 + 0.09 * hit, 1.0 - 0.11 * hit)
            _set_world_rot(arm_obj, "Mantle", rx_deg=-20.0 * hit, ry_deg=12.0 * shake)
            _wave_tentacles(16.0, lift_deg=-18.0 * hit)
        elif clip == "defeat":
            _set_world_loc(arm_obj, "Root", dz=(-0.18 if hover else 0.0) * ko)
            _set_root_squash(arm_obj, 1.0 + 0.18 * ko, 1.0 + 0.18 * ko, 1.0 - 0.30 * ko)
            _set_world_rot(arm_obj, "Mantle", rx_deg=24.0 * ko, ry_deg=16.0 * ko)
            _wave_tentacles(3.0, lift_deg=+22.0 * ko)
        elif clip == "sleepy":
            _set_root_squash(arm_obj, 1.0 + 0.03 * (1.0 - b) * 0.5, 1.0 + 0.03 * (1.0 - b) * 0.5, 1.0 - 0.04 * (1.0 - b) * 0.5)
            _wave_tentacles(4.0)

    # ------------------------------------------------------------------
    # PLAN: BOSS_DRAGON
    # ------------------------------------------------------------------
    elif plan == "boss_dragon":
        if clip == "neutral":
            _set_root_squash(arm_obj, 1.0 + 0.012 * b * amp, 1.0 + 0.012 * b * amp, 1.0 - 0.015 * b * amp)
            _set_world_rot(arm_obj, "Neck_0", rx_deg=3.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-4.0 * b * amp)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-9.0 * b * amp)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+9.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=10.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=12.0 * math.sin(ph - 0.5) * amp)
        elif clip == "idle":
            _set_root_squash(arm_obj, 1.0 - 0.016 * b * amp, 1.0 - 0.016 * b * amp, 1.0 + 0.022 * b * amp)
            _set_world_rot(arm_obj, "Chest", rx_deg=-4.0 * b * amp)
            _set_world_rot(arm_obj, "Neck_0", rx_deg=5.0 * b * amp, rz_deg=5.0 * b * amp)
            _set_world_rot(arm_obj, "Neck_1", rx_deg=-4.0 * b * amp, rz_deg=4.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-5.0 * b * amp, rz_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Jaw", rx_deg=8.0 * max(0.0, b) * amp)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-18.0 * b * amp, rz_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Wing_L_1", ry_deg=-12.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+18.0 * b * amp, rz_deg=-6.0 * b * amp)
            _set_world_rot(arm_obj, "Wing_R_1", ry_deg=+12.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=16.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=16.0 * math.sin(ph - 0.5) * amp)
            _set_world_rot(arm_obj, "Tail_2", rz_deg=14.0 * math.sin(ph - 1.0) * amp)
        elif clip == "windup":
            _set_world_loc(arm_obj, "Root", dy=+0.08 * wu)
            _set_world_rot(arm_obj, "Spine", rx_deg=-16.0 * wu)
            _set_world_rot(arm_obj, "Neck_0", rx_deg=-18.0 * wu)
            _set_world_rot(arm_obj, "Neck_1", rx_deg=-12.0 * wu)
            _set_world_rot(arm_obj, "Head", rx_deg=+16.0 * wu)
            _set_world_rot(arm_obj, "Jaw", rx_deg=26.0 * wu)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-38.0 * wu, rz_deg=-24.0 * wu)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+38.0 * wu, rz_deg=+24.0 * wu)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-34.0 * wu)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-34.0 * wu)
        elif clip == "attack":
            _set_world_loc(arm_obj, "Root", dy=+0.06 * coil - 0.16 * strike)
            _set_world_rot(arm_obj, "Spine", rx_deg=-14.0 * coil + 20.0 * strike)
            _set_world_rot(arm_obj, "Neck_0", rx_deg=-18.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Neck_1", rx_deg=-10.0 * coil + 22.0 * strike)
            _set_world_rot(arm_obj, "Head", rx_deg=+14.0 * coil - 14.0 * strike)
            _set_world_rot(arm_obj, "Jaw", rx_deg=16.0 * coil + 36.0 * strike)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-36.0 * coil + 26.0 * strike, rz_deg=-22.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+36.0 * coil - 26.0 * strike, rz_deg=+22.0 * coil - 28.0 * strike)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-30.0 * coil + 48.0 * strike)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-20.0 * coil + 28.0 * strike)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=+28.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.025 * shake, dy=+0.10 * hit)
            _set_world_rot(arm_obj, "Spine", rx_deg=-16.0 * hit)
            _set_world_rot(arm_obj, "Neck_0", rx_deg=-18.0 * hit, ry_deg=12.0 * shake)
            _set_world_rot(arm_obj, "Head", rx_deg=-14.0 * hit, rz_deg=16.0 * hit)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=-26.0 * hit)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=+26.0 * hit)
        elif clip == "defeat":
            _set_root_squash(arm_obj, 1.0 + 0.08 * ko, 1.0 + 0.08 * ko, 1.0 - 0.16 * ko)
            _set_world_rot(arm_obj, "Spine", rx_deg=24.0 * ko, ry_deg=14.0 * ko)
            _set_world_rot(arm_obj, "Neck_0", rx_deg=26.0 * ko)
            _set_world_rot(arm_obj, "Neck_1", rx_deg=22.0 * ko)
            _set_world_rot(arm_obj, "Head", rx_deg=18.0 * ko)
            _set_world_rot(arm_obj, "Wing_L_0", ry_deg=+34.0 * ko)
            _set_world_rot(arm_obj, "Wing_R_0", ry_deg=-34.0 * ko)

    # ------------------------------------------------------------------
    # PLAN: BOSS_HYDRA (3 independent serpentine necks/heads!)
    # ------------------------------------------------------------------
    elif plan == "boss_hydra":
        if clip == "neutral":
            _set_root_squash(arm_obj, 1.0 + 0.015 * b * amp, 1.0 + 0.015 * b * amp, 1.0 - 0.018 * b * amp)
            for tag, p_off in (("C", 0.0), ("L", 2.1), ("R", 4.2)):
                s0 = math.sin(ph + p_off)
                s1 = math.sin(ph + p_off - 0.6)
                _set_world_rot(arm_obj, f"Neck_{tag}_0", ry_deg=6.0 * s0 * amp, rx_deg=4.0 * s0 * amp)
                _set_world_rot(arm_obj, f"Neck_{tag}_1", ry_deg=-7.0 * s1 * amp, rx_deg=-4.0 * s1 * amp)
                _set_world_rot(arm_obj, f"Head_{tag}", rz_deg=5.0 * s1 * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=10.0 * b * amp)
        elif clip == "idle":
            _set_root_squash(arm_obj, 1.0 - 0.018 * b * amp, 1.0 - 0.018 * b * amp, 1.0 + 0.024 * b * amp)
            for tag, p_off in (("C", 0.0), ("L", 2.1), ("R", 4.2)):
                s0 = math.sin(ph + p_off)
                s1 = math.sin(ph + p_off - 0.65)
                _set_world_rot(arm_obj, f"Neck_{tag}_0", ry_deg=11.0 * s0 * amp, rx_deg=7.0 * s0 * amp)
                _set_world_rot(arm_obj, f"Neck_{tag}_1", ry_deg=-12.0 * s1 * amp, rx_deg=-7.0 * s1 * amp)
                _set_world_rot(arm_obj, f"Head_{tag}", rz_deg=10.0 * s1 * amp, rx_deg=-4.0 * s0 * amp)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=16.0 * b * amp)
            _set_world_rot(arm_obj, "Tail_1", rz_deg=16.0 * math.sin(ph - 0.5) * amp)
        elif clip == "windup":
            _set_world_loc(arm_obj, "Root", dy=+0.08 * wu)
            for tag, spread in (("C", 0.0), ("L", -16.0), ("R", +16.0)):
                _set_world_rot(arm_obj, f"Neck_{tag}_0", rx_deg=-22.0 * wu, ry_deg=spread * wu)
                _set_world_rot(arm_obj, f"Neck_{tag}_1", rx_deg=-16.0 * wu)
                _set_world_rot(arm_obj, f"Head_{tag}", rx_deg=+22.0 * wu)
        elif clip == "attack":
            _set_world_loc(arm_obj, "Root", dy=+0.05 * coil - 0.14 * strike)
            for tag, spread, st_extra in (("C", 0.0, 1.05), ("L", -18.0, 0.92), ("R", +18.0, 0.88)):
                _set_world_rot(arm_obj, f"Neck_{tag}_0", rx_deg=-20.0 * coil + 32.0 * strike * st_extra, ry_deg=spread * coil)
                _set_world_rot(arm_obj, f"Neck_{tag}_1", rx_deg=-14.0 * coil + 24.0 * strike * st_extra)
                _set_world_rot(arm_obj, f"Head_{tag}", rx_deg=+18.0 * coil - 16.0 * strike)
            _set_world_rot(arm_obj, "Tail_0", rz_deg=24.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.025 * shake, dy=+0.10 * hit)
            for tag, spread in (("C", 0.0), ("L", -18.0), ("R", +18.0)):
                _set_world_rot(arm_obj, f"Neck_{tag}_0", rx_deg=-20.0 * hit, ry_deg=spread * hit + 8.0 * shake)
                _set_world_rot(arm_obj, f"Head_{tag}", rx_deg=-14.0 * hit)
        elif clip == "defeat":
            _set_root_squash(arm_obj, 1.0 + 0.10 * ko, 1.0 + 0.10 * ko, 1.0 - 0.18 * ko)
            for tag, spread in (("C", 0.0), ("L", -24.0), ("R", +24.0)):
                _set_world_rot(arm_obj, f"Neck_{tag}_0", rx_deg=32.0 * ko, ry_deg=spread * ko)
                _set_world_rot(arm_obj, f"Neck_{tag}_1", rx_deg=28.0 * ko)
                _set_world_rot(arm_obj, f"Head_{tag}", rx_deg=18.0 * ko)

    # ------------------------------------------------------------------
    # PLAN: BOSS_FLOATING (Reaper, World Eater, Creeping Shadow, One-Eyed Terror)
    # ------------------------------------------------------------------
    elif plan == "boss_floating":
        # Continuous smooth counter-rotating cosmic rings on neutral/idle!
        ring_deg = t * 360.0
        if clip in ("neutral", "idle"):
            _set_world_rot(arm_obj, "Ring_Inner", rz_deg=ring_deg, rx_deg=12.0 * b)
            _set_world_rot(arm_obj, "Ring_Outer", rz_deg=-ring_deg, ry_deg=14.0 * b)
        elif clip == "attack":
            _set_world_rot(arm_obj, "Ring_Inner", rz_deg=ring_deg * 2.0)
            _set_world_rot(arm_obj, "Ring_Outer", rz_deg=-ring_deg * 2.0)

        if clip == "neutral":
            _set_world_rot(arm_obj, "Body", rx_deg=3.0 * b * amp, ry_deg=2.5 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-3.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-6.0 * b * amp)
            _set_world_rot(arm_obj, "Cloak_0", rx_deg=8.0 * b * amp)
            _set_world_rot(arm_obj, "Cloak_1", rx_deg=10.0 * math.sin(ph - 0.6) * amp)
        elif clip == "idle":
            _set_world_rot(arm_obj, "Body", rx_deg=5.0 * b * amp, ry_deg=6.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rx_deg=-4.0 * b * amp, rz_deg=7.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-10.0 * b * amp, ry_deg=-8.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=+10.0 * b * amp, ry_deg=+8.0 * b * amp)
            _set_world_rot(arm_obj, "Cloak_0", rx_deg=12.0 * b * amp, ry_deg=8.0 * b * amp)
            _set_world_rot(arm_obj, "Cloak_1", rx_deg=14.0 * math.sin(ph - 0.6) * amp)
        elif clip == "windup":
            _set_world_loc(arm_obj, "Root", dy=+0.09 * wu, dz=(0.10 if hover else 0.0) * wu)
            _set_world_rot(arm_obj, "Body", rx_deg=-16.0 * wu, rz_deg=+16.0 * wu)
            _set_world_rot(arm_obj, "Head", rx_deg=12.0 * wu, rz_deg=-12.0 * wu)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-48.0 * wu, ry_deg=-24.0 * wu, rz_deg=+28.0 * wu)
            _set_world_rot(arm_obj, "Scythe", rx_deg=-26.0 * wu, rz_deg=+24.0 * wu)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-36.0 * wu, ry_deg=+24.0 * wu, rz_deg=-20.0 * wu)
            _set_world_rot(arm_obj, "Cloak_0", rx_deg=22.0 * wu)
        elif clip == "attack":
            _set_world_loc(arm_obj, "Root", dy=+0.08 * coil - 0.20 * strike, dz=(0.09 * coil - 0.03 * strike) if hover else 0.0)
            _set_world_rot(arm_obj, "Body", rx_deg=-16.0 * coil + 24.0 * strike, rz_deg=+18.0 * coil - 26.0 * strike)
            _set_world_rot(arm_obj, "Head", rx_deg=10.0 * coil - 14.0 * strike, rz_deg=+16.0 * strike)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-48.0 * coil - 24.0 * strike, ry_deg=-24.0 * coil + 18.0 * strike, rz_deg=+26.0 * coil - 56.0 * strike)
            _set_world_rot(arm_obj, "Scythe", rx_deg=-24.0 * coil + 38.0 * strike, rz_deg=+22.0 * coil - 48.0 * strike)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-36.0 * coil - 18.0 * strike, ry_deg=+24.0 * coil - 16.0 * strike, rz_deg=-20.0 * coil + 36.0 * strike)
            _set_world_rot(arm_obj, "Cloak_0", rx_deg=26.0 * strike)
            _set_world_rot(arm_obj, "Cloak_1", rx_deg=24.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.030 * shake, dy=+0.12 * hit)
            _set_world_rot(arm_obj, "Body", rx_deg=-22.0 * hit, ry_deg=12.0 * shake)
            _set_world_rot(arm_obj, "Head", rx_deg=-14.0 * hit)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-30.0 * hit, ry_deg=-26.0 * hit)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-30.0 * hit, ry_deg=+26.0 * hit)
        elif clip == "defeat":
            _set_world_loc(arm_obj, "Root", dz=(-0.20 if hover else 0.0) * ko)
            _set_root_squash(arm_obj, 1.0 - 0.25 * ko, 1.0 - 0.25 * ko, 1.0 - 0.35 * ko)
            _set_world_rot(arm_obj, "Body", rx_deg=24.0 * ko, rz_deg=30.0 * ko)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=28.0 * ko)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=28.0 * ko)

    # ------------------------------------------------------------------
    # PLAN: BOSS_GOLEM (Stone Sentinel heavy smashing stone fists & floating shards)
    # ------------------------------------------------------------------
    elif plan == "boss_golem":
        if clip == "neutral":
            _set_root_squash(arm_obj, 1.0 + 0.010 * b * amp, 1.0 + 0.010 * b * amp, 1.0 - 0.014 * b * amp)
            _set_world_rot(arm_obj, "Spine", rx_deg=2.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=4.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-4.0 * b * amp)
            _set_world_rot(arm_obj, "Shard_L", rz_deg=18.0 * b * amp, rx_deg=8.0 * b * amp)
            _set_world_rot(arm_obj, "Shard_R", rz_deg=-18.0 * b * amp, rx_deg=-8.0 * b * amp)
        elif clip == "idle":
            _set_root_squash(arm_obj, 1.0 - 0.014 * b * amp, 1.0 - 0.014 * b * amp, 1.0 + 0.018 * b * amp)
            _set_world_rot(arm_obj, "Spine", ry_deg=4.0 * b * amp, rz_deg=4.0 * b * amp)
            _set_world_rot(arm_obj, "Head", rz_deg=-6.0 * b * amp)
            _set_world_rot(arm_obj, "Shoulder_L", ry_deg=-5.0 * b * amp)
            _set_world_rot(arm_obj, "Shoulder_R", ry_deg=+5.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-8.0 * b * amp)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=+8.0 * b * amp)
            _set_world_rot(arm_obj, "Shard_L", rz_deg=28.0 * b * amp, rx_deg=12.0 * b2 * amp)
            _set_world_rot(arm_obj, "Shard_R", rz_deg=-28.0 * b * amp, rx_deg=-12.0 * b2 * amp)
        elif clip == "windup":
            _set_root_squash(arm_obj, 1.0 + 0.05 * wu, 1.0 + 0.05 * wu, 1.0 - 0.07 * wu)
            _set_world_loc(arm_obj, "Root", dy=+0.06 * wu)
            _set_world_rot(arm_obj, "Spine", rx_deg=-14.0 * wu, rz_deg=+14.0 * wu)
            _set_world_rot(arm_obj, "Head", rx_deg=10.0 * wu, rz_deg=-12.0 * wu)
            _set_world_rot(arm_obj, "Shoulder_L", ry_deg=-24.0 * wu)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-108.0 * wu, rz_deg=+18.0 * wu)
            _set_world_rot(arm_obj, "Shoulder_R", ry_deg=+16.0 * wu)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=+24.0 * wu)
        elif clip == "attack":
            _set_root_squash(arm_obj, 1.0 + 0.06 * coil + 0.05 * strike, 1.0 + 0.06 * coil + 0.05 * strike, 1.0 - 0.07 * coil - 0.06 * strike)
            _set_world_loc(arm_obj, "Root", dy=+0.06 * coil - 0.14 * strike)
            _set_world_rot(arm_obj, "Spine", rx_deg=-14.0 * coil + 24.0 * strike, rz_deg=+14.0 * coil - 20.0 * strike)
            _set_world_rot(arm_obj, "Head", rx_deg=10.0 * coil - 14.0 * strike, rz_deg=+16.0 * strike)
            _set_world_rot(arm_obj, "Shoulder_L", ry_deg=-22.0 * coil + 16.0 * strike)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-104.0 * coil - 42.0 * strike, rz_deg=+16.0 * coil - 34.0 * strike)
            _set_world_rot(arm_obj, "Shoulder_R", ry_deg=+14.0 * coil - 10.0 * strike)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=+22.0 * coil + 24.0 * strike)
            _set_world_rot(arm_obj, "Shard_L", rz_deg=45.0 * strike)
            _set_world_rot(arm_obj, "Shard_R", rz_deg=-45.0 * strike)
        elif clip == "hurt":
            _set_world_loc(arm_obj, "Root", dx=0.020 * shake, dy=+0.08 * hit)
            _set_world_rot(arm_obj, "Spine", rx_deg=-16.0 * hit, ry_deg=8.0 * shake)
            _set_world_rot(arm_obj, "Head", rx_deg=-12.0 * hit)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=-24.0 * hit, ry_deg=-18.0 * hit)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=-24.0 * hit, ry_deg=+18.0 * hit)
        elif clip == "defeat":
            _set_root_squash(arm_obj, 1.0 + 0.08 * ko, 1.0 + 0.08 * ko, 1.0 - 0.14 * ko)
            _set_world_rot(arm_obj, "Pelvis", rx_deg=22.0 * ko)
            _set_world_rot(arm_obj, "Spine", rx_deg=26.0 * ko, ry_deg=10.0 * ko)
            _set_world_rot(arm_obj, "Head", rx_deg=24.0 * ko)
            _set_world_rot(arm_obj, "Arm_L", rx_deg=34.0 * ko, ry_deg=+22.0 * ko)
            _set_world_rot(arm_obj, "Arm_R", rx_deg=34.0 * ko, ry_deg=-22.0 * ko)


def bake_enemy_animations(
    arm_obj,
    body_plan=None,
    hover=None,
    naturally_sleepy=False,
    anim_cfg=None,
    custom_pose_fn=None,
):
    """
    Bake all 6 required NLA clips (`neutral`, `idle`, `windup`, `attack`, `hurt`, `defeat`,
    plus `sleepy` if `naturally_sleepy=True`) with:
      - Automatic evaluated-depsgraph ground clamp (`z = 0.002`) for grounded creatures on `neutral`/`idle`/`sleepy`
        and floor-penetration guard (`z >= 0.002`) on combat clips!
      - Smooth quaternion compatibility (`make_compatible`) across every frame!
      - Zero child-bone translation (0.000m limb detachment guarantee!).
      - Blender 5.3 layered Action + NLA strip setup for `export_animation_mode="NLA_TRACKS"`.
    """
    plan = BODY_PLAN_ALIASES.get(body_plan or arm_obj.get("body_plan", "biped_chibi"), "biped_chibi")
    is_hover = bool(hover if hover is not None else arm_obj.get("hover", False))

    # Collect all skinned meshes driven by this armature for accurate depsgraph ground-clamping
    skinned_meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and (o.parent == arm_obj or any(m.type == "ARMATURE" and m.object == arm_obj for m in o.modifiers))
    ]
    foot_samples = []
    if not is_hover and skinned_meshes:
        global_min_z = min(
            min((o.matrix_world @ v.co).z for v in o.data.vertices)
            for o in skinned_meshes
            if len(o.data.vertices) > 0
        )
        thresh_z = global_min_z + 0.075
        for o in skinned_meshes:
            idxs = [v.index for v in o.data.vertices if (o.matrix_world @ v.co).z <= thresh_z]
            if idxs:
                # Sample up to 64 foot verts per mesh for fast depsgraph ground clamping
                step = max(1, len(idxs) // 64)
                foot_samples.append((o, idxs[::step]))

    def _eval_min_z():
        if not foot_samples:
            return 0.002
        bpy.context.view_layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        min_z = 1e9
        for o, idxs in foot_samples:
            eval_o = o.evaluated_get(depsgraph)
            mesh = eval_o.to_mesh()
            try:
                mw = eval_o.matrix_world
                for vi in idxs:
                    if vi < len(mesh.vertices):
                        z_val = (mw @ mesh.vertices[vi].co).z
                        if z_val < min_z:
                            min_z = z_val
            finally:
                eval_o.to_mesh_clear()
        return min_z if min_z < 1e8 else 0.002

    def _clamp_ground(pin_exact=True):
        if is_hover or not foot_samples:
            return
        cur_min_z = _eval_min_z()
        if pin_exact:
            dz = 0.002 - cur_min_z
            if abs(dz) > 1e-5:
                _add_world_loc(arm_obj, "Root", dz=dz)
                bpy.context.view_layer.update()
        elif cur_min_z < 0.002:
            _add_world_loc(arm_obj, "Root", dz=(0.002 - cur_min_z))
            bpy.context.view_layer.update()

    # Clear existing animation data cleanly
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()
    arm_obj.animation_data_create()

    clip_specs = [
        ("neutral", 60, 3, True),
        ("idle", 72, 3, True),
        ("windup", 36, 2, False),
        ("attack", 48, 2, False),
        ("hurt", 42, 2, False),
        ("defeat", 54, 3, False),
    ]
    if naturally_sleepy:
        clip_specs.append(("sleepy", 90, 3, True))

    for clip_name, frames, step, pin_ground in clip_specs:
        # Use step=2 on boss_floating neutral/idle so 360-degree cosmic rings spin with glassy continuity!
        actual_step = 2 if (plan == "boss_floating" and clip_name in ("neutral", "idle")) else step
        act = bpy.data.actions.new(name=clip_name)
        arm_obj.animation_data.action = act
        prev_q = {}

        frame_list = list(range(1, frames + 2, actual_step))
        if frame_list[-1] != frames + 1:
            frame_list.append(frames + 1)

        # Track which bones actually animate so idle/unused bones don't bloat GLB animation tracks
        frames_data = []
        moved_loc = set()
        moved_rot = set()
        moved_scale = set()

        for f in frame_list:
            t = (f - 1) / float(frames)
            _reset_pose(arm_obj)
            _pose_by_plan(arm_obj, plan, clip_name, t, hover=is_hover, anim_cfg=anim_cfg)
            if custom_pose_fn is not None:
                custom_pose_fn(arm_obj, clip_name, t)
            _clamp_ground(pin_exact=pin_ground)

            snap = {}
            for pb in arm_obj.pose.bones:
                q = pb.rotation_quaternion.normalized()
                if pb.name in prev_q:
                    q.make_compatible(prev_q[pb.name])
                pb.rotation_quaternion = q
                prev_q[pb.name] = q.copy()
                loc_v = pb.location.copy()
                scl_v = pb.scale.copy()
                snap[pb.name] = (loc_v, q.copy(), scl_v)
                if loc_v.length > 1e-5:
                    moved_loc.add(pb.name)
                if abs(1.0 - abs(q.w)) > 1e-6 or Vector((q.x, q.y, q.z)).length > 1e-5:
                    moved_rot.add(pb.name)
                if (scl_v - Vector((1.0, 1.0, 1.0))).length > 1e-5:
                    moved_scale.add(pb.name)
            frames_data.append((f, snap))

        # Always keep at least Root rotation so empty clips still export valid glTF animation channels
        if not moved_rot and "Root" in arm_obj.pose.bones:
            moved_rot.add("Root")

        for f, snap in frames_data:
            for pb in arm_obj.pose.bones:
                loc_v, q, scl_v = snap[pb.name]
                if pb.name in moved_loc:
                    pb.location = loc_v
                    pb.keyframe_insert("location", frame=f)
                if pb.name in moved_rot:
                    pb.rotation_quaternion = q
                    pb.keyframe_insert("rotation_quaternion", frame=f)
                if pb.name in moved_scale:
                    pb.scale = scl_v
                    pb.keyframe_insert("scale", frame=f)

        _set_action_linear(act)
        trk = arm_obj.animation_data.nla_tracks.new()
        trk.name = clip_name
        strip = trk.strips.new(clip_name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = frames + 1
        strip.frame_start = 1
        strip.frame_end = frames + 1
        arm_obj.animation_data.action = None

    _reset_pose(arm_obj)
    bpy.context.view_layer.update()


# ============================================================================
# 6. VALIDATED GLB EXPORTER
# ============================================================================

def optimize_scene_meshes(arm_obj):
    """
    Merge skinned single-material meshes sharing the same `(material_name, has_outline)` across
    the armature (Blender preserves all bone vertex groups, weights, UVs, and SmoothNormal RGBA!).
    Slashes GLB file size, JSON metadata, and WebGL draw calls by 3-5x with zero visual change!
    """
    groups = {}
    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or obj.parent != arm_obj:
            continue
        if obj.data.shape_keys is not None:
            continue
        if len(obj.vertex_groups) == 0 or len(obj.data.materials) != 1:
            continue
        mname = obj.data.materials[0].name if obj.data.materials[0] else "None"
        col_attr = obj.data.color_attributes.get("SmoothNormal")
        has_outline = True
        if col_attr and len(col_attr.data) > 0:
            has_outline = any(c.color[3] > 0.05 for c in col_attr.data)
        groups.setdefault((mname, has_outline), []).append(obj)

    for (mname, has_outline), objs in groups.items():
        if len(objs) <= 1:
            continue
        safe_mat = mname.replace(".", "_")
        suffix = "" if has_outline else "_Flat"
        merged = join_objects(objs, f"Enemy_{safe_mat}{suffix}")
        merged.parent = arm_obj
        has_arm = any(m.type == "ARMATURE" and m.object == arm_obj for m in merged.modifiers)
        if not has_arm:
            _attach_armature_modifier(merged, arm_obj)


def export_enemy_glb(out_path, arm_obj, expected_clips=None, merge_rigid=True):
    """
    Validate geometry, SmoothNormal attributes, bone count, and all 6 NLA clips, then export lean GLB.
    Returns telemetry dict `{path, triangles, bones, clips, kb}`.
    """
    if merge_rigid and arm_obj is not None:
        optimize_scene_meshes(arm_obj)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"[Enemy3D] Export aborted for '{out_path}': zero mesh objects in scene!")

    total_tris = 0
    for mobj in meshes:
        mesh = mobj.data
        if len(mesh.polygons) == 0:
            continue
        total_tris += sum(max(1, len(p.vertices) - 2) for p in mesh.polygons)
        if "SmoothNormal" not in mesh.color_attributes:
            bake_smooth_normals_and_weight(mobj, outline_weight=1.0)
        if len(mesh.uv_layers) == 0:
            bm = bmesh.new()
            bm.from_mesh(mesh)
            _ensure_bm_uv(bm)
            bm.to_mesh(mesh)
            bm.free()

    if total_tris <= 0:
        raise RuntimeError(f"[Enemy3D] Export aborted for '{out_path}': zero triangles!")

    bone_count = len(arm_obj.data.bones) if arm_obj and arm_obj.type == "ARMATURE" else 0
    if bone_count <= 0:
        raise RuntimeError(f"[Enemy3D] Export aborted for '{out_path}': armature has zero bones!")

    exported_clips = []
    if arm_obj.animation_data:
        exported_clips = [trk.name for trk in arm_obj.animation_data.nla_tracks]

    req = tuple(expected_clips) if expected_clips is not None else REQUIRED_CLIPS
    missing = [c for c in req if c not in exported_clips]
    if missing:
        raise RuntimeError(f"[Enemy3D] Export aborted for '{out_path}': missing clips {missing} (found {exported_clips})")

    out_abs = os.path.abspath(out_path)
    os.makedirs(os.path.dirname(out_abs), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_abs,
        use_selection=False,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=True,
        export_attributes=True,
        export_materials="EXPORT",
        export_skins=True,
        export_morph=True,
        export_morph_normal=True,
        export_morph_animation=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_anim_slide_to_zero=True,
        export_force_sampling=False,
        export_sampling_interpolation_fallback="LINEAR",
        export_optimize_animation_size=True,
    )

    kb = os.path.getsize(out_abs) / 1024.0
    warn = " [WARN >10k tris]" if total_tris > 10000 else ""
    print(
        f"[Enemy3D] Exported {os.path.basename(out_abs)}: "
        f"{total_tris} tris, {bone_count} bones, {len(exported_clips)} clips ({', '.join(exported_clips)}), "
        f"{kb:.1f} KB{warn}"
    )
    return {
        "path": out_abs,
        "triangles": total_tris,
        "bones": bone_count,
        "clips": exported_clips,
        "kb": round(kb, 1),
    }
