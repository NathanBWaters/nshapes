#!/usr/bin/env python3
"""
Batch 3 — Adventure Quartet B Playable Fighters in 3D (Track A · Blender 5.3):
  10. mimic_octopus  (Mimic Octopus)
  11. prism_frog     (Prism Frog)
  12. march_hare     (March Hare)
  13. snap_viper     (Snap Viper)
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


def build_mimic_octopus(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: berry-coral cephalopod mantle with dark-plum mimic spots!
    hc = make_canvas(512, "#E06C88")
    spots = [
        (0.50, 0.80, 0.026, 0.022),
        (0.41, 0.74, 0.022, 0.020),
        (0.59, 0.74, 0.022, 0.020),
        (0.32, 0.62, 0.020, 0.026),
        (0.68, 0.62, 0.020, 0.026),
        (0.14, 0.66, 0.026, 0.026),
        (0.86, 0.70, 0.024, 0.024),
        (0.08, 0.56, 0.022, 0.022),
        (0.92, 0.54, 0.020, 0.020),
    ]
    for cu, cv, ru, rv in spots:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, ru, rv, feather=0.14), "#6A3256")
    head_tex = save_canvas_png(hc, "octopus_head")

    # Body texture: berry-coral + warm cream under-belly + cute cream sucker dots on lower flanks!
    bc = make_canvas(512, "#E06C88")
    belly = ellipse_mask(u, v, 0.50, 0.46, 0.19, 0.34, feather=0.06)
    paint_mask(bc, belly, "#FCEAD9")
    # Organic asymmetric dark-plum mimic dorsal spots on back (avoiding seam merger!)
    for cu, cv, r in [(0.08, 0.64, 0.028), (0.91, 0.58, 0.024), (0.14, 0.46, 0.022), (0.87, 0.72, 0.020)]:
        paint_mask(bc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.14), "#6A3256")
    # Cute cream sucker dots along lower foot rim
    for cu in (0.34, 0.40, 0.60, 0.66):
        paint_mask(bc, ellipse_mask(u, v, cu, 0.12, 0.020, 0.032, feather=0.14), "#FCEAD9")
    body_tex = save_canvas_png(bc, "octopus_body")

    # Tentacle tail texture: berry-coral top + cream sucker spots along underside!
    ut, vt = make_uv_grid(256)
    tc = make_canvas(256, "#E06C88")
    paint_mask(tc, 1.0 - smoothstep(0.32, 0.44, vt), "#FCEAD9")
    for cu in (0.20, 0.36, 0.52, 0.68, 0.82):
        paint_mask(tc, ellipse_mask(ut, vt, cu, 0.24, 0.042, 0.075, feather=0.16), "#FFF6ED")
        paint_mask(tc, ellipse_mask(ut, vt, cu, 0.72, 0.035, 0.065, feather=0.16), "#6A3256")
    tail_tex = save_canvas_png(tc, "octopus_tail")

    # Dumbo-octopus curly side mantle fins (`Char_Ear_L` / `Char_Ear_R`)
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#E06C88")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.55, 0.14, 0.22, feather=0.14), "#F294AC")
    paint_mask(ec, ellipse_mask(ue, ve, 0.75, 0.55, 0.12, 0.18, feather=0.16), "#6A3256")
    ear_tex = save_canvas_png(ec, "octopus_fin")

    mat_head = make_toon_material("Mat_Head", "#E06C88", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E06C88", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E06C88")
    mat_ear = make_toon_material("Mat_Ear", "#E06C88", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#E06C88", tail_tex)
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.04, "height_scale": 1.02, "crown_dome": 0.085})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"arm_style": "paw"})
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.45, root_y=0.04, root_z=1.18, length=0.25, width=0.115, thick=0.056, tilt_out_deg=68.0, sweep_back_deg=14.0, tip_round=0.25
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="octopus_tentacle")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -42.0, "ear_bounce": 1.15})
    export_character_glb(out_path)


def build_prism_frog(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: mint-teal with soft opalescent lavender cheek glow & crystalline dots!
    hc = make_canvas(512, "#66C9B8")
    opalescence = (1.0 - smoothstep(0.24, 0.56, v)) * 0.42
    paint_mask(hc, opalescence, "#C4B6F5")
    for cu, cv, r in [(0.50, 0.78, 0.018), (0.44, 0.74, 0.012), (0.56, 0.74, 0.012)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r, feather=0.20), "#ECFAFF")
    head_tex = save_canvas_png(hc, "frog_head")

    # Body texture: mint-teal + iconic opalescent FACETED CRYSTAL PRISM BELLY!
    bc = make_canvas(512, "#66C9B8")
    belly = ellipse_mask(u, v, 0.50, 0.46, 0.21, 0.35, feather=0.04)
    paint_mask(bc, belly, "#ECFAFF")
    # Faceted crystal diamond planes inside the glass belly!
    du = u - 0.50
    dv = v - 0.46
    facet_top_l = belly * (du < 0) * (dv > 0) * 0.55
    facet_bot_r = belly * (du >= 0) * (dv <= 0) * 0.65
    facet_bot_l = belly * (du < 0) * (dv <= 0) * 0.45
    paint_mask(bc, facet_top_l, "#FFFFFF")
    paint_mask(bc, facet_bot_r, "#C4B6F5")
    paint_mask(bc, facet_bot_l, "#B2ECE2")
    # Crisp subtle diamond facet highlight edge
    diamond_d = np.abs(du) / 0.14 + np.abs(dv) / 0.24
    center_gem = belly * (1.0 - smoothstep(0.88, 1.0, diamond_d)) * 0.55
    paint_mask(bc, center_gem, "#FFFFFF")
    body_tex = save_canvas_png(bc, "frog_body")

    # Frog brow eye-domes texture: mint-teal with bright aqua crown highlight
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#66C9B8")
    paint_mask(ec, ellipse_mask(ue, ve, 0.50, 0.62, 0.34, 0.28, feather=0.25), "#95E6D8")
    ear_tex = save_canvas_png(ec, "frog_dome")

    mat_head = make_toon_material("Mat_Head", "#66C9B8", head_tex)
    mat_body = make_toon_material("Mat_Body", "#66C9B8", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#66C9B8")
    mat_ear = make_toon_material("Mat_Ear", "#66C9B8", ear_tex)
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.05, "height_scale": 0.94, "cheek_bulge": 0.11})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"belly_width": 1.03, "arm_style": "mitten"})
    # Iconic twin elevated round frog crown domes!
    ear_objs, ear_bones = build_round_ears(mat_ear, root_x=0.33, root_y=-0.02, root_z=1.36, rad_x=0.145, rad_y=0.125, rad_z=0.135)
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_body, style="none")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": 0.0, "ear_bounce": 0.25})
    export_character_glb(out_path)


def build_march_hare(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm toasted-caramel hare fur + plush cream lower cheeks/muzzle + subtle cocoa forehead tuft
    hc = make_canvas(512, "#D9A066")
    muzzle = ellipse_mask(u, v, 0.50, 0.30, 0.22, 0.20, feather=0.08)
    paint_mask(hc, muzzle, "#FFF5E4")
    paint_mask(hc, ellipse_mask(u, v, 0.50, 0.80, 0.045, 0.075, feather=0.22), "#ECC08E")
    head_tex = save_canvas_png(hc, "hare_head")

    # Body texture: toasted-caramel + big fluffy cotton-cream chest puff & belly + cream paw toes
    bc = make_canvas(512, "#D9A066")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.21, 0.37, feather=0.06)
    paint_mask(bc, belly, "#FFF5E4")
    paws = (1.0 - smoothstep(0.11, 0.16, v)) * (1.0 - smoothstep(0.24, 0.32, np.abs(u - 0.50)))
    paint_mask(bc, paws, "#FFF5E4")
    body_tex = save_canvas_png(bc, "hare_body")

    # Arm texture: caramel dipping into cute cream paw tips
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#D9A066")
    paint_mask(ac, smoothstep(0.74, 0.84, va), "#FFF5E4")
    arm_tex = save_canvas_png(ac, "hare_arm")

    # Tall hare ears: toasted-caramel outer + fluffy cotton-cream inner + rich espresso-cocoa ear tips!
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#D9A066")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.44, 0.13, 0.36, feather=0.09), "#FFF5E4")
    paint_mask(ec, smoothstep(0.75, 0.84, ve), "#5E3A24")
    ear_tex = save_canvas_png(ec, "hare_ear")

    mat_head = make_toon_material("Mat_Head", "#D9A066", head_tex)
    mat_body = make_toon_material("Mat_Body", "#D9A066", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#D9A066", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#D9A066", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#FFF5E4")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"cheek_bulge": 0.10, "muzzle": 0.125})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"arm_style": "paw", "foot_style": "wide_paw"})
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.25, root_y=0.02, root_z=1.34, length=0.58, width=0.140, thick=0.058, tilt_out_deg=26.0, sweep_back_deg=10.0, tip_round=0.30
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="pom_pom")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -8.0, "ear_bounce": 1.35})
    export_character_glb(out_path)


def build_snap_viper(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: emerald-sage + iconic golden-amber diamond forehead scale + deep emerald dorsal diamond marks!
    hc = make_canvas(512, "#5FB878")
    # Center golden diamond crest on forehead (`u=0.50, v=0.78`)
    d_gem = np.abs(u - 0.50) / 0.036 + np.abs(v - 0.78) / 0.075
    paint_mask(hc, 1.0 - smoothstep(0.85, 1.05, d_gem), "#E6B84C")
    # Flanking deep-emerald diamond brow scales
    for side in (-1.0, 1.0):
        d_s = np.abs(u - (0.50 + side * 0.09)) / 0.028 + np.abs(v - 0.73) / 0.055
        paint_mask(hc, 1.0 - smoothstep(0.85, 1.05, d_s), "#347A49")
        # Side cheek amber-gold diamond scale
        d_c = np.abs(u - (0.50 + side * 0.24)) / 0.028 + np.abs(v - 0.52) / 0.052
        paint_mask(hc, 1.0 - smoothstep(0.85, 1.05, d_c), "#E6B84C")
    head_tex = save_canvas_png(hc, "viper_head")

    # Body texture: emerald-sage + ribbed buttercream belly + deep emerald back diamond pattern!
    bc = make_canvas(512, "#5FB878")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.19, 0.36, feather=0.05)
    paint_mask(bc, belly, "#FBF0C4")
    for cv in (0.28, 0.40, 0.52, 0.64):
        rib = belly * (1.0 - smoothstep(0.010, 0.018, np.abs(v - cv)))
        paint_mask(bc, rib, "#D5BC73")
    # Deep emerald dorsal diamond spots along spine (back = u near 0/1)
    du_back = np.minimum(u, 1.0 - u)
    for cv in (0.32, 0.52, 0.72):
        d_b = du_back / 0.085 + np.abs(v - cv) / 0.085
        paint_mask(bc, 1.0 - smoothstep(0.82, 1.05, d_b), "#347A49")
    body_tex = save_canvas_png(bc, "viper_body")

    # Tail texture: emerald-sage with deep emerald saddle bands
    ut, _ = make_uv_grid(256)
    tc = make_canvas(256, "#5FB878")
    for cu in (0.24, 0.46, 0.68):
        paint_mask(tc, 1.0 - smoothstep(0.055, 0.075, np.abs(ut - cu)), "#347A49")
    tail_tex = save_canvas_png(tc, "viper_tail")

    mat_head = make_toon_material("Mat_Head", "#5FB878", head_tex)
    mat_body = make_toon_material("Mat_Body", "#5FB878", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#5FB878")
    mat_ear = make_toon_material("Mat_Ear", "#5FB878")
    mat_tail = make_toon_material("Mat_Tail", "#5FB878", tail_tex)
    mat_rattle = make_toon_material("Mat_Rattle", "#E6B84C")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(mat_head, mat_face, {"width_scale": 1.04, "height_scale": 0.94, "cheek_tuft": 0.065})
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(mat_body, mat_arm, {"arm_style": "mitten"})
    # Sleek rounded viper brow-hood crests!
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.36, root_y=0.02, root_z=1.26, length=0.22, width=0.135, thick=0.062, tilt_out_deg=44.0, sweep_back_deg=18.0, tip_round=0.45
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="viper_rattle", mat_tip=mat_rattle)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -40.0, "ear_bounce": 0.35})
    export_character_glb(out_path)


BUILDERS = {
    "mimic_octopus": build_mimic_octopus,
    "prism_frog": build_prism_frog,
    "march_hare": build_march_hare,
    "snap_viper": build_snap_viper,
}
