#!/usr/bin/env python3
"""
Batch 2 — Adventure Quartet A Playable Fighters in 3D (Track A · Blender 5.3 Studio Sculpt Pass):
  6. cairn_turtle     (Cairn Turtle — wide wrap-around 3D faceted granite carapace, 10 perimeter stone blocks & moss tufts)
  7. ember_tiger      (Ember Tiger — sculpted cheek tufts, forehead 王 chevron & cheek stripes, teddy ears, striped curved tail)
  8. chill_capybara   (Chill Capybara — boxy caramel pear-loaf silhouette, creamy-tan oval snout & belly, tiny corner ears)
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
    build_mochi_body_and_arms,
    build_mochi_head,
    build_pointed_ears,
    build_round_ears,
    build_sculpted_chest_ruff,
    build_sculpted_paw_pads,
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


def build_ember_tiger(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm golden-amber tiger coat + creamy white eye patches & lower cheeks + bold espresso stripes!
    hc = make_canvas(512, "#E49A52")
    # Creamy white lower cheeks & muzzle apron (matching doc tiger!)
    muzzle = ellipse_mask(u, v, 0.50, 0.27, 0.27, 0.21, feather=0.06)
    paint_mask(hc, muzzle, "#FBF2DF")
    # Twin creamy vertical oval eye patches framing both eyes cleanly
    eye_l = ellipse_mask(u, v, 0.405, 0.565, 0.072, 0.135, rot_deg=+8.0, feather=0.05)
    eye_r = ellipse_mask(u, v, 0.595, 0.565, 0.072, 0.135, rot_deg=-8.0, feather=0.05)
    paint_mask(hc, np.maximum(eye_l, eye_r), "#FBF2DF")
    # Soft warm toasted nose bridge pad right above pink nose
    paint_mask(hc, ellipse_mask(u, v, 0.50, 0.455, 0.044, 0.040, feather=0.14), "#D58E50")

    # Signature espresso-brown forehead 王 chevron stripes + brow pips!
    du = np.abs(u - 0.50)
    bar_top = (du < 0.095) * (1.0 - smoothstep(0.014, 0.024, np.abs(v - (0.855 - 0.48 * du))))
    bar_mid = (du < 0.082) * (1.0 - smoothstep(0.014, 0.024, np.abs(v - (0.785 - 0.56 * du))))
    bar_ctr = (du < 0.014) * smoothstep(0.74, 0.77, v) * (1.0 - smoothstep(0.84, 0.87, v))
    paint_mask(hc, np.maximum(np.maximum(bar_top, bar_mid), bar_ctr), "#3D271C")
    # Twin diagonal brow slashes + round dot spots
    for sgn in (-1.0, 1.0):
        paint_mask(hc, ellipse_mask(u, v, 0.50 + sgn * 0.036, 0.695, 0.022, 0.011, rot_deg=sgn * -34.0, feather=0.08), "#3D271C")
        paint_mask(hc, ellipse_mask(u, v, 0.50 + sgn * 0.072, 0.648, 0.012, 0.022, feather=0.08), "#3D271C")
        # Bold curved espresso tiger cheek stripes wrapping outward across tufted cheeks!
        for cv_c, cu_c, w_c in [(0.52, 0.295, 0.075), (0.42, 0.312, 0.068), (0.33, 0.345, 0.052)]:
            cu_p = 0.50 + sgn * (0.50 - cu_c)
            stripe = ellipse_mask(u, v, cu_p, cv_c, w_c, 0.018, rot_deg=sgn * 18.0, feather=0.06)
            paint_mask(hc, stripe, "#3D271C")
    # Rear crown stripes for crisp 360° back view!
    du_back = np.minimum(u, 1.0 - u)
    for cv_b in (0.76, 0.64, 0.52):
        paint_mask(hc, (du_back < 0.14) * (1.0 - smoothstep(0.015, 0.026, np.abs(v - cv_b))), "#3D271C")
    head_tex = save_canvas_png(hc, "tiger_head")

    # Body texture: warm golden-amber + creamy vanilla belly oval + bold espresso flank stripes + cream foot tips!
    bc = make_canvas(512, "#E49A52")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.21, 0.36, feather=0.05)
    paint_mask(bc, belly, "#FBF2DF")
    # Bold horizontal espresso tiger stripes wrapping around both flanks & back
    for cv_s in (0.28, 0.44, 0.60, 0.74):
        flank_mask = (1.0 - belly) * smoothstep(0.16, 0.24, np.abs(u - 0.50))
        stripe = flank_mask * (1.0 - smoothstep(0.022, 0.036, np.abs(v - cv_s)))
        paint_mask(bc, stripe, "#3D271C")
    # Creamy white sitting tiger paws
    paws = (1.0 - smoothstep(0.11, 0.16, v)) * (1.0 - smoothstep(0.24, 0.32, np.abs(u - 0.50)))
    paint_mask(bc, paws, "#FBF2DF")
    body_tex = save_canvas_png(bc, "tiger_body")

    # Arm texture: golden-amber with bold espresso wrist stripes dipping into creamy white tiger paws!
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#E49A52")
    paint_mask(ac, 1.0 - smoothstep(0.045, 0.075, np.abs(va - 0.32)), "#3D271C")
    paint_mask(ac, 1.0 - smoothstep(0.045, 0.075, np.abs(va - 0.54)), "#3D271C")
    paint_mask(ac, smoothstep(0.70, 0.80, va), "#FBF2DF")
    arm_tex = save_canvas_png(ac, "tiger_arm")

    # Rounded tiger ears: golden-amber outer + creamy vanilla inner oval!
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#E49A52")
    paint_mask(ec, ellipse_mask(ue, ve, 0.50, 0.48, 0.22, 0.26, feather=0.08), "#FBF2DF")
    ear_tex = save_canvas_png(ec, "tiger_ear")

    # Striped tiger tail: golden-amber with crisp dark-espresso rings & dark rounded tip!
    ut, _ = make_uv_grid(256)
    tc = make_canvas(256, "#E49A52")
    for cu_t in (0.20, 0.38, 0.56, 0.74):
        paint_mask(tc, 1.0 - smoothstep(0.044, 0.062, np.abs(ut - cu_t)), "#3D271C")
    paint_mask(tc, smoothstep(0.86, 0.92, ut), "#3D271C")
    tail_tex = save_canvas_png(tc, "tiger_tail")

    mat_head = make_toon_material("Mat_Head", "#E49A52", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E49A52", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E49A52", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#E49A52", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#E49A52", tail_tex)
    mat_pad = make_toon_material("Mat_PawPad", "#E39790")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 1.03, "height_scale": 1.03, "cheek_tuft": 0.036, "cheek_bulge": 0.095}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.11, "arm_style": "paw", "foot_style": "wide_paw"}
    )
    # Cute rounded teddy-tiger ears perched cleanly at crown corners
    ear_objs, ear_bones = build_round_ears(
        mat_ear, root_x=0.33, root_y=0.02, root_z=1.34, rad_x=0.132, rad_y=0.085, rad_z=0.132
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="cat_curved")
    pad_obj = build_sculpted_paw_pads(mat_pad, body_obj)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        body_details=[pad_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -58.0, "ear_bounce": 0.55})
    if out_path:
        export_character_glb(out_path)


def build_chill_capybara(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm caramel-cinnamon capybara coat + iconic tall centered creamy-tan boxy muzzle patch!
    hc = make_canvas(512, "#A97449")
    snout_patch = ellipse_mask(u, v, 0.50, 0.415, 0.098, 0.225, feather=0.035)
    paint_mask(hc, snout_patch, "#DEC094")
    # Cozy warm roasted-chestnut chin crease along lower throat
    paint_mask(hc, (1.0 - smoothstep(0.08, 0.16, v)) * 0.45, "#7B4D28")
    head_tex = save_canvas_png(hc, "capybara_head")

    # Body texture: warm caramel-brown loaf + centered creamy-tan lower belly arch + subtle under-chin shadow!
    bc = make_canvas(512, "#A97449")
    belly = ellipse_mask(u, v, 0.50, 0.34, 0.132, 0.255, feather=0.04)
    paint_mask(bc, belly, "#DEC094")
    neck_shade = ellipse_mask(u, v, 0.50, 0.88, 0.22, 0.08, feather=0.16)
    paint_mask(bc, neck_shade * 0.42, "#7C4E29")
    body_tex = save_canvas_png(bc, "capybara_body")

    # Tiny rounded capybara ear texture: warm caramel outer + deep roasted-chestnut inner ear hollow!
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#A97449")
    paint_mask(ec, ellipse_mask(ue, ve, 0.50, 0.48, 0.22, 0.24, feather=0.10), "#6B4121")
    ear_tex = save_canvas_png(ec, "capybara_ear")

    mat_head = make_toon_material("Mat_Head", "#A97449", head_tex)
    mat_body = make_toon_material("Mat_Body", "#A97449", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#A97449")
    mat_ear = make_toon_material("Mat_Ear", "#A97449", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#A97449")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    # Iconic plump boxy-snouted calm pear-loaf capybara head!
    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 0.96, "height_scale": 1.07, "cheek_bulge": 0.058, "muzzle": 0.150}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.14, "arm_style": "mitten", "foot_style": "stubby"}
    )
    # Adorable tiny high-set rounded capybara ears!
    ear_objs, ear_bones = build_round_ears(
        mat_ear, root_x=0.285, root_y=0.04, root_z=1.375, rad_x=0.088, rad_y=0.068, rad_z=0.105
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="turtle_stub")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -20.0, "ear_bounce": 0.35})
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
    "ember_tiger": build_ember_tiger,
    "chill_capybara": build_chill_capybara,
    "bandit_raccoon": build_bandit_raccoon,
}
