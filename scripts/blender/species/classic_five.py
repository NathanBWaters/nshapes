#!/usr/bin/env python3
"""
Batch 1 — Classic Baseline 5 Playable Fighters in 3D (Track A · Blender 5.3 Studio Sculpt Pass):
  1. orange_tabby     (Orange Tabby — 3D whiskers, chunky cat ears, M-stripes, toe-bean pads)
  2. sly_fox          (Sly Fox — sculpted cheek tufts, 3D cream chest ruff, sweeping fox brush tail)
  3. panda            (Panda — plump bear head, big round ears, 3D seated toe-bean pads, multi-lobe pom-pom)
  4. emperor_penguin  (Emperor Penguin — seamless egg silhouette, 2-part curved 3D beak, 3-toed webbed feet)
  5. corgi            (Corgi — sculpted cheek tufts, giant corgi ears, 3D cream chest floof, paw pads)
"""

import math
import numpy as np

from mochi_3d_core import (
    build_mochi_body_and_arms,
    build_mochi_head,
    build_pointed_ears,
    build_round_ears,
    build_sculpted_chest_ruff,
    build_sculpted_paw_pads,
    build_sculpted_penguin_beak,
    build_sculpted_tail,
    build_sculpted_whiskers,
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
    inner = ellipse_mask(u, v, 0.25, 0.42, 0.145, 0.35, feather=0.09)
    paint_mask(c, inner, inner_hex)
    if tip_hex:
        tip = smoothstep(tip_start - 0.06, tip_start + 0.06, v)
        paint_mask(c, tip, tip_hex)
    return save_canvas_png(c, name)


def build_orange_tabby(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm biscuit ginger + plush cream muzzle/cheeks + crisp bold forehead M-stripes + cheek/back stripes
    hc = make_canvas(512, "#DFA96E")
    muzzle = ellipse_mask(u, v, 0.50, 0.30, 0.24, 0.21, feather=0.07)
    paint_mask(hc, muzzle, "#FAF2E4")
    # 3 bold forehead tabby M-stripes matching bare-roster-reference.png!
    for cu, ru, rv, rot in [
        (0.500, 0.020, 0.16, 0.0),
        (0.450, 0.017, 0.15, -14.0),
        (0.550, 0.017, 0.15, +14.0),
    ]:
        st = ellipse_mask(u, v, cu, 0.80, ru, rv, rot_deg=rot, feather=0.10)
        paint_mask(hc, st, "#8F5A34")
    # Twin bold side-cheek tabby bars
    for side in (-1.0, 1.0):
        for cv in (0.46, 0.55):
            bar = ellipse_mask(u, v, 0.50 + side * 0.24, cv, 0.075, 0.024, rot_deg=side * -8.0, feather=0.12)
            paint_mask(hc, bar, "#8F5A34")
    # Back-of-head crown stripes
    for cv in (0.64, 0.78):
        back_band = (1.0 - smoothstep(0.15, 0.23, np.minimum(u, 1.0 - u))) * (
            1.0 - smoothstep(0.034, 0.052, np.abs(v - cv))
        )
        paint_mask(hc, back_band, "#8F5A34")
    head_tex = save_canvas_png(hc, "tabby_head")

    # Body texture: ginger + big plush cream belly cloud + bold back stripes + cream paw toes
    bc = make_canvas(512, "#DFA96E")
    belly = ellipse_mask(u, v, 0.50, 0.45, 0.22, 0.35, feather=0.05)
    paint_mask(bc, belly, "#FAF2E4")
    for cv in (0.36, 0.54, 0.72):
        du_back = np.minimum(u, 1.0 - u)
        stripe = (1.0 - smoothstep(0.17, 0.23, du_back)) * (1.0 - smoothstep(0.036, 0.054, np.abs(v - cv)))
        paint_mask(bc, stripe, "#8F5A34")
    paws = (1.0 - smoothstep(0.12, 0.17, v)) * (1.0 - smoothstep(0.25, 0.33, np.abs(u - 0.50)))
    paint_mask(bc, paws, "#FAF2E4")
    body_tex = save_canvas_png(bc, "tabby_body")

    # Arm texture: ginger + 2 crisp tabby wrist bars + cream paw tips
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#DFA96E")
    for cv in (0.38, 0.56):
        paint_mask(ac, 1.0 - smoothstep(0.052, 0.078, np.abs(va - cv)), "#8F5A34")
    paint_mask(ac, smoothstep(0.74, 0.82, va), "#FAF2E4")
    arm_tex = save_canvas_png(ac, "tabby_arm")

    # Tail texture: ginger with bold dark chestnut tabby rings & dark tip
    ut, _ = make_uv_grid(256)
    tc = make_canvas(256, "#DFA96E")
    for cu in (0.26, 0.48, 0.70):
        paint_mask(tc, 1.0 - smoothstep(0.056, 0.080, np.abs(ut - cu)), "#8F5A34")
    paint_mask(tc, smoothstep(0.84, 0.90, ut), "#8F5A34")
    tail_tex = save_canvas_png(tc, "tabby_tail")

    ear_tex = _paint_ear_tex("tabby_ear", "#DFA96E", "#E8978F")

    mat_head = make_toon_material("Mat_Head", "#DFA96E", head_tex)
    mat_body = make_toon_material("Mat_Body", "#DFA96E", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#DFA96E", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#DFA96E", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#DFA96E", tail_tex)
    mat_whisker = make_toon_material("Mat_Whisker", "#2B1B18")
    mat_pad = make_toon_material("Mat_PawPad", "#E8978F")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.05, "cheek_bulge": 0.125})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.09, "arm_style": "paw", "foot_style": "wide_paw"}
    )
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.285, root_z=1.29, length=0.33, width=0.178, thick=0.072, tilt_out_deg=15.0, tip_round=0.60
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="cat_curved")
    whisker_obj = build_sculpted_whiskers(mat_whisker)
    pad_obj = build_sculpted_paw_pads(mat_pad, body_obj)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[whisker_obj],
        body_details=[pad_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -44.0, "ear_bounce": 0.65})
    if out_path:
        export_character_glb(out_path)


def build_sly_fox(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm russet-orange + classic fox scalloped cream lower cheeks + twin cute cream brow pips!
    hc = make_canvas(512, "#E49352")
    du = np.abs(u - 0.50)
    cheek_cut = 0.43 + 0.065 * np.cos((du / 0.25) * math.pi)
    cream_cheeks = (1.0 - smoothstep(cheek_cut - 0.03, cheek_cut + 0.03, v)) * (1.0 - smoothstep(0.26, 0.34, du))
    paint_mask(hc, cream_cheeks, "#FAF1E2")
    # Cute fox cream brow dots matching Ref #01!
    for side in (-1.0, 1.0):
        paint_mask(hc, ellipse_mask(u, v, 0.50 + side * 0.055, 0.665, 0.022, 0.015, rot_deg=side * -14.0, feather=0.14), "#FAF1E2")
    head_tex = save_canvas_png(hc, "fox_head")

    # Body texture: russet + lush cream V-chest & belly + espresso-cocoa lower foot socks!
    bc = make_canvas(512, "#E49352")
    belly = ellipse_mask(u, v, 0.50, 0.50, 0.21, 0.37, feather=0.05)
    paint_mask(bc, belly, "#FAF1E2")
    socks = 1.0 - smoothstep(0.18, 0.25, v)
    paint_mask(bc, socks, "#493226")
    body_tex = save_canvas_png(bc, "fox_body")

    # Arm texture: russet dipping cleanly into dark espresso-cocoa paws
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#E49352")
    paint_mask(ac, smoothstep(0.56, 0.70, va), "#493226")
    arm_tex = save_canvas_png(ac, "fox_arm")

    # Giant plush fox brush tail: russet dipping into crisp scalloped warm-cream tip!
    ut, vt = make_uv_grid(256)
    tc = make_canvas(256, "#E49352")
    zig = 0.62 + 0.055 * np.sin(vt * 6.0 * math.pi)
    paint_mask(tc, smoothstep(zig - 0.03, zig + 0.03, ut), "#FAF1E2")
    tail_tex = save_canvas_png(tc, "fox_tail")

    ear_tex = _paint_ear_tex("fox_ear", "#E49352", "#FAF1E2", tip_hex="#493226", tip_start=0.66)

    mat_head = make_toon_material("Mat_Head", "#E49352", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E49352", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E49352", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#E49352", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#E49352", tail_tex)
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.04, "cheek_tuft": 0.068, "muzzle": 0.142})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.08, "arm_style": "paw", "foot_style": "wide_paw"}
    )
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.285, root_z=1.29, length=0.43, width=0.172, thick=0.068, tilt_out_deg=20.0, tip_round=0.40
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="fox_brush")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    # Generous -56° tail sweep so the plush cream-tipped brush tail shows unmistakably in Front 0° view!
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -56.0, "ear_bounce": 0.90})
    if out_path:
        export_character_glb(out_path)


def build_panda(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: luminous ivory-white + Panda's iconic tilted charcoal pear-oval eye patches!
    hc = make_canvas(512, "#FCFBF7")
    patch_l = ellipse_mask(u, v, 0.408, 0.562, 0.076, 0.148, rot_deg=+16.0, feather=0.05)
    patch_r = ellipse_mask(u, v, 0.592, 0.562, 0.076, 0.148, rot_deg=-16.0, feather=0.05)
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
    mat_pad = make_toon_material("Mat_PawPad", "#EDE6DA")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.07, "cheek_bulge": 0.130})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.12, "hip_fullness": 1.08, "arm_style": "paw", "foot_style": "wide_paw"}
    )
    ear_objs, ear_bones = build_round_ears(
        mat_ear, root_x=0.365, root_y=0.02, root_z=1.35, rad_x=0.168, rad_y=0.116, rad_z=0.164
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="pom_pom")
    # Signature Panda light-cream toe-bean paw pads on seated dark feet (matches bare-roster-reference.png!)
    pad_obj = build_sculpted_paw_pads(mat_pad, body_obj, side_x=0.252, front_y=-0.232, pad_z=0.056)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        body_details=[pad_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -16.0, "ear_bounce": 0.45})
    if out_path:
        export_character_glb(out_path)


def build_emperor_penguin(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: soft blue-slate plumage + iconic continuous vanilla-cream heart-shaped face!
    hc = make_canvas(512, "#6B7385")
    arch_l = ellipse_mask(u, v, 0.422, 0.515, 0.110, 0.245, feather=0.045)
    arch_r = ellipse_mask(u, v, 0.578, 0.515, 0.110, 0.245, feather=0.045)
    chin_fill = ellipse_mask(u, v, 0.500, 0.295, 0.195, 0.260, feather=0.045)
    heart_face = np.maximum(np.maximum(arch_l, arch_r), chin_fill)
    paint_mask(hc, heart_face, "#FCF6EA")
    head_tex = save_canvas_png(hc, "penguin_head")

    # Body texture: blue-slate + continuous vanilla-cream pear belly + warm apricot webbed feet!
    bc = make_canvas(512, "#6B7385")
    belly = ellipse_mask(u, v, 0.50, 0.50, 0.22, 0.43, feather=0.045)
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

    # Seamless oval-egg plush penguin head flowing warmly into chubby pear penguin body!
    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 0.99, "height_scale": 1.03, "cheek_bulge": 0.055, "crown_dome": 0.075, "penguin_egg": 1.0}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.12, "neck_fullness": 1.14, "arm_style": "flipper", "foot_style": "webbed"}
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="penguin_stub")
    beak_obj = build_sculpted_penguin_beak(mat_beak)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[beak_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -8.0, "ear_bounce": 0.0, "is_flipper": True})
    if out_path:
        export_character_glb(out_path)


def build_corgi(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: butterscotch golden-fawn + crisp white vertical blaze + fluffy cream cheeks!
    hc = make_canvas(512, "#E8A85B")
    blaze = ellipse_mask(u, v, 0.50, 0.68, 0.048, 0.29, feather=0.06)
    muzzle = ellipse_mask(u, v, 0.50, 0.30, 0.25, 0.22, feather=0.06)
    paint_mask(hc, np.maximum(blaze, muzzle), "#FAF3E6")
    head_tex = save_canvas_png(hc, "corgi_head")

    # Body texture: golden-fawn + lush plush cream chest floof & belly + white paw socks!
    bc = make_canvas(512, "#E8A85B")
    belly = ellipse_mask(u, v, 0.50, 0.50, 0.22, 0.39, feather=0.05)
    paint_mask(bc, belly, "#FAF3E6")
    socks = 1.0 - smoothstep(0.14, 0.19, v)
    paint_mask(bc, socks, "#FAF3E6")
    body_tex = save_canvas_png(bc, "corgi_body")

    # Arm texture: golden-fawn dipping cleanly into crisp white paw socks
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#E8A85B")
    paint_mask(ac, smoothstep(0.62, 0.72, va), "#FAF3E6")
    arm_tex = save_canvas_png(ac, "corgi_arm")

    ear_tex = _paint_ear_tex("corgi_ear", "#E8A85B", "#E9B5A8")

    mat_head = make_toon_material("Mat_Head", "#E8A85B", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E8A85B", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E8A85B", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#E8A85B", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#FAF3E6")
    mat_pad = make_toon_material("Mat_PawPad", "#E9B5A8")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.04, "cheek_tuft": 0.064, "muzzle": 0.138})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.09, "arm_style": "paw", "foot_style": "wide_paw"}
    )
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.295, root_z=1.29, length=0.47, width=0.190, thick=0.072, tilt_out_deg=20.0, tip_round=0.38
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="corgi_nub")
    pad_obj = build_sculpted_paw_pads(mat_pad, body_obj)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        body_details=[pad_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -14.0, "ear_bounce": 1.15})
    if out_path:
        export_character_glb(out_path)


BUILDERS = {
    "orange_tabby": build_orange_tabby,
    "sly_fox": build_sly_fox,
    "panda": build_panda,
    "emperor_penguin": build_emperor_penguin,
    "corgi": build_corgi,
}
