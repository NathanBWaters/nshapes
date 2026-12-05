#!/usr/bin/env python3
"""
Batch 2 — Adventure Quartet A Playable Fighters in 3D (Track A · Blender 5.3):
  6. cairn_turtle     (Cairn Turtle)
  7. cinder_drake     (Cinder Drake)
  8. storm_jellyfish  (Storm Jellyfish)
  9. bandit_raccoon   (Bandit Raccoon)
"""

import math
import bmesh
import bpy
import numpy as np
from mathutils import Vector

from mochi_3d_core import (
    add_cap,
    add_ell,
    bake_smooth_normals_to_vcol,
    build_curved_horns,
    build_mochi_body_and_arms,
    build_mochi_head,
    build_pointed_ears,
    build_sculpted_tail,
    build_universal_14_animations,
    build_universal_armature,
    clear_scene,
    convert_metaball,
    ellipse_mask,
    export_character_glb,
    make_canvas,
    make_toon_material,
    make_uv_grid,
    paint_mask,
    save_canvas_png,
    smoothstep,
)


def build_cairn_turtle(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: sage-jade with cute subtle mossy brow freckles
    hc = make_canvas(512, "#7DAE8A")
    for cu, cv, r in [(0.45, 0.72, 0.018), (0.55, 0.72, 0.018), (0.50, 0.77, 0.014), (0.28, 0.62, 0.022), (0.72, 0.62, 0.022)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.15), "#578263")
    head_tex = save_canvas_png(hc, "turtle_head")

    # Body texture: sage-jade + cozy segmented cream plastron belly!
    bc = make_canvas(512, "#7DAE8A")
    plastron = ellipse_mask(u, v, 0.50, 0.46, 0.19, 0.34, feather=0.04)
    paint_mask(bc, plastron, "#E6F2DF")
    # Crisp subtle plastron scute divider lines (1 vertical centerline + 2 horizontal bars)
    v_line = plastron * (1.0 - smoothstep(0.004, 0.009, np.abs(u - 0.50)))
    h1 = plastron * (1.0 - smoothstep(0.008, 0.016, np.abs(v - 0.36)))
    h2 = plastron * (1.0 - smoothstep(0.008, 0.016, np.abs(v - 0.56)))
    paint_mask(bc, np.maximum(v_line, np.maximum(h1, h2)), "#B4C9AA")
    body_tex = save_canvas_png(bc, "turtle_body")

    # Shell texture: granite-slate stone carapace with dark scute seams + lush mossy patches!
    us, vs = make_uv_grid(512)
    sc = make_canvas(512, "#6F7A82")
    # Center hexagonal stone scute + radial seam lines
    r_center = np.sqrt((us - 0.50) ** 2 + (vs - 0.50) ** 2)
    ring_seam = (1.0 - smoothstep(0.012, 0.022, np.abs(r_center - 0.22)))
    ang = np.arctan2(vs - 0.50, us - 0.50)
    spokes = (r_center > 0.22) * (1.0 - smoothstep(0.035, 0.065, np.abs(np.sin(ang * 3.0))))
    paint_mask(sc, np.maximum(ring_seam, spokes * 0.85), "#495259")
    # Soft mossy-sage stone lichen clusters
    for cu, cv, ru, rv in [(0.36, 0.66, 0.09, 0.07), (0.64, 0.38, 0.08, 0.06), (0.58, 0.72, 0.06, 0.05)]:
        paint_mask(sc, ellipse_mask(us, vs, cu, cv, ru, rv, feather=0.14), "#78A377")
    shell_tex = save_canvas_png(sc, "turtle_shell")

    mat_head = make_toon_material("Mat_Head", "#7DAE8A", head_tex)
    mat_body = make_toon_material("Mat_Body", "#7DAE8A", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#7DAE8A")
    mat_tail = make_toon_material("Mat_Tail", "#7DAE8A")
    mat_shell = make_toon_material("Mat_Shell", "#6F7A82", shell_tex)
    mat_rim = make_toon_material("Mat_ShellRim", "#838E96")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 0.98, "height_scale": 0.96, "cheek_bulge": 0.080})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"belly_width": 1.04, "arm_style": "mitten"})
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="turtle_stub")

    # 3D Sculpted Granite Stone Carapace Dome (`Char_Extra`) snugly hugging the back & peeking around flanks!
    bm_sh = bmesh.new()
    bmesh.ops.create_cube(bm_sh, size=2.0)
    bmesh.ops.subdivide_edges(bm_sh, edges=bm_sh.edges[:], cuts=10, use_grid_fill=True)
    sh_center = Vector((0.0, 0.165, 0.455))
    uv_sh = bm_sh.loops.layers.uv.new("UVMap")
    for vert in bm_sh.verts:
        d = vert.co.normalized()
        # Broad dome extending strongly backward (+y) and gently wrapping sides so shell peeks cleanly in Front!
        back_dome = 1.0 + 0.35 * max(0.0, d.y)
        vert.co = sh_center + Vector((d.x * 0.455, d.y * 0.295 * back_dome, d.z * 0.345))
    for f in bm_sh.faces:
        for lp in f.loops:
            p = lp.vert.co - sh_center
            lp[uv_sh].uv = (0.5 + 0.5 * max(-1.0, min(1.0, p.x / 0.46)), 0.5 + 0.5 * max(-1.0, min(1.0, p.z / 0.36)))
    bmesh.ops.recalc_face_normals(bm_sh, faces=bm_sh.faces[:])
    sh_mesh = bpy.data.meshes.new("Char_Extra_Mesh")
    bm_sh.to_mesh(sh_mesh)
    bm_sh.free()
    shell_obj = bpy.data.objects.new("Char_Extra", sh_mesh)
    bpy.context.scene.collection.objects.link(shell_obj)
    shell_obj.data.materials.append(mat_shell)
    bake_smooth_normals_to_vcol(shell_obj)

    # Beveled granite stone collar rim hugging the shell perimeter (`Char_Extra2`)
    bm_rm = bmesh.new()
    n_seg, n_tube = 32, 10
    ring_verts = []
    for i in range(n_seg):
        ang = (i / n_seg) * 2.0 * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        c = sh_center + Vector((0.460 * ca, 0.02 + 0.05 * abs(ca), 0.340 * sa))
        radial = Vector((ca, -0.15, sa)).normalized()
        fwd = Vector((0.0, 1.0, 0.0))
        r_ring = []
        for j in range(n_tube):
            ta = (j / n_tube) * 2.0 * math.pi
            p = c + radial * (0.048 * math.cos(ta)) + fwd * (0.062 * math.sin(ta))
            r_ring.append(bm_rm.verts.new(p))
        ring_verts.append(r_ring)
    for i in range(n_seg):
        inext = (i + 1) % n_seg
        for j in range(n_tube):
            jnext = (j + 1) % n_tube
            bm_rm.faces.new((ring_verts[i][j], ring_verts[inext][j], ring_verts[inext][jnext], ring_verts[i][jnext]))
    bmesh.ops.recalc_face_normals(bm_rm, faces=bm_rm.faces[:])
    rm_mesh = bpy.data.meshes.new("Char_Extra2_Mesh")
    bm_rm.to_mesh(rm_mesh)
    bm_rm.free()
    rim_obj = bpy.data.objects.new("Char_Extra2", rm_mesh)
    bpy.context.scene.collection.objects.link(rim_obj)
    rim_obj.data.materials.append(mat_rim)
    bake_smooth_normals_to_vcol(rim_obj)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        spine_extras=[shell_obj, rim_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -12.0, "ear_bounce": 0.0})
    export_character_glb(out_path)


def build_cinder_drake(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm coral-crimson wyrmling with subtle darker crimson dorsal scale flecks
    hc = make_canvas(512, "#E25D49")
    for cu, cv, r in [(0.50, 0.80, 0.022), (0.45, 0.74, 0.016), (0.55, 0.74, 0.016)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.14), "#AE3828")
    head_tex = save_canvas_png(hc, "drake_head")

    # Body texture: coral-crimson + warm ribbed cream dragon belly!
    bc = make_canvas(512, "#E25D49")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.19, 0.36, feather=0.05)
    paint_mask(bc, belly, "#FDE7C8")
    for cv in (0.28, 0.40, 0.52, 0.64):
        rib = belly * (1.0 - smoothstep(0.010, 0.018, np.abs(v - cv)))
        paint_mask(bc, rib, "#E4BD90")
    body_tex = save_canvas_png(bc, "drake_body")

    mat_head = make_toon_material("Mat_Head", "#E25D49", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E25D49", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E25D49")
    mat_horn = make_toon_material("Mat_Horn", "#D4A055")
    mat_wing = make_toon_material("Mat_Wing", "#D95340")
    mat_tail = make_toon_material("Mat_Tail", "#E25D49")
    mat_flame = make_toon_material("Mat_Flame", "#FFBF52")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"muzzle": 0.135})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"arm_style": "mitten"})
    ear_objs, ear_bones = build_curved_horns(mat_horn, root_x=0.25, root_z=1.34, length=0.30, rad_base=0.068)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="drake_flame", mat_tip=mat_flame)

    # 3D Sculpted Plump Webbed Scalloped Mini Dragon Wings (solid chibi membrane, ZERO skinny fork branches!)
    wing_objs = []
    wing_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm_w = bmesh.new()
        uv_w = bm_w.loops.layers.uv.new("UVMap")
        root = Vector((side * 0.22, 0.20, 0.57))
        nu, nring = 22, 12
        rings = []
        vmap = {}
        for i in range(nu + 1):
            u_w = i / nu
            # Sweep smoothly outward + slightly up & back like a cute plump chibi dragon wing!
            cx = root.x + side * (0.40 * u_w)
            cy = root.y + 0.14 * (u_w ** 1.2)
            cz = root.z + 0.12 * math.sin(u_w * math.pi * 0.85) + 0.06 * u_w
            c = Vector((cx, cy, cz))
            # Tall broad top arch + cute twin bat-wing bottom scallop lobes!
            env = (min(1.0, u_w / 0.18) ** 0.55) * ((max(0.0, 1.0 - max(0.0, (u_w - 0.72) / 0.28))) ** 0.45)
            h_top = (0.105 + 0.065 * math.sin(u_w * math.pi)) * env
            scallop = 0.72 + 0.30 * abs(math.sin(u_w * 2.5 * math.pi))
            h_bot = (0.155 * (1.0 - 0.25 * u_w) * scallop) * env
            thick = 0.046 * env + 0.012
            if i == 0 or i == nu:
                vert = bm_w.verts.new(c)
                rings.append([vert])
                vmap[vert] = u_w
            else:
                ring = []
                for j in range(nring):
                    ang = (j / nring) * 2.0 * math.pi
                    ca, sa = math.cos(ang), math.sin(ang)
                    dz = (h_top if sa >= 0 else h_bot) * sa
                    dy = thick * ca
                    vert = bm_w.verts.new(c + Vector((0.0, dy, dz)))
                    ring.append(vert)
                    vmap[vert] = u_w
                rings.append(ring)
        for j in range(nring):
            jn = (j + 1) % nring
            f = bm_w.faces.new((rings[0][0], rings[1][jn], rings[1][j]))
            for lp in f.loops:
                lp[uv_w].uv = (vmap[lp.vert], 0.5)
        for i in range(1, nu - 1):
            for j in range(nring):
                jn = (j + 1) % nring
                f = bm_w.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
                for lp in f.loops:
                    lp[uv_w].uv = (vmap[lp.vert], 0.5)
        for j in range(nring):
            jn = (j + 1) % nring
            f = bm_w.faces.new((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))
            for lp in f.loops:
                lp[uv_w].uv = (vmap[lp.vert], 0.5)
        bm_w.verts.index_update()
        bm_w.verts.ensure_lookup_table()
        wmap = {vert.index: vmap[vert] for vert in bm_w.verts}
        bmesh.ops.recalc_face_normals(bm_w, faces=bm_w.faces[:])
        wmesh = bpy.data.meshes.new(f"Char_Extra_{tag}_Mesh")
        bm_w.to_mesh(wmesh)
        bm_w.free()
        w_obj = bpy.data.objects.new("Char_Extra" if tag == "L" else "Char_Extra_R", wmesh)
        bpy.context.scene.collection.objects.link(w_obj)
        w_obj.data.materials.append(mat_wing)
        bake_smooth_normals_to_vcol(w_obj, weight_fn=lambda co, r=root.copy(): max(0.0, min(1.0, ((co - r).length - 0.04) / 0.06)))
        tip = root + Vector((side * 0.40, 0.14, 0.14))
        wing_objs.append((w_obj, tag, wmap))
        wing_bones.append({"tag": tag, "side": side, "root": root, "mid": root.lerp(tip, 0.5), "tip": tip})

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        wing_objs=wing_objs, wing_bones=wing_bones,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -38.0, "ear_bounce": 0.0, "wing_flap": 1.0})
    export_character_glb(out_path)


def build_storm_jellyfish(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: luminous sky-cyan bell dome + pale aqua inner glow + electric-gold spark freckles!
    hc = make_canvas(512, "#6CC8F5")
    glow = ellipse_mask(u, v, 0.50, 0.68, 0.28, 0.26, feather=0.35)
    paint_mask(hc, glow * 0.45, "#B3EAFF")
    for cu, cv, r in [(0.36, 0.68, 0.015), (0.64, 0.68, 0.015), (0.43, 0.80, 0.013), (0.57, 0.80, 0.013), (0.50, 0.86, 0.012)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.18), "#FFE066")
    head_tex = save_canvas_png(hc, "jelly_head")

    # Body texture: sky-cyan with glowing luminous pearl-cyan core belly!
    bc = make_canvas(512, "#6CC8F5")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.21, 0.34, feather=0.22)
    paint_mask(bc, belly, "#DDF7FF")
    body_tex = save_canvas_png(bc, "jelly_body")

    # Side ribbon texture: sky-cyan -> pastel periwinkle with golden tip!
    _, ve = make_uv_grid(256)
    ec = make_canvas(256, "#6CC8F5")
    paint_mask(ec, smoothstep(0.25, 0.70, ve), "#7D8DF2")
    paint_mask(ec, smoothstep(0.84, 0.94, ve), "#FFE066")
    ear_tex = save_canvas_png(ec, "jelly_ribbon")

    mat_head = make_toon_material("Mat_Head", "#6CC8F5", head_tex)
    mat_body = make_toon_material("Mat_Body", "#6CC8F5", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#6CC8F5")
    mat_skirt = make_toon_material("Mat_BellSkirt", "#7D8DF2")
    mat_ribbon = make_toon_material("Mat_Ribbon", "#7D8DF2", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#7D8DF2")
    mat_spark = make_toon_material("Mat_Spark", "#FFE066")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.08, "height_scale": 0.96, "crown_dome": 0.085})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"arm_style": "paw"})
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="jelly_ribbon", mat_tip=mat_spark)

    # 3D Sculpted Scalloped Periwinkle Bell-Skirt Collar (`Char_Extra`, bound to Head!)
    bm_sk = bmesh.new()
    n_seg, n_tube = 48, 10
    rings = []
    for i in range(n_seg):
        ang = (i / n_seg) * 2.0 * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        scallop = 0.048 * math.sin(ang * 10.0)
        rx = 0.545 + scallop
        ry = 0.435 + scallop * 0.85
        cz = 0.815 - 0.032 * math.cos(ang * 10.0)
        c = Vector((rx * ca, -0.02 + ry * sa, cz))
        rad_dir = Vector((ca, sa, -0.25)).normalized()
        up_dir = Vector((0.0, 0.0, 1.0))
        ring = []
        for j in range(n_tube):
            ta = (j / n_tube) * 2.0 * math.pi
            p = c + rad_dir * (0.068 * math.cos(ta)) + up_dir * (0.056 * math.sin(ta))
            ring.append(bm_sk.verts.new(p))
        rings.append(ring)
    for i in range(n_seg):
        inext = (i + 1) % n_seg
        for j in range(n_tube):
            jnext = (j + 1) % n_tube
            bm_sk.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
    bmesh.ops.recalc_face_normals(bm_sk, faces=bm_sk.faces[:])
    sk_mesh = bpy.data.meshes.new("Char_Extra_Mesh")
    bm_sk.to_mesh(sk_mesh)
    bm_sk.free()
    skirt_obj = bpy.data.objects.new("Char_Extra", sk_mesh)
    bpy.context.scene.collection.objects.link(skirt_obj)
    skirt_obj.data.materials.append(mat_skirt)
    bake_smooth_normals_to_vcol(skirt_obj)

    # Twin Flowing Side Bell-Ribbons (`Char_Ear_L` / `Char_Ear_R`, waving gently off the bell rim!)
    ear_objs = []
    ear_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm_r = bmesh.new()
        uv_r = bm_r.loops.layers.uv.new("UVMap")
        nu, nr = 20, 10
        root = Vector((side * 0.50, 0.00, 0.84))
        r_rings = []
        vmap = {}
        uvs = {}
        for i in range(nu + 1):
            t = i / nu
            cx = root.x + side * (0.16 * t + 0.05 * math.sin(t * 2.0 * math.pi))
            cy = root.y + 0.06 * t
            cz = root.z - 0.34 * t + 0.03 * math.sin(t * 2.5 * math.pi)
            c = Vector((cx, cy, cz))
            rad = 0.052 * (1.0 - 0.55 * t)
            if i == nu:
                vert = bm_r.verts.new(c)
                r_rings.append([vert])
                vmap[vert] = t
                uvs[vert] = (0.5, t)
            else:
                ring = []
                for j in range(nr):
                    ang = (j / nr) * 2.0 * math.pi
                    p = c + Vector((rad * 1.15 * math.cos(ang), rad * 0.72 * math.sin(ang), 0.0))
                    vert = bm_r.verts.new(p)
                    ring.append(vert)
                    vmap[vert] = t
                    uvs[vert] = (j / nr, t)
                r_rings.append(ring)
        for i in range(nu - 1):
            for j in range(nr):
                jn = (j + 1) % nr
                f = bm_r.faces.new((r_rings[i][j], r_rings[i][jn], r_rings[i + 1][jn], r_rings[i + 1][j]))
                for lp in f.loops:
                    lp[uv_r].uv = uvs[lp.vert]
        for j in range(nr):
            jn = (j + 1) % nr
            f = bm_r.faces.new((r_rings[nu - 1][j], r_rings[nu - 1][jn], r_rings[nu][0]))
            for lp in f.loops:
                lp[uv_r].uv = uvs[lp.vert]
        bm_r.verts.index_update()
        bm_r.verts.ensure_lookup_table()
        wmap = {vert.index: vmap[vert] for vert in bm_r.verts}
        bmesh.ops.recalc_face_normals(bm_r, faces=bm_r.faces[:])
        rmesh = bpy.data.meshes.new(f"Char_Ear_{tag}_Mesh")
        bm_r.to_mesh(rmesh)
        bm_r.free()
        robj = bpy.data.objects.new(f"Char_Ear_{tag}", rmesh)
        bpy.context.scene.collection.objects.link(robj)
        robj.data.materials.append(mat_ribbon)
        bake_smooth_normals_to_vcol(robj)
        tip = Vector((root.x + side * 0.16, root.y + 0.06, root.z - 0.34))
        ear_objs.append((robj, tag, wmap))
        ear_bones.append({"tag": tag, "side": side, "root": root, "mid": root.lerp(tip, 0.5), "tip": tip})

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[skirt_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -44.0, "ear_bounce": 1.35})
    export_character_glb(out_path)


def build_bandit_raccoon(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: silver-gray + iconic warm charcoal bandit mask + cream muzzle & brow accents!
    hc = make_canvas(512, "#9AA1AA")
    # Cream lower muzzle & tufted cream cheeks
    muzzle = ellipse_mask(u, v, 0.50, 0.31, 0.24, 0.20, feather=0.07)
    paint_mask(hc, muzzle, "#F5EFE6")
    # Iconic raccoon charcoal bandit eye mask sweeping cleanly across BOTH eyes!
    mask_l = ellipse_mask(u, v, 0.405, 0.54, 0.088, 0.115, rot_deg=+10.0, feather=0.06)
    mask_r = ellipse_mask(u, v, 0.595, 0.54, 0.088, 0.115, rot_deg=-10.0, feather=0.06)
    bridge = ellipse_mask(u, v, 0.500, 0.525, 0.060, 0.048, feather=0.10)
    paint_mask(hc, np.maximum(np.maximum(mask_l, mask_r), bridge), "#3A3539")
    # Cute cream mini-eyebrow tufts above mask
    paint_mask(hc, ellipse_mask(u, v, 0.43, 0.675, 0.036, 0.022, feather=0.14), "#F5EFE6")
    paint_mask(hc, ellipse_mask(u, v, 0.57, 0.675, 0.036, 0.022, feather=0.14), "#F5EFE6")
    head_tex = save_canvas_png(hc, "raccoon_head")

    # Body texture: silver-gray + fluffy cream chest/belly + dark charcoal sneaky lower hind-feet!
    bc = make_canvas(512, "#9AA1AA")
    belly = ellipse_mask(u, v, 0.50, 0.50, 0.20, 0.36, feather=0.06)
    paint_mask(bc, belly, "#F5EFE6")
    paint_mask(bc, 1.0 - smoothstep(0.18, 0.25, v), "#3A3539")
    body_tex = save_canvas_png(bc, "raccoon_body")

    # Arm texture: silver-gray dipping into dark charcoal sneaky bandit paws!
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#9AA1AA")
    paint_mask(ac, smoothstep(0.56, 0.68, va), "#3A3539")
    arm_tex = save_canvas_png(ac, "raccoon_arm")

    # Ear texture: charcoal outer-ear base with crisp cream inner-ear trim!
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#9AA1AA")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.42, 0.14, 0.34, feather=0.10), "#3A3539")
    # Crisp white outer ear rim edge
    paint_mask(ec, smoothstep(0.76, 0.88, ve), "#F5EFE6")
    ear_tex = save_canvas_png(ec, "raccoon_ear")

    # Ringed raccoon tail: silver-gray with 4 bold dark charcoal rings + charcoal tip!
    ut, _ = make_uv_grid(256)
    tc = make_canvas(256, "#9AA1AA")
    for cu in (0.24, 0.46, 0.68):
        paint_mask(tc, 1.0 - smoothstep(0.055, 0.075, np.abs(ut - cu)), "#3A3539")
    paint_mask(tc, smoothstep(0.84, 0.90, ut), "#3A3539")
    tail_tex = save_canvas_png(tc, "raccoon_tail")

    mat_head = make_toon_material("Mat_Head", "#9AA1AA", head_tex)
    mat_body = make_toon_material("Mat_Body", "#9AA1AA", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#9AA1AA", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#9AA1AA", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#9AA1AA", tail_tex)
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.04, "cheek_tuft": 0.075})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"belly_width": 1.04, "arm_style": "paw", "foot_style": "wide_paw"})
    ear_objs, ear_bones = build_pointed_ears(mat_ear, root_x=0.31, root_z=1.32, length=0.32, width=0.150, thick=0.064, tilt_out_deg=22.0)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="raccoon_ringed")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -38.0, "ear_bounce": 0.75})
    export_character_glb(out_path)


BUILDERS = {
    "cairn_turtle": build_cairn_turtle,
    "cinder_drake": build_cinder_drake,
    "storm_jellyfish": build_storm_jellyfish,
    "bandit_raccoon": build_bandit_raccoon,
}
