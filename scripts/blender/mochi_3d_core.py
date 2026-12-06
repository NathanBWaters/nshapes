#!/usr/bin/env python3
"""
Shared Studio-Grade 2.5D-Toon Character Forge Core for Blender 5.3+ (Track A).

Provides reusable, invariant-enforced building blocks shared across all 13 non-Axolotl
playable NShapes fighters:
  - Fast NumPy 512x512 crisp cel UV texture synthesis (front-centered seam-free UV u=0.5!)
  - Parameterized Mashimaro mochi head + conformal FaceDecal + round CheekPuff Shape Key
  - Plump pear torso + flat-soled feet + watertight deep ball-joint shoulders (0.000m arm detach!)
  - Reusable 3D ear, horn, wing, shell, beak, bell-skirt & multi-style tail sculptors
  - Unified 24+ bone armature with top-4 Pelvis-anchored tail skinning & 6 cosmetic sockets
  - All 14 Omni-matched animations with automated depsgraph foot ground-clamp, 0.000m arm
    translation assertion, and jump-free linear 30fps `happy_zoomies_spin` quaternion continuity!
"""

import math
import os
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector


# ============================================================================
# COLOR, TEXTURE & SMOOTH-NORMAL UTILITIES
# ============================================================================

def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgb01(hex_str):
    h = hex_str.lstrip("#")
    return (
        int(h[0:2], 16) / 255.0,
        int(h[2:4], 16) / 255.0,
        int(h[4:6], 16) / 255.0,
    )


def hex_to_rgba_linear(hex_str):
    r, g, b = hex_to_rgb01(hex_str)
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def make_uv_grid(size=512):
    """Return (U, V) float32 grids in [0, 1] with shape (size, size) for vectorized painting."""
    lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)
    return u, v


def make_canvas(size, base_hex):
    r, g, b = hex_to_rgb01(base_hex)
    arr = np.empty((size, size, 3), dtype=np.float32)
    arr[:, :, 0] = r
    arr[:, :, 1] = g
    arr[:, :, 2] = b
    return arr


def paint_mask(canvas, mask, color_hex):
    """Alpha-blend a crisp anti-aliased float32 mask in [0, 1] onto an RGB canvas."""
    m = np.clip(mask, 0.0, 1.0)[:, :, None]
    r, g, b = hex_to_rgb01(color_hex)
    col = np.array([r, g, b], dtype=np.float32)[None, None, :]
    canvas[:] = canvas * (1.0 - m) + col * m


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / np.maximum(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def ellipse_mask(u, v, cu, cv, ru, rv, rot_deg=0.0, feather=0.06):
    du = u - cu
    dv = v - cv
    if abs(rot_deg) > 1e-3:
        rad = math.radians(rot_deg)
        ca, sa = math.cos(rad), math.sin(rad)
        du, dv = du * ca - dv * sa, du * sa + dv * ca
    d = np.sqrt((du / max(1e-5, ru)) ** 2 + (dv / max(1e-5, rv)) ** 2)
    return 1.0 - smoothstep(1.0 - feather, 1.0 + feather, d)


def save_canvas_png(canvas, name):
    h, w, _ = canvas.shape
    filepath = os.path.join(tempfile.gettempdir(), f"nshapes_3d_{name}.png")
    img = bpy.data.images.new(f"Img_{name}", width=w, height=h, alpha=False)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(canvas, 0.0, 1.0)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return filepath


def make_toon_material(name, hex_color, image_path=None):
    mat = bpy.data.materials.new(name=name)
    rgba = hex_to_rgba_linear(hex_color)
    mat.diffuse_color = rgba
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.85
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.02
    bsdf.inputs["Base Color"].default_value = rgba
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if image_path and os.path.exists(image_path):
        img = bpy.data.images.load(image_path)
        img.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    return mat


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 1
    scene.frame_end = 60


def bake_smooth_normals_to_vcol(obj, weight_fn=None, attr_name="SmoothNormal"):
    mesh = obj.data
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()

    buckets = {}
    for v in mesh.vertices:
        key = (round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4))
        if key not in buckets:
            buckets[key] = Vector((0.0, 0.0, 0.0))
        buckets[key] += v.normal

    for k in buckets:
        buckets[k] = buckets[k].normalized() if buckets[k].length > 1e-6 else Vector((0.0, 0.0, 1.0))

    if attr_name in mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[attr_name])
    col_attr = mesh.color_attributes.new(name=attr_name, type="FLOAT_COLOR", domain="POINT")
    mesh.color_attributes.active_color = col_attr
    mesh.color_attributes.render_color_index = 0

    data = [0.0] * (len(mesh.vertices) * 4)
    for i, v in enumerate(mesh.vertices):
        key = (round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4))
        n = buckets[key]
        w = float(weight_fn(v.co)) if weight_fn else 1.0
        idx = i * 4
        data[idx] = n.x * 0.5 + 0.5
        data[idx + 1] = n.y * 0.5 + 0.5
        data[idx + 2] = n.z * 0.5 + 0.5
        data[idx + 3] = max(0.0, min(1.0, w))
    col_attr.data.foreach_set("color", data)


def add_ell(mb_data, co, radius, sx=1.0, sy=1.0, sz=1.0, rot=(0.0, 0.0, 0.0), neg=False, stiff=2.0):
    el = mb_data.elements.new(type="ELLIPSOID")
    el.co = co
    el.radius = radius
    el.size_x = sx
    el.size_y = sy
    el.size_z = sz
    el.rotation = Euler(rot, "XYZ").to_quaternion()
    el.use_negative = neg
    el.stiffness = stiff
    return el


def add_cap(mb_data, p0, p1, radius, stiff=2.2):
    v0, v1 = Vector(p0), Vector(p1)
    mid = (v0 + v1) * 0.5
    diff = v1 - v0
    el = mb_data.elements.new(type="CAPSULE")
    el.co = mid
    el.radius = radius
    el.size_x = diff.length * 0.5
    el.stiffness = stiff
    if diff.length > 1e-5:
        el.rotation = Vector((1.0, 0.0, 0.0)).rotation_difference(diff.normalized())
    return el


def convert_metaball(name, mb, smooth_iters=2, target_tris=1200):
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
        ms.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier="Smooth")
    if target_tris and len(obj.data.polygons) > target_tris:
        md = obj.modifiers.new("Decimate", "DECIMATE")
        md.decimate_type = "COLLAPSE"
        md.ratio = min(1.0, target_tris / max(1, len(obj.data.polygons)))
        bpy.ops.object.modifier_apply(modifier="Decimate")

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0018)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(obj.data)
    bm.free()
    return obj


# ============================================================================
# 1. PARAMETERIZED MOCHI HEAD + CONFORMAL FACE DECAL + CONTINUOUS SCULPT & CheekPuff
# ============================================================================

def eval_head_surface(nx, ny, nz, cfg=None, sculpt_t=1.0):
    """
    Continuous Mashimaro head surface evaluator:
      - sculpt_t = 0.0 -> neutral primitive ellipsoid blockout
      - sculpt_t = 1.0 -> full species-sculpted Mashimaro mochi silhouette
        (plump squishy cheeks, optional twin fur cheek-tufts, viper cobra hood,
         jellyfish fluted mushroom bell, penguin seamless teardrop, octopus dome)
    """
    cfg = cfg or {}
    t = max(0.0, min(1.0, float(sculpt_t)))
    w_scale = 1.0 + (cfg.get("width_scale", 1.0) - 1.0) * t
    h_scale = 1.0 + (cfg.get("height_scale", 1.0) - 1.0) * t
    d_scale = 1.0 + (cfg.get("depth_scale", 1.0) - 1.0) * t
    cheek_amp = 0.020 + (cfg.get("cheek_bulge", 0.105) - 0.020) * t
    crown_amp = 0.010 + (cfg.get("crown_dome", 0.046) - 0.010) * t
    muzzle_amp = 0.020 + (cfg.get("muzzle", 0.118) - 0.020) * t
    cheek_tuft = cfg.get("cheek_tuft", 0.0) * t
    viper_hood = cfg.get("viper_hood", 0.0) * t
    jelly_bell = cfg.get("jelly_bell", 0.0) * t
    penguin_egg = cfg.get("penguin_egg", 0.0) * t
    cz = cfg.get("cz", 1.068)

    cheek_bulge = 1.0 + cheek_amp * math.exp(-((nz + 0.22) / 0.42) ** 2)

    # Sculpted soft plush cheek-fluff flare (Sly Fox, Corgi, Bandit Raccoon — cute soft tufts, ZERO football spikes!)
    if cheek_tuft > 1e-4:
        side_w = max(0.0, abs(nx) - 0.56) / 0.44
        az_front = math.exp(-((ny + 0.10) / 0.62) ** 2)
        fluff_env = math.exp(-((nz + 0.22) / 0.24) ** 2)
        cheek_bulge += cheek_tuft * (side_w ** 1.5) * az_front * fluff_env

    # Sculpted triangular-soft cobra/viper cheek flare + sleek tapered crown (Snap Viper)
    if viper_hood > 1e-4:
        side_w = max(0.0, abs(nx) - 0.44) / 0.56
        cheek_bulge += viper_hood * (side_w ** 1.35) * math.exp(-((nz + 0.22) / 0.26) ** 2)
        cheek_bulge -= viper_hood * 0.35 * max(0.0, nz - 0.28) ** 1.4

    # Sculpted wide translucent-look jellyfish bell dome with 8 soft radial flutes (Storm Jellyfish)
    bell_flute = 1.0
    if jelly_bell > 1e-4:
        ang = math.atan2(nx, -ny)
        flute_wave = math.cos(ang * 8.0)
        rim_band = math.exp(-((nz + 0.32) / 0.28) ** 2)
        bell_flute = 1.0 + jelly_bell * (0.042 * flute_wave * (0.4 + 0.6 * rim_band) + 0.075 * rim_band)

    # Seamless soft oval-egg penguin head contour tapering gently at crown AND melting softly into torso!
    egg_taper = 1.0
    if penguin_egg > 1e-4:
        egg_taper = 1.0 - penguin_egg * 0.08 * max(0.0, nz) ** 1.4 - penguin_egg * 0.045 * max(0.0, -nz) ** 1.6

    chin_flat = 1.0 - (0.048 * t) * max(0.0, -nz) ** 2.1
    crown_dome = 1.0 + crown_amp * max(0.0, nz) ** 1.50
    f_blend = 0.93 + 0.14 * (0.5 - 0.5 * math.tanh(ny * 2.0))
    muzzle = 1.0 + muzzle_amp * max(0.0, -ny) * math.exp(-((nz + 0.15) / 0.46) ** 2)

    rx = (0.492 + 0.022 * t) * w_scale * cheek_bulge * bell_flute * egg_taper
    ry = (0.388 + 0.008 * t) * d_scale * f_blend * muzzle * bell_flute
    rz = (0.376 - 0.010 * t) * h_scale * chin_flat * crown_dome
    sq = 1.0 + (0.032 * t) * (nx * nx * nz * nz * 4.0)
    return Vector((nx * rx * sq, -0.020 + ny * ry, cz + nz * rz * sq))


def eval_cheek_puff_offset(pos, cz=1.068):
    cx, cy, z0 = 0.260, -0.178, cz - 0.105
    dx = abs(pos.x) - cx
    dy = pos.y - cy
    dz = pos.z - z0
    dist = math.sqrt((dx / 0.36) ** 2 + (dy / 0.34) ** 2 + (dz / 0.29) ** 2)
    w = math.exp(-(dist * dist) * 0.92)
    crown_guard = max(0.0, min(1.0, (cz + 0.176 - pos.z) / 0.24))
    w *= crown_guard
    if w < 1e-4:
        return Vector((0.0, 0.0, 0.0))
    sign_x = 1.0 if pos.x >= 0.0 else -1.0
    radial = Vector((abs(pos.x), pos.y + 0.02, pos.z - (cz - 0.072)))
    radial = radial.normalized() if radial.length > 1e-5 else Vector((1.0, -0.4, -0.1)).normalized()
    center_taper = min(1.0, max(0.0, (abs(pos.x) - 0.05) / 0.16))
    mag = 0.114 * w * center_taper
    return Vector((sign_x * abs(radial.x) * mag, radial.y * mag * 0.72, radial.z * mag * 0.28))


def build_mochi_head(mat_head, mat_face, head_cfg=None):
    """
    Build `Char_Head` + conformal `Char_FaceDecal` with SEAM-FREE front-centered UV (`u = 0.5` = front center!),
    round `CheekPuff` Shape Key, AND continuous `SculptBlockout` Shape Key (value 1.0 -> 0.0 shows real
    continuous gray-clay sculpting deformation from primitive blockout to finished species head!).
    """
    head_cfg = head_cfg or {}
    cz = head_cfg.get("cz", 1.068)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=13, use_grid_fill=True)
    dirs = []
    for v in bm.verts:
        d = v.co.normalized()
        dirs.append(d.copy())
        v.co = eval_head_surface(d.x, d.y, d.z, head_cfg, sculpt_t=1.0)

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        us, vs = [], []
        for loop in f.loops:
            p = loop.vert.co - Vector((0.0, -0.020, cz))
            # u = 0.5 is DEAD FRONT CENTER (x=0, y<0); seam lies cleanly on back (u=0/1)!
            u = (math.atan2(p.x, -p.y) / (2.0 * math.pi) + 0.5) % 1.0
            v_coord = max(0.0, min(1.0, (p.z + 0.42) / 0.84))
            us.append(u)
            vs.append(v_coord)
        if max(us) - min(us) > 0.5:
            us = [u + 1.0 if u < 0.5 else u for u in us]
        for loop, u, vc in zip(f.loops, us, vs):
            loop[uv_layer].uv = (u, vc)

    head_mesh = bpy.data.meshes.new("Char_Head_Mesh")
    bm.to_mesh(head_mesh)
    bm.free()

    head_obj = bpy.data.objects.new("Char_Head", head_mesh)
    bpy.context.scene.collection.objects.link(head_obj)
    head_obj.data.materials.append(mat_head)

    head_obj.shape_key_add(name="Basis", from_mix=False)
    sk_head = head_obj.shape_key_add(name="CheekPuff", from_mix=False)
    for i, v in enumerate(head_mesh.vertices):
        sk_head.data[i].co = v.co + eval_cheek_puff_offset(v.co, cz)
    sk_head.value = 0.0

    # Continuous sculpting blockout shape key (used during gray-clay sculpting showcase & editable in .blend!)
    sk_block = head_obj.shape_key_add(name="SculptBlockout", from_mix=False)
    for i, d in enumerate(dirs):
        sk_block.data[i].co = eval_head_surface(d.x, d.y, d.z, head_cfg, sculpt_t=0.0)
    sk_block.value = 0.0

    def head_outline_weight(co):
        # Smooth open-neck front chin contour fade (matches Axolotl 9.8/10 storybook linework!)
        if co.z < cz - 0.255:
            z_t = max(0.0, min(1.0, (co.z - (cz - 0.365)) / 0.11))
            x_t = max(0.0, min(1.0, (abs(co.x) - 0.16) / 0.22))
            return 0.78 + 0.22 * max(z_t, x_t)
        return 1.0

    bake_smooth_normals_to_vcol(head_obj, weight_fn=head_outline_weight)

    # Conformal FaceDecal
    nu, nv = 36, 20
    az_max = math.radians(72.0)
    el_min = math.radians(-40.0)
    el_max = math.radians(34.0)

    bm_f = bmesh.new()
    grid = []
    for j in range(nv + 1):
        vf = j / nv
        el = el_min + (el_max - el_min) * vf
        row = []
        for i in range(nu + 1):
            uf = i / nu
            az = -az_max + 2.0 * az_max * uf
            nx = math.sin(az) * math.cos(el)
            ny = -math.cos(az) * math.cos(el)
            nz = math.sin(el)
            p0 = eval_head_surface(nx, ny, nz, head_cfg, sculpt_t=1.0)
            eps = 0.01
            p_u = eval_head_surface(math.sin(az + eps) * math.cos(el), -math.cos(az + eps) * math.cos(el), math.sin(el), head_cfg, sculpt_t=1.0)
            p_v = eval_head_surface(math.sin(az) * math.cos(el + eps), -math.cos(az) * math.cos(el + eps), math.sin(el + eps), head_cfg, sculpt_t=1.0)
            n_out = (p_u - p0).cross(p_v - p0).normalized()
            if n_out.y > 0:
                n_out = -n_out
            row.append(bm_f.verts.new(p0 + n_out * 0.008))
        grid.append(row)

    uv_f = bm_f.loops.layers.uv.new("UVMap")
    for j in range(nv):
        for i in range(nu):
            face = bm_f.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            v_bot = 1.0 - (j / nv)
            v_top = 1.0 - ((j + 1) / nv)
            for loop, uv in zip(
                face.loops,
                [(i / nu, v_bot), ((i + 1) / nu, v_bot), ((i + 1) / nu, v_top), (i / nu, v_top)],
            ):
                loop[uv_f].uv = uv

    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces[:])
    if sum(f.normal.y for f in bm_f.faces) / max(1, len(bm_f.faces)) > 0:
        bmesh.ops.reverse_faces(bm_f, faces=bm_f.faces[:])

    face_mesh = bpy.data.meshes.new("Char_FaceDecal_Mesh")
    bm_f.to_mesh(face_mesh)
    bm_f.free()

    face_obj = bpy.data.objects.new("Char_FaceDecal", face_mesh)
    bpy.context.scene.collection.objects.link(face_obj)
    face_obj.data.materials.append(mat_face)

    face_obj.shape_key_add(name="Basis", from_mix=False)
    sk_face = face_obj.shape_key_add(name="CheekPuff", from_mix=False)
    for i, v in enumerate(face_mesh.vertices):
        sk_face.data[i].co = v.co + eval_cheek_puff_offset(v.co, cz)
    sk_face.value = 0.0
    bake_smooth_normals_to_vcol(face_obj)

    return head_obj, face_obj


# ============================================================================
# 2. PLUMP PEAR TORSO + SPECIES-SCULPTED FEET + WATERTIGHT BALL-JOINT ARMS
# ============================================================================

def build_mochi_body_and_arms(mat_body, mat_arm, body_cfg=None):
    """
    Build `Char_Body` (seam-free front-centered UV `u = 0.5` = front!, plumper Mashimaro pear silhouette
    with `SculptBlockout` continuous deformation key & species-authentic feet) + `Char_Arm_L` / `Char_Arm_R`
    with deep internal ball-joint shoulders embedded ~5.5cm inside the chest so arms NEVER detach!
    """
    body_cfg = body_cfg or {}
    belly_w = body_cfg.get("belly_width", 1.07)
    hip_fullness = body_cfg.get("hip_fullness", 1.05)
    neck_fullness = body_cfg.get("neck_fullness", 1.06)
    arm_style = body_cfg.get("arm_style", "paw")  # 'paw' | 'mitten' | 'flipper' | 'frog_webbed' | 'octo_arm'
    foot_style = body_cfg.get("foot_style", "stubby")  # 'stubby' | 'webbed' | 'wide_paw' | 'octo_curls' | 'jelly_tentacles'

    mb = bpy.data.metaballs.new("CharBodyMB")
    mb.resolution = 0.0185
    mb.render_resolution = 0.0185
    mb.threshold = 0.55

    # Plumper, chubbier lower-weighted Mashimaro dumpling torso (fixes skinny peanut look!)
    add_ell(mb, (0.0, -0.020, 0.305), 0.562, sx=1.18 * belly_w * hip_fullness, sy=1.05, sz=0.84)
    add_ell(mb, (0.0, -0.118, 0.315), 0.482, sx=1.10 * belly_w, sy=0.95, sz=0.80)
    add_ell(mb, (0.0, +0.084, 0.305), 0.440, sx=1.09 * belly_w * hip_fullness, sy=0.89, sz=0.80)
    add_ell(mb, (0.0, -0.030, 0.520), 0.500, sx=1.08 * belly_w, sy=0.99, sz=0.88)
    add_ell(mb, (0.0, +0.072, 0.514), 0.428, sx=1.05 * belly_w, sy=0.91, sz=0.84)
    # Fuller cozy neck/shoulder cushion so head melts warmly into torso
    add_ell(mb, (0.0, +0.002, 0.688), 0.430, sx=1.06 * neck_fullness, sy=0.93 * neck_fullness, sz=0.80)
    add_ell(mb, (0.0, +0.010, 0.790), 0.372, sx=1.02 * neck_fullness, sy=0.86 * neck_fullness, sz=0.70)

    for s in (-1.0, 1.0):
        add_cap(mb, (s * 0.214, -0.022, 0.175), (s * 0.232, -0.048, 0.044), 0.112, stiff=2.4)
        if foot_style == "webbed":
            # Smooth 3-toed webbed feet (Emperor Penguin, Prism Frog — clean sleek silhouette!)
            add_ell(mb, (s * 0.242, -0.095, 0.034), 0.132, sx=1.22, sy=1.60, sz=0.38, rot=(0.0, 0.0, s * -0.20))
            for toe_off, ty_off in [(-0.052, -0.048), (0.0, -0.068), (+0.052, -0.045)]:
                add_ell(mb, (s * (0.242 + toe_off), -0.112 + ty_off, 0.032), 0.048, sx=0.86, sy=1.25, sz=0.40)
        elif foot_style == "wide_paw":
            # Chunky seated plush paws peeking forward cleanly (Panda, Tabby, Fox, Corgi, Raccoon, Hare!)
            add_ell(mb, (s * 0.242, -0.088, 0.050), 0.148, sx=1.14, sy=1.52, sz=0.56, rot=(0.0, 0.0, s * -0.14))
            add_ell(mb, (s * 0.256, -0.155, 0.046), 0.082, sx=1.18, sy=0.92, sz=0.58)
        elif foot_style == "octo_curls":
            # Curled stubby octopus tentacle feet flaring playfully outward!
            add_ell(mb, (s * 0.245, -0.078, 0.040), 0.132, sx=1.18, sy=1.45, sz=0.45, rot=(0.0, 0.0, s * -0.25))
            add_cap(mb, (s * 0.295, -0.068, 0.042), (s * 0.420, -0.030, 0.068), 0.068, stiff=2.8)
            add_ell(mb, (s * 0.445, -0.015, 0.088), 0.058, sx=0.95, sy=0.95, sz=1.05)
        elif foot_style == "jelly_tentacles":
            # Cute double-lobed curled jellyfish stubby tentacle feet!
            add_ell(mb, (s * 0.215, -0.068, 0.038), 0.115, sx=1.05, sy=1.35, sz=0.46, rot=(0.0, 0.0, s * -0.15))
            add_ell(mb, (s * 0.305, -0.055, 0.036), 0.082, sx=1.08, sy=1.22, sz=0.44, rot=(0.0, 0.0, s * -0.30))
        else:
            add_ell(mb, (s * 0.238, -0.072, 0.036), 0.132, sx=1.10, sy=1.56, sz=0.42, rot=(0.0, 0.0, s * -0.18))
            add_ell(mb, (s * 0.275, -0.118, 0.032), 0.072, sx=1.12, sy=1.24, sz=0.40)

    add_ell(mb, (0.0, -0.015, 0.004), 0.19, sx=0.84, sy=2.0, sz=0.58, neg=True)

    body_obj = convert_metaball("Char_Body", mb, smooth_iters=3, target_tris=3500)

    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    min_z = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= min_z
        if v.co.z < 0.022:
            v.co.z = 0.002
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        us, vs = [], []
        for loop in f.loops:
            p = loop.vert.co
            # Seam-free front center u = 0.5!
            u = (math.atan2(p.x, -p.y) / (2.0 * math.pi) + 0.5) % 1.0
            v_coord = max(0.0, min(1.0, p.z / 0.82))
            us.append(u)
            vs.append(v_coord)
        if max(us) - min(us) > 0.5:
            us = [u + 1.0 if u < 0.5 else u for u in us]
        for loop, u, vc in zip(f.loops, us, vs):
            loop[uv_layer].uv = (u, vc)
    bm.to_mesh(body_obj.data)
    bm.free()

    # Add continuous SculptBlockout shape key on Char_Body (smooth capsule blockout -> final pear+feet!)
    body_obj.shape_key_add(name="Basis", from_mix=False)
    sk_b_block = body_obj.shape_key_add(name="SculptBlockout", from_mix=False)
    b_center = Vector((0.0, -0.015, 0.40))
    for i, v in enumerate(body_obj.data.vertices):
        d = v.co - b_center
        ln = d.length
        if ln > 1e-5:
            dn = d / ln
            block_co = Vector((dn.x * 0.42, -0.015 + dn.y * 0.36, max(0.004, 0.40 + dn.z * 0.395)))
        else:
            block_co = v.co.copy()
        sk_b_block.data[i].co = block_co
    sk_b_block.value = 0.0

    body_obj.data.materials.append(mat_body)
    bake_smooth_normals_to_vcol(body_obj)

    belly_verts = [v.co for v in body_obj.data.vertices if 0.24 <= v.co.z <= 0.42]
    belly_rx = max(abs(v.x) for v in belly_verts)
    belly_front_y = min(v.y for v in belly_verts)
    chest_verts = [v.co for v in body_obj.data.vertices if 0.52 <= v.co.z <= 0.64]
    chest_rx = max(abs(v.x) for v in chest_verts)

    bpy.context.view_layer.update()

    def snap_to_body(x, y, z, offset_out):
        hit, loc, norm, _ = body_obj.closest_point_on_mesh(Vector((x, y, z)))
        if not hit or norm.length < 1e-5:
            return Vector((x, y, z))
        return loc + norm.normalized() * offset_out

    arm_objs = []
    arm_joints = {}
    for side, name in ((+1.0, "Char_Arm_L"), (-1.0, "Char_Arm_R")):
        mba = bpy.data.metaballs.new(f"{name}_MB")
        mba.resolution = 0.009
        mba.render_resolution = 0.009
        mba.threshold = 0.6

        if arm_style == "flipper":
            sh_surface = snap_to_body(side * (chest_rx * 0.84), -0.055, 0.562, offset_out=-0.015)
            sh_core = Vector((side * (chest_rx * 0.26), -0.010, 0.562))
            sh_pivot = sh_surface.lerp(Vector((side * (chest_rx * 0.36), -0.020, 0.562)), 0.46)
            mid = sh_surface + Vector((side * 0.165, -0.048, -0.140))
            wr = sh_surface + Vector((side * 0.235, -0.068, -0.285))
            arm_joints[name] = (sh_pivot, wr)
            add_ell(mba, sh_pivot, 0.090, sx=1.06, sy=1.06, sz=1.02, stiff=2.0)
            add_cap(mba, sh_core, sh_surface, 0.082, stiff=2.0)
            add_cap(mba, sh_surface, mid, 0.076, stiff=2.2)
            add_cap(mba, mid, wr, 0.050, stiff=2.5)
            add_ell(mba, wr, 0.042, sx=0.72, sy=1.22, sz=1.34)
        else:
            sh_surface = snap_to_body(side * (chest_rx * 0.68), -0.128, 0.558, offset_out=-0.015)
            sh_core = Vector((side * (chest_rx * 0.22), -0.015, 0.558))
            sh_pivot = sh_surface.lerp(Vector((side * (chest_rx * 0.30), -0.025, 0.558)), 0.48)
            mid = snap_to_body(side * (belly_rx * 0.56), -0.228, 0.470, offset_out=0.054)
            wr = snap_to_body(side * (belly_rx * 0.36), -0.288, 0.398, offset_out=0.064)
            max_allowed_y = belly_front_y + 0.040
            if wr.y < max_allowed_y:
                wr.y = max_allowed_y
            arm_joints[name] = (sh_pivot, wr)

            add_ell(mba, sh_pivot, 0.090, sx=1.06, sy=1.06, sz=1.02, stiff=2.0)
            add_cap(mba, sh_core, sh_surface, 0.082, stiff=2.0)
            add_cap(mba, sh_surface, mid, 0.078, stiff=2.0)
            add_cap(mba, mid, wr, 0.070, stiff=2.1)
            add_ell(mba, wr, 0.070 if arm_style == "paw" else 0.060, sx=1.10, sy=0.88, sz=0.96)

            if arm_style in ("mitten", "frog_webbed"):
                limb_dir = Vector((-side * 0.42, -0.10, -0.90)).normalized()
                inward = Vector((-side * 0.94, +0.16, +0.28)).normalized()
                inward = (inward - limb_dir * inward.dot(limb_dir)).normalized()
                for td, tl in zip(
                    [(limb_dir * 0.72 + inward * 0.69).normalized(), limb_dir, (limb_dir * 0.72 - inward * 0.69).normalized()],
                    [0.056, 0.064, 0.054],
                ):
                    add_cap(mba, wr + td * 0.024, wr + td * tl, 0.024, stiff=4.2)
                    if arm_style == "frog_webbed":
                        add_ell(mba, wr + td * (tl + 0.012), 0.028, sx=1.0, sy=1.0, sz=1.0, stiff=3.2)

        a_obj = convert_metaball(name, mba, smooth_iters=2, target_tris=980)

        # Clean arm UV: v=0 at shoulder -> v=1 at paw tip (enables crisp dipped socks/cuffs/stripes!)
        bm_a = bmesh.new()
        bm_a.from_mesh(a_obj.data)
        uv_a = bm_a.loops.layers.uv.new("UVMap")
        axis = wr - sh_surface
        axis_len2 = max(1e-5, axis.length_squared)
        for f in bm_a.faces:
            for loop in f.loops:
                p = loop.vert.co
                t_arm = max(0.0, min(1.0, (p - sh_surface).dot(axis) / axis_len2))
                u_arm = 0.5 + 0.5 * max(-1.0, min(1.0, (p.x - sh_surface.x) / 0.16))
                loop[uv_a].uv = (u_arm, t_arm)
        bm_a.to_mesh(a_obj.data)
        bm_a.free()

        a_obj.data.materials.append(mat_arm)

        def arm_outline_weight(co, sh_p=sh_pivot.copy(), sh_s=sh_surface.copy()):
            d_piv = (co - sh_p).length
            d_surf = (co - sh_s).length
            t_piv = max(0.0, min(1.0, (d_piv - 0.088) / 0.052))
            t_surf = max(0.0, min(1.0, (d_surf - 0.042) / 0.048))
            t = min(t_piv, t_surf)
            return t * t * (3.0 - 2.0 * t)

        bake_smooth_normals_to_vcol(a_obj, weight_fn=arm_outline_weight)
        arm_objs.append(a_obj)

    return body_obj, arm_objs[0], arm_objs[1], arm_joints


# ============================================================================
# 3. REUSABLE 3D SCULPTED ANATOMY BUILDERS (EARS, HORNS, WINGS, SHELLS, TAILS)
# ============================================================================

def build_pointed_ears(mat_ear, root_x=0.31, root_y=0.01, root_z=1.31, length=0.36, width=0.145, thick=0.062, tilt_out_deg=20.0, sweep_back_deg=8.0, tip_round=0.45):
    """
    Build plump 3D pointed Mashimaro ears (`Char_Ear_L` & `Char_Ear_R`) with subtle front inner-ear
    concavity and crisp UV (`u`: front/back side with `u in [0.15, 0.85]` on front face; `v`: 0=base -> 1=tip!).
    """
    ear_objs = []
    ear_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        nu, nring = 22, 16
        root = Vector((side * root_x, root_y, root_z))
        out_rad = math.radians(tilt_out_deg)
        back_rad = math.radians(sweep_back_deg)
        dir_u = Vector((
            side * math.sin(out_rad) * math.cos(back_rad),
            math.sin(back_rad),
            math.cos(out_rad) * math.cos(back_rad),
        )).normalized()
        front_hint = Vector((side * 0.25, -0.96, 0.0)).normalized()
        dir_w = dir_u.cross(front_hint).normalized()
        if dir_w.x * side < 0:
            dir_w = -dir_w
        dir_f = dir_w.cross(dir_u).normalized()
        if dir_f.y > 0:
            dir_f = -dir_f

        rings = []
        uvs = {}
        v_map = {}
        for i in range(nu + 1):
            t = i / nu
            # Smooth plump ear taper with soft rounded tip
            env_w = (math.sin(min(1.0, t * 1.15) * math.pi * 0.5) ** 0.35) * ((1.0 - t * 0.86) ** tip_round)
            if t > 0.86:
                env_w *= math.sqrt(max(0.0, 1.0 - ((t - 0.86) / 0.14) ** 2))
            w_here = width * env_w
            th_here = thick * (0.45 + 0.55 * env_w)
            arch_f = 0.025 * length * math.sin(t * math.pi)
            c = root + dir_u * (t * length) + dir_f * arch_f
            if i == 0 or i == nu:
                v = bm.verts.new(c)
                rings.append([v])
                uvs[v] = (0.5, t)
                v_map[v] = t
            else:
                ring = []
                for j in range(nring):
                    ang = (j / nring) * 2.0 * math.pi
                    ca, sa = math.cos(ang), math.sin(ang)
                    # Slight front-face inner-ear dish (`sa > 0` = front face toward `-y`)
                    f_dish = th_here * sa * (0.68 if sa > 0 else 1.15)
                    p = c + dir_w * (w_here * ca) + dir_f * f_dish
                    v = bm.verts.new(p)
                    ring.append(v)
                    # Front face maps to u in [0.0, 0.5], back face to u in [0.5, 1.0]!
                    u_val = (0.25 + 0.25 * ca) if sa >= 0 else (0.75 - 0.25 * ca)
                    uvs[v] = (u_val, t)
                    v_map[v] = t
                rings.append(ring)

        def add_f(vs):
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_layer].uv = uvs[lp.vert]

        for j in range(nring):
            jn = (j + 1) % nring
            add_f((rings[0][0], rings[1][jn], rings[1][j]))
        for i in range(1, nu - 1):
            for j in range(nring):
                jn = (j + 1) % nring
                add_f((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
        for j in range(nring):
            jn = (j + 1) % nring
            add_f((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))

        bm.verts.index_update()
        bm.verts.ensure_lookup_table()
        wmap = {v.index: v_map[v] for v in bm.verts}
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = bpy.data.meshes.new(f"Char_Ear_{tag}_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"Char_Ear_{tag}", mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(mat_ear)
        # Fade outline weight near buried ear root so ears melt smoothly into head!
        bake_smooth_normals_to_vcol(obj, weight_fn=lambda co, r=root.copy(): max(0.0, min(1.0, ((co - r).length - 0.04) / 0.06)))
        ear_objs.append((obj, tag, wmap))
        ear_bones.append({
            "tag": tag,
            "side": side,
            "root": root,
            "mid": root + dir_u * (length * 0.48),
            "tip": root + dir_u * length,
        })
    return ear_objs, ear_bones


def build_round_ears(mat_ear, root_x=0.35, root_y=0.02, root_z=1.35, rad_x=0.145, rad_y=0.105, rad_z=0.145, name_prefix="Char_Ear"):
    """Sculpted plump 3D round ears (Panda) or elevated frog eye-domes (Prism Frog)."""
    ear_objs = []
    ear_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2.0)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
        center = Vector((side * root_x, root_y, root_z))
        uv_layer = bm.loops.layers.uv.new("UVMap")
        for v in bm.verts:
            d = v.co.normalized()
            v.co = Vector((center.x + d.x * rad_x, center.y + d.y * rad_y, center.z + d.z * rad_z))
        for f in bm.faces:
            for lp in f.loops:
                p = lp.vert.co - center
                u = 0.5 + 0.5 * max(-1.0, min(1.0, p.x / max(1e-4, rad_x)))
                vc = 0.5 + 0.5 * max(-1.0, min(1.0, p.z / max(1e-4, rad_z)))
                lp[uv_layer].uv = (u, vc)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = bpy.data.meshes.new(f"{name_prefix}_{tag}_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"{name_prefix}_{tag}", mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(mat_ear)
        bake_smooth_normals_to_vcol(obj)
        root = center - Vector((side * rad_x * 0.35, 0.0, rad_z * 0.45))
        tip = center + Vector((side * rad_x * 0.45, 0.0, rad_z * 0.65))
        ear_objs.append((obj, tag, {i: 0.35 for i in range(len(obj.data.vertices))}))
        ear_bones.append({"tag": tag, "side": side, "root": root, "mid": center, "tip": tip})
    return ear_objs, ear_bones


def build_sculpted_whiskers(mat_whisker, cz=1.068):
    """4 crisp bold tapered 3D curved cat whiskers sticking cleanly past cheeks (Orange Tabby)."""
    bm = bmesh.new()
    for side in (+1.0, -1.0):
        for z_off, pitch_deg, sweep_back, length in [
            (-0.046, +9.0, 0.050, 0.295),
            (-0.108, -7.0, 0.042, 0.285),
        ]:
            p0 = Vector((side * 0.370, -0.225, cz + z_off))
            p1 = Vector((side * (0.370 + length * 0.55), -0.225 + sweep_back * 0.35, cz + z_off + math.sin(math.radians(pitch_deg)) * length * 0.55))
            p2 = Vector((side * (0.370 + length), -0.225 + sweep_back, cz + z_off + math.sin(math.radians(pitch_deg)) * length))
            nu, nring = 10, 8
            rings = []
            for i in range(nu + 1):
                t = i / nu
                c = ((1 - t) ** 2) * p0 + 2 * (1 - t) * t * p1 + (t ** 2) * p2
                tang = (2 * (1 - t) * (p1 - p0) + 2 * t * (p2 - p1)).normalized()
                up = Vector((0.0, 0.0, 1.0))
                fwd = tang.cross(up).normalized()
                up2 = fwd.cross(tang).normalized()
                rad = 0.0175 * (1.0 - 0.46 * t)
                if i == nu:
                    rings.append([bm.verts.new(c)])
                else:
                    ring = []
                    for j in range(nring):
                        ang = (j / nring) * 2.0 * math.pi
                        ring.append(bm.verts.new(c + fwd * (rad * math.cos(ang)) + up2 * (rad * math.sin(ang))))
                    rings.append(ring)
            bm.faces.new(list(reversed(rings[0])))
            for i in range(nu - 1):
                for j in range(nring):
                    jn = (j + 1) % nring
                    bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
            for j in range(nring):
                jn = (j + 1) % nring
                bm.faces.new((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new("Char_HeadDetail_Whiskers_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Char_HeadDetail_Whiskers", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_whisker)
    bake_smooth_normals_to_vcol(obj, weight_fn=lambda co: max(0.0, min(1.0, (abs(co.x) - 0.42) / 0.10)) * 0.55)
    return obj


def build_sculpted_chest_ruff(mat_ruff, body_obj, z_top=0.720, width=0.33, drop=0.19, tufts=3, name="Char_BodyDetail_Ruff"):
    """
    Sleek curved parametric plush fur collar bib hugging the upper chest with crisp gentle V-scallop
    points (Bandit Raccoon & March Hare — smooth storybook plush cushion, ZERO dripping blobs!).
    """
    bm = bmesh.new()
    nu, nv = 28, 7

    def snap(x, z, out=0.022):
        hit, loc, norm, _ = body_obj.closest_point_on_mesh(Vector((x, -0.58, z)))
        return (loc + norm.normalized() * out) if (hit and norm.length > 1e-5) else Vector((x, -0.36, z))

    front_grid = []
    back_grid = []
    for j in range(nv + 1):
        vf = j / nv  # 0 = top neck seam, 1 = bottom scalloped fur tips
        f_row = []
        b_row = []
        for i in range(nu + 1):
            uf = -1.0 + 2.0 * (i / nu)  # -1..+1 across chest width
            # Gentle arch along collar + 3 crisp rounded-V fur peaks at uf = -0.52, 0.0, +0.52!
            arch = math.cos(uf * math.pi * 0.5)
            p_mid = math.exp(-((uf / 0.24) ** 2))
            p_side = math.exp(-(((abs(uf) - 0.56) / 0.20) ** 2))
            scallop_drop = drop * (0.45 * arch + 0.55 * p_mid + 0.34 * p_side)
            x = uf * width * (1.0 - 0.14 * vf)
            z = z_top - 0.025 * (uf * uf) - scallop_drop * vf
            # Plush pillow thickness tapering cleanly to soft edge at perimeter
            edge_taper = math.sin(max(0.02, min(0.98, 1.0 - abs(uf))) * math.pi * 0.5) ** 0.5
            thick = (0.019 * math.sin(vf * math.pi * 0.85) + 0.009) * edge_taper
            f_row.append(bm.verts.new(snap(x, z, out=0.008 + thick)))
            b_row.append(bm.verts.new(snap(x, z, out=-0.016)))
        front_grid.append(f_row)
        back_grid.append(b_row)

    for j in range(nv):
        for i in range(nu):
            bm.faces.new((front_grid[j][i], front_grid[j + 1][i], front_grid[j + 1][i + 1], front_grid[j][i + 1]))
            bm.faces.new((back_grid[j][i + 1], back_grid[j + 1][i + 1], back_grid[j + 1][i], back_grid[j][i]))
    # Stitch outer rim (top, bottom, left, right) cleanly watertight!
    for i in range(nu):
        bm.faces.new((front_grid[0][i], front_grid[0][i + 1], back_grid[0][i + 1], back_grid[0][i]))
        bm.faces.new((back_grid[nv][i], back_grid[nv][i + 1], front_grid[nv][i + 1], front_grid[nv][i]))
    for j in range(nv):
        bm.faces.new((back_grid[j][0], back_grid[j + 1][0], front_grid[j + 1][0], front_grid[j][0]))
        bm.faces.new((front_grid[j][nu], front_grid[j + 1][nu], back_grid[j + 1][nu], back_grid[j][nu]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_ruff)
    # Fade top half outline completely to 0 so collar tucks seamlessly under chin & ONLY bottom scalloped V-tufts ink!
    cut_z = z_top - drop * 0.42
    bake_smooth_normals_to_vcol(obj, weight_fn=lambda co: max(0.0, min(1.0, (cut_z - co.z) / 0.055)))
    return obj


def build_sculpted_paw_pads(mat_pad, body_obj, side_x=0.250, front_y=-0.205, pad_z=0.052, name="Char_BodyDetail_Pads"):
    """Raised 3D plush toe-beans & heel pads snugly glued to seated feet (bound 100% to Leg_L / Leg_R!)."""
    bm = bmesh.new()
    for side in (+1.0, -1.0):
        specs = [
            (side * side_x, front_y, pad_z - 0.005, 0.040, 0.015, 0.030),
            (side * (side_x - 0.034), front_y + 0.005, pad_z + 0.032, 0.015, 0.012, 0.015),
            (side * side_x, front_y + 0.002, pad_z + 0.041, 0.016, 0.012, 0.016),
            (side * (side_x + 0.034), front_y + 0.005, pad_z + 0.032, 0.015, 0.012, 0.015),
        ]
        for cx, cy, cz, rx, ry, rz in specs:
            hit, loc, norm, _ = body_obj.closest_point_on_mesh(Vector((cx, cy - 0.08, cz)))
            center = (loc + norm.normalized() * 0.004) if (hit and norm.length > 1e-5) else Vector((cx, cy, cz))
            bsub = bmesh.new()
            bmesh.ops.create_icosphere(bsub, subdivisions=2, radius=1.0)
            for v in bsub.verts:
                v.co = center + Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
            v_map = {v: bm.verts.new(v.co) for v in bsub.verts}
            for f in bsub.faces:
                bm.faces.new([v_map[v] for v in f.verts])
            bsub.free()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_pad)
    bake_smooth_normals_to_vcol(obj, weight_fn=lambda co: 0.42)
    return obj


def build_sculpted_forehead_gem(mat_gem, center, rx=0.050, ry=0.024, rz=0.072, name="Char_HeadDetail_Gem"):
    """Beveled 3D faceted diamond crystal gem stud (Prism Frog, Snap Viper)."""
    bm = bmesh.new()
    c = Vector(center)
    # 4 outer rim points + raised front apex + buried back anchor
    v_top = bm.verts.new(c + Vector((0.0, 0.010, +rz)))
    v_bot = bm.verts.new(c + Vector((0.0, 0.010, -rz)))
    v_l = bm.verts.new(c + Vector((+rx, 0.014, 0.0)))
    v_r = bm.verts.new(c + Vector((-rx, 0.014, 0.0)))
    v_front = bm.verts.new(c + Vector((0.0, -ry, 0.0)))
    v_back = bm.verts.new(c + Vector((0.0, +ry * 1.4, 0.0)))
    for tri in [
        (v_top, v_front, v_l), (v_l, v_front, v_bot), (v_bot, v_front, v_r), (v_r, v_front, v_top),
        (v_top, v_l, v_back), (v_l, v_bot, v_back), (v_bot, v_r, v_back), (v_r, v_top, v_back),
    ]:
        bm.faces.new(tri)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_gem)
    bake_smooth_normals_to_vcol(obj, weight_fn=lambda co: 0.65)
    return obj


def build_sculpted_penguin_beak(mat_beak, cz=1.068):
    """Plump two-part 3D curved smiling apricot penguin beak (upper bill + lower smile lip)."""
    bm = bmesh.new()
    # Upper plump rounded bill dome
    b1 = bmesh.new()
    bmesh.ops.create_cube(b1, size=2.0)
    bmesh.ops.subdivide_edges(b1, edges=b1.edges[:], cuts=6, use_grid_fill=True)
    c_up = Vector((0.0, -0.448, cz - 0.068))
    for v in b1.verts:
        d = v.co.normalized()
        taper = 1.0 - 0.25 * max(0.0, -d.y)
        smile_arch = -0.012 * (1.0 - d.x * d.x) if d.z < 0 else 0.0
        v.co = c_up + Vector((d.x * 0.122 * taper, d.y * 0.105, d.z * 0.048 * taper + smile_arch))
    vm1 = {v: bm.verts.new(v.co) for v in b1.verts}
    for f in b1.faces:
        bm.faces.new([vm1[v] for v in f.verts])
    b1.free()

    # Lower cute tucked chin-beak lip
    b2 = bmesh.new()
    bmesh.ops.create_cube(b2, size=2.0)
    bmesh.ops.subdivide_edges(b2, edges=b2.edges[:], cuts=5, use_grid_fill=True)
    c_lo = Vector((0.0, -0.432, cz - 0.104))
    for v in b2.verts:
        d = v.co.normalized()
        taper = 1.0 - 0.22 * max(0.0, -d.y)
        v.co = c_lo + Vector((d.x * 0.094 * taper, d.y * 0.082, d.z * 0.032 * taper))
    vm2 = {v: bm.verts.new(v.co) for v in b2.verts}
    for f in b2.faces:
        bm.faces.new([vm2[v] for v in f.verts])
    b2.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new("Char_Beak_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Char_Beak", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_beak)
    bake_smooth_normals_to_vcol(obj)
    return obj


def build_sculpted_sucker_beads(mat_sucker, points_and_normals, radius=0.028, name="Char_TailDetail_Suckers"):
    """Raised 3D plush dome suction cups for Mimic Octopus tentacles, feet, and dumbo ear-fins."""
    bm = bmesh.new()
    for pt, nrm in points_and_normals:
        c = Vector(pt)
        n = Vector(nrm).normalized()
        up = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        t1 = n.cross(up).normalized()
        t2 = n.cross(t1).normalized()
        bsub = bmesh.new()
        bmesh.ops.create_icosphere(bsub, subdivisions=2, radius=1.0)
        for v in bsub.verts:
            local = v.co
            # Flat-backed plush suction dome projecting outward along n
            h = (local.z * 0.58 + 0.15) * radius
            v.co = c + t1 * (local.x * radius) + t2 * (local.y * radius) + n * h
        vm = {v: bm.verts.new(v.co) for v in bsub.verts}
        for f in bsub.faces:
            bm.faces.new([vm[v] for v in f.verts])
        bsub.free()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_sucker)
    bake_smooth_normals_to_vcol(obj, weight_fn=lambda co: 0.52)
    return obj


def build_sculpted_spark_stars(mat_spark, points_and_normals, size=0.042, name="Char_HeadDetail_Sparks"):
    """Plump 3D 4-point star sparkle accents for Storm Jellyfish cheeks & tail tip."""
    bm = bmesh.new()
    for pt, nrm in points_and_normals:
        c = Vector(pt)
        n = Vector(nrm).normalized()
        up = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        t1 = n.cross(up).normalized()
        t2 = n.cross(t1).normalized()
        ring = []
        for k in range(8):
            ang = (k / 8.0) * 2.0 * math.pi
            r = size if (k % 2 == 0) else size * 0.36
            ring.append(bm.verts.new(c + t1 * (r * math.cos(ang)) + t2 * (r * math.sin(ang))))
        vf = bm.verts.new(c + n * (size * 0.42))
        vb = bm.verts.new(c - n * (size * 0.32))
        for k in range(8):
            kn = (k + 1) % 8
            bm.faces.new((ring[k], ring[kn], vf))
            bm.faces.new((ring[kn], ring[k], vb))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_spark)
    bake_smooth_normals_to_vcol(obj, weight_fn=lambda co: 0.62)
    return obj


def build_sculpted_prism_belly(mat_prism, body_obj, name="Char_BodyDetail_Prism"):
    """Flush broad 3D cut-crystal faceted quartz belly panel hugging Prism Frog's full belly with zero hard rim."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    zc = 0.405
    rx, rz = 0.315, 0.275
    n_ring = 8

    def snap_belly(x, z, out=0.010):
        hit, loc, norm, _ = body_obj.closest_point_on_mesh(Vector((x, -0.55, z)))
        return (loc + norm.normalized() * out) if (hit and norm.length > 1e-5) else Vector((x, -0.41, z))

    v_center = bm.verts.new(snap_belly(0.0, zc, out=0.018))
    inner_ring = []
    outer_ring = []
    back_ring = []
    for k in range(n_ring):
        ang = (k / n_ring) * 2.0 * math.pi + math.pi / 8.0
        ca, sa = math.cos(ang), math.sin(ang)
        inner_ring.append(bm.verts.new(snap_belly(rx * 0.56 * ca, zc + rz * 0.56 * sa, out=0.014)))
        outer_ring.append(bm.verts.new(snap_belly(rx * ca, zc + rz * sa, out=0.004)))
        back_ring.append(bm.verts.new(snap_belly(rx * 0.94 * ca, zc + rz * 0.94 * sa, out=-0.018)))

    def uv_of(co):
        return (0.5 + max(-0.5, min(0.5, co.x / (rx * 2.0))), 0.5 + max(-0.5, min(0.5, (co.z - zc) / (rz * 2.0))))

    for k in range(n_ring):
        kn = (k + 1) % n_ring
        for vs in [
            (v_center, inner_ring[k], inner_ring[kn]),
            (inner_ring[k], outer_ring[k], outer_ring[kn], inner_ring[kn]),
            (outer_ring[k], back_ring[k], back_ring[kn], outer_ring[kn]),
        ]:
            f = bm.faces.new(vs)
            for lp in f.loops:
                lp[uv_layer].uv = uv_of(lp.vert.co)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat_prism)
    # Zero dark rim outline so crystal facets blend seamlessly across the full opalescent belly!
    bake_smooth_normals_to_vcol(obj, weight_fn=lambda co: 0.0)
    return obj


def build_floppy_pig_ears(mat_ear, root_x=0.29, root_y=0.02, root_z=1.37):
    """Build plump, chunky 3D folded-forward triangular floppy pig ears matching the doc reference."""
    ear_objs = []
    ear_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        root = Vector((side * root_x, root_y, root_z))
        # Plump thick triangular flap rising softly at crown corner, then folding forward & outward over temple!
        nu, nring = 18, 14
        rings = []
        vmap = {}
        uvs = {}
        for i in range(nu + 1):
            t = i / nu
            cx = root.x + side * (0.24 * t + 0.03 * math.sin(t * math.pi))
            cy = root.y - 0.195 * (max(0.0, t - 0.18) ** 1.25) * 1.35
            cz = root.z + 0.105 * math.sin(min(1.0, t * 1.15) * math.pi * 0.65) - 0.195 * (max(0.0, t - 0.36) ** 1.30) * 1.55
            c = Vector((cx, cy, cz))
            w_env = (math.sin(min(1.0, t * 1.25) * math.pi * 0.5) ** 0.55) * (1.0 - 0.52 * (t ** 1.4))
            if t > 0.86:
                w_env *= math.sqrt(max(0.0, 1.0 - ((t - 0.86) / 0.14) ** 2))
            hw = 0.155 * max(0.12, w_env)
            ht = 0.088 * (0.55 + 0.45 * max(0.12, w_env))
            if i == 0 or i == nu:
                v = bm.verts.new(c)
                rings.append([v])
                vmap[v] = t
                uvs[v] = (0.5, t)
            else:
                ring = []
                for j in range(nring):
                    ang = (j / nring) * 2.0 * math.pi
                    ca, sa = math.cos(ang), math.sin(ang)
                    p = c + Vector((side * (-0.025 * abs(sa)), hw * ca * 0.72, ht * sa))
                    v = bm.verts.new(p)
                    ring.append(v)
                    vmap[v] = t
                    uvs[v] = (0.5 + 0.5 * ca, t)
                rings.append(ring)
        for j in range(nring):
            jn = (j + 1) % nring
            f = bm.faces.new((rings[0][0], rings[1][jn], rings[1][j]))
            for lp in f.loops:
                lp[uv_layer].uv = uvs[lp.vert]
        for i in range(1, nu - 1):
            for j in range(nring):
                jn = (j + 1) % nring
                f = bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
                for lp in f.loops:
                    lp[uv_layer].uv = uvs[lp.vert]
        for j in range(nring):
            jn = (j + 1) % nring
            f = bm.faces.new((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))
            for lp in f.loops:
                lp[uv_layer].uv = uvs[lp.vert]
        bm.verts.index_update()
        bm.verts.ensure_lookup_table()
        wmap = {v.index: vmap[v] for v in bm.verts}
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = bpy.data.meshes.new(f"Char_Ear_{tag}_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"Char_Ear_{tag}", mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(mat_ear)
        bake_smooth_normals_to_vcol(obj, weight_fn=lambda co, r=root.copy(): max(0.0, min(1.0, ((co - r).length - 0.04) / 0.06)))
        tip = Vector((root.x + side * 0.24, root.y - 0.19, root.z - 0.08))
        mid = Vector((root.x + side * 0.13, root.y - 0.05, root.z + 0.07))
        ear_objs.append((obj, tag, wmap))
        ear_bones.append({"tag": tag, "side": side, "root": root, "mid": mid, "tip": tip})
    return ear_objs, ear_bones


def build_sculpted_pig_snout(mat_snout, mat_nostril, cz=1.015):
    """Build iconic plump oval 3D piggy snout + sculpted vertical dark oval nostril pills."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
    center = Vector((0.0, -0.455, cz))
    for v in bm.verts:
        d = v.co.normalized()
        # Slightly flattened front disc face for classic cartoon pig snout charm!
        front_flat = 0.72 if d.y < 0.0 else 1.0
        v.co = center + Vector((d.x * 0.145, d.y * 0.092 * front_flat, d.z * 0.092))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new("Char_HeadDetail_Snout_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    snout_obj = bpy.data.objects.new("Char_HeadDetail_Snout", mesh)
    bpy.context.scene.collection.objects.link(snout_obj)
    snout_obj.data.materials.append(mat_snout)
    bake_smooth_normals_to_vcol(snout_obj)

    bm_n = bmesh.new()
    for sx in (-0.050, +0.050):
        res = bmesh.ops.create_icosphere(bm_n, subdivisions=2, radius=1.0)
        for v in res["verts"]:
            v.co = Vector((sx + v.co.x * 0.020, -0.520 + v.co.y * 0.016, cz + 0.004 + v.co.z * 0.038))
    bmesh.ops.recalc_face_normals(bm_n, faces=bm_n.faces[:])
    n_mesh = bpy.data.meshes.new("Char_HeadDetail_Nostrils_Mesh")
    bm_n.to_mesh(n_mesh)
    bm_n.free()
    nostril_obj = bpy.data.objects.new("Char_HeadDetail_Nostrils", n_mesh)
    bpy.context.scene.collection.objects.link(nostril_obj)
    nostril_obj.data.materials.append(mat_nostril)
    bake_smooth_normals_to_vcol(nostril_obj, weight_fn=lambda co: 0.0)
    return snout_obj, nostril_obj


def build_sculpted_platypus_bill(mat_bill, mat_nostril, cz=0.985):
    """Build iconic plump rounded-trapezoid slate duckbill (`Char_Beak`) + twin dark nostrils."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=7, use_grid_fill=True)
    center = Vector((0.0, -0.465, cz))
    for v in bm.verts:
        d = v.co.normalized()
        # Iconic cartoon platypus duckbill: plump rounded trapezoid sloping gently down & flaring wide at bottom lip!
        front_t = max(0.0, min(1.0, (-d.y + 0.40) / 1.40))
        lower_t = max(0.0, min(1.0, (-d.z + 0.50) / 1.50))
        flare_x = 0.68 + 0.44 * lower_t + 0.18 * front_t
        dip_z = -0.042 * (front_t ** 1.15)
        v.co = center + Vector((d.x * 0.175 * flare_x, d.y * 0.172, d.z * 0.132 + dip_z))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new("Char_Beak_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    bill_obj = bpy.data.objects.new("Char_Beak", mesh)
    bpy.context.scene.collection.objects.link(bill_obj)
    bill_obj.data.materials.append(mat_bill)
    bake_smooth_normals_to_vcol(bill_obj)

    bm_n = bmesh.new()
    for sx in (-0.052, +0.052):
        res = bmesh.ops.create_icosphere(bm_n, subdivisions=2, radius=1.0)
        for v in res["verts"]:
            v.co = Vector((sx + v.co.x * 0.020, -0.618 + v.co.y * 0.015, cz - 0.036 + v.co.z * 0.014))
    bmesh.ops.recalc_face_normals(bm_n, faces=bm_n.faces[:])
    n_mesh = bpy.data.meshes.new("Char_HeadDetail_Nostrils_Mesh")
    bm_n.to_mesh(n_mesh)
    bm_n.free()
    nostril_obj = bpy.data.objects.new("Char_HeadDetail_Nostrils", n_mesh)
    bpy.context.scene.collection.objects.link(nostril_obj)
    nostril_obj.data.materials.append(mat_nostril)
    bake_smooth_normals_to_vcol(nostril_obj, weight_fn=lambda co: 0.0)
    return bill_obj, nostril_obj


def build_sculpted_sloth_claws(mat_claw, body_obj, arm_joints):
    """Build 3 curved ivory-cream sloth claws on each hand (Arm_L/R) AND each sitting foot (Leg_L/R)."""
    # 1. Foot claws (`Char_BodyDetail_FootClaws` -> strictly bound to Leg_L/Leg_R!)
    bm_f = bmesh.new()
    for side in (+1.0, -1.0):
        for k, (x_off, y_off, z_off) in enumerate([(-0.046, -0.175, 0.038), (0.0, -0.195, 0.036), (+0.046, -0.178, 0.038)]):
            base = Vector((side * (0.238 + x_off), y_off, z_off))
            tip = base + Vector((-side * 0.030, -0.088, -0.012))
            mid = base.lerp(tip, 0.5) + Vector((0.0, 0.0, 0.016))
            # Tapered 3-ring curved claw cone
            pts = [base, mid, tip]
            rads = [0.022, 0.015, 0.002]
            rings = []
            for p, rad in zip(pts, rads):
                ring = []
                for j in range(8):
                    ang = (j / 8.0) * 2.0 * math.pi
                    ring.append(bm_f.verts.new(p + Vector((rad * math.cos(ang), 0.0, rad * math.sin(ang)))))
                rings.append(ring)
            for ri in range(len(rings) - 1):
                for j in range(8):
                    jn = (j + 1) % 8
                    bm_f.faces.new((rings[ri][j], rings[ri][jn], rings[ri + 1][jn], rings[ri + 1][j]))
            bm_f.faces.new(rings[0][::-1])
            bm_f.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces[:])
    f_mesh = bpy.data.meshes.new("Char_BodyDetail_FootClaws_Mesh")
    bm_f.to_mesh(f_mesh)
    bm_f.free()
    foot_claws = bpy.data.objects.new("Char_BodyDetail_FootClaws", f_mesh)
    bpy.context.scene.collection.objects.link(foot_claws)
    foot_claws.data.materials.append(mat_claw)
    bake_smooth_normals_to_vcol(foot_claws, weight_fn=lambda co: 0.72)

    # 2. Hand claws (`Char_BodyDetail_ArmClaws` -> strictly bound to Arm_L/Arm_R!)
    bm_a = bmesh.new()
    for side, aname in ((+1.0, "Char_Arm_L"), (-1.0, "Char_Arm_R")):
        _, wr = arm_joints[aname]
        inward = Vector((-side * 0.82, -0.35, -0.45)).normalized()
        up_axis = Vector((0.0, -0.25, 1.0)).normalized()
        for k, dz in enumerate((-0.032, 0.0, +0.032)):
            base = wr + Vector((-side * 0.020, -0.028, dz))
            tip = base + inward * 0.095 + Vector((0.0, -0.015, -0.022))
            mid = base.lerp(tip, 0.5) + Vector((0.0, -0.016, 0.008))
            pts = [base, mid, tip]
            rads = [0.018, 0.012, 0.002]
            rings = []
            for p, rad in zip(pts, rads):
                ring = []
                for j in range(8):
                    ang = (j / 8.0) * 2.0 * math.pi
                    ring.append(bm_a.verts.new(p + up_axis * (rad * math.cos(ang)) + Vector((0.0, rad * math.sin(ang), 0.0))))
                rings.append(ring)
            for ri in range(len(rings) - 1):
                for j in range(8):
                    jn = (j + 1) % 8
                    bm_a.faces.new((rings[ri][j], rings[ri][jn], rings[ri + 1][jn], rings[ri + 1][j]))
            bm_a.faces.new(rings[0][::-1])
            bm_a.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm_a, faces=bm_a.faces[:])
    a_mesh = bpy.data.meshes.new("Char_BodyDetail_ArmClaws_Mesh")
    bm_a.to_mesh(a_mesh)
    bm_a.free()
    arm_claws = bpy.data.objects.new("Char_BodyDetail_ArmClaws", a_mesh)
    bpy.context.scene.collection.objects.link(arm_claws)
    arm_claws.data.materials.append(mat_claw)
    bake_smooth_normals_to_vcol(arm_claws, weight_fn=lambda co: 0.72)
    return foot_claws, arm_claws


def build_curved_horns(mat_horn, root_x=0.25, root_y=0.00, root_z=1.31, length=0.33, rad_base=0.076, ringed=True):
    """Curved tapered bronze wyrmling horns with optional sculpted 3D horizontal growth rings (Cinder Drake)."""
    ear_objs = []
    ear_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        nu, nring = 24, 14
        root = Vector((side * root_x, root_y, root_z))
        rings = []
        uvs = {}
        for i in range(nu + 1):
            t = i / nu
            cx = root.x + side * (0.16 * t + 0.05 * t * t) * (length / 0.30)
            cy = root.y + (0.06 * t * t) * (length / 0.30)
            cz = root.z + (0.25 * t - 0.02 * t * t) * (length / 0.30)
            c = Vector((cx, cy, cz))
            ring_wave = (1.0 + 0.085 * math.sin(t * 4.0 * 2.0 * math.pi) * (1.0 - 0.55 * t)) if ringed else 1.0
            r = rad_base * ((1.0 - t * 0.84) ** 0.68) * ring_wave
            if i == nu:
                v = bm.verts.new(c)
                rings.append([v])
                uvs[v] = (0.5, 1.0)
            else:
                ring = []
                for j in range(nring):
                    ang = (j / nring) * 2.0 * math.pi
                    p = c + Vector((r * math.cos(ang), r * math.sin(ang), 0.0))
                    v = bm.verts.new(p)
                    ring.append(v)
                    uvs[v] = (j / nring, t)
                rings.append(ring)
        for i in range(nu - 1):
            for j in range(nring):
                jn = (j + 1) % nring
                f = bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
                for lp in f.loops:
                    lp[uv_layer].uv = uvs[lp.vert]
        for j in range(nring):
            jn = (j + 1) % nring
            f = bm.faces.new((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))
            for lp in f.loops:
                lp[uv_layer].uv = uvs[lp.vert]
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = bpy.data.meshes.new(f"Char_Ear_{tag}_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"Char_Ear_{tag}", mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(mat_horn)
        bake_smooth_normals_to_vcol(obj, weight_fn=lambda co, r=root.copy(): max(0.0, min(1.0, ((co - r).length - 0.03) / 0.05)))
        tip = Vector((root.x + side * 0.21, root.y + 0.06, root.z + 0.25))
        ear_objs.append((obj, tag, {i: 0.0 for i in range(len(obj.data.vertices))}))
        ear_bones.append({"tag": tag, "side": side, "root": root, "mid": root.lerp(tip, 0.5), "tip": tip})
    return ear_objs, ear_bones


def transfer_and_refine_skin_weights(target_obj, source_obj, arm_obj):
    """
    Bind `target_obj` to `arm_obj` and transfer smooth interpolated skin weights from `source_obj`
    using Blender's DATA_TRANSFER modifier (nearest-surface interpolation + normalization).
    """
    target_obj.parent = arm_obj
    if "Armature" not in target_obj.modifiers:
        mod = target_obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        mod.use_vertex_groups = True
    for vg in source_obj.vertex_groups:
        if vg.name not in target_obj.vertex_groups:
            target_obj.vertex_groups.new(name=vg.name)
    bpy.context.view_layer.update()
    dt = target_obj.modifiers.new("TransferWeights", "DATA_TRANSFER")
    dt.object = source_obj
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = target_obj
    target_obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier="TransferWeights")
    # Ensure clean normalized total weight = 1.0 per vertex
    for v in target_obj.data.vertices:
        tot = sum(g.weight for g in v.groups)
        if tot > 1e-6:
            for g in v.groups:
                g.weight = g.weight / tot
        else:
            target_obj.vertex_groups["Spine"].add([v.index], 1.0, "REPLACE")


def build_sculpted_tail(mat_tail, style="cat_curved", mat_tip=None):
    """
    Build species-authentic sculpted 3D tail (`Char_Tail`, plus optional `Char_TailTip`) with
    smooth top-4 Pelvis-anchored skinning metadata (`tail_umap`) and clean `(u=length, v=around)` UVs!
    """
    if style == "none":
        return None, None, {}, {}, [Vector((0.0, 0.14 + 0.12 * k, 0.22)) for k in range(5)]

    tail_root = Vector((0.0, 0.135, 0.230))
    if style == "pom_pom":
        # Smooth fluffy round cotton bunny / panda pom-pom tail (soft plush lobes, zero spiky bumps!)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2.0)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=8, use_grid_fill=True)
        center = Vector((0.0, 0.370, 0.270))
        rad = 0.172
        uv_layer = bm.loops.layers.uv.new("UVMap")
        for v in bm.verts:
            d = v.co.normalized()
            fluff = 1.0 + 0.032 * math.sin(d.x * 5.0) * math.cos(d.z * 5.0) * math.cos(d.y * 4.0)
            v.co = center + Vector((d.x * rad * 1.06, d.y * rad * 0.96, d.z * rad * 1.02)) * fluff
        for f in bm.faces:
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = bpy.data.meshes.new("Char_Tail_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new("Char_Tail", mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(mat_tail)
        bake_smooth_normals_to_vcol(obj)
        joints = [tail_root.lerp(center + Vector((0, 0.14, 0.04)), k / 4.0) for k in range(5)]
        umap = {i: 0.35 for i in range(len(obj.data.vertices))}
        return obj, None, umap, {}, joints

    if style == "corgi_nub":
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=2.0)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
        center = Vector((0.0, 0.340, 0.275))
        uv_layer = bm.loops.layers.uv.new("UVMap")
        for v in bm.verts:
            d = v.co.normalized()
            v.co = center + Vector((d.x * 0.115, d.y * 0.135, d.z * 0.105))
        for f in bm.faces:
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        mesh = bpy.data.meshes.new("Char_Tail_Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new("Char_Tail", mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.data.materials.append(mat_tail)
        bake_smooth_normals_to_vcol(obj)
        joints = [tail_root.lerp(center + Vector((0, 0.10, 0.02)), k / 4.0) for k in range(5)]
        umap = {i: 0.35 for i in range(len(obj.data.vertices))}
        return obj, None, umap, {}, joints

    # Curve-based multi-segment tails
    cfg_map = {
        "cat_curved":       dict(length=0.98, z_lift=0.46, r_base=0.092, r_mid=0.078, r_tip=0.068, fat_u=0.5),
        "fox_brush":        dict(length=1.08, z_lift=0.44, r_base=0.115, r_mid=0.225, r_tip=0.025, fat_u=0.52),
        "raccoon_ringed":   dict(length=1.02, z_lift=0.34, r_base=0.118, r_mid=0.188, r_tip=0.082, fat_u=0.55),
        "penguin_stub":     dict(length=0.36, z_lift=0.04, r_base=0.125, r_mid=0.085, r_tip=0.025, fat_u=0.30),
        "turtle_stub":      dict(length=0.38, z_lift=0.04, r_base=0.095, r_mid=0.068, r_tip=0.020, fat_u=0.30),
        "drake_flame":      dict(length=0.96, z_lift=0.36, r_base=0.122, r_mid=0.080, r_tip=0.036, fat_u=0.30),
        "jelly_ribbon":     dict(length=1.04, z_lift=0.26, r_base=0.086, r_mid=0.068, r_tip=0.038, fat_u=0.45),
        "octopus_tentacle": dict(length=1.02, z_lift=0.42, r_base=0.118, r_mid=0.092, r_tip=0.048, fat_u=0.35),
        "viper_rattle":     dict(length=0.94, z_lift=0.40, r_base=0.118, r_mid=0.080, r_tip=0.044, fat_u=0.32),
        "pig_curly":        dict(length=0.72, z_lift=0.22, r_base=0.056, r_mid=0.044, r_tip=0.026, fat_u=0.35),
        "beaver_paddle":    dict(length=0.92, z_lift=0.16, r_base=0.095, r_mid=0.145, r_tip=0.095, fat_u=0.62),
    }
    c_spec = cfg_map.get(style, cfg_map["cat_curved"])
    tlen = c_spec["length"]

    def spine_point(u):
        y = tail_root.y + tlen * (u - 0.08 * (u ** 2.6))
        if style == "pig_curly":
            # Springy 3D corkscrew piglet tail sweeping cleanly out to viewer's RIGHT (+X) so its curly loop reads in Front & 3/4!
            theta = u * 2.55 * math.pi
            coil_r = 0.118 * math.sin(min(1.0, u * 1.45) * math.pi * 0.5)
            x = +0.58 * (u ** 0.72) + coil_r * math.cos(theta) * 0.45
            y = tail_root.y + 0.24 * (1.0 - 0.35 * u) * u + coil_r * math.sin(theta) * 0.42
            z = tail_root.z + 0.10 * u + coil_r * math.cos(theta)
            return Vector((x, y, z))
        if style == "beaver_paddle":
            # Broad flattened platypus/beaver paddle tail curving boldly out to viewer's RIGHT (+X) so its cross-hatch reads in Front 0°!
            x = +0.62 * (u ** 0.92)
            y = tail_root.y + 0.48 * (u - 0.22 * (u ** 2.0))
            z = tail_root.z + 0.34 * (u ** 1.35)
            return Vector((x, y, z))
        if style == "octopus_tentacle":
            # Playful inward-curling spiral tentacle hook!
            z = tail_root.z - 0.03 * math.sin(u * math.pi) + c_spec["z_lift"] * (u ** 2.2)
            y -= 0.14 * max(0.0, u - 0.65) ** 2 * 4.0
        elif style == "jelly_ribbon":
            z = tail_root.z + 0.06 * math.sin(u * 2.0 * math.pi) + c_spec["z_lift"] * (u ** 2.0)
        else:
            z = tail_root.z - 0.025 * math.sin(u * math.pi * 0.85) + c_spec["z_lift"] * (u ** 2.5)
        return Vector((0.0, y, z))

    def spine_frame(u):
        eps = 0.01
        p0, p1 = spine_point(max(0.0, u - eps)), spine_point(min(1.0, u + eps))
        tang = (p1 - p0).normalized()
        if style in ("pig_curly", "beaver_paddle"):
            ref_up = Vector((0.0, 0.0, 1.0))
            if abs(tang.dot(ref_up)) > 0.92:
                ref_up = Vector((0.0, 1.0, 0.0))
            right = ref_up.cross(tang).normalized()
            up = tang.cross(right).normalized()
            return tang, right, up
        right = Vector((1.0, 0.0, 0.0))
        up = tang.cross(right).normalized()
        if up.z < 0:
            up = -up
        return tang, right, up

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    nu, nring = (48 if style == "pig_curly" else 32), 16
    rings = []
    u_map = {}
    uvs = {}
    for i in range(nu + 1):
        u = i / nu
        c = spine_point(u)
        _, right, up = spine_frame(u)
        # Smooth plush radius profile
        bell_mid = math.sin(min(1.0, u / max(0.2, c_spec["fat_u"]) * 0.5) * math.pi) if u < c_spec["fat_u"] else math.cos(((u - c_spec["fat_u"]) / max(0.15, 1.0 - c_spec["fat_u"])) * math.pi * 0.5)
        r = c_spec["r_base"] * (1.0 - u) + c_spec["r_tip"] * u + max(0.0, c_spec["r_mid"] - 0.5 * (c_spec["r_base"] + c_spec["r_tip"])) * max(0.0, bell_mid)
        if u > 0.88:
            r *= math.sqrt(max(0.0, 1.0 - ((u - 0.88) / 0.12) ** 2))
        if style == "beaver_paddle":
            # Broad oval paddle tilted to face viewer cleanly so cross-hatch grid pops in Front, 3/4 & Back!
            rx = r * 0.48
            rz = r * 1.72
        else:
            rx = r * (0.65 if style == "jelly_ribbon" else 1.0)
            rz = r * (1.10 if style == "fox_brush" else 1.0)
        if i == 0 or i == nu:
            v = bm.verts.new(c)
            rings.append([v])
            u_map[v] = u
            uvs[v] = (u, 0.5)
        else:
            ring = []
            for j in range(nring):
                ang = (j / nring) * 2.0 * math.pi
                ca, sa = math.cos(ang), math.sin(ang)
                p = c + right * (rx * ca) + up * (rz * sa)
                v = bm.verts.new(p)
                ring.append(v)
                u_map[v] = u
                uvs[v] = (u, 0.5 + 0.5 * sa)
            rings.append(ring)

    def add_f(vs):
        f = bm.faces.new(vs)
        for lp in f.loops:
            lp[uv_layer].uv = uvs[lp.vert]

    for j in range(nring):
        jn = (j + 1) % nring
        add_f((rings[0][0], rings[1][jn], rings[1][j]))
    for i in range(1, nu - 1):
        for j in range(nring):
            jn = (j + 1) % nring
            add_f((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
    for j in range(nring):
        jn = (j + 1) % nring
        add_f((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))

    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    tail_umap = {v.index: u_map[v] for v in bm.verts}
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new("Char_Tail_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    tail_obj = bpy.data.objects.new("Char_Tail", mesh)
    bpy.context.scene.collection.objects.link(tail_obj)
    tail_obj.data.materials.append(mat_tail)
    # Fade root outline weight smoothly so tail fuses into rump with zero crease
    bake_smooth_normals_to_vcol(
        tail_obj,
        weight_fn=lambda co, r=tail_root.copy(): max(0.0, min(1.0, ((co - r).length - 0.14) / 0.14)),
    )

    # Optional sculpted tail tip (`drake_flame` ember flame, `viper_rattle` segmented golden rattle, `jelly_ribbon` golden spark bulb!)
    tip_obj = None
    tip_umap = {}
    if mat_tip is not None and style in ("drake_flame", "viper_rattle", "jelly_ribbon"):
        tip_base = spine_point(0.92)
        tang, right, up = spine_frame(0.94)
        mbt = bpy.data.metaballs.new("CharTailTip_MB")
        mbt.resolution = 0.010
        mbt.render_resolution = 0.010
        mbt.threshold = 0.6
        if style == "drake_flame":
            add_ell(mbt, tip_base + tang * 0.07 + up * 0.03, 0.115, sx=0.82, sy=1.15, sz=1.25)
            add_ell(mbt, tip_base + tang * 0.14 + up * 0.11, 0.068, sx=0.72, sy=0.85, sz=1.35)
        elif style == "viper_rattle":
            # 3 crisp golden rattle beads tapering toward the tip!
            for idx, (off, rad) in enumerate([(0.02, 0.078), (0.10, 0.068), (0.17, 0.054)]):
                add_ell(mbt, tip_base + tang * off, rad, sx=0.95, sy=1.12, sz=0.95)
        elif style == "jelly_ribbon":
            add_ell(mbt, tip_base + tang * 0.06, 0.075, sx=1.0, sy=1.15, sz=1.0)
        tip_obj = convert_metaball("Char_TailTip", mbt, smooth_iters=2, target_tris=500)
        tip_obj.data.materials.append(mat_tip)
        bake_smooth_normals_to_vcol(tip_obj)
        tip_umap = {i: 0.94 for i in range(len(tip_obj.data.vertices))}

    joints = [spine_point(k / 4.0) for k in range(5)]
    return tail_obj, tip_obj, tail_umap, tip_umap, joints


# ============================================================================
# 4. UNIVERSAL ARMATURE, SKINNING & 6 COSMETIC SOCKETS
# ============================================================================

def dist_point_to_segment(p, a, b):
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-8:
        return (p - a).length, 0.0
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    return (p - (a + ab * t)).length, t


def build_universal_armature(
    head_obj, face_obj, body_obj, arm_l_obj, arm_r_obj, arm_joints,
    ear_objs=None, ear_bones=None,
    tail_obj=None, tail_tip_obj=None, tail_umap=None, tip_umap=None, tail_joints=None,
    head_extras=None, spine_extras=None, wing_objs=None, wing_bones=None,
    body_details=None, tail_details=None,
):
    ear_objs = ear_objs or []
    ear_bones = ear_bones or []
    head_extras = head_extras or []
    spine_extras = spine_extras or []
    wing_objs = wing_objs or []
    wing_bones = wing_bones or []
    body_details = body_details or []
    tail_details = tail_details or []
    tail_joints = tail_joints or [Vector((0.0, 0.14 + 0.12 * k, 0.22)) for k in range(5)]

    arm_data = bpy.data.armatures.new("CharArmatureData")
    arm_obj = bpy.data.objects.new("Char_Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connected=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if (b.tail - b.head).length < 1e-4:
            b.tail = b.head + Vector((0.0, 0.0, 0.05))
        if parent is not None:
            b.parent = parent
            b.use_connect = connected
        return b

    b_root = add_bone("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.14))
    b_pelvis = add_bone("Pelvis", (0.0, 0.0, 0.18), (0.0, 0.0, 0.45), b_root)
    b_spine = add_bone("Spine", (0.0, 0.0, 0.45), (0.0, 0.0, 0.71), b_pelvis, connected=True)
    b_head = add_bone("Head", (0.0, -0.02, 0.71), (0.0, -0.02, 1.26), b_spine, connected=False)

    sh_l, wr_l = arm_joints["Char_Arm_L"]
    sh_r, wr_r = arm_joints["Char_Arm_R"]
    add_bone("Arm_L", sh_l, wr_l, b_spine)
    add_bone("Arm_R", sh_r, wr_r, b_spine)

    add_bone("Leg_L", (+0.200, -0.015, 0.165), (+0.228, -0.036, 0.015), b_pelvis)
    add_bone("Leg_R", (-0.200, -0.015, 0.165), (-0.228, -0.036, 0.015), b_pelvis)

    for ebo in ear_bones:
        tag = ebo["tag"]
        b0 = add_bone(f"Ear_{tag}_0", ebo["root"], ebo["mid"], b_head)
        add_bone(f"Ear_{tag}_1", ebo["mid"], ebo["tip"], b0, connected=True)

    for wbo in wing_bones:
        tag = wbo["tag"]
        b0 = add_bone(f"Wing_{tag}_0", wbo["root"], wbo["mid"], b_spine)
        add_bone(f"Wing_{tag}_1", wbo["mid"], wbo["tip"], b0, connected=True)

    t_parent = b_pelvis
    for k in range(4):
        tb = add_bone(f"Tail_{k}", tail_joints[k], tail_joints[k + 1], t_parent, connected=(k > 0))
        t_parent = tb

    bpy.ops.object.mode_set(mode="OBJECT")

    def bind_object(obj):
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        mod.use_vertex_groups = True

    for obj in [head_obj, face_obj, *head_extras]:
        bind_object(obj)
        vg = obj.vertex_groups.new(name="Head")
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")

    for obj in spine_extras:
        bind_object(obj)
        vg = obj.vertex_groups.new(name="Spine")
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")

    for a_obj, bname in ((arm_l_obj, "Arm_L"), (arm_r_obj, "Arm_R")):
        bind_object(a_obj)
        vg_arm = a_obj.vertex_groups.new(name=bname)
        vg_arm.add(list(range(len(a_obj.data.vertices))), 1.0, "REPLACE")

    for obj, tag, wmap in ear_objs:
        bind_object(obj)
        vg0 = obj.vertex_groups.new(name=f"Ear_{tag}_0")
        vg1 = obj.vertex_groups.new(name=f"Ear_{tag}_1")
        for vid, u in wmap.items():
            w1 = max(0.0, min(1.0, (u - 0.35) / 0.40))
            w1 = w1 * w1 * (3.0 - 2.0 * w1)
            w0 = 1.0 - w1
            if w0 > 1e-4:
                vg0.add([vid], w0, "REPLACE")
            if w1 > 1e-4:
                vg1.add([vid], w1, "REPLACE")

    for obj, tag, wmap in wing_objs:
        bind_object(obj)
        vg0 = obj.vertex_groups.new(name=f"Wing_{tag}_0")
        vg1 = obj.vertex_groups.new(name=f"Wing_{tag}_1")
        for vid, u in wmap.items():
            w1 = max(0.0, min(1.0, (u - 0.35) / 0.40))
            w0 = 1.0 - w1
            if w0 > 1e-4:
                vg0.add([vid], w0, "REPLACE")
            if w1 > 1e-4:
                vg1.add([vid], w1, "REPLACE")

    for obj, umap in [(tail_obj, tail_umap or {}), (tail_tip_obj, tip_umap or {}), *tail_details]:
        if obj is None:
            continue
        bind_object(obj)
        vg_pel = obj.vertex_groups.new(name="Pelvis")
        vg_t = [obj.vertex_groups.new(name=f"Tail_{k}") for k in range(4)]
        for vid, u in umap.items():
            centers = [0.14, 0.38, 0.64, 0.88]
            cands = [(vg_t[k], math.exp(-((u - centers[k]) / 0.23) ** 2)) for k in range(4)]
            w_pel = 1.65 * math.exp(-((u - 0.0) / 0.11) ** 2)
            if w_pel > 1e-4:
                cands.append((vg_pel, w_pel))
            cands.sort(key=lambda pair: pair[1], reverse=True)
            top4 = [(vg, w) for vg, w in cands[:4] if w > 1e-4]
            tot = sum(w for _, w in top4) or 1.0
            for vg, w in top4:
                vg.add([vid], w / tot, "REPLACE")

    bind_object(body_obj)
    bvgs = {n: body_obj.vertex_groups.new(name=n) for n in ("Pelvis", "Spine", "Leg_L", "Leg_R")}
    leg_l_a, leg_l_b = Vector((+0.200, -0.015, 0.155)), Vector((+0.238, -0.038, 0.015))
    leg_r_a, leg_r_b = Vector((-0.200, -0.015, 0.155)), Vector((-0.238, -0.038, 0.015))
    for v in body_obj.data.vertices:
        p = v.co
        dll, _ = dist_point_to_segment(p, leg_l_a, leg_l_b)
        dlr, _ = dist_point_to_segment(p, leg_r_a, leg_r_b)
        low_mask = max(0.0, min(1.0, (0.165 - p.z) / 0.095))
        x_mask_l = max(0.0, min(1.0, (p.x - 0.09) / 0.09))
        x_mask_r = max(0.0, min(1.0, (-p.x - 0.09) / 0.09))
        w_leg_l = math.exp(-((dll / 0.135) ** 2.2)) * low_mask * x_mask_l
        w_leg_r = math.exp(-((dlr / 0.135) ** 2.2)) * low_mask * x_mask_r
        if p.z < 0.075:
            if p.x > 0.13:
                w_leg_l = max(w_leg_l, 0.96)
            elif p.x < -0.13:
                w_leg_r = max(w_leg_r, 0.96)
        spine_t = max(0.0, min(1.0, (p.z - 0.30) / 0.24))
        spine_t = spine_t * spine_t * (3.0 - 2.0 * spine_t)
        rem = max(0.0, 1.0 - min(1.0, w_leg_l + w_leg_r))
        ws = {"Pelvis": rem * (1.0 - spine_t), "Spine": rem * spine_t, "Leg_L": w_leg_l, "Leg_R": w_leg_r}
        tot = sum(ws.values())
        for bname, w in ws.items():
            if w / tot > 1e-4:
                bvgs[bname].add([v.index], w / tot, "REPLACE")

    # Transfer & refine smooth skin weights onto sculpted body details; bind foot/arm details strictly to Leg/Arm bones!
    for dobj in body_details:
        if "ArmClaws" in dobj.name:
            bind_object(dobj)
            vg_l = dobj.vertex_groups.new(name="Arm_L")
            vg_r = dobj.vertex_groups.new(name="Arm_R")
            for v in dobj.data.vertices:
                if v.co.x >= 0.0:
                    vg_l.add([v.index], 1.0, "REPLACE")
                else:
                    vg_r.add([v.index], 1.0, "REPLACE")
        elif "Pads" in dobj.name or "Foot" in dobj.name:
            bind_object(dobj)
            vg_l = dobj.vertex_groups.new(name="Leg_L")
            vg_r = dobj.vertex_groups.new(name="Leg_R")
            for v in dobj.data.vertices:
                if v.co.x >= 0.0:
                    vg_l.add([v.index], 1.0, "REPLACE")
                else:
                    vg_r.add([v.index], 1.0, "REPLACE")
        else:
            transfer_and_refine_skin_weights(dobj, body_obj, arm_obj)

    sockets = [
        ("Socket_Hat", "Head", (0.0, -0.020, 1.432)),
        ("Socket_Eyewear", "Head", (0.0, -0.408, 1.080)),
        ("Socket_Neck", "Spine", (0.0, -0.275, 0.694)),
        ("Socket_Torso", "Spine", (0.0, -0.408, 0.365)),
        ("Socket_HandR", "Arm_L", tuple(wr_l)),
        ("Socket_Back", "Spine", (0.0, +0.320, 0.505)),
    ]
    for sname, pbone, wpos in sockets:
        emp = bpy.data.objects.new(sname, None)
        emp.empty_display_size = 0.06
        bpy.context.scene.collection.objects.link(emp)
        emp.parent = arm_obj
        emp.parent_type = "BONE"
        emp.parent_bone = pbone
        emp.location = Vector(wpos) - arm_obj.data.bones[pbone].tail_local

    return arm_obj


# ============================================================================
# 5. UNIVERSAL 14 OMNI-MATCHED ANIMATIONS WITH AUTOMATED INVARIANTS
# ============================================================================

def set_world_rot(arm_obj, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    if bone_name not in arm_obj.pose.bones:
        return
    pb = arm_obj.pose.bones[bone_name]
    pb.rotation_mode = "QUATERNION"
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    r_world = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
    pb.rotation_quaternion = (m_rest.inverted() @ r_world @ m_rest).to_quaternion()


def set_world_loc(arm_obj, bone_name, dx=0.0, dy=0.0, dz=0.0):
    pb = arm_obj.pose.bones[bone_name]
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    pb.location = m_rest.inverted() @ Vector((dx, dy, dz))


def aim_bone_world(arm_obj, bone_name, target_dir_world, blend=1.0, roll_deg=0.0):
    if blend <= 1e-4 or bone_name not in arm_obj.pose.bones:
        return
    bpy.context.view_layer.update()
    pb = arm_obj.pose.bones[bone_name]
    b = arm_obj.data.bones[bone_name]
    rest_dir = (b.tail_local - b.head_local).normalized()
    tgt = Vector(target_dir_world).normalized()
    if pb.parent is not None:
        parent_delta = pb.parent.matrix.to_3x3() @ b.parent.matrix_local.to_3x3().inverted()
        tgt_arm = (parent_delta.inverted() @ tgt).normalized()
    else:
        tgt_arm = tgt
    r_arm = rest_dir.rotation_difference(tgt_arm).to_matrix()
    if abs(roll_deg) > 1e-4:
        r_arm = Matrix.Rotation(math.radians(roll_deg), 3, tgt_arm) @ r_arm
    m_rest = b.matrix_local.to_3x3()
    q_target = (m_rest.inverted() @ r_arm @ m_rest).to_quaternion()
    pb.rotation_mode = "QUATERNION"
    q_target.make_compatible(pb.rotation_quaternion)
    pb.rotation_quaternion = pb.rotation_quaternion.slerp(q_target, max(0.0, min(1.0, blend)))


def aim_bone_char(arm_obj, bone_name, target_dir_char, blend=1.0, roll_deg=0.0):
    if blend <= 1e-4:
        return
    bpy.context.view_layer.update()
    p_root = arm_obj.pose.bones["Root"]
    b_root = arm_obj.data.bones["Root"]
    root_delta = p_root.matrix.to_3x3() @ b_root.matrix_local.to_3x3().inverted()
    tgt_world = (root_delta @ Vector(target_dir_char)).normalized()
    aim_bone_world(arm_obj, bone_name, tgt_world, blend=blend, roll_deg=roll_deg)


def set_root_squash(arm_obj, sx, sy, sz=None):
    if sz is None:
        sz = sx
    arm_obj.pose.bones["Root"].scale = (sx, sy, sz)


def reset_pose(arm_obj, head_obj, face_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.scale = (1.0, 1.0, 1.0)
    head_obj.data.shape_keys.key_blocks["CheekPuff"].value = 0.0
    face_obj.data.shape_keys.key_blocks["CheekPuff"].value = 0.0


def set_action_linear(act):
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


def build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, anim_cfg=None):
    """
    Build all 14 Omni-matched clips on any character rig with strict invariants:
      - 0.000m arm detachment assertion on EVERY frame
      - Automated Blender depsgraph ground-clamp (`z = 0.002m`) on all grounded frames
      - Continuous `make_compatible` + linear 30fps `happy_zoomies_spin`
    """
    anim_cfg = anim_cfg or {}
    tail_curl_deg = anim_cfg.get("tail_curl_deg", -34.0)
    ear_bounce = anim_cfg.get("ear_bounce", 1.0)
    wing_flap = anim_cfg.get("wing_flap", 0.0)
    is_flipper = anim_cfg.get("is_flipper", False)
    p = arm_obj.pose.bones

    foot_l_idxs = [v.index for v in body_obj.data.vertices if v.co.z < 0.055 and v.co.x > 0.08]
    foot_r_idxs = [v.index for v in body_obj.data.vertices if v.co.z < 0.055 and v.co.x < -0.08]
    assert foot_l_idxs and foot_r_idxs, "Expected non-empty foot sole vertex sets!"

    def eval_foot_min_z():
        bpy.context.view_layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        eval_obj = body_obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        try:
            mw = eval_obj.matrix_world
            min_l = min((mw @ mesh.vertices[i].co).z for i in foot_l_idxs)
            min_r = min((mw @ mesh.vertices[i].co).z for i in foot_r_idxs)
            return min_l, min_r
        finally:
            eval_obj.to_mesh_clear()

    def clamp_grounded(clip_label, frame, max_lr_diff=0.015):
        min_l, min_r = eval_foot_min_z()
        if max_lr_diff is not None and abs(min_l - min_r) > max_lr_diff:
            raise AssertionError(
                f"[GroundInvariant] {clip_label} f={frame}: min_l={min_l:.4f} min_r={min_r:.4f}"
            )
        dz = 0.002 - min(min_l, min_r)
        if abs(dz) > 1e-5:
            p_root = p["Root"]
            m_rest = arm_obj.data.bones["Root"].matrix_local.to_3x3()
            p_root.location = p_root.location + (m_rest.inverted() @ Vector((0.0, 0.0, dz)))
            bpy.context.view_layer.update()

    def key_all(frame, prev_q, clip_label):
        for aname in ("Arm_L", "Arm_R"):
            if p[aname].location.length > 1e-4:
                raise AssertionError(f"[ArmAttachment] {clip_label} f={frame}: {aname} moved!")
        for pb in arm_obj.pose.bones:
            q = pb.rotation_quaternion.normalized()
            if pb.name in prev_q:
                q.make_compatible(prev_q[pb.name])
                if q.dot(prev_q[pb.name]) < 0.70:
                    raise AssertionError(f"[QuatJump] {clip_label} f={frame}: {pb.name} jumped!")
            pb.rotation_quaternion = q
            prev_q[pb.name] = q.copy()
            pb.keyframe_insert("location", frame=frame)
            pb.keyframe_insert("rotation_quaternion", frame=frame)
            pb.keyframe_insert("scale", frame=frame)

    def key_puff(frame, val):
        for obj in (head_obj, face_obj):
            sk = obj.data.shape_keys.key_blocks["CheekPuff"]
            sk.value = val
            sk.keyframe_insert("value", frame=frame)

    def start_clip(name):
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = bpy.data.actions.new(name)
        for obj, suf in ((head_obj, "Head"), (face_obj, "Face")):
            skey = obj.data.shape_keys
            skey.animation_data_create()
            skey.animation_data.action = bpy.data.actions.new(f"{name}_{suf}Morph")
        return {}

    def finish_clip(name, end_f):
        act = arm_obj.animation_data.action
        act.name = name
        set_action_linear(act)
        trk = arm_obj.animation_data.nla_tracks.new()
        trk.name = name
        st = trk.strips.new(name, 1, act)
        st.action_frame_start, st.action_frame_end = 1, end_f
        st.frame_start, st.frame_end = 1, end_f
        arm_obj.animation_data.action = None
        for obj, suf in ((head_obj, "Head"), (face_obj, "Face")):
            skey = obj.data.shape_keys
            a = skey.animation_data.action
            a.name = f"{name}_{suf}Morph"
            set_action_linear(a)
            tr = skey.animation_data.nla_tracks.new()
            tr.name = name
            s2 = tr.strips.new(name, 1, a)
            s2.action_frame_start, s2.action_frame_end = 1, end_f
            s2.frame_start, s2.frame_end = 1, end_f
            skey.animation_data.action = None

    def set_neutral(tail_scale=1.0, arm_tuck=1.0):
        if not is_flipper:
            set_world_rot(arm_obj, "Arm_L", ry_deg=+2.0 * arm_tuck, rz_deg=+1.5 * arm_tuck)
            set_world_rot(arm_obj, "Arm_R", ry_deg=-2.0 * arm_tuck, rz_deg=-1.5 * arm_tuck)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-3.0 * tail_scale, rz_deg=tail_curl_deg * tail_scale)
        set_world_rot(arm_obj, "Tail_1", rx_deg=+2.0 * tail_scale, rz_deg=tail_curl_deg * 0.32 * tail_scale)
        set_world_rot(arm_obj, "Tail_2", rx_deg=+4.0 * tail_scale, rz_deg=tail_curl_deg * 0.22 * tail_scale)
        set_world_rot(arm_obj, "Tail_3", rx_deg=+5.0 * tail_scale, rz_deg=tail_curl_deg * 0.12 * tail_scale)

    def animate_secondary(phase, amp=4.5, lift_deg=0.0, sweep_deg=0.0):
        if ear_bounce > 0.01:
            for tag, side in (("L", +1.0), ("R", -1.0)):
                s0 = math.sin(phase)
                s1 = math.sin(phase - 0.55)
                set_world_rot(
                    arm_obj, f"Ear_{tag}_0",
                    rx_deg=sweep_deg * 0.55 * ear_bounce,
                    ry_deg=-side * (lift_deg + amp * s0) * ear_bounce,
                )
                set_world_rot(
                    arm_obj, f"Ear_{tag}_1",
                    rx_deg=sweep_deg * 0.35 * ear_bounce,
                    ry_deg=-side * (lift_deg * 0.4 + amp * 1.4 * s1) * ear_bounce,
                )
        if wing_flap > 0.01:
            for tag, side in (("L", +1.0), ("R", -1.0)):
                fl = math.sin(phase * 1.6) * 18.0 * wing_flap
                set_world_rot(arm_obj, f"Wing_{tag}_0", rz_deg=side * (fl + lift_deg * 0.9))
                set_world_rot(arm_obj, f"Wing_{tag}_1", rz_deg=side * (fl * 0.7))

    def smooth01(u):
        u = max(0.0, min(1.0, u))
        return u * u * (3.0 - 2.0 * u)

    def bell(t, center, half_w):
        u = (t - center) / max(1e-4, half_w)
        return 0.0 if abs(u) >= 1.0 else 0.5 * (1.0 + math.cos(u * math.pi))

    # 1. NEUTRAL (60f)
    pq = start_clip("neutral")
    for f in range(1, 62, 3):
        t = (f - 1) / 60.0
        ph = t * 2.0 * math.pi
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        b = math.sin(ph)
        set_root_squash(arm_obj, 1.0 + 0.010 * b, 1.0 - 0.012 * b)
        set_world_rot(arm_obj, "Head", rx_deg=1.0 * b)
        animate_secondary(ph, amp=2.0)
        clamp_grounded("neutral", f)
        key_all(f, pq, "neutral")
        key_puff(f, 0.0)
    finish_clip("neutral", 61)

    # 2. IDLE (72f)
    pq = start_clip("idle")
    for f in range(1, 74, 3):
        t = (f - 1) / 72.0
        ph = t * 2.0 * math.pi
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        b = math.sin(ph)
        set_root_squash(arm_obj, 1.0 - 0.016 * b, 1.0 + 0.022 * b)
        set_world_rot(arm_obj, "Spine", ry_deg=-3.5 * b)
        set_world_rot(arm_obj, "Head", rx_deg=-2.2 * abs(b), ry_deg=-10.5 * b, rz_deg=+3.0 * b)
        set_world_rot(arm_obj, "Arm_L", rx_deg=+2.0 * b, ry_deg=+2.0 - 3.5 * b, rz_deg=+1.5)
        set_world_rot(arm_obj, "Arm_R", rx_deg=+2.0 * b, ry_deg=-2.0 + 3.5 * b, rz_deg=-1.5)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-5.0, rz_deg=tail_curl_deg - 9.0 * math.sin(ph - 0.4))
        set_world_rot(arm_obj, "Tail_1", rx_deg=+2.0, rz_deg=tail_curl_deg * 0.3 - 8.0 * math.sin(ph - 0.7))
        animate_secondary(ph, amp=4.5, lift_deg=3.0 * b)
        clamp_grounded("idle", f)
        key_all(f, pq, "idle")
        key_puff(f, 0.0)
    finish_clip("idle", 73)

    # 3. ATTACK (54f)
    pq = start_clip("attack")
    for f in range(1, 56, 2):
        t = (f - 1) / 54.0
        reset_pose(arm_obj, head_obj, face_obj)
        if t < 0.20:
            lunge, crouch = 0.0, smooth01(t / 0.20)
        elif t < 0.36:
            s = 1.0 - (1.0 - (t - 0.20) / 0.16) ** 3
            lunge, crouch = s, 1.0 - s
        elif t < 0.68:
            lunge, crouch = 1.0, 0.0
        else:
            lunge, crouch = 1.0 - smooth01((t - 0.68) / 0.32), 0.0
        set_neutral(tail_scale=1.0 - lunge, arm_tuck=1.0 - lunge)
        set_world_loc(arm_obj, "Root", dx=-0.03 * crouch + 0.04 * lunge)
        set_root_squash(arm_obj, 1.0 + 0.06 * crouch, 1.0 - 0.075 * crouch)
        set_world_rot(arm_obj, "Pelvis", rx_deg=15.0 * lunge + 4.0 * crouch, ry_deg=+10.0 * lunge, rz_deg=24.0 * lunge - 8.0 * crouch)
        set_world_rot(arm_obj, "Spine", rx_deg=11.0 * lunge + 5.0 * crouch, ry_deg=+7.0 * lunge, rz_deg=5.0 * lunge)
        set_world_rot(arm_obj, "Head", rx_deg=-20.0 * lunge + 4.0 * crouch, ry_deg=-13.0 * lunge, rz_deg=-8.0 * lunge)
        if lunge > 0.01:
            p["Arm_L"].scale = (1.06, 1.0 + 0.12 * lunge, 1.06)
            p["Arm_R"].scale = (1.06, 1.0 + 0.12 * lunge, 1.06)
            aim_bone_world(arm_obj, "Arm_L", (+0.90, -0.40, +0.20), blend=lunge, roll_deg=-40.0 * lunge)
            aim_bone_world(arm_obj, "Arm_R", (+0.88, -0.44, +0.10), blend=lunge, roll_deg=+36.0 * lunge)
            p["Leg_R"].scale = (0.98, 1.0 + 0.18 * lunge, 0.98)
            aim_bone_world(arm_obj, "Leg_L", (+0.38, -0.18, -0.91), blend=lunge)
            aim_bone_world(arm_obj, "Leg_R", (-0.82, +0.26, -0.50), blend=lunge)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-12.0 * lunge - 3.0 * (1 - lunge), rz_deg=+40.0 * lunge + tail_curl_deg * (1 - lunge))
        animate_secondary(t * 4.0 * math.pi, amp=3.5, lift_deg=-5.0 * lunge, sweep_deg=+16.0 * lunge)
        clamp_grounded("attack", f, max_lr_diff=0.015 if lunge < 0.05 else None)
        key_all(f, pq, "attack")
        key_puff(f, 0.0)
    finish_clip("attack", 55)

    # 4. CHEER (60f)
    pq = start_clip("cheer")
    for f in range(1, 62, 2):
        t = (f - 1) / 60.0
        reset_pose(arm_obj, head_obj, face_obj)
        if t < 0.18:
            dip, joy = math.sin((t / 0.18) * math.pi), 0.0
        elif t < 0.80:
            dip, joy = 0.0, math.sin(((t - 0.18) / 0.62) * math.pi) ** 0.65
        else:
            dip, joy = math.sin(((t - 0.80) / 0.20) * math.pi) * 0.60, 0.0
        set_neutral(tail_scale=1.0, arm_tuck=1.0 - joy)
        set_root_squash(arm_obj, 1.0 + 0.065 * dip - 0.025 * joy, 1.0 - 0.080 * dip + 0.045 * joy)
        set_world_rot(arm_obj, "Head", rx_deg=-6.0 * joy + 5.0 * dip)
        if joy > 0.01:
            p["Arm_L"].scale = (1.04, 1.0 + 0.12 * joy, 1.04)
            p["Arm_R"].scale = (1.04, 1.0 + 0.12 * joy, 1.04)
            aim_bone_world(arm_obj, "Arm_L", (+0.62, -0.22, +0.75), blend=joy)
            aim_bone_world(arm_obj, "Arm_R", (-0.62, -0.22, +0.75), blend=joy)
            set_world_rot(arm_obj, "Leg_L", ry_deg=-15.0 * joy, rz_deg=+12.0 * joy)
            set_world_rot(arm_obj, "Leg_R", ry_deg=+15.0 * joy, rz_deg=-12.0 * joy)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-9.0 * joy - 4.0 * (1 - joy), rz_deg=tail_curl_deg * (1.0 + 0.6 * joy))
        animate_secondary(t * 4.0 * math.pi, amp=5.0, lift_deg=+9.0 * joy - 4.0 * dip)
        clamp_grounded("cheer", f)
        if joy > 0.01:
            set_world_loc(arm_obj, "Root", dz=0.145 * joy)
        key_all(f, pq, "cheer")
        key_puff(f, 0.0)
    finish_clip("cheer", 61)

    # 5. HURT (60f, 100% grounded)
    pq = start_clip("hurt")
    for f in range(1, 62, 2):
        t = (f - 1) / 60.0
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        puff = 1.0 - (1.0 - t / 0.16) ** 3 if t < 0.16 else (1.0 if t < 0.80 else 1.0 - smooth01((t - 0.80) / 0.20))
        quiver = math.sin(t * 14.0 * math.pi) * puff
        set_world_loc(arm_obj, "Root", dx=0.008 * quiver)
        set_root_squash(arm_obj, 1.0 + 0.032 * puff, 1.0 - 0.042 * puff)
        set_world_rot(arm_obj, "Spine", rx_deg=4.0 * puff, ry_deg=3.5 * math.sin(t * 6.0 * math.pi) * puff)
        set_world_rot(arm_obj, "Head", rx_deg=4.0 * puff, ry_deg=-6.0 * puff + 2.5 * quiver)
        if puff > 0.01:
            aim_bone_world(arm_obj, "Arm_L", (-0.28, -0.92, -0.26), blend=puff, roll_deg=-20.0 * puff)
            aim_bone_world(arm_obj, "Arm_R", (+0.28, -0.92, -0.26), blend=puff, roll_deg=+20.0 * puff)
        animate_secondary(t * 2.0 * math.pi, amp=2.5, lift_deg=-10.0 * puff, sweep_deg=+6.0 * puff)
        clamp_grounded("hurt", f)
        key_all(f, pq, "hurt")
        key_puff(f, puff)
    finish_clip("hurt", 61)

    # 6. SLEEPY (90f, 100% grounded)
    pq = start_clip("sleepy")
    for f in range(1, 92, 3):
        t = (f - 1) / 90.0
        ph = t * 2.0 * math.pi
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        b = math.sin(ph)
        set_root_squash(arm_obj, 1.0 + 0.022 * (1.0 - b) * 0.5, 1.0 - 0.028 * (1.0 - b) * 0.5)
        set_world_rot(arm_obj, "Spine", rx_deg=+7.5)
        set_world_rot(arm_obj, "Head", rx_deg=10.0 - 2.6 * b, ry_deg=3.0 * math.sin(ph * 0.5))
        if not is_flipper:
            aim_bone_world(arm_obj, "Arm_L", (-0.16, -0.82, -0.55), blend=0.58)
            aim_bone_world(arm_obj, "Arm_R", (+0.16, -0.82, -0.55), blend=0.58)
        animate_secondary(ph, amp=2.0, lift_deg=-14.0 - 3.0 * (1.0 - b))
        clamp_grounded("sleepy", f)
        key_all(f, pq, "sleepy")
        key_puff(f, 0.0)
    finish_clip("sleepy", 91)

    # 7. VICTORY BOOGIE (66f)
    pq = start_clip("victory_boogie")
    for f in range(1, 68, 2):
        t = (f - 1) / 66.0
        ph = t * 2.0 * math.pi
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        hop_r = bell(t, 0.24, 0.18)
        hop_l = bell(t, 0.70, 0.18)
        dip = bell(t, 0.04, 0.08) + bell(t, 0.47, 0.10) + bell(t, 0.94, 0.08)
        air = max(hop_r, hop_l)
        side_lean = hop_r - hop_l
        set_root_squash(arm_obj, 1.0 + 0.065 * dip - 0.030 * air, 1.0 - 0.080 * dip + 0.050 * air)
        set_world_rot(arm_obj, "Pelvis", ry_deg=-6.0 * side_lean * air, rz_deg=12.0 * side_lean)
        set_world_rot(arm_obj, "Spine", ry_deg=-8.0 * side_lean)
        set_world_rot(arm_obj, "Head", rx_deg=-6.0 * air + 4.0 * dip, ry_deg=+12.0 * side_lean, rz_deg=6.0 * side_lean)
        if hop_r > 0.01:
            aim_bone_world(arm_obj, "Arm_R", (-0.64, -0.22, +0.74), blend=hop_r)
            aim_bone_world(arm_obj, "Arm_L", (+0.78, -0.24, -0.58), blend=hop_r * 0.75)
        if hop_l > 0.01:
            aim_bone_world(arm_obj, "Arm_L", (+0.64, -0.22, +0.74), blend=hop_l)
            aim_bone_world(arm_obj, "Arm_R", (-0.78, -0.24, -0.58), blend=hop_l * 0.75)
        if dip > 0.05 and air < 0.05 and not is_flipper:
            aim_bone_world(arm_obj, "Arm_L", (+0.52, -0.70, -0.48), blend=min(1.0, dip * 0.85))
            aim_bone_world(arm_obj, "Arm_R", (-0.52, -0.70, -0.48), blend=min(1.0, dip * 0.85))
        if air > 0.01:
            set_world_rot(arm_obj, "Leg_L", rx_deg=16.0 * hop_r - 12.0 * hop_l, ry_deg=-14.0 * air)
            set_world_rot(arm_obj, "Leg_R", rx_deg=16.0 * hop_l - 12.0 * hop_r, ry_deg=+14.0 * air)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-7.0, rz_deg=tail_curl_deg + 20.0 * math.sin(ph * 2.0))
        animate_secondary(ph * 2.0, amp=6.0, lift_deg=10.0 * air - 5.0 * dip)
        clamp_grounded("victory_boogie", f, max_lr_diff=0.015 if air < 0.02 else None)
        p_root = p["Root"]
        m_rest = arm_obj.data.bones["Root"].matrix_local.to_3x3()
        p_root.location = p_root.location + (m_rest.inverted() @ Vector((0.07 * side_lean, 0.0, 0.155 * air)))
        key_all(f, pq, "victory_boogie")
        key_puff(f, 0.0)
    finish_clip("victory_boogie", 67)

    # 8. COOL SHADES FLEX (60f, 100% grounded)
    pq = start_clip("cool_shades_flex")
    for f in range(1, 62, 2):
        t = (f - 1) / 60.0
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        swag = smooth01(t / 0.18) if t < 0.18 else (1.0 if t < 0.80 else 1.0 - smooth01((t - 0.80) / 0.20))
        groove = math.sin(t * 4.0 * math.pi) * swag
        point_pulse = bell(t, 0.36, 0.18) + bell(t, 0.66, 0.16)
        set_root_squash(arm_obj, 1.0 + 0.025 * abs(groove), 1.0 - 0.030 * abs(groove))
        set_world_rot(arm_obj, "Pelvis", rz_deg=-16.0 * swag)
        set_world_rot(arm_obj, "Spine", rx_deg=-4.0 * swag, ry_deg=+7.5 * swag, rz_deg=-4.0 * swag)
        set_world_rot(arm_obj, "Head", rx_deg=-6.0 * swag, ry_deg=-12.0 * swag + 2.5 * groove, rz_deg=+12.0 * swag)
        if swag > 0.01:
            p["Arm_R"].scale = (1.05, 1.0 + 0.12 * swag, 1.05)
            aim_bone_world(arm_obj, "Arm_R", (-0.72, -0.62, 0.30 + 0.14 * point_pulse), blend=swag, roll_deg=+48.0 * swag)
            aim_bone_world(arm_obj, "Arm_L", (+0.66, -0.24, -0.71), blend=swag)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-6.0, rz_deg=tail_curl_deg + 16.0 * swag + 6.0 * groove)
        animate_secondary(t * 2.0 * math.pi, amp=3.0, lift_deg=4.0 * swag)
        clamp_grounded("cool_shades_flex", f)
        key_all(f, pq, "cool_shades_flex")
        key_puff(f, 0.0)
    finish_clip("cool_shades_flex", 61)

    # 9. HAPPY ZOOMIES SPIN (54f, STEP=1 EVERY FRAME — glassy 0->360° spin!)
    pq = start_clip("happy_zoomies_spin")
    for f in range(1, 56, 1):
        t = (f - 1) / 54.0
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        coil = bell(t, 0.10, 0.10)
        land_sq = bell(t, 0.78, 0.09)
        settle_b = bell(t, 0.91, 0.08)
        if 0.16 <= t <= 0.72:
            u = (t - 0.16) / 0.56
            spin_deg = smooth01(u) * 360.0
            air = math.sin(u * math.pi) ** 0.75
        else:
            spin_deg, air = 0.0, 0.0
        sq = max(coil, land_sq)
        set_root_squash(arm_obj, 1.0 + 0.085 * sq - 0.030 * air - 0.015 * settle_b, 1.0 - 0.100 * sq + 0.045 * air + 0.025 * settle_b)
        set_world_rot(arm_obj, "Root", rz_deg=spin_deg)
        set_world_rot(arm_obj, "Spine", rx_deg=8.0 * coil - 5.0 * air + 6.0 * land_sq)
        set_world_rot(arm_obj, "Head", rx_deg=6.0 * coil - 7.0 * air + 5.0 * land_sq)
        arm_spread = max(air, 0.35 * land_sq)
        if arm_spread > 0.01:
            p["Arm_L"].scale = (1.04, 1.0 + 0.10 * arm_spread, 1.04)
            p["Arm_R"].scale = (1.04, 1.0 + 0.10 * arm_spread, 1.04)
            aim_bone_char(arm_obj, "Arm_L", (+0.78, -0.14, +0.61), blend=arm_spread, roll_deg=-68.0 * arm_spread)
            aim_bone_char(arm_obj, "Arm_R", (-0.78, -0.14, +0.61), blend=arm_spread, roll_deg=+68.0 * arm_spread)
        if air > 0.01:
            set_world_rot(arm_obj, "Leg_L", rx_deg=+14.0 * air, ry_deg=+8.0 * air)
            set_world_rot(arm_obj, "Leg_R", rx_deg=+14.0 * air, ry_deg=-8.0 * air)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-10.0 * air - 5.0 * (1 - air), rz_deg=tail_curl_deg * (1.0 + 0.25 * air))
        animate_secondary(t * 6.0 * math.pi, amp=5.5, lift_deg=11.0 * air - 7.0 * sq, sweep_deg=12.0 * air)
        clamp_grounded("happy_zoomies_spin", f)
        if air > 0.01:
            p_root = p["Root"]
            m_rest = arm_obj.data.bones["Root"].matrix_local.to_3x3()
            p_root.location = p_root.location + (m_rest.inverted() @ Vector((0.0, 0.0, 0.24 * air)))
        key_all(f, pq, "happy_zoomies_spin")
        key_puff(f, 0.0)
    finish_clip("happy_zoomies_spin", 55)

    # 10. COUNTER STANCE (54f, 100% grounded)
    pq = start_clip("counter_stance")
    for f in range(1, 56, 2):
        t = (f - 1) / 54.0
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        guard = bell(t, 0.22, 0.20)
        slash = bell(t, 0.44, 0.14)
        parry = bell(t, 0.72, 0.22)
        stance = min(1.0, guard + slash + parry)
        set_root_squash(arm_obj, 1.0 + 0.095 * stance, 1.0 - 0.105 * stance, 1.0 + 0.055 * stance)
        set_world_rot(arm_obj, "Pelvis", rz_deg=-22.0 * guard + 26.0 * slash + 4.0 * parry)
        set_world_rot(arm_obj, "Spine", rx_deg=11.0 * guard + 12.0 * slash - 4.0 * parry, rz_deg=-6.0 * guard + 12.0 * slash)
        set_world_rot(arm_obj, "Head", rx_deg=-9.0 * guard - 10.0 * slash + 2.0 * parry, rz_deg=+18.0 * guard - 22.0 * slash)
        w_tot = guard + slash + parry
        if w_tot > 0.01:
            g_w, s_w, p_w = guard / w_tot, slash / w_tot, parry / w_tot
            dir_l = (Vector((-0.26, -0.92, +0.28)) * g_w + Vector((+0.78, +0.22, -0.58)) * s_w + Vector((+0.92, -0.18, +0.34)) * p_w).normalized()
            dir_r = (Vector((+0.24, -0.94, +0.24)) * g_w + Vector((+0.64, -0.74, +0.22)) * s_w + Vector((-0.92, -0.18, +0.34)) * p_w).normalized()
            blend = min(1.0, w_tot)
            p["Arm_L"].scale = (1.04, 1.0 + 0.10 * blend, 1.04)
            p["Arm_R"].scale = (1.04, 1.0 + 0.10 * blend, 1.04)
            aim_bone_world(arm_obj, "Arm_L", dir_l, blend=blend, roll_deg=-70.0 * p_w * blend)
            aim_bone_world(arm_obj, "Arm_R", dir_r, blend=blend, roll_deg=+70.0 * p_w * blend)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-9.0, rz_deg=tail_curl_deg * (1.0 + 0.5 * guard) + 38.0 * slash)
        animate_secondary(t * 4.0 * math.pi, amp=4.0, lift_deg=-8.0 * guard + 10.0 * parry)
        clamp_grounded("counter_stance", f)
        key_all(f, pq, "counter_stance")
        key_puff(f, 0.0)
    finish_clip("counter_stance", 55)

    # 11. MUSCLE FLEX (57f, 100% grounded)
    pq = start_clip("muscle_flex")
    for f in range(1, 59, 2):
        t = (f - 1) / 57.0
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        inhale = bell(t, 0.14, 0.14)
        flex = smooth01(max(0.0, (t - 0.08) / 0.14)) if t < 0.22 else (1.0 if t < 0.78 else 1.0 - smooth01((t - 0.78) / 0.22))
        admire_l = bell(t, 0.42, 0.15)
        admire_r = bell(t, 0.64, 0.15)
        set_root_squash(arm_obj, 1.0 + 0.055 * inhale + 0.045 * flex, 1.0 - 0.055 * inhale + 0.032 * flex)
        set_world_rot(arm_obj, "Spine", rx_deg=4.0 * inhale - 7.5 * flex, ry_deg=-5.0 * admire_l + 5.0 * admire_r)
        set_world_rot(arm_obj, "Head", rx_deg=5.0 * inhale - 6.0 * flex, ry_deg=-8.0 * admire_l + 8.0 * admire_r, rz_deg=+15.0 * admire_l - 15.0 * admire_r)
        if flex > 0.01:
            p["Arm_L"].scale = (1.20, 1.0 + 0.08 * flex, 1.20)
            p["Arm_R"].scale = (1.20, 1.0 + 0.08 * flex, 1.20)
            aim_bone_world(arm_obj, "Arm_L", (+0.78, -0.24, +0.58), blend=flex, roll_deg=-62.0 * flex)
            aim_bone_world(arm_obj, "Arm_R", (-0.78, -0.24, +0.58), blend=flex, roll_deg=+62.0 * flex)
        animate_secondary(t * 3.0 * math.pi, amp=4.0, lift_deg=11.0 * flex - 4.0 * inhale)
        clamp_grounded("muscle_flex", f)
        key_all(f, pq, "muscle_flex")
        key_puff(f, min(1.0, 0.65 * inhale + 0.72 * flex))
    finish_clip("muscle_flex", 58)

    # 12. DRAMATIC OOPS (57f)
    pq = start_clip("dramatic_oops")
    for f in range(1, 59, 2):
        t = (f - 1) / 57.0
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        slip = bell(t, 0.24, 0.16)
        recover = bell(t, 0.46, 0.12)
        shy = bell(t, 0.74, 0.20)
        flail = math.sin(t * 18.0 * math.pi) * slip
        set_root_squash(arm_obj, 1.0 + 0.080 * recover - 0.025 * slip, 1.0 - 0.095 * recover + 0.030 * slip)
        set_world_rot(arm_obj, "Pelvis", rx_deg=-8.0 * slip, ry_deg=+7.0 * slip, rz_deg=-10.0 * slip + 8.0 * shy)
        set_world_rot(arm_obj, "Spine", rx_deg=-10.0 * slip + 11.0 * recover + 3.0 * shy, ry_deg=+8.0 * slip - 8.0 * shy)
        set_world_rot(arm_obj, "Head", rx_deg=-5.0 * slip + 7.0 * recover + 4.0 * shy, ry_deg=-10.0 * slip + 12.0 * shy)
        if slip > 0.01:
            aim_bone_world(arm_obj, "Arm_L", (+0.86, -0.24, 0.36 + 0.38 * flail), blend=slip)
            aim_bone_world(arm_obj, "Arm_R", (-0.86, -0.24, 0.36 - 0.38 * flail), blend=slip)
            set_world_rot(arm_obj, "Leg_R", rx_deg=-30.0 * slip, ry_deg=+12.0 * slip)
        if shy > 0.01:
            aim_bone_world(arm_obj, "Arm_R", (-0.42, -0.58, +0.70), blend=shy)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-9.0, rz_deg=tail_curl_deg + 24.0 * flail + 12.0 * math.sin(t * 8.0 * math.pi) * shy)
        animate_secondary(t * 6.0 * math.pi, amp=6.5 * slip + 3.0, lift_deg=14.0 * slip - 10.0 * recover - 5.0 * shy)
        clamp_grounded("dramatic_oops", f, max_lr_diff=None if slip > 0.03 else 0.015)
        key_all(f, pq, "dramatic_oops")
        key_puff(f, 0.25 * recover)
    finish_clip("dramatic_oops", 58)

    # 13. HERO BOW (60f, 100% grounded)
    pq = start_clip("hero_bow")
    for f in range(1, 62, 2):
        t = (f - 1) / 60.0
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        flourish = bell(t, 0.16, 0.15)
        bow = bell(t, 0.46, 0.24)
        wave = bell(t, 0.80, 0.18)
        set_root_squash(arm_obj, 1.0 + 0.035 * bow - 0.020 * wave, 1.0 - 0.045 * bow + 0.025 * wave)
        set_world_rot(arm_obj, "Pelvis", rz_deg=-10.0 * flourish - 16.0 * bow + 8.0 * wave)
        set_world_rot(arm_obj, "Spine", rx_deg=20.0 * bow - 4.0 * wave, ry_deg=-4.0 * bow)
        set_world_rot(arm_obj, "Head", rx_deg=12.0 * bow - 8.0 * wave, ry_deg=-8.0 * wave, rz_deg=+8.0 * bow)
        fb = max(flourish, bow)
        if fb > 0.01 or wave > 0.01:
            w_tot = fb + wave
            fb_w, wv_w = fb / w_tot, wave / w_tot
            wiggle = math.sin(t * 22.0 * math.pi) * 0.22 * wave
            dir_l = (Vector((+0.88, -0.26, +0.34)) * fb_w + Vector((0.60 + wiggle, -0.22, +0.76)) * wv_w).normalized()
            aim_bone_world(arm_obj, "Arm_L", dir_l, blend=min(1.0, w_tot), roll_deg=-55.0 * fb_w * min(1.0, w_tot))
            if fb > 0.01:
                aim_bone_world(arm_obj, "Arm_R", (+0.32, -0.92, -0.22), blend=fb, roll_deg=+22.0 * fb)
        set_world_rot(arm_obj, "Tail_0", rx_deg=+8.0 * bow - 8.0 * (1 - bow), rz_deg=tail_curl_deg * 1.4)
        animate_secondary(t * 3.0 * math.pi, amp=4.0, lift_deg=-12.0 * bow + 10.0 * wave)
        clamp_grounded("hero_bow", f)
        key_all(f, pq, "hero_bow")
        key_puff(f, 0.0)
    finish_clip("hero_bow", 61)

    # 14. BOUNCY VIBE (72f, 100% grounded)
    pq = start_clip("bouncy_vibe")
    for f in range(1, 74, 2):
        t = (f - 1) / 72.0
        ph = t * 2.0 * math.pi
        reset_pose(arm_obj, head_obj, face_obj)
        set_neutral()
        beat_dip = 0.5 * (1.0 + math.cos(ph * 4.0))
        sway = math.sin(ph)
        dj_r = bell(t, 0.24, 0.16)
        wink_l = bell(t, 0.64, 0.22)
        set_world_loc(arm_obj, "Root", dx=0.040 * sway)
        set_root_squash(arm_obj, 1.0 + 0.052 * beat_dip, 1.0 - 0.068 * beat_dip)
        set_world_rot(arm_obj, "Pelvis", rz_deg=9.0 * sway)
        set_world_rot(arm_obj, "Spine", ry_deg=-7.0 * sway)
        set_world_rot(arm_obj, "Head", rx_deg=7.0 * beat_dip - 3.0, ry_deg=+13.0 * sway, rz_deg=6.0 * sway)
        if dj_r > 0.01:
            aim_bone_world(arm_obj, "Arm_R", (-0.82, -0.28, +0.50), blend=dj_r)
        if wink_l > 0.01:
            aim_bone_world(arm_obj, "Arm_L", (+0.74, -0.26, +0.62), blend=wink_l)
            aim_bone_world(arm_obj, "Arm_R", (-0.82, -0.26, -0.50), blend=wink_l * 0.75)
        set_world_rot(arm_obj, "Tail_0", rx_deg=-9.0, rz_deg=tail_curl_deg + 18.0 * math.sin(ph * 2.0))
        animate_secondary(ph * 2.0, amp=5.0, lift_deg=-5.0 * beat_dip + 4.0)
        clamp_grounded("bouncy_vibe", f)
        key_all(f, pq, "bouncy_vibe")
        key_puff(f, 0.0)
    finish_clip("bouncy_vibe", 73)

    reset_pose(arm_obj, head_obj, face_obj)
    set_neutral()


def export_character_glb(out_path, use_selection=False):
    out_abs = os.path.abspath(out_path)
    os.makedirs(os.path.dirname(out_abs), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_abs,
        use_selection=use_selection,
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
        export_force_sampling=True,
        export_sampling_interpolation_fallback="LINEAR",
        export_optimize_animation_size=True,
        export_image_format="WEBP",
        export_image_quality=88,
    )
    kb = os.path.getsize(out_abs) / 1024.0
    print(f"[Mochi3D] Exported GLB -> {out_abs} ({kb:.1f} KB)")
    return kb
