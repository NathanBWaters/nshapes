"""
Shared Blender 5.3 procedural sculpting toolkit for all 50 NShapes 3D Style Store cosmetics.

Coordinate convention (matches `mochi_3d_core.py`):
  - Blender `+X` -> Three.js `+X` (viewer's right)
  - Blender `-Y` -> Three.js `+Z` (FRONT toward camera)
  - Blender `+Y` -> Three.js `-Z` (BACK behind character)
  - Blender `+Z` -> Three.js `+Y` (UP)

Every mesh bakes averaged smooth vertex normals into `SmoothNormal` RGBA float vertex colors
so Three.js inverted-hull ink outlines stay 100% crack-free at every angle.

Semantic material naming convention (dynamically recolored to live Style Store swatches in Three.js):
  - `Mat_Primary`    -> colors.primary
  - `Mat_Secondary`  -> colors.secondary
  - `Mat_Accent`     -> colors.accent
  - `Mat_Highlight`  -> #FFFBF2 (warm mochi cream highlight / white sclera)
  - `Mat_Ink`        -> colors.stroke / #361E1D (espresso ink accents, eyes, straps)
  - `Mat_Gold`       -> #E9C358 (fixed antique gold hardware / buttons / buckles)
  - `Mat_Brown`      -> #6E4629 (fixed leather / wood stems)
  - `Mat_Blush`      -> #E68F88 (fixed cheek blush on frog hat / rubber duck)
  - `Mat_Sky`        -> #93C2DC (propeller beanie sky blades)
  - `Mat_Orange`     -> #E28644 (rainbow sweater band / rocket plume outer)
  - `Mat_Indigo`     -> #757FA6 (rainbow sweater bottom band)
  - `Mat_DarkRed`    -> #6D231D (rubber chicken inner mouth)
  - `Mat_Steel`      -> #565D66 (jetpack exhaust nozzle / harness)
  - `Mat_Glass`      -> translucent tinted lens (recolored from secondary / primary in Three.js)
  - `Mat_PrimaryDark`-> darkened shade of colors.primary (folds / inner linings)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROLE_DEFAULT_HEX = {
    "Mat_Primary": "#D45749",
    "Mat_PrimaryDark": "#9A3930",
    "Mat_Secondary": "#5B86B4",
    "Mat_Accent": "#EFC654",
    "Mat_Highlight": "#FFFBF2",
    "Mat_Ink": "#361E1D",
    "Mat_Gold": "#E9C358",
    "Mat_Brown": "#6E4629",
    "Mat_Blush": "#E68F88",
    "Mat_Sky": "#93C2DC",
    "Mat_Orange": "#E28644",
    "Mat_Indigo": "#757FA6",
    "Mat_DarkRed": "#6D231D",
    "Mat_Steel": "#565D66",
    "Mat_Glass": "#8EC5D0",
}

# Exact measured Mashimaro pear torso cross-sections from all 14 character GLBs!
# Format: (world_Y, rx, zFront_three, zBack_three)
# Note: In Spine-local space (Spine is at world Y=0.45): z_b = world_Y - 0.45,
#       y_b_front = -zFront_three, y_b_back = -zBack_three.
TORSO_SLICES = [
    (0.16, 0.335, 0.354, -0.304),
    (0.22, 0.372, 0.388, -0.334),
    (0.28, 0.394, 0.408, -0.351),
    (0.36, 0.400, 0.414, -0.356),
    (0.46, 0.390, 0.400, -0.349),
    (0.56, 0.362, 0.365, -0.338),
    (0.64, 0.332, 0.328, -0.316),
    (0.70, 0.312, 0.296, -0.292),
    (0.75, 0.298, 0.272, -0.276),
]


def sample_torso_profile(world_y):
    """Interpolate (rx, zFront_three, zBack_three) at any world Y along the Mashimaro torso."""
    if world_y <= TORSO_SLICES[0][0]:
        return TORSO_SLICES[0][1:]
    if world_y >= TORSO_SLICES[-1][0]:
        return TORSO_SLICES[-1][1:]
    for i in range(len(TORSO_SLICES) - 1):
        y0, rx0, zf0, zb0 = TORSO_SLICES[i]
        y1, rx1, zf1, zb1 = TORSO_SLICES[i + 1]
        if y0 <= world_y <= y1:
            t = (world_y - y0) / max(1e-6, (y1 - y0))
            return (
                rx0 + (rx1 - rx0) * t,
                zf0 + (zf1 - zf0) * t,
                zb0 + (zb1 - zb0) * t,
            )
    return TORSO_SLICES[-1][1:]


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def hex_to_linear_rgba(hex_str, alpha=1.0):
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), alpha)


def get_mat(role="Mat_Primary"):
    mat = bpy.data.materials.get(role)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name=role)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    hex_col = ROLE_DEFAULT_HEX.get(role, "#D45749")
    rgba = hex_to_linear_rgba(hex_col, 1.0)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = 0.85
        if role == "Mat_Glass":
            bsdf.inputs["Alpha"].default_value = 0.62
            mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "HASHED"
    return mat


def create_empty(name, parent=None, loc=(0.0, 0.0, 0.0), rot=(0.0, 0.0, 0.0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if parent is not None:
        obj.parent = parent
    return obj


def bake_smooth_normals_to_vcol(obj, outline_weight=1.0):
    """Bake averaged position-welded smooth normals into `SmoothNormal` RGBA color attribute."""
    mesh = obj.data
    if not mesh or len(mesh.vertices) == 0:
        return
    if hasattr(mesh, "polygons"):
        for p in mesh.polygons:
            p.use_smooth = True

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    buckets = {}
    for v in bm.verts:
        key = (round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4))
        buckets.setdefault(key, []).append(v)

    smooth_n = {}
    for key, vs in buckets.items():
        acc = Vector((0.0, 0.0, 0.0))
        for v in vs:
            acc += v.normal
        if acc.length < 1e-6:
            acc = Vector((0.0, 0.0, 1.0))
        else:
            acc.normalize()
        smooth_n[key] = acc

    bm.free()

    col_attr = mesh.color_attributes.get("SmoothNormal")
    if col_attr is None:
        col_attr = mesh.color_attributes.new(
            name="SmoothNormal", type="FLOAT_COLOR", domain="CORNER"
        )

    verts = mesh.vertices
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index]
            key = (round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4))
            n = smooth_n.get(key, Vector((0.0, 0.0, 1.0)))
            col_attr.data[li].color = (
                n.x * 0.5 + 0.5,
                n.y * 0.5 + 0.5,
                n.z * 0.5 + 0.5,
                float(outline_weight),
            )


def finish_mesh(bm, name, parent, role="Mat_Primary", outline_weight=1.0, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(get_mat(role))
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    if parent is not None:
        obj.parent = parent
    bake_smooth_normals_to_vcol(obj, outline_weight=outline_weight)
    return obj


def make_sphere(name, parent, role="Mat_Primary", r=0.1, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), segs=20, rings=14, outline_weight=1.0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight, loc=loc, rot=rot)


def make_box(name, parent, role="Mat_Primary", size=(0.1, 0.1, 0.1), bevel=0.008, loc=(0, 0, 0), rot=(0, 0, 0), outline_weight=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    if bevel > 0 and min(size) > bevel * 2.4:
        bmesh.ops.bevel(
            bm,
            geom=bm.edges[:],
            offset=bevel,
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )
    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight, loc=loc, rot=rot)


def make_cylinder(name, parent, role="Mat_Primary", r_bot=0.05, r_top=0.05, depth=0.1, segs=20, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), cap=True, outline_weight=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap,
        cap_tris=False,
        segments=segs,
        radius1=r_bot,
        radius2=r_top,
        depth=depth,
    )
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight, loc=loc, rot=rot)


def make_lathe(name, parent, profile_rz, role="Mat_Primary", segs=28, sx=1.0, sy=1.0, cap_bottom=True, cap_top=True, angle_start=0.0, angle_end=math.tau, deform_fn=None, loc=(0, 0, 0), rot=(0, 0, 0), outline_weight=1.0):
    """Revolve a list of (r, z) points around Z axis. Supports partial wedges & custom vertex deformation."""
    bm = bmesh.new()
    full_circle = abs((angle_end - angle_start) - math.tau) < 1e-4
    n_u = segs if full_circle else segs + 1
    rings = []
    for (r, z) in profile_rz:
        ring = []
        for i in range(n_u):
            t = i / segs
            ang = angle_start + (angle_end - angle_start) * t
            x = math.cos(ang) * r * sx
            y = math.sin(ang) * r * sy
            p = Vector((x, y, z))
            if deform_fn is not None:
                p = Vector(deform_fn(p.x, p.y, p.z, ang))
            ring.append(bm.verts.new(p))
        rings.append(ring)

    for j in range(len(rings) - 1):
        r0 = rings[j]
        r1 = rings[j + 1]
        lim = segs
        for i in range(lim):
            i2 = (i + 1) % segs if full_circle else i + 1
            try:
                bm.faces.new((r0[i], r0[i2], r1[i2], r1[i]))
            except ValueError:
                pass

    if full_circle:
        if cap_bottom and profile_rz[0][0] > 1e-4:
            c_bot = Vector((0.0, 0.0, profile_rz[0][1]))
            if deform_fn is not None:
                c_bot = Vector(deform_fn(0.0, 0.0, profile_rz[0][1], 0.0))
            vb = bm.verts.new(c_bot)
            for i in range(segs):
                i2 = (i + 1) % segs
                try:
                    bm.faces.new((rings[0][i2], rings[0][i], vb))
                except ValueError:
                    pass
        if cap_top and profile_rz[-1][0] > 1e-4:
            c_top = Vector((0.0, 0.0, profile_rz[-1][1]))
            if deform_fn is not None:
                c_top = Vector(deform_fn(0.0, 0.0, profile_rz[-1][1], 0.0))
            vt = bm.verts.new(c_top)
            for i in range(segs):
                i2 = (i + 1) % segs
                try:
                    bm.faces.new((rings[-1][i], rings[-1][i2], vt))
                except ValueError:
                    pass

    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0005)
    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight, loc=loc, rot=rot)


def make_tube(name, parent, points, radii, role="Mat_Primary", segs=12, closed=False, cap_ends=True, scale_xy=(1.0, 1.0), loc=(0, 0, 0), rot=(0, 0, 0), outline_weight=1.0):
    """Sweep a circular/elliptical cross-section along a 3D polyline with parallel-transport frames."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    if isinstance(radii, (int, float)):
        rads = [float(radii)] * n
    else:
        rads = list(radii)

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
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        else:
            t.normalize()
        tangents.append(t)

    # Initial frame
    t0 = tangents[0]
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.92 else Vector((1, 0, 0))
    n_vec = t0.cross(ref).normalized()
    b_vec = t0.cross(n_vec).normalized()

    bm = bmesh.new()
    rings = []
    for i in range(n):
        ti = tangents[i]
        if i > 0:
            rot_q = tangents[i - 1].rotation_difference(ti)
            n_vec = (rot_q @ n_vec).normalized()
            b_vec = ti.cross(n_vec).normalized()
        r = max(0.001, rads[i])
        ring = []
        for s in range(segs):
            ang = math.tau * s / segs
            offset = n_vec * (math.cos(ang) * r * scale_xy[0]) + b_vec * (math.sin(ang) * r * scale_xy[1])
            ring.append(bm.verts.new(pts[i] + offset))
        rings.append(ring)

    seg_count = n if closed else n - 1
    for i in range(seg_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n]
        for s in range(segs):
            s2 = (s + 1) % segs
            try:
                bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
            except ValueError:
                pass

    if not closed and cap_ends:
        v_start = bm.verts.new(pts[0])
        v_end = bm.verts.new(pts[-1])
        for s in range(segs):
            s2 = (s + 1) % segs
            try:
                bm.faces.new((rings[0][s2], rings[0][s], v_start))
            except ValueError:
                pass
            try:
                bm.faces.new((rings[-1][s], rings[-1][s2], v_end))
            except ValueError:
                pass

    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0004)
    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight, loc=loc, rot=rot)


def make_extruded_poly(name, parent, pts_xz, depth=0.03, role="Mat_Primary", bevel=0.005, loc=(0, 0, 0), rot=(0, 0, 0), deform_fn=None, outline_weight=1.0):
    """Extrude a 2D polygon in the XZ plane along Y (`[-depth/2, +depth/2]`) with optional bevel & bend."""
    bm = bmesh.new()
    front_vs = []
    back_vs = []
    hd = depth * 0.5
    for (x, z) in pts_xz:
        front_vs.append(bm.verts.new((x, -hd, z)))
        back_vs.append(bm.verts.new((x, hd, z)))

    n = len(pts_xz)
    # Front and back ngons triangulated cleanly via centroid fan (works great for star/heart/shield!)
    cx = sum(p[0] for p in pts_xz) / n
    cz = sum(p[1] for p in pts_xz) / n
    cf = bm.verts.new((cx, -hd, cz))
    cb = bm.verts.new((cx, hd, cz))
    for i in range(n):
        i2 = (i + 1) % n
        bm.faces.new((front_vs[i], front_vs[i2], cf))
        bm.faces.new((back_vs[i2], back_vs[i], cb))
        bm.faces.new((front_vs[i2], front_vs[i], back_vs[i], back_vs[i2]))

    if bevel > 0 and depth > bevel * 2.2:
        bmesh.ops.bevel(
            bm,
            geom=[e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-4],
            offset=bevel,
            segments=2,
            affect="EDGES",
            clamp_overlap=True,
        )

    if deform_fn is not None:
        for v in bm.verts:
            nx, ny, nz = deform_fn(v.co.x, v.co.y, v.co.z)
            v.co.x, v.co.y, v.co.z = nx, ny, nz

    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight, loc=loc, rot=rot)


def star_pts(outer_r, inner_r, tips=5, rot_offset=math.pi / 2):
    pts = []
    for i in range(tips * 2):
        ang = rot_offset + math.pi * i / tips
        r = outer_r if i % 2 == 0 else inner_r
        pts.append((math.cos(ang) * r, math.sin(ang) * r))
    return pts


def sparkle_pts(r=0.04, waist=0.28):
    return star_pts(r, r * waist, tips=4, rot_offset=math.pi / 2)


def heart_pts(rx=0.10, ry=0.10, segs=24):
    pts = []
    for i in range(segs):
        t = math.tau * i / segs
        x = 16.0 * (math.sin(t) ** 3)
        z = 13.0 * math.cos(t) - 5.0 * math.cos(2 * t) - 2.0 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x / 16.0 * rx, (z + 2.0) / 16.0 * ry))
    return pts


def make_leaf(name, parent, length=0.14, width=0.06, thickness=0.018, role="Mat_Secondary", loc=(0, 0, 0), rot=(0, 0, 0), arch=0.025, outline_weight=0.95):
    """Build a cute plump curved botanical leaf extending along +X from (0,0,0)."""
    bm = bmesh.new()
    nu = 10
    nv = 8
    rings = []
    for i in range(nu + 1):
        u = i / nu
        x = u * length
        w = width * math.sin(math.pi * (u ** 0.78))
        th = thickness * math.sin(math.pi * (u ** 0.85)) * 0.5
        z_arch = arch * math.sin(math.pi * u)
        if i == 0 or i == nu:
            rings.append([bm.verts.new((x, 0.0, z_arch))])
        else:
            ring = []
            for j in range(nv):
                ang = math.tau * j / nv
                dy = math.cos(ang) * w
                dz = math.sin(ang) * th + abs(math.cos(ang)) * 0.005
                ring.append(bm.verts.new((x, dy, z_arch + dz)))
            rings.append(ring)

    # Connect tip 0
    for j in range(nv):
        j2 = (j + 1) % nv
        bm.faces.new((rings[0][0], rings[1][j2], rings[1][j]))
    for i in range(1, nu - 1):
        for j in range(nv):
            j2 = (j + 1) % nv
            bm.faces.new((rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j]))
    for j in range(nv):
        j2 = (j + 1) % nv
        bm.faces.new((rings[nu - 1][j], rings[nu - 1][j2], rings[nu][0]))

    return finish_mesh(bm, name, parent, role=role, outline_weight=outline_weight, loc=loc, rot=rot)


def export_cosmetic_pack(out_path):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_attributes=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=True,
    )
    items = [o.name for o in bpy.data.objects if o.name.startswith("Item_")]
    tris = sum(
        sum(len(p.vertices) - 2 for p in o.data.polygons)
        for o in bpy.data.objects
        if o.type == "MESH"
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[EXPORT] {os.path.basename(out_path)}: {len(items)} items, {tris} tris, {kb:.1f} KB")
    print(f"         Items: {', '.join(sorted(items))}")
