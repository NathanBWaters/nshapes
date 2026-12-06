#!/usr/bin/env python3
"""
Batch 3 — Adventure Quartet B Playable Fighters in 3D (Track A · Blender 5.3 Studio Sculpt Pass):
  10. crafty_platypus (Crafty Platypus — smooth slate body, 3D broad duckbill, webbed flippers & feet, cross-hatched beaver paddle tail)
  11. plump_pig       (Plump Pig — rosy dumpling, 3D folded floppy ears, 3D oval pig snout, cleft trotters, 3D curly spiral tail)
  12. march_hare      (March Hare — tall blush-inner cocoa-tip ears, 3D fluffy chest collar, multi-lobe cotton tail, pink pads)
  13. sleepy_sloth    (Sleepy Sloth — taupe gumdrop, creamy heart face disc, diagonal cocoa eye bands, 3D curved ivory claws)
"""

import math
import numpy as np

from mochi_3d_core import (
    build_floppy_pig_ears,
    build_mochi_body_and_arms,
    build_mochi_head,
    build_pointed_ears,
    build_sculpted_paw_pads,
    build_sculpted_pig_snout,
    build_sculpted_platypus_bill,
    build_sculpted_sloth_claws,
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


def build_crafty_platypus(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: cozy smooth slate blue-grey platypus coat!
    hc = make_canvas(512, "#8796A0")
    paint_mask(hc, ellipse_mask(u, v, 0.50, 0.80, 0.20, 0.14, feather=0.22) * 0.35, "#A3B2BC")
    head_tex = save_canvas_png(hc, "platypus_head")

    # Body texture: slate blue-grey + wide icy-silver belly oval + dark slate webbed duck feet!
    bc = make_canvas(512, "#8796A0")
    belly = ellipse_mask(u, v, 0.50, 0.46, 0.225, 0.36, feather=0.04)
    paint_mask(bc, belly, "#D7DFE4")
    # Dark slate webbed lower feet (matching doc platypus!)
    paint_mask(bc, 1.0 - smoothstep(0.14, 0.20, v), "#5D6972")
    body_tex = save_canvas_png(bc, "platypus_body")

    # Arm texture: slate blue-grey dipping into dark-slate webbed flippers!
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#8796A0")
    paint_mask(ac, smoothstep(0.64, 0.76, va), "#5D6972")
    arm_tex = save_canvas_png(ac, "platypus_arm")

    # Broad beaver-platypus paddle tail texture: dark slate + crisp bold diagonal cross-hatch grid!
    ut, vt = make_uv_grid(512)
    tc = make_canvas(512, "#5D6972")
    d1 = np.abs(np.sin((ut * 5.5 + vt * 4.0) * math.pi))
    d2 = np.abs(np.sin((ut * 5.5 - vt * 4.0) * math.pi))
    grid_mask = np.maximum(1.0 - smoothstep(0.09, 0.17, d1), 1.0 - smoothstep(0.09, 0.17, d2)) * smoothstep(0.10, 0.20, ut)
    paint_mask(tc, grid_mask * 0.94, "#1F262B")
    tail_tex = save_canvas_png(tc, "platypus_tail")

    mat_head = make_toon_material("Mat_Head", "#8796A0", head_tex)
    mat_body = make_toon_material("Mat_Body", "#8796A0", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#8796A0", arm_tex)
    mat_tail = make_toon_material("Mat_Tail", "#5D6972", tail_tex)
    mat_bill = make_toon_material("Mat_Bill", "#5D6972")
    mat_nostril = make_toon_material("Mat_Nostril", "#231A16")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    # Smooth earless slate blue-grey teardrop gumdrop head!
    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 0.95, "height_scale": 1.08, "crown_dome": 0.10, "cheek_bulge": 0.055}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.11, "arm_style": "frog_webbed", "foot_style": "webbed"}
    )
    # HERO 3D Sculpted Plump Broad Slate Duckbill (`Char_Beak`) + twin dark nostrils!
    bill_obj, nostril_obj = build_sculpted_platypus_bill(mat_bill, mat_nostril, cz=0.995)
    # HERO 3D Sculpted Broad Cross-Hatched Beaver-Platypus Paddle Tail!
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="beaver_paddle")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[bill_obj, nostril_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -14.0, "ear_bounce": 0.0})
    if out_path:
        export_character_glb(out_path)


def build_plump_pig(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: soft rosy piglet pink with gentle glossy upper-crown blush!
    hc = make_canvas(512, "#F4C5C6")
    paint_mask(hc, ellipse_mask(u, v, 0.50, 0.82, 0.22, 0.14, feather=0.22) * 0.45, "#FCE1E2")
    head_tex = save_canvas_png(hc, "pig_head")

    # Body texture: ultra-plump rosy piglet pink + soft pale-blush tummy + cocoa-taupe cleft hooves on sitting feet!
    bc = make_canvas(512, "#F4C5C6")
    belly = ellipse_mask(u, v, 0.50, 0.46, 0.21, 0.34, feather=0.14)
    paint_mask(bc, belly * 0.65, "#FADADB")
    # Cute cocoa-taupe lower hooves with crisp dark cleft notch line!
    hooves = (1.0 - smoothstep(0.14, 0.20, v)) * (1.0 - smoothstep(0.24, 0.32, np.abs(u - 0.50)))
    paint_mask(bc, hooves, "#926E68")
    for cu_c in (0.41, 0.59):
        cleft = hooves * (1.0 - smoothstep(0.008, 0.015, np.abs(u - cu_c))) * smoothstep(0.06, 0.16, v)
        paint_mask(bc, cleft, "#3B2824")
    body_tex = save_canvas_png(bc, "pig_body")

    # Arm texture: rosy pink dipping into cocoa-taupe piggy trotters!
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#F4C5C6")
    paint_mask(ac, smoothstep(0.68, 0.78, va), "#926E68")
    arm_tex = save_canvas_png(ac, "pig_arm")

    # Folded floppy pig ear texture: rosy pink outer + deeper rose inner crease shade!
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#F4C5C6")
    paint_mask(ec, ellipse_mask(ue, ve, 0.50, 0.58, 0.24, 0.28, feather=0.16) * 0.55, "#DEA2A6")
    ear_tex = save_canvas_png(ec, "pig_ear")

    mat_head = make_toon_material("Mat_Head", "#F4C5C6", head_tex)
    mat_body = make_toon_material("Mat_Body", "#F4C5C6", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#F4C5C6", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#F4C5C6", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#F4C5C6")
    mat_snout = make_toon_material("Mat_Snout", "#E99F9A")
    mat_nostril = make_toon_material("Mat_Nostril", "#231A16")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 1.01, "height_scale": 1.05, "cheek_bulge": 0.078}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.14, "arm_style": "mitten", "foot_style": "wide_paw"}
    )
    # HERO 3D Sculpted Plump Folded Floppy Triangle Piggy Ears!
    ear_objs, ear_bones = build_floppy_pig_ears(mat_ear, root_x=0.29, root_y=0.02, root_z=1.37)
    # HERO 3D Sculpted Oval Coral-Pink Pig Snout + Twin Vertical Nostrils!
    snout_obj, nostril_obj = build_sculpted_pig_snout(mat_snout, mat_nostril, cz=1.015)
    # HERO 3D Sculpted Springy Curly Spiral Piggy Tail!
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="pig_curly")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[snout_obj, nostril_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -8.0, "ear_bounce": 0.85})
    if out_path:
        export_character_glb(out_path)


def build_march_hare(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: warm toasted-caramel hare fur + plush cream lower cheeks/muzzle + subtle cream brow pips
    hc = make_canvas(512, "#D9A066")
    muzzle = ellipse_mask(u, v, 0.50, 0.29, 0.25, 0.21, feather=0.06)
    paint_mask(hc, muzzle, "#FFF5E4")
    paint_mask(hc, ellipse_mask(u, v, 0.50, 0.80, 0.050, 0.080, feather=0.22), "#ECC08E")
    head_tex = save_canvas_png(hc, "hare_head")

    # Body texture: toasted-caramel + big fluffy cotton-cream chest puff & belly + delicate fur tuck curve + cream paws
    bc = make_canvas(512, "#D9A066")
    belly = ellipse_mask(u, v, 0.50, 0.48, 0.23, 0.39, feather=0.05)
    paint_mask(bc, belly, "#FFF5E4")
    # Iconic subtle warm-sand double-wave chest fur tuck matching march_hare.png!
    du_h = np.abs(u - 0.50)
    fur_wave_v = 0.61 - 0.025 * np.cos((du_h / 0.085) * math.pi)
    fur_line = (du_h < 0.145) * (1.0 - smoothstep(0.006, 0.014, np.abs(v - fur_wave_v))) * 0.72
    paint_mask(bc, fur_line, "#D8BA92")
    paws = (1.0 - smoothstep(0.11, 0.16, v)) * (1.0 - smoothstep(0.24, 0.32, np.abs(u - 0.50)))
    paint_mask(bc, paws, "#FFF5E4")
    body_tex = save_canvas_png(bc, "hare_body")

    # Arm texture: caramel dipping into cute cream paw tips
    _, va = make_uv_grid(256)
    ac = make_canvas(256, "#D9A066")
    paint_mask(ac, smoothstep(0.72, 0.82, va), "#FFF5E4")
    arm_tex = save_canvas_png(ac, "hare_arm")

    # Tall hare ears: toasted-caramel outer + cream inner rim + soft blush-pink inner trough + espresso-cocoa ear tips!
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#D9A066")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.44, 0.145, 0.37, feather=0.08), "#FFF5E4")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.42, 0.095, 0.28, feather=0.10), "#F2B6AE")
    paint_mask(ec, smoothstep(0.74, 0.84, ve), "#5E3A24")
    ear_tex = save_canvas_png(ec, "hare_ear")

    mat_head = make_toon_material("Mat_Head", "#D9A066", head_tex)
    mat_body = make_toon_material("Mat_Body", "#D9A066", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#D9A066", arm_tex)
    mat_ear = make_toon_material("Mat_Ear", "#D9A066", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#FFF5E4")
    mat_pad = make_toon_material("Mat_PawPad", "#EA9B92")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 1.05, "cheek_bulge": 0.125, "muzzle": 0.135}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.11, "arm_style": "paw", "foot_style": "wide_paw"}
    )
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.255, root_y=0.02, root_z=1.30, length=0.60, width=0.155, thick=0.064, tilt_out_deg=24.0, sweep_back_deg=10.0, tip_round=0.30
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="pom_pom")
    pad_obj = build_sculpted_paw_pads(mat_pad, body_obj)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        body_details=[pad_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -24.0, "ear_bounce": 1.35})
    if out_path:
        export_character_glb(out_path)


def build_sleepy_sloth(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: cozy warm taupe-mocha fur + centered creamy heart facial disc + diagonal cocoa eye bands!
    hc = make_canvas(512, "#BC9E82")
    # Tight centered heart facial disc framed inside cozy taupe fur hood (`u=0.50`, matching doc sloth!)
    disc_l = ellipse_mask(u, v, 0.456, 0.540, 0.088, 0.215, rot_deg=+8.0, feather=0.025)
    disc_r = ellipse_mask(u, v, 0.544, 0.540, 0.088, 0.215, rot_deg=-8.0, feather=0.025)
    disc_c = ellipse_mask(u, v, 0.500, 0.455, 0.115, 0.195, feather=0.025)
    face_disc = np.maximum(np.maximum(disc_l, disc_r), disc_c)
    # Soft warm-brown outline rim around creamy facial disc
    disc_rim = np.clip(ellipse_mask(u, v, 0.500, 0.505, 0.155, 0.258, feather=0.03) - face_disc, 0.0, 1.0)
    paint_mask(hc, disc_rim * 0.48, "#7E6450")
    paint_mask(hc, face_disc, "#F5EDE0")
    # Iconic warm cocoa-brown diagonal teardrop sloth eye bands!
    band_l = ellipse_mask(u, v, 0.426, 0.535, 0.056, 0.088, rot_deg=-24.0, feather=0.03) * face_disc
    band_r = ellipse_mask(u, v, 0.574, 0.535, 0.056, 0.088, rot_deg=+24.0, feather=0.03) * face_disc
    paint_mask(hc, np.maximum(band_l, band_r), "#7A6352")
    # Soft warm-taupe circular muzzle oval under dark button nose
    paint_mask(hc, ellipse_mask(u, v, 0.500, 0.390, 0.044, 0.078, feather=0.05), "#C5AF9B")
    head_tex = save_canvas_png(hc, "sloth_head")

    # Body texture: warm taupe-mocha fur with subtle cozy warm oat chest glow!
    bc = make_canvas(512, "#BC9E82")
    chest = ellipse_mask(u, v, 0.50, 0.48, 0.18, 0.32, feather=0.18)
    paint_mask(bc, chest * 0.48, "#CEB298")
    body_tex = save_canvas_png(bc, "sloth_body")

    mat_head = make_toon_material("Mat_Head", "#BC9E82", head_tex)
    mat_body = make_toon_material("Mat_Body", "#BC9E82", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#BC9E82")
    mat_tail = make_toon_material("Mat_Tail", "#BC9E82")
    mat_claw = make_toon_material("Mat_Claw", "#F5EDE0")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    # Smooth earless cozy tall gumdrop sloth head!
    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 0.96, "height_scale": 1.07, "cheek_bulge": 0.048}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.13, "arm_style": "mitten", "foot_style": "stubby"}
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="turtle_stub")
    # HERO 3D Sculpted Curved Ivory-Cream Sloth Claws on BOTH sitting feet AND BOTH hands!
    foot_claws, arm_claws = build_sculpted_sloth_claws(mat_claw, body_obj, arm_joints)

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        body_details=[foot_claws, arm_claws],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -18.0, "ear_bounce": 0.0})
    if out_path:
        export_character_glb(out_path)


BUILDERS = {
    "crafty_platypus": build_crafty_platypus,
    "plump_pig": build_plump_pig,
    "march_hare": build_march_hare,
    "sleepy_sloth": build_sleepy_sloth,
}
