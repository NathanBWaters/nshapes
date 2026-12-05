#!/usr/bin/env python3
"""
Batch 1 — Classic Baseline 5 Playable Fighters in 3D (Track A · Blender 5.3):
  1. orange_tabby     (Orange Tabby)
  2. sly_fox          (Sly Fox)
  3. panda            (Panda)
  4. emperor_penguin  (Emperor Penguin)
  5. corgi            (Corgi)
"""

import math
import bmesh
import bpy
import numpy as np
from mathutils import Vector

from mochi_3d_core import (
    bake_smooth_normals_to_vcol,
    build_mochi_body_and_arms,
    build_mochi_head,
    build_pointed_ears,
    build_round_ears,
    build_sculpted_tail,
    build_universal_14_animations,
    build_universal_armature,
    clear_scene,
    ellipse_mask,
    export_character_glb,
    make_canvas,
    make_toon_material,
    make_uv_grid,
    paint_mask,
    save_canvas_png,
    smoothstep,
)


def _paint_ear_tex(name, outer_hex, inner_hex, tip_hex=None, tip_start=0.72, size=256):
    u, v = make_uv_grid(size)
    c = make_canvas(size, outer_hex)
    # Front inner-ear pocket sits cleanly on front face (u in [0.08, 0.42], v in [0.10, 0.78])
    inner = ellipse_mask(u, v, 0.25, 0.42, 0.14, 0.34, feather=0.10)
    paint_mask(c, inner, inner_hex)
    if tip_hex:
        tip = smoothstep(tip_start - 0.06, tip_start + 0.06, v)
        paint_mask(c, tip, tip_hex)
    return save_canvas_png(c, name)


def build_orange_tabby(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm biscuit ginger + cream muzzle/cheeks + classic forehead M stripes + cheek/back stripes
    hc = make_canvas(512, "#DFA96E")
    # Fluffy cream lower face/muzzle
    muzzle = ellipse_mask(u, v, 0.50, 0.30, 0.22, 0.20, feather=0.08)
    paint_mask(hc, muzzle, "#FAF2E4")
    # 3 crisp forehead tabby stripes (`v in [0.68, 0.96]` near front center u=0.50)
    for cu, ru, rot in [(0.50, 0.016, 0.0), (0.455, 0.014, -12.0), (0.545, 0.014, +12.0)]:
        st = ellipse_mask(u, v, cu, 0.80, ru, 0.14, rot_deg=rot, feather=0.12)
        paint_mask(hc, st, "#966540")
    # Twin side-cheek tabby bars
    for side in (-1.0, 1.0):
        for cv in (0.46, 0.54):
            bar = ellipse_mask(u, v, 0.50 + side * 0.24, cv, 0.065, 0.020, rot_deg=side * -8.0, feather=0.14)
            paint_mask(hc, bar, "#966540")
    # Back-of-head crown stripes
    for cv in (0.64, 0.78):
        back_band = (1.0 - smoothstep(0.14, 0.22, np.minimum(u, 1.0 - u))) * (
            1.0 - smoothstep(0.030, 0.048, np.abs(v - cv))
        )
        paint_mask(hc, back_band, "#966540")
    head_tex = save_canvas_png(hc, "tabby_head")

    # Body texture: ginger + huge plush cream belly cloud + tabby back stripes + cream paw pads
    bc = make_canvas(512, "#DFA96E")
    belly = ellipse_mask(u, v, 0.50, 0.44, 0.20, 0.34, feather=0.06)
    paint_mask(bc, belly, "#FAF2E4")
    for cv in (0.36, 0.54, 0.72):
        # Dorsal back stripes cleanly centered on back (u near 0 / 1)
        du_back = np.minimum(u, 1.0 - u)
        stripe = (1.0 - smoothstep(0.16, 0.22, du_back)) * (1.0 - smoothstep(0.032, 0.050, np.abs(v - cv)))
        paint_mask(bc, stripe, "#966540")
    # Cream hind paw tips
    paws = (1.0 - smoothstep(0.11, 0.16, v)) * (1.0 - smoothstep(0.24, 0.32, np.abs(u - 0.50)))
    paint_mask(bc, paws, "#FAF2E4")
    body_tex = save_canvas_png(bc, "tabby_body")

    # Arm texture: ginger + 2 cute tabby wrist bars + cream paw tip
    ua, va = make_uv_grid(256)
    ac = make_canvas(256, "#DFA96E")
    for cv in (0.38, 0.56):
        paint_mask(ac, 1.0 - smoothstep(0.045, 0.070, np.abs(va - cv)), "#966540")
    paint_mask(ac, smoothstep(0.74, 0.82, va), "#FAF2E4")
    arm_tex = save_canvas_png(ac, "tabby_arm")

    # Tail texture: ginger with dark tabby rings & dark chestnut tip
    ut, vt = make_uv_grid(256)
    tc = make_canvas(256, "#DFA96E")
    for cu in (0.28, 0.50, 0.70):
        paint_mask(tc, 1.0 - smoothstep(0.050, 0.075, np.abs(ut - cu)), "#966540")
    paint_mask(tc, smoothstep(0.84, 0.90, ut), "#966540")
    tail_tex = save_canvas_png(tc, "tabby_tail")

    ear_tex = _paint_ear_tex("tabby_ear", "#DFA96E", "#E8978F")

    mat_head = make_toon_material("Mat_Head", "#DFA96E", head_tex)
    mat_body = make_toon_material("Mat_Body", "#DFA96E", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#DFA96E", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#DFA96E", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#DFA96E", tail_tex)
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.02, "cheek_bulge": 0.095})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"arm_style": "paw", "foot_style": "wide_paw"})
    ear_objs, ear_bones = build_pointed_ears(mat_ear, root_x=0.30, root_z=1.31, length=0.31, width=0.168, thick=0.066, tilt_out_deg=18.0, tip_round=0.62)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="cat_curved")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -36.0, "ear_bounce": 0.65})
    export_character_glb(out_path)


def build_sly_fox(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm russet-orange + classic fox cream lower cheeks sweeping upward!
    hc = make_canvas(512, "#E49352")
    du = np.abs(u - 0.50)
    # Scalloped fox cheek curve: high at sides (u=0.24/0.76), dips softly under nose bridge
    cheek_cut = 0.42 + 0.06 * np.cos((du / 0.24) * math.pi)
    cream_cheeks = (1.0 - smoothstep(cheek_cut - 0.03, cheek_cut + 0.03, v)) * (1.0 - smoothstep(0.24, 0.32, du))
    paint_mask(hc, cream_cheeks, "#FAF1E2")
    head_tex = save_canvas_png(hc, "fox_head")

    # Body texture: russet + lush cream V-chest ruff & belly + espresso-cocoa lower foot socks!
    bc = make_canvas(512, "#E49352")
    belly = ellipse_mask(u, v, 0.50, 0.52, 0.19, 0.36, feather=0.06)
    paint_mask(bc, belly, "#FAF1E2")
    # Dark espresso-cocoa lower socks on hind feet
    socks = 1.0 - smoothstep(0.18, 0.25, v)
    paint_mask(bc, socks, "#493226")
    body_tex = save_canvas_png(bc, "fox_body")

    # Arm texture: russet dipping into dark espresso-cocoa paws
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#E49352")
    paint_mask(ac, smoothstep(0.58, 0.72, va), "#493226")
    arm_tex = save_canvas_png(ac, "fox_arm")

    # Giant plush fox brush tail: russet dipping into crisp scalloped warm-cream tip!
    ut, vt = make_uv_grid(256)
    tc = make_canvas(256, "#E49352")
    zig = 0.64 + 0.05 * np.sin(vt * 6.0 * math.pi)
    paint_mask(tc, smoothstep(zig - 0.03, zig + 0.03, ut), "#FAF1E2")
    tail_tex = save_canvas_png(tc, "fox_tail")

    ear_tex = _paint_ear_tex("fox_ear", "#E49352", "#FAF1E2", tip_hex="#493226", tip_start=0.68)

    mat_head = make_toon_material("Mat_Head", "#E49352", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E49352", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E49352", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#E49352", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#E49352", tail_tex)
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"cheek_tuft": 0.065, "muzzle": 0.135})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"arm_style": "paw", "foot_style": "wide_paw"})
    ear_objs, ear_bones = build_pointed_ears(mat_ear, root_x=0.29, root_z=1.31, length=0.40, width=0.155, thick=0.064, tilt_out_deg=22.0, tip_round=0.42)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="fox_brush")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -40.0, "ear_bounce": 0.90})
    export_character_glb(out_path)


def build_panda(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: luminous ivory-white + Panda's iconic tilted charcoal pear-oval eye patches!
    # Calibrated to exact FaceDecal eye centers (`u ≈ 0.415 & 0.585`, `v ≈ 0.54`)!
    hc = make_canvas(512, "#FCFBF7")
    patch_l = ellipse_mask(u, v, 0.408, 0.568, 0.072, 0.145, rot_deg=+16.0, feather=0.06)
    patch_r = ellipse_mask(u, v, 0.592, 0.568, 0.072, 0.145, rot_deg=-16.0, feather=0.06)
    paint_mask(hc, np.maximum(patch_l, patch_r), "#3B383B")
    head_tex = save_canvas_png(hc, "panda_head")

    # Body texture: ivory-white belly + charcoal upper-chest/shoulder saddle band + charcoal hind feet!
    bc = make_canvas(512, "#FCFBF7")
    saddle = smoothstep(0.54, 0.60, v)
    paint_mask(bc, saddle, "#3B383B")
    feet = 1.0 - smoothstep(0.20, 0.27, v)
    paint_mask(bc, feet, "#3B383B")
    body_tex = save_canvas_png(bc, "panda_body")

    mat_head = make_toon_material("Mat_Head", "#FCFBF7", head_tex)
    mat_body = make_toon_material("Mat_Body", "#FCFBF7", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#3B383B")
    mat_ear = make_toon_material("Mat_Ear", "#3B383B")
    mat_tail = make_toon_material("Mat_Tail", "#FCFBF7")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.04, "cheek_bulge": 0.105})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"belly_width": 1.04, "arm_style": "paw", "foot_style": "wide_paw"})
    ear_objs, ear_bones = build_round_ears(mat_ear, root_x=0.36, root_y=0.02, root_z=1.37, rad_x=0.145, rad_y=0.105, rad_z=0.145)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="pom_pom")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -8.0, "ear_bounce": 0.45})
    export_character_glb(out_path)


def build_emperor_penguin(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: soft blue-slate plumage + iconic continuous vanilla-cream heart-shaped face!
    hc = make_canvas(512, "#6B7385")
    # Twin arches over left & right eyes merging cleanly into lower face
    arch_l = ellipse_mask(u, v, 0.425, 0.51, 0.105, 0.24, feather=0.05)
    arch_r = ellipse_mask(u, v, 0.575, 0.51, 0.105, 0.24, feather=0.05)
    chin_fill = ellipse_mask(u, v, 0.500, 0.30, 0.185, 0.25, feather=0.05)
    heart_face = np.maximum(np.maximum(arch_l, arch_r), chin_fill)
    paint_mask(hc, heart_face, "#FCF6EA")
    head_tex = save_canvas_png(hc, "penguin_head")

    # Body texture: blue-slate + continuous vanilla-cream pear belly + warm apricot webbed feet!
    bc = make_canvas(512, "#6B7385")
    belly = ellipse_mask(u, v, 0.50, 0.50, 0.20, 0.42, feather=0.05)
    paint_mask(bc, belly, "#FCF6EA")
    webbed_feet = 1.0 - smoothstep(0.15, 0.20, v)
    paint_mask(bc, webbed_feet, "#F4A64E")
    body_tex = save_canvas_png(bc, "penguin_body")

    mat_head = make_toon_material("Mat_Head", "#6B7385", head_tex)
    mat_body = make_toon_material("Mat_Body", "#6B7385", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#6B7385")
    mat_beak = make_toon_material("Mat_Beak", "#F4A64E")
    mat_tail = make_toon_material("Mat_Tail", "#6B7385")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 0.98, "height_scale": 1.03, "crown_dome": 0.065})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"belly_width": 1.04, "arm_style": "flipper", "foot_style": "webbed"})
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="penguin_stub")

    # Sculpted 3D rounded warm-apricot penguin beak mounted cleanly on front face!
    bm_b = bmesh.new()
    bmesh.ops.create_cube(bm_b, size=2.0)
    bmesh.ops.subdivide_edges(bm_b, edges=bm_b.edges[:], cuts=6, use_grid_fill=True)
    beak_center = Vector((0.0, -0.445, 0.995))
    for vert in bm_b.verts:
        d = vert.co.normalized()
        # Slightly wider plump oval beak tapering softly forward
        taper = 1.0 - 0.22 * max(0.0, -d.y)
        vert.co = beak_center + Vector((d.x * 0.112 * taper, d.y * 0.095, d.z * 0.056 * taper))
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces[:])
    beak_mesh = bpy.data.meshes.new("Char_Beak_Mesh")
    bm_b.to_mesh(beak_mesh)
    bm_b.free()
    beak_obj = bpy.data.objects.new("Char_Beak", beak_mesh)
    bpy.context.scene.collection.objects.link(beak_obj)
    beak_obj.data.materials.append(mat_beak)
    bake_smooth_normals_to_vcol(beak_obj)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[beak_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -8.0, "ear_bounce": 0.0, "is_flipper": True})
    export_character_glb(out_path)


def build_corgi(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: butterscotch golden-fawn + iconic crisp white vertical blaze + fluffy cream cheeks!
    hc = make_canvas(512, "#E8A85B")
    blaze = ellipse_mask(u, v, 0.50, 0.68, 0.044, 0.28, feather=0.07)
    muzzle = ellipse_mask(u, v, 0.50, 0.30, 0.23, 0.21, feather=0.07)
    paint_mask(hc, np.maximum(blaze, muzzle), "#FAF3E6")
    head_tex = save_canvas_png(hc, "corgi_head")

    # Body texture: golden-fawn + lush plush cream chest floof & belly + white paw socks!
    bc = make_canvas(512, "#E8A85B")
    belly = ellipse_mask(u, v, 0.50, 0.50, 0.20, 0.38, feather=0.06)
    paint_mask(bc, belly, "#FAF3E6")
    socks = 1.0 - smoothstep(0.14, 0.19, v)
    paint_mask(bc, socks, "#FAF3E6")
    body_tex = save_canvas_png(bc, "corgi_body")

    # Arm texture: golden-fawn dipping cleanly into crisp white paw socks
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#E8A85B")
    paint_mask(ac, smoothstep(0.64, 0.74, va), "#FAF3E6")
    arm_tex = save_canvas_png(ac, "corgi_arm")

    ear_tex = _paint_ear_tex("corgi_ear", "#E8A85B", "#E9B5A8")

    mat_head = make_toon_material("Mat_Head", "#E8A85B", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E8A85B", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E8A85B", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#E8A85B", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#FAF3E6")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"cheek_tuft": 0.050, "muzzle": 0.130})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"belly_width": 1.03, "arm_style": "paw", "foot_style": "wide_paw"})
    ear_objs, ear_bones = build_pointed_ears(mat_ear, root_x=0.30, root_z=1.31, length=0.45, width=0.175, thick=0.068, tilt_out_deg=23.0, tip_round=0.34)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="corgi_nub")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -8.0, "ear_bounce": 1.15})
    export_character_glb(out_path)


BUILDERS = {
    "orange_tabby": build_orange_tabby,
    "sly_fox": build_sly_fox,
    "panda": build_panda,
    "emperor_penguin": build_emperor_penguin,
    "corgi": build_corgi,
}
