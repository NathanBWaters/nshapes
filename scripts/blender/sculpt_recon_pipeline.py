#!/usr/bin/env python3
"""
Side-by-Side Blender 5.3 Gray-Sculpt -> Continuous Deformation -> Local Color -> Rig Match
Reconstruction Pipeline for ALL 14 NShapes Playable 3D Characters.

Architecture per fighter:
  - Collection `01_Reference` (LEFT, X = -0.84):
      * Imported reference 3D GLB + Armature (measured for proportions, mesh parts, materials, rig & NLA)
      * Calibrated canonical 2D Reference Image Plane (aligned crown/eye/neck/ground)
  - Collection `02_Reconstruction` (RIGHT, X = +0.84 during sculpt & saved .blend; X = 0.0 on GLB export):
      * Brand-new editable sculpted geometry with continuous deformation Shape Keys (`SculptBlockout`),
        species-sculpted 3D features, transferred/refined skin weights, 14 Omni NLA clips & 6 cosmetic sockets
  - Captures a 12-panel Side-by-Side Reconstruction Sheet (`recon_<species>.png`):
      Row 1: Blockout (t=0) | Mid-Sculpt (t=0.5) | Final Gray Sculpt (t=1.0) | Sync Feature Close-Up
      Row 2: Front 0 deg | 3/4 +35 deg | Side +90 deg | Back 180 deg (Ref Left vs Gray Sculpt Right)
      Row 3: Local Color Front | Local Color 3/4 | Same-Frame Cheer (f=31) | Same-Frame Attack (f=27)
  - Saves clean editable `assets/3d/blend/<slug>.blend` (with packed refs & textures)
  - Exports centered `02_Reconstruction` ONLY to `assets/3d/<slug>-blender.glb`

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/sculpt_recon_pipeline.py -- \
    --species orange_tabby,sly_fox \
    --ref-glb-dir /path/to/recon-ref-glbs \
    --ref-img-dir /path/to/recon-refs \
    --sheet-dir /path/to/sheets
"""

import argparse
import math
import os
import shutil
import sys
import tempfile

import bmesh
import bpy
from mathutils import Euler, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)
SPECIES_DIR = os.path.join(SCRIPT_DIR, "species")
if SPECIES_DIR not in sys.path:
    sys.path.insert(0, SPECIES_DIR)

from mochi_3d_core import export_character_glb, hex_to_rgba_linear


# Per-species synchronized close-up camera framing & hero feature label
SPECIES_CLOSEUP_META = {
    "axolotl":          {"z": 1.06, "dist": 2.45, "label": "GILLS & CHEEK CONTOUR"},
    "orange_tabby":     {"z": 1.06, "dist": 2.25, "label": "3D WHISKERS & TABBY EARS"},
    "sly_fox":          {"z": 1.08, "dist": 2.35, "label": "CHEEK TUFTS & FOX EARS"},
    "panda":            {"z": 1.02, "dist": 2.45, "label": "PLUSH EARS & TOE-BEAN PADS"},
    "emperor_penguin":  {"z": 0.96, "dist": 2.35, "label": "2-PART BEAK & EGG SILHOUETTE"},
    "corgi":            {"z": 1.12, "dist": 2.40, "label": "CHEEK FLUFF & CORGI EARS"},
    "cairn_turtle":     {"z": 0.56, "dist": 2.45, "label": "3D FACETED STONE CARAPACE"},
    "ember_tiger":      {"z": 1.06, "dist": 2.38, "label": "CHEEK TUFTS, STRIPES & EARS"},
    "chill_capybara":   {"z": 1.04, "dist": 2.40, "label": "BOXY SNOUT & TINY EARS"},
    "bandit_raccoon":   {"z": 0.92, "dist": 2.40, "label": "CHEEK TUFTS & 3D CHEST RUFF"},
    "crafty_platypus":  {"z": 0.94, "dist": 2.45, "label": "3D DUCKBILL & PADDLE TAIL"},
    "plump_pig":        {"z": 1.02, "dist": 2.42, "label": "3D SNOUT, FLOPPY EARS & CURL"},
    "march_hare":       {"z": 1.16, "dist": 2.65, "label": "TALL EARS & 3D CHEST RUFF"},
    "sleepy_sloth":     {"z": 0.82, "dist": 2.55, "label": "FACE MASK & 3D SLOTH CLAWS"},
}

CLASSIC_SIX = ["axolotl", "orange_tabby", "sly_fox", "panda", "emperor_penguin", "corgi"]
ADVENTURE_A = ["cairn_turtle", "ember_tiger", "chill_capybara", "bandit_raccoon"]
ADVENTURE_B = ["crafty_platypus", "plump_pig", "march_hare", "sleepy_sloth"]
ALL_14 = CLASSIC_SIX + ADVENTURE_A + ADVENTURE_B


def slug_for(species_id):
    return species_id.replace("_", "-")


def load_species_builders():
    builders = {}
    for mod_name in ("classic_five", "adventure_a", "adventure_b"):
        mod = __import__(mod_name)
        builders.update(mod.BUILDERS)
    return builders


def move_objects_to_collection(objs, target_col):
    for obj in objs:
        for c in list(obj.users_collection):
            c.objects.unlink(obj)
        if obj.name not in target_col.objects:
            target_col.objects.link(obj)


def get_or_create_collection(name):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def make_gray_clay_material():
    if "Mat_GrayClay" in bpy.data.materials:
        return bpy.data.materials["Mat_GrayClay"]
    mat = bpy.data.materials.new("Mat_GrayClay")
    clay_rgba = (0.52, 0.50, 0.47, 1.0)
    mat.diffuse_color = clay_rgba
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = clay_rgba
    bsdf.inputs["Roughness"].default_value = 0.58
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_image_plane(name, image_path, width=1.22, height=1.22, location=(0.0, 0.25, 0.72), col=None):
    """Create a crisp vertical calibrated 2D Reference Image Plane inside `01_Reference`."""
    bm = bmesh.new()
    hw, hh = width * 0.5, height * 0.5
    v0 = bm.verts.new((-hw, 0.0, -hh))
    v1 = bm.verts.new((+hw, 0.0, -hh))
    v2 = bm.verts.new((+hw, 0.0, +hh))
    v3 = bm.verts.new((-hw, 0.0, +hh))
    f = bm.faces.new((v0, v1, v2, v3))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for lp, uv in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        lp[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    if col is not None:
        col.objects.link(obj)
    else:
        bpy.context.scene.collection.objects.link(obj)

    mat = bpy.data.materials.new(f"Mat_{name}")
    mat.diffuse_color = (1.0, 1.0, 1.0, 1.0)
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = 1.0
    if image_path and os.path.exists(image_path):
        img = bpy.data.images.load(image_path)
        img.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        links.new(tex.outputs["Color"], emit.inputs["Color"])
    links.new(emit.outputs["Emission"], out.inputs["Surface"])
    obj.data.materials.append(mat)
    return obj


def inspect_collection_metrics(objs, label):
    meshes = [o for o in objs if o.type == "MESH"]
    arms = [o for o in objs if o.type == "ARMATURE"]
    tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in meshes)
    verts = sum(len(o.data.vertices) for o in meshes)
    mats = sorted({m.name for o in meshes for m in o.data.materials if m})
    bones = len(arms[0].data.bones) if arms else 0
    nla_tracks = len(arms[0].animation_data.nla_tracks) if (arms and arms[0].animation_data) else 0
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in meshes:
        if "FaceDecal" in o.name or "Ref_2D" in o.name:
            continue
        mw = o.matrix_world
        for corner in o.bound_box:
            w = mw @ Vector(corner)
            xs.append(w.x)
            ys.append(w.y)
            zs.append(w.z)
    if xs:
        bw, bd, bh = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
    else:
        bw = bd = bh = 0.0
    print(
        f"[Inspect:{label}] meshes={len(meshes)} tris={tris} verts={verts} "
        f"bones={bones} clips={nla_tracks} mats={len(mats)} "
        f"bbox=({bw:.3f}m x {bd:.3f}m x {bh:.3f}m)"
    )
    return {
        "meshes": len(meshes),
        "tris": tris,
        "verts": verts,
        "bones": bones,
        "clips": nla_tracks,
        "bbox": (bw, bd, bh),
    }


def setup_studio_render(col_studio, res_x=420, res_y=300):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = res_x
    sc.render.resolution_y = res_y
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False

    # Warm cream storybook paper studio backdrop matching NShapes Style Store!
    if sc.world is None:
        sc.world = bpy.data.worlds.new("StudioWorld")
    sc.world.color = (0.905, 0.840, 0.720)

    # Crisp Workbench studio shading with cavity sculpting relief & texture/diffuse display!
    disp = sc.display
    disp.shading.light = "STUDIO"
    disp.shading.color_type = "TEXTURE"
    disp.shading.show_cavity = True
    disp.shading.cavity_type = "BOTH"
    disp.shading.cavity_ridge_factor = 0.65
    disp.shading.cavity_valley_factor = 0.85
    disp.shading.show_shadows = False
    disp.shading.show_specular_highlight = True

    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"

    cam_data = bpy.data.cameras.new("StudioCamData")
    cam_data.lens = 68.0
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    col_studio.objects.link(cam_obj)
    sc.camera = cam_obj
    return cam_obj


def aim_camera(cam_obj, loc, target, lens=68.0):
    cam_obj.data.lens = lens
    cam_obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()


def set_armature_clip_frame(arm_obj, clip_name, frame_num):
    """Activate a named NLA clip on `arm_obj` (and any shape-key actions on its children) at `frame_num`."""
    if arm_obj is None or not arm_obj.animation_data:
        return
    ad = arm_obj.animation_data
    ad.action = None
    matched = False
    for tr in ad.nla_tracks:
        is_hit = (tr.name == clip_name) or any(st.name == clip_name or (st.action and st.action.name == clip_name) for st in tr.strips)
        tr.mute = not is_hit
        if is_hit:
            matched = True
    # Also match shape key NLA tracks on children (for CheekPuff during `hurt`!)
    for obj in arm_obj.children:
        if obj.type == "MESH" and obj.data.shape_keys and obj.data.shape_keys.animation_data:
            sk_ad = obj.data.shape_keys.animation_data
            sk_ad.action = None
            for tr in sk_ad.nla_tracks:
                is_hit = (tr.name == clip_name) or any(st.name == clip_name for st in tr.strips)
                tr.mute = not is_hit
    bpy.context.scene.frame_set(frame_num)
    bpy.context.view_layer.update()
    return matched


def reset_armature_to_neutral(arm_obj):
    if arm_obj is None or not arm_obj.animation_data:
        return
    set_armature_clip_frame(arm_obj, "neutral", 1)


def sync_workbench_material_colors(objs):
    """Ensure imported GLB materials reflect their true base color in Workbench (ignoring SmoothNormal COLOR_0 multiply!)."""
    for obj in objs:
        if obj.type != "MESH":
            continue
        for mat in obj.data.materials:
            if not mat or not mat.node_tree:
                continue
            nodes = mat.node_tree.nodes
            bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            base_in = bsdf.inputs["Base Color"]
            col = list(base_in.default_value)
            # If glTF importer wired a Mix(COLOR_0 * color) node into Base Color, read the non-vcol color/tex directly!
            if base_in.is_linked:
                src = base_in.links[0].from_node
                if src.type == "MIX" and src.data_type == "RGBA":
                    for inp in (src.inputs.get("A"), src.inputs.get("B")):
                        if inp and not inp.is_linked:
                            col = list(inp.default_value)
                        elif inp and inp.is_linked and inp.links[0].from_node.type == "TEX_IMAGE":
                            mat.node_tree.links.new(inp.links[0].from_socket, base_in)
                            break
                elif src.type == "TEX_IMAGE":
                    pass
            mat.diffuse_color = (col[0], col[1], col[2], 1.0)


def build_axolotl_into_scene():
    """Invoke `build_axolotl_3d.py` functions directly to sculpt Axolotl + add continuous SculptBlockout shape keys."""
    import build_axolotl_3d as axo

    axo.clear_scene()
    tmp_body_tex = os.path.join(tempfile.gettempdir(), "axolotl_recon_body_spots.png")
    axo.generate_body_spot_texture(tmp_body_tex)

    mat_head = axo.make_toon_material("Mat_Axolotl_Head", "#FAD2D0")
    mat_body = axo.make_toon_material("Mat_Axolotl_Body", "#FAD2D0", tmp_body_tex)
    mat_gill_fin = axo.make_toon_material("Mat_Axolotl_GillFin", "#F18376")
    mat_gill_stalk = axo.make_toon_material("Mat_Axolotl_GillStalk", "#FCE5DE")
    mat_tail_core = axo.make_toon_material("Mat_Axolotl_TailCore", "#FAD2D0")
    mat_tail_fin = axo.make_toon_material("Mat_Axolotl_TailFin", "#F18376")
    mat_face = axo.make_toon_material("Mat_Axolotl_FaceDecal", "#FFFFFF")
    for m, hx in [
        (mat_head, "#FAD2D0"), (mat_body, "#FAD2D0"), (mat_gill_fin, "#F18376"),
        (mat_gill_stalk, "#FCE5DE"), (mat_tail_core, "#FAD2D0"), (mat_tail_fin, "#F18376"),
        (mat_face, "#FFFFFF"),
    ]:
        m.diffuse_color = hex_to_rgba_linear(hx)

    head_obj, face_obj = axo.build_head_and_face_decal(mat_head, mat_face)
    body_obj, arm_l_obj, arm_r_obj, arm_joints = axo.build_organic_body_and_arms(mat_body)
    gill_fin_obj, gill_stalk_obj, fin_wmap, stalk_wmap, gill_bones = axo.build_all_gills(
        mat_gill_fin, mat_gill_stalk
    )
    tail_core_obj, tail_fin_obj, core_umap, fin_umap, tail_joints = axo.build_tail(
        mat_tail_core, mat_tail_fin
    )

    # Add continuous SculptBlockout shape keys on Axolotl_Head & Axolotl_Body for visible continuous deformation!
    sk_hb = head_obj.shape_key_add(name="SculptBlockout", from_mix=False)
    hc = Vector((0.0, -0.020, 1.084))
    for i, v in enumerate(head_obj.data.vertices):
        d = v.co - hc
        dn = d.normalized() if d.length > 1e-5 else Vector((0, 0, 1))
        sk_hb.data[i].co = hc + Vector((dn.x * 0.44, dn.y * 0.37, dn.z * 0.36))
    sk_hb.value = 0.0

    body_obj.shape_key_add(name="Basis", from_mix=False)
    sk_bb = body_obj.shape_key_add(name="SculptBlockout", from_mix=False)
    bc = Vector((0.0, -0.015, 0.40))
    for i, v in enumerate(body_obj.data.vertices):
        d = v.co - bc
        dn = d.normalized() if d.length > 1e-5 else Vector((0, 0, 1))
        sk_bb.data[i].co = Vector((dn.x * 0.41, -0.015 + dn.y * 0.35, max(0.004, 0.40 + dn.z * 0.39)))
    sk_bb.value = 0.0

    arm_obj = axo.build_armature_and_skin(
        head_obj, face_obj, body_obj, arm_l_obj, arm_r_obj, arm_joints,
        gill_fin_obj, gill_stalk_obj, fin_wmap, stalk_wmap, gill_bones,
        tail_core_obj, tail_fin_obj, core_umap, fin_umap, tail_joints,
    )
    axo.build_animations(arm_obj, head_obj, face_obj, body_obj)
    return arm_obj


def reconstruct_species(species_id, ref_glb_dir, ref_img_dir, out_glb_dir, out_blend_dir, out_sheet_dir, builders):
    slug = slug_for(species_id)
    ref_glb_path = os.path.join(ref_glb_dir, f"{slug}-blender.glb")
    ref_img_path = os.path.join(ref_img_dir, f"{species_id}.png")
    out_glb_path = os.path.join(out_glb_dir, f"{slug}-blender.glb")
    out_blend_path = os.path.join(out_blend_dir, f"{slug}.blend")
    out_sheet_path = os.path.join(out_sheet_dir, f"recon_{species_id}.png")

    print(f"\n==================== RECONSTRUCTING: {species_id.upper()} ====================")

    # 1. Build brand-new sculpted reconstruction in clean scene first (so builders' clear_scene() runs cleanly!)
    if species_id == "axolotl":
        recon_arm = build_axolotl_into_scene()
    else:
        # Call species builder with export skipped (we export ONLY 02_Reconstruction cleanly at the end!)
        builders[species_id](None)
        recon_arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)

    assert recon_arm is not None, f"Builder for {species_id} produced no armature!"
    recon_objs = list(bpy.data.objects)

    # Organize reconstruction cleanly inside `02_Reconstruction` collection!
    col_ref = get_or_create_collection("01_Reference")
    col_recon = get_or_create_collection("02_Reconstruction")
    col_studio = get_or_create_collection("00_Studio")

    move_objects_to_collection(recon_objs, col_recon)

    # Create parent pivot for `02_Reconstruction` (placed on RIGHT at X = +0.84)
    recon_pivot = bpy.data.objects.new("Recon_Pivot", None)
    recon_pivot.empty_display_type = "PLAIN_AXES"
    recon_pivot.empty_display_size = 0.25
    recon_pivot.location = Vector((+0.84, 0.0, 0.0))
    col_recon.objects.link(recon_pivot)
    for o in recon_objs:
        if o.parent is None:
            o.parent = recon_pivot

    # 2. Import Reference 3D GLB + Calibrated Canonical 2D Image Plane into `01_Reference` (LEFT, X = -0.84)
    pre_import = set(bpy.data.objects)
    ref_arm = None
    ref_objs = []
    if os.path.exists(ref_glb_path):
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(ref_glb_path))
        # Strip Blender glTF importer's helper `Icosphere` custom bone shape & `glTF_not_exported` trash!
        for helper_col_name in ("glTF_not_exported",):
            if helper_col_name in bpy.data.collections:
                hcol = bpy.data.collections[helper_col_name]
                for ho in list(hcol.objects):
                    bpy.data.objects.remove(ho, do_unlink=True)
                bpy.data.collections.remove(hcol)
        for o in list(bpy.data.objects):
            if o not in pre_import and o.name.startswith("Icosphere"):
                bpy.data.objects.remove(o, do_unlink=True)

        ref_objs = [o for o in bpy.data.objects if o not in pre_import]
        move_objects_to_collection(ref_objs, col_ref)
        sync_workbench_material_colors(ref_objs)
        ref_arm = next((o for o in ref_objs if o.type == "ARMATURE"), None)

    ref_pivot = bpy.data.objects.new("Ref_Pivot", None)
    ref_pivot.empty_display_type = "PLAIN_AXES"
    ref_pivot.empty_display_size = 0.25
    ref_pivot.location = Vector((-0.84, 0.0, 0.0))
    col_ref.objects.link(ref_pivot)
    for o in ref_objs:
        if o.parent is None:
            o.parent = ref_pivot

    # Calibrated 2D Reference Image Plane standing cleanly on the left (`01_Reference`):
    # When sculpting a brand-new species from a 2D Doc Reference (no prior 3D GLB), center the
    # calibrated 2D Reference Image right at Ref_Pivot `(0, 0, 0.78)` so LEFT = Doc Art, RIGHT = 3D Sculpt!
    has_ref_3d = len(ref_objs) > 0
    ref_plane = make_image_plane(
        f"Ref_2D_{species_id}",
        ref_img_path,
        width=1.42 if not has_ref_3d else 1.22,
        height=1.42 if not has_ref_3d else 1.22,
        location=(0.0, 0.0, 0.76) if not has_ref_3d else (-0.92, 0.10, 0.78),
        col=col_ref,
    )
    ref_plane.parent = ref_pivot

    # Hide FaceDecal flat alpha plane during Workbench clay/color captures (FaceDecal uses Three.js dynamic CanvasTexture!)
    for o in list(ref_objs) + list(recon_objs):
        if "FaceDecal" in o.name:
            o.hide_render = True
            o.hide_viewport = False

    # Inspect Reference vs Reconstruction metrics!
    ref_metrics = inspect_collection_metrics(ref_objs, f"REF:{species_id}")
    recon_metrics = inspect_collection_metrics(recon_objs, f"RECON:{species_id}")

    # 3. Studio Setup & Gray Clay Continuous Deformation Showcase
    cam = setup_studio_render(col_studio, res_x=420, res_y=300)
    gray_clay = make_gray_clay_material()

    # Save final materials for every mesh in `02_Reconstruction` so we sculpt in pure gray clay first,
    # then apply local color once the gray sculpt is complete!
    recon_meshes = [o for o in recon_objs if o.type == "MESH" and "FaceDecal" not in o.name]
    saved_materials = {}
    for m in recon_meshes:
        saved_materials[m] = list(m.data.materials)

    # Secondary feature meshes that emerge cleanly during continuous sculpting stages
    core_names = {"Char_Head", "Char_Body", "Axolotl_Head", "Axolotl_Body"}
    limb_names = {"Char_Arm_L", "Char_Arm_R", "Axolotl_Arm_L", "Axolotl_Arm_R"}
    ear_tail_names = {"Char_Ear_L", "Char_Ear_R", "Char_Tail", "Char_TailTip", "Axolotl_Gills_Fin", "Axolotl_Gills_Stalk", "Axolotl_Tail_Core", "Axolotl_Tail_Fin"}
    detail_meshes = [m for m in recon_meshes if m.name not in core_names and m.name not in limb_names and m.name not in ear_tail_names]
    primary_feature_meshes = [m for m in recon_meshes if m.name in ear_tail_names]

    def apply_gray_clay():
        for m in recon_meshes:
            m.data.materials.clear()
            m.data.materials.append(gray_clay)

    def restore_local_colors():
        for m, mats in saved_materials.items():
            m.data.materials.clear()
            for mat in mats:
                m.data.materials.append(mat)

    def set_sculpt_progress(t_val):
        """Continuously deform head/body via `SculptBlockout` (1-t) & progressively reveal sculpted species anatomy!"""
        block_val = max(0.0, min(1.0, 1.0 - t_val))
        for m in recon_meshes:
            if m.data.shape_keys and "SculptBlockout" in m.data.shape_keys.key_blocks:
                m.data.shape_keys.key_blocks["SculptBlockout"].value = block_val
        for m in primary_feature_meshes:
            m.hide_render = (t_val < 0.35)
        for m in detail_meshes:
            m.hide_render = (t_val < 0.85)
        bpy.context.view_layer.update()

    def set_turn_yaw(deg):
        rad = math.radians(deg)
        ref_pivot.rotation_euler = Euler((0.0, 0.0, rad if has_ref_3d else 0.0), "XYZ")
        recon_pivot.rotation_euler = Euler((0.0, 0.0, rad), "XYZ")
        ref_plane.hide_render = (abs(deg) > 1.0) if has_ref_3d else False
        bpy.context.view_layer.update()

    tmp_dir = tempfile.mkdtemp(prefix=f"recon_{species_id}_")
    panels = []

    def snap(key, label):
        path = os.path.join(tmp_dir, f"{key}.png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        panels.append((label, path))

    def snap_split_closeup(key, label, z_focus, dist, yaw_deg=24.0):
        """Render synchronized split close-ups centered independently on LEFT Ref (-0.84) & RIGHT Recon (+0.84)!"""
        import subprocess
        sc = bpy.context.scene
        orig_rx, orig_ry = sc.render.resolution_x, sc.render.resolution_y
        sc.render.resolution_x = orig_rx // 2
        sc.render.resolution_y = orig_ry
        set_turn_yaw(yaw_deg)
        ref_plane.hide_render = has_ref_3d
        bpy.context.view_layer.update()
        p_l = os.path.join(tmp_dir, f"{key}_L.png")
        p_r = os.path.join(tmp_dir, f"{key}_R.png")
        p_out = os.path.join(tmp_dir, f"{key}.png")
        aim_camera(cam, (-0.84, -dist, z_focus + 0.04), (-0.84, 0.0, z_focus), lens=68.0)
        sc.render.filepath = p_l
        bpy.ops.render.render(write_still=True)
        aim_camera(cam, (+0.84, -dist, z_focus + 0.04), (+0.84, 0.0, z_focus), lens=68.0)
        sc.render.filepath = p_r
        bpy.ops.render.render(write_still=True)
        sc.render.resolution_x = orig_rx
        sc.render.resolution_y = orig_ry
        subprocess.run([
            "python3", "-c",
            "from PIL import Image; import sys; "
            "l, r = Image.open(sys.argv[1]), Image.open(sys.argv[2]); "
            "c = Image.new('RGB', (l.width + r.width, l.height)); "
            "c.paste(l, (0, 0)); c.paste(r, (l.width, 0)); c.save(sys.argv[3])",
            p_l, p_r, p_out,
        ], check=True)
        panels.append((label, p_out))

    # Ensure both rigs start cleanly in neutral frame 1
    reset_armature_to_neutral(ref_arm)
    reset_armature_to_neutral(recon_arm)

    # --- ROW 1: Continuous Gray Sculpt Deformation + Synchronized Split Feature Close-Up ---
    apply_gray_clay()
    set_turn_yaw(0.0)
    aim_camera(cam, (-0.18, -5.85, 0.88), (-0.18, 0.0, 0.82), lens=56.0)

    # Frame 1: Blockout (t = 0.0)
    set_sculpt_progress(0.0)
    snap("01_blockout", "1. BLOCKOUT (GRAY t=0.0)")

    # Frame 2: Mid Continuous Deformation (t = 0.50)
    set_sculpt_progress(0.50)
    snap("02_mid_sculpt", "2. DEFORM SCULPT (t=0.5)")

    # Frame 3: Final Gray Sculpt (t = 1.0)
    set_sculpt_progress(1.0)
    snap("03_final_gray", "3. FINAL GRAY SCULPT (t=1.0)")

    # Frame 4: Synchronized Split Feature Close-Up (independent tight lock on LEFT Ref & RIGHT Recon!)
    cu = SPECIES_CLOSEUP_META.get(species_id, {"z": 1.02, "dist": 2.45, "label": "FEATURE CLOSE-UP"})
    snap_split_closeup("04_closeup", f"4. CLOSE-UP: {cu['label']}", cu["z"], cu["dist"], yaw_deg=24.0)

    # --- ROW 2: Matching Multi-Angle Silhouette Check (Front / 3/4 / Side / Back, Gray Clay) ---
    aim_camera(cam, (0.0, -5.15, 0.88), (0.0, 0.0, 0.82), lens=62.0)
    set_turn_yaw(0.0)
    ref_plane.hide_render = has_ref_3d
    bpy.context.view_layer.update()
    snap("05_front_gray", "5. FRONT 0° (REF vs GRAY)")

    set_turn_yaw(35.0)
    snap("06_34_gray", "6. 3/4 +35° (REF vs GRAY)")

    set_turn_yaw(90.0)
    snap("07_side_gray", "7. SIDE +90° (REF vs GRAY)")

    set_turn_yaw(180.0)
    snap("08_back_gray", "8. BACK 180° (REF vs GRAY)")

    # --- ROW 3: Local Color Application + Same-Frame Rig & Weight Pose Verification ---
    restore_local_colors()
    set_turn_yaw(0.0)
    ref_plane.hide_render = False
    aim_camera(cam, (-0.18 if has_ref_3d else 0.0, -5.85 if has_ref_3d else -5.25, 0.88), (-0.18 if has_ref_3d else 0.0, 0.0, 0.82), lens=56.0 if has_ref_3d else 60.0)
    snap("09_color_front", "9. LOCAL COLOR (REF vs RECON)")

    set_turn_yaw(35.0)
    aim_camera(cam, (0.0, -5.15, 0.88), (0.0, 0.0, 0.82), lens=62.0)
    snap("10_color_34", "10. LOCAL COLOR (3/4 +35°)")

    # Same-frame Pose Check: CHEER peak (frame 31)
    set_turn_yaw(0.0)
    ref_plane.hide_render = has_ref_3d
    set_armature_clip_frame(ref_arm, "cheer", 31)
    set_armature_clip_frame(recon_arm, "cheer", 31)
    aim_camera(cam, (0.0, -5.35, 0.94), (0.0, 0.0, 0.88), lens=60.0)
    snap("11_pose_cheer", "11. POSE MATCH: CHEER (f=31)")

    # Same-frame Pose Check: ATTACK lunge (frame 27)
    set_armature_clip_frame(ref_arm, "attack", 27)
    set_armature_clip_frame(recon_arm, "attack", 27)
    set_turn_yaw(28.0)
    snap("12_pose_attack", "12. POSE MATCH: ATTACK (f=27)")

    # Composite crisp 4x3 Side-by-Side Reconstruction Sheet using PIL!
    os.makedirs(os.path.dirname(os.path.abspath(out_sheet_path)), exist_ok=True)
    compose_sheet(
        species_id,
        panels,
        ref_metrics,
        recon_metrics,
        out_sheet_path,
    )
    shutil.rmtree(tmp_dir, ignore_errors=True)

    # 4. Reset both rigs cleanly to Neutral, put side-by-side layout, pack all images & SAVE EDITABLE `.blend`!
    reset_armature_to_neutral(ref_arm)
    reset_armature_to_neutral(recon_arm)
    set_sculpt_progress(1.0)
    set_turn_yaw(0.0)
    ref_plane.hide_render = False
    for o in list(ref_objs) + list(recon_objs):
        if "FaceDecal" in o.name:
            o.hide_render = False
    aim_camera(cam, (0.0, -5.05, 0.86), (0.0, 0.0, 0.80), lens=64.0)

    os.makedirs(os.path.dirname(os.path.abspath(out_blend_path)), exist_ok=True)
    try:
        bpy.ops.file.pack_all()
    except Exception as exc:
        print(f"[Recon] Note pack_all warning: {exc}")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(out_blend_path), compress=True)
    blend_kb = os.path.getsize(os.path.abspath(out_blend_path)) / 1024.0
    print(f"[Recon] Saved editable .blend -> {out_blend_path} ({blend_kb:.1f} KB)")

    # 5. Center `02_Reconstruction` cleanly at origin (unparented from Recon_Pivot) and export ONLY `02_Reconstruction` GLB!
    # Remove `SculptBlockout` before GLB export so runtime morphTarget indices match `CheekPuff` = index 0 cleanly!
    for m in recon_meshes:
        if m.data.shape_keys and "SculptBlockout" in m.data.shape_keys.key_blocks:
            sk = m.data.shape_keys.key_blocks["SculptBlockout"]
            m.shape_key_remove(sk)
            # If Basis is the only key left (e.g. Char_Body), remove Basis so body stays zero-morph lightweight!
            if len(m.data.shape_keys.key_blocks) == 1:
                m.shape_key_remove(m.data.shape_keys.key_blocks[0])

    # Unparent recon top-level objects from Recon_Pivot and place cleanly at origin (0, 0, 0)
    for o in recon_objs:
        if o.parent == recon_pivot:
            o.parent = None
            o.location = Vector((0.0, 0.0, 0.0))
            o.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    for o in recon_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = recon_arm
    export_character_glb(out_glb_path, use_selection=True)
    return out_sheet_path, out_blend_path, out_glb_path


def compose_sheet(species_id, panels, ref_m, recon_m, out_path):
    """Assemble the 4x3 side-by-side verification sheet cleanly using Blender's bundled or system PIL/PNG."""
    # Use subprocess with system python3 PIL (guaranteed installed on macOS host)
    import json
    import subprocess

    payload = json.dumps({
        "species": species_id,
        "panels": panels,
        "ref_tris": ref_m["tris"],
        "recon_tris": recon_m["tris"],
        "bones": recon_m["bones"],
        "clips": recon_m["clips"],
        "out_path": os.path.abspath(out_path),
    })
    py_code = """
import json, sys
from PIL import Image, ImageDraw

d = json.loads(sys.argv[1])
panels = d["panels"]
cw, ch = 420, 300
cols, rows = 4, 3
hdr = 34
canvas = Image.new("RGB", (cols * cw, hdr + rows * ch), (35, 26, 22))
draw = ImageDraw.Draw(canvas)
draw.text(
    (12, 10),
    f"BLENDER RECONSTRUCTION: {d['species'].upper()}  |  LEFT: 01_Reference ({d['ref_tris']} tris)  ->  RIGHT: 02_Reconstruction ({d['recon_tris']} tris, {d['bones']} bones, {d['clips']} clips)",
    fill=(255, 245, 228),
)
for idx, (label, path) in enumerate(panels):
    im = Image.open(path).convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
    c, r = idx % cols, idx // cols
    ox, oy = c * cw, hdr + r * ch
    canvas.paste(im, (ox, oy))
    # Subtle center vertical divider separating LEFT (Ref) and RIGHT (Recon)
    draw.line([ox + cw // 2, oy + 22, ox + cw // 2, oy + ch - 4], fill=(185, 165, 140), width=1)
    draw.rectangle([ox, oy, ox + cw, oy + 22], fill=(28, 22, 24))
    draw.text((ox + 8, oy + 5), label, fill=(255, 248, 232))
    draw.text((ox + 8, oy + ch - 16), "REF", fill=(110, 82, 66))
    draw.text((ox + cw - 48, oy + ch - 16), "RECON", fill=(110, 82, 66))
    draw.rectangle([ox, oy, ox + cw - 1, oy + ch - 1], outline=(58, 44, 38), width=1)
canvas.save(d["out_path"])
print("[Recon] Saved 12-panel side-by-side sheet ->", d["out_path"])
"""
    subprocess.run(["python3", "-c", py_code, payload], check=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--species", default="all")
    parser.add_argument("--ref-glb-dir", required=True)
    parser.add_argument("--ref-img-dir", required=True)
    parser.add_argument("--out-glb-dir", default="assets/3d")
    parser.add_argument("--out-blend-dir", default="assets/3d/blend")
    parser.add_argument("--sheet-dir", required=True)
    args = parser.parse_args(argv)

    builders = load_species_builders()
    groups = {
        "all": ALL_14,
        "classic": CLASSIC_SIX,
        "adventure_a": ADVENTURE_A,
        "adventure_b": ADVENTURE_B,
    }
    if args.species in groups:
        targets = groups[args.species]
    else:
        targets = [s.strip() for s in args.species.split(",") if s.strip()]

    for sp in targets:
        if sp != "axolotl" and sp not in builders:
            raise ValueError(f"Unknown species: {sp}")
        reconstruct_species(
            sp,
            args.ref_glb_dir,
            args.ref_img_dir,
            args.out_glb_dir,
            args.out_blend_dir,
            args.sheet_dir,
            builders,
        )
    print(f"\n[Recon] Completed side-by-side reconstruction for {len(targets)} character(s)!")


if __name__ == "__main__":
    main()
