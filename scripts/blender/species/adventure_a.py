#!/usr/bin/env python3
"""
Batch 2 — Adventure Quartet A Playable Fighters in 3D (Track A · Blender 5.3 Studio Sculpt Pass):
  6. cairn_turtle     (Cairn Turtle — wide wrap-around 3D faceted granite carapace, 10 perimeter stone blocks & moss tufts)
  7. cinder_drake     (Cinder Drake — ringed 3D dragon horns, nostrils, high two-tone scalloped wings, 2-layer tail flame)
  8. storm_jellyfish  (Storm Jellyfish — fluted wide mushroom bell, multi-wave frill skirt, side frill ears, 3D star sparks)
  9. bandit_raccoon   (Bandit Raccoon — sculpted cheek tufts, 3D 3-tuft cream chest ruff, pink paw pads, sweeping ringed tail)
"""

import math
import bmesh
import bpy
import numpy as np
from mathutils import Vector

from mochi_3d_core import (
    add_ell,
    bake_smooth_normals_to_vcol,
    build_curved_horns,
    build_mochi_body_and_arms,
    build_mochi_head,
    build_pointed_ears,
    build_sculpted_chest_ruff,
    build_sculpted_paw_pads,
    build_sculpted_spark_stars,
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
    for cu, cv, r in [(0.45, 0.72, 0.020), (0.55, 0.72, 0.020), (0.50, 0.78, 0.016), (0.28, 0.62, 0.024), (0.72, 0.62, 0.024)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.14), "#527C5E")
    head_tex = save_canvas_png(hc, "turtle_head")

    # Body texture: sage-jade + cozy segmented cream plastron belly!
    bc = make_canvas(512, "#7DAE8A")
    plastron = ellipse_mask(u, v, 0.50, 0.46, 0.21, 0.35, feather=0.04)
    paint_mask(bc, plastron, "#E6F2DF")
    v_line = plastron * (1.0 - smoothstep(0.005, 0.010, np.abs(u - 0.50)))
    h1 = plastron * (1.0 - smoothstep(0.009, 0.017, np.abs(v - 0.36)))
    h2 = plastron * (1.0 - smoothstep(0.009, 0.017, np.abs(v - 0.56)))
    paint_mask(bc, np.maximum(v_line, np.maximum(h1, h2)), "#A9C29F")
    body_tex = save_canvas_png(bc, "turtle_body")

    # Shell texture: granite-slate stone carapace with bold dark hexagonal scute seams + lush moss clusters!
    us, vs = make_uv_grid(512)
    sc = make_canvas(512, "#6F7A82")
    r_center = np.sqrt((us - 0.50) ** 2 + (vs - 0.50) ** 2)
    ring_seam = 1.0 - smoothstep(0.014, 0.026, np.abs(r_center - 0.22))
    outer_seam = 1.0 - smoothstep(0.014, 0.026, np.abs(r_center - 0.41))
    ang = np.arctan2(vs - 0.50, us - 0.50)
    spokes = (r_center > 0.21) * (1.0 - smoothstep(0.036, 0.068, np.abs(np.sin(ang * 3.0))))
    paint_mask(sc, np.maximum(np.maximum(ring_seam, outer_seam), spokes * 0.90), "#414A52")
    for cu, cv, ru, rv in [(0.36, 0.66, 0.095, 0.075), (0.64, 0.38, 0.085, 0.065), (0.58, 0.72, 0.065, 0.055)]:
        paint_mask(sc, ellipse_mask(us, vs, cu, cv, ru, rv, feather=0.12), "#73A172")
    shell_tex = save_canvas_png(sc, "turtle_shell")

    # Segmented granite marginal blocks texture (bold dark stone dividers peeking on BOTH sides in Front view!)
    ur, vr = make_uv_grid(256)
    rc = make_canvas(256, "#838E96")
    for k in range(12):
        cu = (k + 0.5) / 12.0
        paint_mask(rc, 1.0 - smoothstep(0.008, 0.016, np.abs(ur - cu)), "#3C444B")
    rim_tex = save_canvas_png(rc, "turtle_rim")

    mat_head = make_toon_material("Mat_Head", "#7DAE8A", head_tex)
    mat_body = make_toon_material("Mat_Body", "#7DAE8A", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#7DAE8A")
    mat_tail = make_toon_material("Mat_Tail", "#7DAE8A")
    mat_shell = make_toon_material("Mat_Shell", "#6F7A82", shell_tex)
    mat_rim = make_toon_material("Mat_ShellRim", "#838E96", rim_tex)
    mat_moss = make_toon_material("Mat_ShellMoss", "#78A872")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.04, "height_scale": 0.94, "cheek_bulge": 0.115})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.09, "arm_style": "mitten", "foot_style": "stubby"}
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="turtle_stub")

    # HERO 3D Sculpted Wide Wrap-Around Granite Carapace Dome (peeks cleanly on BOTH flanks in Front view!)
    bm_sh = bmesh.new()
    bmesh.ops.create_cube(bm_sh, size=2.0)
    bmesh.ops.subdivide_edges(bm_sh, edges=bm_sh.edges[:], cuts=10, use_grid_fill=True)
    sh_center = Vector((0.0, 0.145, 0.430))
    uv_sh = bm_sh.loops.layers.uv.new("UVMap")
    for vert in bm_sh.verts:
        d = vert.co.normalized()
        back_dome = 1.0 + 0.36 * max(0.0, d.y)
        # Subtle faceted polygonal relief on dorsal carapace scutes!
        ang = math.atan2(d.z, d.x)
        scute_bump = 1.0 + 0.032 * max(0.0, d.y) * (0.5 + 0.5 * math.cos(ang * 6.0))
        vert.co = sh_center + Vector((d.x * 0.545 * scute_bump, d.y * 0.320 * back_dome, d.z * 0.375 * scute_bump))
    for f in bm_sh.faces:
        for lp in f.loops:
            p = lp.vert.co - sh_center
            lp[uv_sh].uv = (0.5 + 0.5 * max(-1.0, min(1.0, p.x / 0.56)), 0.5 + 0.5 * max(-1.0, min(1.0, p.z / 0.39)))
    bmesh.ops.recalc_face_normals(bm_sh, faces=bm_sh.faces[:])
    sh_mesh = bpy.data.meshes.new("Char_Extra_Mesh")
    bm_sh.to_mesh(sh_mesh)
    bm_sh.free()
    shell_obj = bpy.data.objects.new("Char_Extra", sh_mesh)
    bpy.context.scene.collection.objects.link(shell_obj)
    shell_obj.data.materials.append(mat_shell)
    bake_smooth_normals_to_vcol(shell_obj)

    # 3D Sculpted Segmented Marginal Stone Rim Collar (with grooved block seams peeking unmistakably in Front 0°!)
    bm_rm = bmesh.new()
    uv_rm = bm_rm.loops.layers.uv.new("UVMap")
    n_seg, n_tube = 48, 10
    ring_verts = []
    for i in range(n_seg):
        u_seg = i / n_seg
        ang = u_seg * 2.0 * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        # Subtle stone-block groove modulation every 30° around perimeter (12 stone blocks!)
        block_groove = 1.0 - 0.045 * (abs(math.sin(ang * 6.0)) ** 6)
        c = sh_center + Vector((0.548 * ca * block_groove, -0.02 + 0.06 * abs(ca), 0.368 * sa * block_groove))
        radial = Vector((ca, -0.18, sa)).normalized()
        fwd = Vector((0.0, 1.0, 0.0))
        r_ring = []
        for j in range(n_tube):
            ta = (j / n_tube) * 2.0 * math.pi
            p = c + radial * (0.056 * math.cos(ta) * block_groove) + fwd * (0.072 * math.sin(ta))
            r_ring.append((bm_rm.verts.new(p), u_seg, j / n_tube))
        ring_verts.append(r_ring)
    for i in range(n_seg):
        inext = (i + 1) % n_seg
        for j in range(n_tube):
            jnext = (j + 1) % n_tube
            quad = (ring_verts[i][j], ring_verts[inext][j], ring_verts[inext][jnext], ring_verts[i][jnext])
            f = bm_rm.faces.new([q[0] for q in quad])
            for lp, q in zip(f.loops, quad):
                lp[uv_rm].uv = (q[1], q[2])
    bmesh.ops.recalc_face_normals(bm_rm, faces=bm_rm.faces[:])
    rm_mesh = bpy.data.meshes.new("Char_Extra2_Mesh")
    bm_rm.to_mesh(rm_mesh)
    bm_rm.free()
    rim_obj = bpy.data.objects.new("Char_Extra2", rm_mesh)
    bpy.context.scene.collection.objects.link(rim_obj)
    rim_obj.data.materials.append(mat_rim)
    bake_smooth_normals_to_vcol(rim_obj)

    # 3D Sculpted Mossy Pebble Clusters nestled organically on the rear carapace!
    mb_m = bpy.data.metaballs.new("TurtleMossMB")
    mb_m.resolution = 0.012
    mb_m.render_resolution = 0.012
    mb_m.threshold = 0.58
    for cx, cy, cz, rad in [
        (-0.18, 0.51, 0.56, 0.068),
        (-0.12, 0.53, 0.60, 0.050),
        (+0.19, 0.52, 0.36, 0.062),
        (+0.13, 0.54, 0.32, 0.045),
    ]:
        add_ell(mb_m, (cx, cy, cz), rad, sx=1.15, sy=0.72, sz=0.95)
    moss_obj = convert_metaball("Char_BodyDetail_Moss", mb_m, smooth_iters=2, target_tris=420)
    moss_obj.data.materials.append(mat_moss)
    bake_smooth_normals_to_vcol(moss_obj, weight_fn=lambda co: 0.60)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        spine_extras=[shell_obj, rim_obj, moss_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -28.0, "ear_bounce": 0.0})
    if out_path:
        export_character_glb(out_path)


def build_cinder_drake(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm coral-crimson wyrmling + darker dorsal flecks + tiny snout nostrils!
    hc = make_canvas(512, "#E25D49")
    for cu, cv, r in [(0.50, 0.80, 0.024), (0.44, 0.74, 0.018), (0.56, 0.74, 0.018)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.14), "#AE3828")
    head_tex = save_canvas_png(hc, "drake_head")

    # Body texture: coral-crimson + warm ribbed cream dragon belly!
    bc = make_canvas(512, "#E25D49")
    belly = ellipse_mask(u, v, 0.50, 0.47, 0.21, 0.37, feather=0.04)
    paint_mask(bc, belly, "#FDE7C8")
    for cv in (0.26, 0.37, 0.48, 0.59, 0.70):
        rib = belly * (1.0 - smoothstep(0.010, 0.018, np.abs(v - cv)))
        paint_mask(bc, rib, "#DDB17D")
    body_tex = save_canvas_png(bc, "drake_body")

    # Ringed golden-bronze horn texture (subtle light ridges + warm amber tip!)
    uh, vh = make_uv_grid(256)
    hnc = make_canvas(256, "#D4A055")
    for cv in (0.22, 0.42, 0.62):
        paint_mask(hnc, 1.0 - smoothstep(0.032, 0.055, np.abs(vh - cv)), "#9E7032")
    paint_mask(hnc, smoothstep(0.70, 0.90, vh), "#F4D594")
    horn_tex = save_canvas_png(hnc, "drake_horn")

    # Two-tone dragon wing texture: coral outer ridge + warm amber-gold inner webbing!
    uw, vw = make_uv_grid(256)
    wc = make_canvas(256, "#E25D49")
    web = (1.0 - smoothstep(0.55, 0.72, vw)) * smoothstep(0.18, 0.34, uw)
    paint_mask(wc, web, "#F6B352")
    wing_tex = save_canvas_png(wc, "drake_wing")

    mat_head = make_toon_material("Mat_Head", "#E25D49", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E25D49", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E25D49")
    mat_horn = make_toon_material("Mat_Horn", "#D4A055", horn_tex)
    mat_wing = make_toon_material("Mat_Wing", "#E25D49", wing_tex)
    mat_tail = make_toon_material("Mat_Tail", "#E25D49")
    mat_flame = make_toon_material("Mat_Flame", "#FF9A3C")
    mat_flame_core = make_toon_material("Mat_FlameCore", "#FFF4A8")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.05, "muzzle": 0.145})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.09, "arm_style": "mitten", "foot_style": "stubby"}
    )
    ear_objs, ear_bones = build_curved_horns(mat_horn, root_x=0.25, root_z=1.31, length=0.34, rad_base=0.078, ringed=True)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="drake_flame", mat_tip=mat_flame)

    # Inner bright pale-yellow 3D teardrop flame core nestled inside outer orange tail flame!
    tail_end = tail_joints[-1]
    bm_fc = bmesh.new()
    bmesh.ops.create_icosphere(bm_fc, subdivisions=2, radius=1.0)
    for vert in bm_fc.verts:
        vert.co = tail_end + Vector((vert.co.x * 0.056, vert.co.y * 0.064 + 0.015, vert.co.z * 0.088 + 0.03))
    bmesh.ops.recalc_face_normals(bm_fc, faces=bm_fc.faces[:])
    fc_mesh = bpy.data.meshes.new("Char_TailDetail_FlameCore_Mesh")
    bm_fc.to_mesh(fc_mesh)
    bm_fc.free()
    flame_core_obj = bpy.data.objects.new("Char_TailDetail_FlameCore", fc_mesh)
    bpy.context.scene.collection.objects.link(flame_core_obj)
    flame_core_obj.data.materials.append(mat_flame_core)
    bake_smooth_normals_to_vcol(flame_core_obj, weight_fn=lambda co: 0.0)
    flame_core_umap = {i: 0.95 for i in range(len(flame_core_obj.data.vertices))}

    # HERO 3D Sculpted High-Perched Two-Tone Scalloped Chibi Dragon Wings (visible cleanly in Front 0°!)
    wing_objs = []
    wing_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm_w = bmesh.new()
        uv_w = bm_w.loops.layers.uv.new("UVMap")
        root = Vector((side * 0.24, 0.16, 0.625))
        nu, nring = 22, 12
        rings = []
        vmap = {}
        uvs = {}
        for i in range(nu + 1):
            u_w = i / nu
            cx = root.x + side * (0.45 * u_w)
            cy = root.y + 0.12 * (u_w ** 1.2)
            cz = root.z + 0.16 * math.sin(u_w * math.pi * 0.85) + 0.09 * u_w
            c = Vector((cx, cy, cz))
            env = (min(1.0, u_w / 0.18) ** 0.55) * ((max(0.0, 1.0 - max(0.0, (u_w - 0.72) / 0.28))) ** 0.45)
            h_top = (0.115 + 0.072 * math.sin(u_w * math.pi)) * env
            scallop = 0.70 + 0.32 * abs(math.sin(u_w * 2.5 * math.pi))
            h_bot = (0.165 * (1.0 - 0.24 * u_w) * scallop) * env
            thick = 0.048 * env + 0.012
            if i == 0 or i == nu:
                vert = bm_w.verts.new(c)
                rings.append([vert])
                vmap[vert] = u_w
                uvs[vert] = (u_w, 0.5)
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
                    uvs[vert] = (u_w, 0.5 + 0.5 * sa)
                rings.append(ring)
        for j in range(nring):
            jn = (j + 1) % nring
            f = bm_w.faces.new((rings[0][0], rings[1][jn], rings[1][j]))
            for lp in f.loops:
                lp[uv_w].uv = uvs[lp.vert]
        for i in range(1, nu - 1):
            for j in range(nring):
                jn = (j + 1) % nring
                f = bm_w.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
                for lp in f.loops:
                    lp[uv_w].uv = uvs[lp.vert]
        for j in range(nring):
            jn = (j + 1) % nring
            f = bm_w.faces.new((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))
            for lp in f.loops:
                lp[uv_w].uv = uvs[lp.vert]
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
        tip = root + Vector((side * 0.45, 0.12, 0.18))
        wing_objs.append((w_obj, tag, wmap))
        wing_bones.append({"tag": tag, "side": side, "root": root, "mid": root.lerp(tip, 0.5), "tip": tip})

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        wing_objs=wing_objs, wing_bones=wing_bones,
        tail_details=[(flame_core_obj, flame_core_umap)],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -54.0, "ear_bounce": 0.0, "wing_flap": 1.0})
    if out_path:
        export_character_glb(out_path)


def build_storm_jellyfish(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: luminous sky-cyan bell dome + radial translucent bell ribs + pale aqua inner glow + electric gold pips!
    hc = make_canvas(512, "#6CC8F5")
    glow = ellipse_mask(u, v, 0.50, 0.68, 0.30, 0.28, feather=0.32)
    paint_mask(hc, glow * 0.52, "#C2F0FF")
    # Soft periwinkle meridian bell lines radiating down from crown (matches storm_jellyfish.png!)
    for cu in (0.34, 0.66, 0.18, 0.82):
        rib = (1.0 - smoothstep(0.008, 0.018, np.abs(u - cu))) * smoothstep(0.32, 0.88, v) * 0.55
        paint_mask(hc, rib, "#8298F2")
    # Crisp luminous pale rim sheen across bottom edge of bell
    bell_rim = (1.0 - smoothstep(0.025, 0.055, np.abs(v - 0.16))) * 0.72
    paint_mask(hc, bell_rim, "#E8FAFF")
    for cu, cv, r in [(0.36, 0.68, 0.016), (0.64, 0.68, 0.016), (0.43, 0.80, 0.014), (0.57, 0.80, 0.014), (0.50, 0.86, 0.013)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.16), "#FFE066")
    head_tex = save_canvas_png(hc, "jelly_head")

    # Body texture: sky-cyan with glowing luminous pearl-cyan core belly + periwinkle tentacle feet!
    bc = make_canvas(512, "#6CC8F5")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.23, 0.35, feather=0.20)
    paint_mask(bc, belly, "#E4FAFF")
    # Golden spark dot right in belly center
    paint_mask(bc, ellipse_mask(u, v, 0.50, 0.48, 0.016, 0.022, feather=0.18), "#FFE066")
    paint_mask(bc, 1.0 - smoothstep(0.14, 0.20, v), "#7D8DF2")
    body_tex = save_canvas_png(bc, "jelly_body")

    # Scalloped mantle side-frill ear texture: periwinkle with pale aqua rim + golden tip sparkle!
    _, ve = make_uv_grid(256)
    ec = make_canvas(256, "#7D8DF2")
    paint_mask(ec, smoothstep(0.74, 0.88, ve), "#A8B8FF")
    paint_mask(ec, smoothstep(0.88, 0.96, ve), "#FFE066")
    ear_tex = save_canvas_png(ec, "jelly_ribbon")

    mat_head = make_toon_material("Mat_Head", "#6CC8F5", head_tex)
    mat_body = make_toon_material("Mat_Body", "#6CC8F5", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#6CC8F5")
    mat_skirt = make_toon_material("Mat_BellSkirt", "#7D8DF2")
    mat_ribbon = make_toon_material("Mat_Ribbon", "#7D8DF2", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#7D8DF2")
    mat_spark = make_toon_material("Mat_Spark", "#FFE066")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    # Iconic wide flattened fluted mushroom-dome jellyfish bell head!
    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 1.15, "height_scale": 0.85, "crown_dome": 0.085, "jelly_bell": 1.0}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.09, "arm_style": "paw", "foot_style": "jelly_tentacles"}
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="jelly_ribbon", mat_tip=mat_spark)

    # 3D Sculpted Multi-Wave Scalloped Periwinkle Bell-Skirt Collar (`Char_Extra`, bound to Head!)
    bm_sk = bmesh.new()
    n_seg, n_tube = 56, 10
    rings = []
    for i in range(n_seg):
        ang = (i / n_seg) * 2.0 * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        scallop = 0.056 * math.sin(ang * 12.0)
        rx = 0.595 + scallop
        ry = 0.455 + scallop * 0.82
        cz = 0.818 - 0.038 * math.cos(ang * 12.0)
        c = Vector((rx * ca, -0.02 + ry * sa, cz))
        rad_dir = Vector((ca, sa, -0.28)).normalized()
        up_dir = Vector((0.0, 0.0, 1.0))
        ring = []
        for j in range(n_tube):
            ta = (j / n_tube) * 2.0 * math.pi
            p = c + rad_dir * (0.072 * math.cos(ta)) + up_dir * (0.058 * math.sin(ta))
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

    # Twin Plump Scalloped Wavy Side-Mantle Ear-Frills (`Char_Ear_L` / `Char_Ear_R` — matches storm_jellyfish.png!)
    ear_objs = []
    ear_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm_r = bmesh.new()
        uv_r = bm_r.loops.layers.uv.new("UVMap")
        nu, nr = 22, 12
        root = Vector((side * 0.54, 0.00, 0.86))
        r_rings = []
        vmap = {}
        uvs = {}
        for i in range(nu + 1):
            t = i / nu
            cx = root.x + side * (0.20 * t + 0.055 * math.sin(t * 2.2 * math.pi))
            cy = root.y + 0.04 * t
            cz = root.z - 0.28 * t + 0.045 * math.sin(t * 3.0 * math.pi)
            c = Vector((cx, cy, cz))
            frill_lobe = 1.0 + 0.34 * abs(math.sin(t * 2.5 * math.pi))
            rad = 0.068 * (1.0 - 0.45 * t) * frill_lobe
            if i == nu:
                vert = bm_r.verts.new(c)
                r_rings.append([vert])
                vmap[vert] = t
                uvs[vert] = (0.5, t)
            else:
                ring = []
                for j in range(nr):
                    ang = (j / nr) * 2.0 * math.pi
                    p = c + Vector((rad * 1.25 * math.cos(ang), rad * 0.68 * math.sin(ang), 0.0))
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
        tip = Vector((root.x + side * 0.20, root.y + 0.04, root.z - 0.28))
        ear_objs.append((robj, tag, wmap))
        ear_bones.append({"tag": tag, "side": side, "root": root, "mid": root.lerp(tip, 0.5), "tip": tip})

    # 3D Sculpted Golden 4-Point Sparkle Stars on outer cheeks!
    spark_pts = []
    for side in (+1.0, -1.0):
        hit, loc, norm, _ = head_obj.closest_point_on_mesh(Vector((side * 0.45, -0.35, 0.99)))
        if hit and norm.length > 1e-5:
            spark_pts.append((loc + norm.normalized() * 0.012, norm))
    spark_obj = build_sculpted_spark_stars(mat_spark, spark_pts, size=0.044, name="Char_HeadDetail_Sparks")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[skirt_obj, spark_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -54.0, "ear_bounce": 1.35})
    if out_path:
        export_character_glb(out_path)


def build_bandit_raccoon(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: silver-gray + iconic warm charcoal bandit mask + cream tufted lower cheeks & brow accents!
    hc = make_canvas(512, "#9AA1AA")
    muzzle = ellipse_mask(u, v, 0.50, 0.30, 0.26, 0.21, feather=0.06)
    paint_mask(hc, muzzle, "#F5EFE6")
    mask_l = ellipse_mask(u, v, 0.405, 0.542, 0.092, 0.118, rot_deg=+10.0, feather=0.05)
    mask_r = ellipse_mask(u, v, 0.595, 0.542, 0.092, 0.118, rot_deg=-10.0, feather=0.05)
    bridge = ellipse_mask(u, v, 0.500, 0.525, 0.062, 0.050, feather=0.09)
    paint_mask(hc, np.maximum(np.maximum(mask_l, mask_r), bridge), "#3A3539")
    paint_mask(hc, ellipse_mask(u, v, 0.43, 0.678, 0.038, 0.024, feather=0.12), "#F5EFE6")
    paint_mask(hc, ellipse_mask(u, v, 0.57, 0.678, 0.038, 0.024, feather=0.12), "#F5EFE6")
    head_tex = save_canvas_png(hc, "raccoon_head")

    # Body texture: silver-gray + fluffy cream belly + dark charcoal sneaky lower hind-feet!
    bc = make_canvas(512, "#9AA1AA")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.22, 0.36, feather=0.05)
    paint_mask(bc, belly, "#F5EFE6")
    paint_mask(bc, 1.0 - smoothstep(0.18, 0.25, v), "#3A3539")
    body_tex = save_canvas_png(bc, "raccoon_body")

    # Arm texture: silver-gray dipping into dark charcoal sneaky bandit paws!
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#9AA1AA")
    paint_mask(ac, smoothstep(0.54, 0.66, va), "#3A3539")
    arm_tex = save_canvas_png(ac, "raccoon_arm")

    # Ear texture: charcoal inner-ear pocket + bold crisp cream outer ear trim!
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#9AA1AA")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.42, 0.145, 0.35, feather=0.09), "#3A3539")
    paint_mask(ec, smoothstep(0.74, 0.86, ve), "#F5EFE6")
    ear_tex = save_canvas_png(ec, "raccoon_ear")

    # Ringed raccoon tail: silver-gray with 4 bold dark charcoal rings + charcoal tip!
    ut, _ = make_uv_grid(256)
    tc = make_canvas(256, "#9AA1AA")
    for cu in (0.24, 0.46, 0.68):
        paint_mask(tc, 1.0 - smoothstep(0.058, 0.078, np.abs(ut - cu)), "#3A3539")
    paint_mask(tc, smoothstep(0.84, 0.90, ut), "#3A3539")
    tail_tex = save_canvas_png(tc, "raccoon_tail")

    mat_head = make_toon_material("Mat_Head", "#9AA1AA", head_tex)
    mat_body = make_toon_material("Mat_Body", "#9AA1AA", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#9AA1AA", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#9AA1AA", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#9AA1AA", tail_tex)
    mat_ruff = make_toon_material("Mat_ChestRuff", "#F5EFE6")
    mat_pad = make_toon_material("Mat_PawPad", "#E8978F")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.05, "cheek_tuft": 0.075})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.10, "arm_style": "paw", "foot_style": "wide_paw"}
    )
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.30, root_z=1.29, length=0.36, width=0.175, thick=0.068, tilt_out_deg=20.0
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="raccoon_ringed")
    # HERO 3D Sculpted Jagged 3-Tuft Cream Chest Ruff tucked seamlessly right behind chin!
    ruff_obj = build_sculpted_chest_ruff(mat_ruff, body_obj, z_top=0.792, width=0.37, drop=0.22, tufts=3)
    pad_obj = build_sculpted_paw_pads(mat_pad, body_obj)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        body_details=[ruff_obj, pad_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -56.0, "ear_bounce": 0.75})
    if out_path:
        export_character_glb(out_path)


BUILDERS = {
    "cairn_turtle": build_cairn_turtle,
    "cinder_drake": build_cinder_drake,
    "storm_jellyfish": build_storm_jellyfish,
    "bandit_raccoon": build_bandit_raccoon,
}
