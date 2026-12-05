#!/usr/bin/env python3
"""
Batch 3 — Adventure Quartet B Playable Fighters in 3D (Track A · Blender 5.3 Studio Sculpt Pass):
  10. mimic_octopus  (Mimic Octopus — scalloped dumbo fins, curled tentacle feet, 3D raised cream sucker beads!)
  11. prism_frog     (Prism Frog — big glossy eye-domes, 3D forehead crystal gem, 3D faceted quartz belly, webbed frog paws)
  12. march_hare     (March Hare — tall blush-inner cocoa-tip ears, 3D fluffy chest collar, multi-lobe cotton tail, pink pads)
  13. snap_viper     (Snap Viper — cobra-hood triangular head, flattened gold-trimmed brow crests, 3D forehead diamond, 2-tone rattle)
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
    build_sculpted_forehead_gem,
    build_sculpted_paw_pads,
    build_sculpted_prism_belly,
    build_sculpted_sucker_beads,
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


def build_mimic_octopus(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: berry-coral cephalopod mantle with bold asymmetric dark-plum mimic blotches!
    hc = make_canvas(512, "#E06C88")
    spots = [
        (0.50, 0.81, 0.032, 0.025),
        (0.40, 0.74, 0.028, 0.024),
        (0.60, 0.74, 0.028, 0.024),
        (0.31, 0.62, 0.024, 0.030),
        (0.69, 0.62, 0.024, 0.030),
        (0.14, 0.66, 0.030, 0.028),
        (0.86, 0.70, 0.028, 0.026),
        (0.08, 0.56, 0.024, 0.024),
        (0.92, 0.54, 0.022, 0.022),
    ]
    for cu, cv, ru, rv in spots:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, ru, rv, feather=0.12), "#6A3256")
    head_tex = save_canvas_png(hc, "octopus_head")

    # Body texture: berry-coral + warm cream under-belly + organic plum spots!
    bc = make_canvas(512, "#E06C88")
    belly = ellipse_mask(u, v, 0.50, 0.46, 0.21, 0.35, feather=0.05)
    paint_mask(bc, belly, "#FCEAD9")
    for cu, cv, r in [(0.08, 0.64, 0.030), (0.91, 0.58, 0.026), (0.14, 0.46, 0.024), (0.87, 0.72, 0.022), (0.31, 0.42, 0.022), (0.69, 0.42, 0.022)]:
        paint_mask(bc, ellipse_mask(u, v, cu, cv, r, r * 1.1, feather=0.12), "#6A3256")
    body_tex = save_canvas_png(bc, "octopus_body")

    # Tentacle tail texture: berry-coral top + cream underside + plum dorsal spots!
    ut, vt = make_uv_grid(256)
    tc = make_canvas(256, "#E06C88")
    paint_mask(tc, 1.0 - smoothstep(0.32, 0.44, vt), "#FCEAD9")
    for cu in (0.18, 0.34, 0.50, 0.66, 0.82):
        paint_mask(tc, ellipse_mask(ut, vt, cu, 0.74, 0.038, 0.070, feather=0.14), "#6A3256")
    tail_tex = save_canvas_png(tc, "octopus_tail")

    # Dumbo-octopus scalloped ear-fin texture
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#E06C88")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.55, 0.16, 0.24, feather=0.12), "#F294AC")
    paint_mask(ec, ellipse_mask(ue, ve, 0.50, 0.65, 0.12, 0.14, feather=0.14), "#6A3256")
    ear_tex = save_canvas_png(ec, "octopus_fin")

    mat_head = make_toon_material("Mat_Head", "#E06C88", head_tex)
    mat_body = make_toon_material("Mat_Body", "#E06C88", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#E06C88")
    mat_ear = make_toon_material("Mat_Ear", "#E06C88", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#E06C88", tail_tex)
    mat_sucker = make_toon_material("Mat_Sucker", "#FFF5EB")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    # Bulbous cephalopod mantle dome head + curled tentacle feet!
    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 1.08, "height_scale": 0.96, "crown_dome": 0.11}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.09, "arm_style": "paw", "foot_style": "octo_curls"}
    )

    # HERO 3D Sculpted Scalloped Wavy Dumbo-Octopus Side Ear-Fins (`Char_Ear_L` / `Char_Ear_R` — matches mimic_octopus.png!)
    ear_objs = []
    ear_bones = []
    for side, tag in ((+1.0, "L"), (-1.0, "R")):
        bm_e = bmesh.new()
        uv_e = bm_e.loops.layers.uv.new("UVMap")
        nu, nr = 18, 14
        root = Vector((side * 0.48, 0.02, 1.15))
        rings = []
        vmap = {}
        uvs = {}
        for i in range(nu + 1):
            t = i / nu
            cx = root.x + side * (0.29 * t)
            cy = root.y + 0.04 * t
            cz = root.z + 0.05 * math.sin(t * math.pi) + 0.03 * t
            c = Vector((cx, cy, cz))
            env = (math.sin(min(1.0, t * 1.15) * math.pi * 0.5) ** 0.45) * (1.0 - 0.55 * (t ** 2.2))
            if t > 0.88:
                env *= math.sqrt(max(0.0, 1.0 - ((t - 0.88) / 0.12) ** 2))
            scallop = 1.0 + 0.24 * math.sin(t * 2.5 * math.pi)
            h_here = 0.155 * env * scallop
            th_here = 0.056 * (0.55 + 0.45 * env)
            if i == 0 or i == nu:
                vert = bm_e.verts.new(c)
                rings.append([vert])
                vmap[vert] = t
                uvs[vert] = (0.5, t)
            else:
                ring = []
                for j in range(nr):
                    ang = (j / nr) * 2.0 * math.pi
                    ca, sa = math.cos(ang), math.sin(ang)
                    p = c + Vector((0.0, th_here * ca, h_here * sa))
                    vert = bm_e.verts.new(p)
                    ring.append(vert)
                    vmap[vert] = t
                    uvs[vert] = (0.5 + 0.5 * ca, t)
                rings.append(ring)
        for j in range(nr):
            jn = (j + 1) % nr
            f = bm_e.faces.new((rings[0][0], rings[1][jn], rings[1][j]))
            for lp in f.loops:
                lp[uv_e].uv = uvs[lp.vert]
        for i in range(1, nu - 1):
            for j in range(nr):
                jn = (j + 1) % nr
                f = bm_e.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
                for lp in f.loops:
                    lp[uv_e].uv = uvs[lp.vert]
        for j in range(nr):
            jn = (j + 1) % nr
            f = bm_e.faces.new((rings[nu - 1][j], rings[nu - 1][jn], rings[nu][0]))
            for lp in f.loops:
                lp[uv_e].uv = uvs[lp.vert]
        bm_e.verts.index_update()
        bm_e.verts.ensure_lookup_table()
        wmap = {vert.index: vmap[vert] for vert in bm_e.verts}
        bmesh.ops.recalc_face_normals(bm_e, faces=bm_e.faces[:])
        emesh = bpy.data.meshes.new(f"Char_Ear_{tag}_Mesh")
        bm_e.to_mesh(emesh)
        bm_e.free()
        eobj = bpy.data.objects.new(f"Char_Ear_{tag}", emesh)
        bpy.context.scene.collection.objects.link(eobj)
        eobj.data.materials.append(mat_ear)
        bake_smooth_normals_to_vcol(eobj, weight_fn=lambda co, r=root.copy(): max(0.0, min(1.0, ((co - r).length - 0.04) / 0.06)))
        tip = Vector((root.x + side * 0.29, root.y + 0.04, root.z + 0.03))
        ear_objs.append((eobj, tag, wmap))
        ear_bones.append({"tag": tag, "side": side, "root": root, "mid": root.lerp(tip, 0.5), "tip": tip})

        # Bind dumbo-fin sucker pips directly to THIS ear's Ear_{tag}_0/1 bones so they stay 100% locked in CHEER!
        side_suckers = build_sculpted_sucker_beads(
            mat_sucker,
            [
                (root + Vector((side * 0.14, -0.040, -0.068)), Vector((0.0, -1.0, -0.35))),
                (root + Vector((side * 0.22, -0.034, -0.056)), Vector((0.0, -1.0, -0.35))),
            ],
            radius=0.024,
            name=f"Char_HeadDetail_FinSuckers_{tag}",
        )
        ear_objs.append((side_suckers, tag, {i: 0.55 for i in range(len(side_suckers.data.vertices))}))

    # 3D Sculpted Cream Sucker Beads on the curled octopus feet!
    foot_sucker_pts = []
    for side in (+1.0, -1.0):
        for fx, fy, fz in [
            (side * 0.30, -0.14, 0.055),
            (side * 0.37, -0.11, 0.065),
            (side * 0.43, -0.08, 0.082),
        ]:
            hit, loc, norm, _ = body_obj.closest_point_on_mesh(Vector((fx, fy - 0.04, fz)))
            if hit and norm.length > 1e-5:
                foot_sucker_pts.append((loc + norm.normalized() * 0.006, norm))
    foot_suckers_obj = build_sculpted_sucker_beads(mat_sucker, foot_sucker_pts, radius=0.024, name="Char_BodyDetail_FootSuckers")

    # Coiled spiral octopus tentacle tail + 8 raised 3D cream dome suction cups marching along the underside!
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="octopus_tentacle")
    tail_sucker_pts = []
    tail_sucker_us = []
    # Sample along tail_joints piecewise curve for 8 raised cream suction cups
    for k in range(8):
        u_s = 0.20 + (k / 7.0) * 0.68
        seg_f = u_s * 4.0
        idx = min(3, int(seg_f))
        frac = seg_f - idx
        c = tail_joints[idx].lerp(tail_joints[idx + 1], frac)
        # Project onto underside/front of tentacle tube (visible in Front, 3/4, Side, Back!)
        hit, loc, norm, _ = tail_obj.closest_point_on_mesh(c + Vector((0.06, 0.0, -0.12)))
        if hit and norm.length > 1e-5:
            tail_sucker_pts.append((loc + norm.normalized() * 0.005, norm))
            tail_sucker_us.append(u_s)
    tail_suckers_obj = build_sculpted_sucker_beads(mat_sucker, tail_sucker_pts, radius=0.028, name="Char_TailDetail_Suckers")
    # Assign per-vertex u along tail for smooth Pelvis + Tail_0..3 skinning!
    n_per_bead = len(tail_suckers_obj.data.vertices) // max(1, len(tail_sucker_us))
    tail_sucker_umap = {}
    for vid in range(len(tail_suckers_obj.data.vertices)):
        b_idx = min(len(tail_sucker_us) - 1, vid // max(1, n_per_bead))
        tail_sucker_umap[vid] = tail_sucker_us[b_idx]

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        body_details=[foot_suckers_obj],
        tail_details=[(tail_suckers_obj, tail_sucker_umap)],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -56.0, "ear_bounce": 1.15})
    if out_path:
        export_character_glb(out_path)


def build_prism_frog(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: mint-teal with soft opalescent lavender cheek glow & glossy crystalline flecks!
    hc = make_canvas(512, "#66C9B8")
    opalescence = (1.0 - smoothstep(0.24, 0.56, v)) * 0.46
    paint_mask(hc, opalescence, "#C4B6F5")
    for cu, cv, r in [(0.44, 0.75, 0.015), (0.56, 0.75, 0.015)]:
        paint_mask(hc, ellipse_mask(u, v, cu, cv, r, r, feather=0.18), "#ECFAFF")
    head_tex = save_canvas_png(hc, "frog_head")

    # Body texture: mint-teal blending into luminous opalescent lavender hips + crisp cut-quartz faceted prism belly!
    bc = make_canvas(512, "#66C9B8")
    hip_opal = (1.0 - smoothstep(0.18, 0.52, v)) * 0.52
    paint_mask(bc, hip_opal, "#B4B4F2")
    belly = ellipse_mask(u, v, 0.50, 0.46, 0.22, 0.35, feather=0.04)
    paint_mask(bc, belly, "#ECFAFF")
    du = u - 0.50
    dv = v - 0.46
    paint_mask(bc, belly * (du < 0) * (dv > 0) * 0.72, "#FFFFFF")
    paint_mask(bc, belly * (du >= 0) * (dv <= 0) * 0.76, "#C4B6F5")
    paint_mask(bc, belly * (du < 0) * (dv <= 0) * 0.60, "#A8EDE2")
    paint_mask(bc, belly * (du >= 0) * (dv > 0) * 0.55, "#D9F7FF")
    diamond_d = np.abs(du) / 0.145 + np.abs(dv) / 0.245
    paint_mask(bc, belly * (1.0 - smoothstep(0.86, 1.0, diamond_d)) * 0.72, "#FFFFFF")
    body_tex = save_canvas_png(bc, "frog_body")

    # Frog bulbous crown eye-domes texture: mint-teal with bright glossy aqua crown highlight
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#66C9B8")
    paint_mask(ec, ellipse_mask(ue, ve, 0.46, 0.64, 0.36, 0.30, feather=0.22), "#A5F0E3")
    paint_mask(ec, ellipse_mask(ue, ve, 0.38, 0.72, 0.16, 0.14, feather=0.18), "#ECFAFF")
    ear_tex = save_canvas_png(ec, "frog_dome")

    mat_head = make_toon_material("Mat_Head", "#66C9B8", head_tex)
    mat_body = make_toon_material("Mat_Body", "#66C9B8", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#66C9B8")
    mat_ear = make_toon_material("Mat_Ear", "#66C9B8", ear_tex)
    mat_gem = make_toon_material("Mat_ForeheadGem", "#ECFAFF")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 1.08, "height_scale": 0.89, "cheek_bulge": 0.13}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.10, "arm_style": "frog_webbed", "foot_style": "webbed"}
    )
    # Bigger glossy bulbous twin frog crown eye-domes (matches prism_frog.png!)
    ear_objs, ear_bones = build_round_ears(
        mat_ear, root_x=0.345, root_y=-0.02, root_z=1.34, rad_x=0.168, rad_y=0.140, rad_z=0.156
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_body, style="none")

    # 3D Sculpted Diamond Crystal Forehead Gem (sleek low-profile inset matching prism_frog.png!)
    hit_g, loc_g, norm_g, _ = head_obj.closest_point_on_mesh(Vector((0.0, -0.50, 1.245)))
    gem_pos = (loc_g + norm_g.normalized() * 0.005) if (hit_g and norm_g.length > 1e-5) else Vector((0.0, -0.39, 1.245))
    gem_obj = build_sculpted_forehead_gem(mat_gem, gem_pos, rx=0.048, ry=0.014, rz=0.066, name="Char_HeadDetail_Gem")

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[gem_obj],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": 0.0, "ear_bounce": 0.25})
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


def build_snap_viper(out_path):
    clear_scene()
    u, v = make_uv_grid(512)

    # Head texture: emerald-sage + iconic golden-amber diamond scales + pale cream lower chin!
    hc = make_canvas(512, "#5FB878")
    chin = ellipse_mask(u, v, 0.50, 0.18, 0.22, 0.14, feather=0.08)
    paint_mask(hc, chin, "#FBF0C4")
    # Flanking deep-emerald & amber-gold brow diamond scales
    for side in (-1.0, 1.0):
        d_s = np.abs(u - (0.50 + side * 0.095)) / 0.032 + np.abs(v - 0.72) / 0.058
        paint_mask(hc, 1.0 - smoothstep(0.84, 1.04, d_s), "#E6B84C")
        d_c = np.abs(u - (0.50 + side * 0.235)) / 0.030 + np.abs(v - 0.52) / 0.054
        paint_mask(hc, 1.0 - smoothstep(0.84, 1.04, d_c), "#E6B84C")
        d_d = np.abs(u - (0.50 + side * 0.165)) / 0.026 + np.abs(v - 0.66) / 0.048
        paint_mask(hc, 1.0 - smoothstep(0.84, 1.04, d_d), "#347A49")
    head_tex = save_canvas_png(hc, "viper_head")

    # Body texture: emerald-sage + ribbed buttercream belly + golden flank diamond flecks + emerald back diamonds!
    bc = make_canvas(512, "#5FB878")
    belly = ellipse_mask(u, v, 0.50, 0.47, 0.21, 0.37, feather=0.04)
    paint_mask(bc, belly, "#FBF0C4")
    for cv in (0.26, 0.37, 0.48, 0.59, 0.70):
        rib = belly * (1.0 - smoothstep(0.010, 0.018, np.abs(v - cv)))
        paint_mask(bc, rib, "#D2B76B")
    for side in (-1.0, 1.0):
        d_f = np.abs(u - (0.50 + side * 0.26)) / 0.026 + np.abs(v - 0.45) / 0.055
        paint_mask(bc, 1.0 - smoothstep(0.82, 1.05, d_f), "#E6B84C")
    du_back = np.minimum(u, 1.0 - u)
    for cv in (0.32, 0.52, 0.72):
        d_b = du_back / 0.088 + np.abs(v - cv) / 0.088
        paint_mask(bc, 1.0 - smoothstep(0.82, 1.05, d_b), "#347A49")
    body_tex = save_canvas_png(bc, "viper_body")

    # Tail texture: emerald-sage top + buttercream underside + deep emerald saddle bands!
    ut, vt = make_uv_grid(256)
    tc = make_canvas(256, "#5FB878")
    paint_mask(tc, 1.0 - smoothstep(0.28, 0.40, vt), "#FBF0C4")
    for cu in (0.24, 0.46, 0.68):
        paint_mask(tc, (1.0 - smoothstep(0.055, 0.075, np.abs(ut - cu))) * smoothstep(0.35, 0.45, vt), "#347A49")
    tail_tex = save_canvas_png(tc, "viper_tail")

    # Cobra brow-hood crest texture: emerald outer + bright golden inner accent (matches snap_viper.png!)
    ue, ve = make_uv_grid(256)
    ec = make_canvas(256, "#5FB878")
    paint_mask(ec, ellipse_mask(ue, ve, 0.25, 0.45, 0.145, 0.34, feather=0.09), "#E6B84C")
    ear_tex = save_canvas_png(ec, "viper_crest")

    mat_head = make_toon_material("Mat_Head", "#5FB878", head_tex)
    mat_body = make_toon_material("Mat_Body", "#5FB878", body_tex)
    mat_arm = make_toon_material("Mat_Arm", "#5FB878")
    mat_ear = make_toon_material("Mat_Ear", "#5FB878", ear_tex)
    mat_tail = make_toon_material("Mat_Tail", "#5FB878", tail_tex)
    mat_rattle = make_toon_material("Mat_Rattle", "#E6B84C")
    mat_rattle_mid = make_toon_material("Mat_RattleCream", "#FFF4CC")
    mat_gem = make_toon_material("Mat_ForeheadGem", "#E6B84C")
    mat_face = make_toon_material("Mat_Face", "#FFFFFF")

    # Iconic triangular-soft cobra/viper hood head silhouette!
    head_obj, face_obj = build_mochi_head(
        mat_head, mat_face, {"width_scale": 1.07, "height_scale": 0.90, "viper_hood": 0.088}
    )
    body_obj, arm_l, arm_r, arm_joints = build_mochi_body_and_arms(
        mat_body, mat_arm, {"belly_width": 1.09, "arm_style": "mitten", "foot_style": "stubby"}
    )
    # Flattened outward-swept cobra brow-hood crests with golden inner trim!
    ear_objs, ear_bones = build_pointed_ears(
        mat_ear, root_x=0.35, root_y=0.01, root_z=1.24, length=0.23, width=0.145, thick=0.056, tilt_out_deg=56.0, sweep_back_deg=16.0, tip_round=0.48
    )
    tail_obj, tip_obj, tail_umap, tip_umap, tail_joints = build_sculpted_tail(mat_tail, style="viper_rattle", mat_tip=mat_rattle)

    # 3D Sculpted Golden-Amber Diamond Forehead Crest (sleek flush scale inlay)!
    hit_g, loc_g, norm_g, _ = head_obj.closest_point_on_mesh(Vector((0.0, -0.50, 1.255)))
    gem_pos = (loc_g + norm_g.normalized() * 0.005) if (hit_g and norm_g.length > 1e-5) else Vector((0.0, -0.39, 1.255))
    gem_obj = build_sculpted_forehead_gem(mat_gem, gem_pos, rx=0.056, ry=0.014, rz=0.076, name="Char_HeadDetail_Gem")

    # Middle buttercream rattle ring accent nestled cleanly between golden rattle beads (matches snap_viper.png!)
    t_dir = (tail_joints[4] - tail_joints[3]).normalized()
    r_mid = tail_joints[4] + t_dir * 0.04
    mb_r = bpy.data.metaballs.new("ViperRattleMidMB")
    mb_r.resolution = 0.010
    mb_r.render_resolution = 0.010
    mb_r.threshold = 0.60
    add_ell(mb_r, r_mid, 0.076, sx=1.08, sy=0.72, sz=1.08)
    rattle_mid_obj = convert_metaball("Char_TailDetail_RattleMid", mb_r, smooth_iters=2, target_tris=320)
    rattle_mid_obj.data.materials.append(mat_rattle_mid)
    bake_smooth_normals_to_vcol(rattle_mid_obj, weight_fn=lambda co: 0.72)
    rattle_mid_umap = {i: 0.94 for i in range(len(rattle_mid_obj.data.vertices))}

    arm_obj = build_universal_armature(
        head_obj, face_obj, body_obj, arm_l, arm_r, arm_joints,
        ear_objs=ear_objs, ear_bones=ear_bones,
        tail_obj=tail_obj, tail_tip_obj=tip_obj, tail_umap=tail_umap, tip_umap=tip_umap, tail_joints=tail_joints,
        head_extras=[gem_obj],
        tail_details=[(rattle_mid_obj, rattle_mid_umap)],
    )
    build_universal_14_animations(arm_obj, head_obj, face_obj, body_obj, {"tail_curl_deg": -56.0, "ear_bounce": 0.35})
    if out_path:
        export_character_glb(out_path)


BUILDERS = {
    "mimic_octopus": build_mimic_octopus,
    "prism_frog": build_prism_frog,
    "march_hare": build_march_hare,
    "snap_viper": build_snap_viper,
}
