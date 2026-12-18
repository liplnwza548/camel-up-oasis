#!/usr/bin/env python3
"""
Sculpt and export 4 watertight, low-poly, game-ready 3D .glb assets for
Camel Up 2nd Edition — Egyptian Oasis Tabletop Diorama (Blender 3.4.1).

Usage:
    /usr/bin/blender -b --python-exit-code 1 -P scripts/sculpt_oasis_assets.py -- --out /tmp/oasis_glb
"""

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, base_color, roughness=0.55, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def create_mesh_obj(name, bm, mat=None, smooth=True, auto_smooth_deg=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    if mat is not None:
        obj.data.materials.append(mat)

    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    if auto_smooth_deg is not None:
        mesh.use_auto_smooth = True
        mesh.auto_smooth_angle = math.radians(auto_smooth_deg)

    return obj


def apply_cylindrical_uvs(obj, scale_u=1.0, scale_v=1.0):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            ang = math.atan2(co.z - 0.5, co.x) / math.tau + 0.5
            loop[uv_layer].uv = (co.y * scale_u + 0.5, ang * scale_v)
    bm.to_mesh(mesh)
    bm.free()


def apply_box_uvs(obj, scale=1.0):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def ground_objects(objects):
    min_z = 1e9
    for obj in objects:
        for v in obj.data.vertices:
            wz = (obj.matrix_world @ v.co).z
            if wz < min_z:
                min_z = wz
    if abs(min_z) > 1e-6:
        for obj in objects:
            for v in obj.data.vertices:
                v.co.z -= min_z
            obj.data.update()


def export_selected_glb(objects, filepath):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]

    abs_path = os.path.abspath(filepath)
    os.makedirs(os.path.dirname(abs_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=abs_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    return abs_path


def measure_objects(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total_tris = 0
    min_b = Vector((1e9, 1e9, 1e9))
    max_b = Vector((-1e9, -1e9, -1e9))

    for obj in objects:
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        total_tris += len(mesh.loop_triangles)
        for v in mesh.vertices:
            w = obj.matrix_world @ v.co
            min_b.x = min(min_b.x, w.x)
            min_b.y = min(min_b.y, w.y)
            min_b.z = min(min_b.z, w.z)
            max_b.x = max(max_b.x, w.x)
            max_b.y = max(max_b.y, w.y)
            max_b.z = max(max_b.z, w.z)
        eval_obj.to_mesh_clear()

    gltf_min = (min_b.x, min_b.z, -max_b.y)
    gltf_max = (max_b.x, max_b.z, -min_b.y)
    gltf_size = (
        gltf_max[0] - gltf_min[0],
        gltf_max[1] - gltf_min[1],
        gltf_max[2] - gltf_min[2],
    )
    return total_tris, gltf_min, gltf_max, gltf_size


def build_camel(out_dir):
    clear_scene()
    mat_wood = make_material("CamelWood", (0.76, 0.52, 0.24), roughness=0.45, metallic=0.02)
    mat_saddle = make_material("CamelSaddle", (0.85, 0.24, 0.18), roughness=0.72, metallic=0.05)

    spine = [
        (0.41, 0.56, 0.105, 0.085, 0.095),
        (0.35, 0.57, 0.175, 0.135, 0.155),
        (0.24, 0.56, 0.205, 0.165, 0.185),
        (0.12, 0.59, 0.215, 0.225, 0.180),
        (0.00, 0.62, 0.220, 0.275, 0.170),
        (-0.11, 0.58, 0.210, 0.205, 0.180),
        (-0.22, 0.55, 0.205, 0.155, 0.195),
        (-0.31, 0.54, 0.165, 0.130, 0.155),
        (-0.38, 0.56, 0.110, 0.100, 0.105),
        (-0.42, 0.69, 0.092, 0.088, 0.088),
        (-0.40, 0.84, 0.088, 0.085, 0.085),
        (-0.39, 0.96, 0.112, 0.098, 0.088),
        (-0.48, 0.95, 0.102, 0.085, 0.082),
        (-0.56, 0.92, 0.080, 0.068, 0.068),
        (-0.61, 0.90, 0.056, 0.048, 0.050),
    ]

    bm = bmesh.new()
    crease_layer = bm.edges.layers.crease.verify()

    ring_offsets = [
        (0.0, 1.0, True),
        (0.72, 0.68, True),
        (1.0, 0.0, True),
        (0.76, -0.76, False),
        (0.0, -1.0, False),
        (-0.76, -0.76, False),
        (-1.0, 0.0, True),
        (-0.72, 0.68, True),
    ]

    ring_verts = []
    for (yc, zc, rx, rz_top, rz_bot) in spine:
        ring = []
        for ox, oz, is_top in ring_offsets:
            rz = rz_top if is_top else rz_bot
            ring.append(bm.verts.new((ox * rx, yc, zc + oz * rz)))
        ring_verts.append(ring)

    for i in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[i], ring_verts[i + 1]
        for j in range(8):
            jn = (j + 1) % 8
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    def cap_ring_quads(ring, flip=False):
        quads = [
            (ring[7], ring[0], ring[1], ring[2]),
            (ring[6], ring[7], ring[2], ring[3]),
            (ring[5], ring[6], ring[3], ring[4]),
        ]
        out = []
        for vs in quads:
            out.append(bm.faces.new(tuple(reversed(vs)) if flip else vs))
        return out

    rear_caps = cap_ring_quads(ring_verts[0], flip=True)
    cap_ring_quads(ring_verts[-1], flip=False)
    bm.faces.ensure_lookup_table()

    def find_face(vset):
        vset = set(vset)
        for f in bm.faces:
            if set(f.verts) == vset:
                return f
        return None

    leg_specs = [
        (1, 2, 2, 3, +1.0, 0.27),
        (1, 2, 5, 6, -1.0, 0.27),
        (5, 6, 2, 3, +1.0, -0.21),
        (5, 6, 5, 6, -1.0, -0.21),
    ]

    for ra, rb, j0, j1, xs, y_foot in leg_specs:
        f = find_face((ring_verts[ra][j0], ring_verts[ra][j1],
                       ring_verts[rb][j1], ring_verts[rb][j0]))
        if f is None:
            continue
        levels = [
            (0.32, 0.160, 0.064, 0.068),
            (0.13, 0.150, 0.054, 0.058),
            (0.00, 0.160, 0.062, 0.072),
        ]
        cur_face = f
        for z_target, x_center, half_x, half_y in levels:
            ret = bmesh.ops.extrude_discrete_faces(bm, faces=[cur_face])
            nf = ret["faces"][0]
            fc = sum((v.co for v in nf.verts), Vector()) / 4.0
            for v in nf.verts:
                dx = 1.0 if (v.co.x - fc.x) >= 0 else -1.0
                dy = 1.0 if (v.co.y - fc.y) >= 0 else -1.0
                v.co.x = xs * x_center + dx * half_x
                v.co.y = y_foot + dy * half_y
                v.co.z = z_target
            cur_face = nf
        for e in cur_face.edges:
            e[crease_layer] = 0.85

    for ra, rb, j0, j1, xs in ((10, 11, 0, 1, +1.0), (10, 11, 7, 0, -1.0)):
        f = find_face((ring_verts[ra][j0], ring_verts[ra][j1],
                       ring_verts[rb][j1], ring_verts[rb][j0]))
        if f is None:
            continue
        ret1 = bmesh.ops.extrude_discrete_faces(bm, faces=[f])
        f1 = ret1["faces"][0]
        c1 = sum((v.co for v in f1.verts), Vector()) / 4.0
        for v in f1.verts:
            v.co = c1.lerp(v.co, 0.58) + Vector((xs * 0.042, 0.032, 0.052))
        ret2 = bmesh.ops.extrude_discrete_faces(bm, faces=[f1])
        f2 = ret2["faces"][0]
        c2 = sum((v.co for v in f2.verts), Vector()) / 4.0
        for v in f2.verts:
            v.co = c2.lerp(v.co, 0.45) + Vector((xs * 0.022, 0.022, 0.022))

    cur_tf = rear_caps[1]
    for delta, shrink in (
        (Vector((0.0, 0.055, -0.020)), 0.48),
        (Vector((0.0, 0.045, -0.065)), 0.56),
        (Vector((0.0, 0.018, -0.065)), 0.42),
    ):
        ret = bmesh.ops.extrude_discrete_faces(bm, faces=[cur_tf])
        nf = ret["faces"][0]
        c = sum((v.co for v in nf.verts), Vector()) / 4.0
        for v in nf.verts:
            v.co = c.lerp(v.co, shrink) + delta
        cur_tf = nf

    for r_idx in (3, 4):
        ring_verts[r_idx][4].co.z = 0.41
        ring_verts[r_idx][3].co.z = 0.44
        ring_verts[r_idx][5].co.z = 0.44

    camel_body = create_mesh_obj("CamelBody", bm, mat=mat_wood, smooth=True)

    subsurf = camel_body.modifiers.new("Subsurf", "SUBSURF")
    subsurf.levels = 1
    subsurf.render_levels = 1
    bpy.context.view_layer.objects.active = camel_body
    bpy.ops.object.modifier_apply(modifier="Subsurf")

    bm_post = bmesh.new()
    bm_post.from_mesh(camel_body.data)
    min_z = min(v.co.z for v in bm_post.verts)
    for v in bm_post.verts:
        v.co.z -= min_z
        if v.co.z < 0.010:
            v.co.z = 0.0
    ys = [v.co.y for v in bm_post.verts]
    y_mid = 0.5 * (min(ys) + max(ys))
    for v in bm_post.verts:
        v.co.y -= y_mid
    bmesh.ops.recalc_face_normals(bm_post, faces=bm_post.faces)
    bm_post.to_mesh(camel_body.data)
    bm_post.free()

    apply_cylindrical_uvs(camel_body, scale_u=1.1, scale_v=1.0)

    bm_s = bmesh.new()
    uv_layer = bm_s.loops.layers.uv.verify()

    nu = 8
    nv = 12
    y_start = -0.19 - y_mid
    y_end = 0.21 - y_mid

    grid_verts = []
    for iu in range(nu + 1):
        u = iu / nu
        y = y_start + u * (y_end - y_start)
        row = []
        for iv in range(nv + 1):
            v = iv / nv
            ang = (v - 0.5) * math.radians(220.0)
            hump_bell = math.exp(-((u - 0.52) / 0.36) ** 2)
            rz = 0.165 + 0.135 * hump_bell
            rx = 0.23
            zc = 0.58 + 0.025 * hump_bell
            x = math.sin(ang) * rx
            z = zc + math.cos(ang) * rz
            if iv in (0, nv):
                z -= 0.014 * math.sin(u * math.pi * 4.0) ** 2
            vert = bm_s.verts.new((x, y, z))
            row.append((vert, u, v))
        grid_verts.append(row)

    for iu in range(nu):
        for iv in range(nv):
            v00, u00, w00 = grid_verts[iu][iv]
            v10, u10, w10 = grid_verts[iu + 1][iv]
            v11, u11, w11 = grid_verts[iu + 1][iv + 1]
            v01, u01, w01 = grid_verts[iu][iv + 1]
            f = bm_s.faces.new((v00, v10, v11, v01))
            f.loops[0][uv_layer].uv = (u00, w00)
            f.loops[1][uv_layer].uv = (u10, w10)
            f.loops[2][uv_layer].uv = (u11, w11)
            f.loops[3][uv_layer].uv = (u01, w01)

    camel_saddle = create_mesh_obj("CamelSaddle", bm_s, mat=mat_saddle, smooth=True)

    sw = camel_saddle.modifiers.new("Shrinkwrap", "SHRINKWRAP")
    sw.target = camel_body
    sw.wrap_method = "NEAREST_SURFACEPOINT"
    sw.wrap_mode = "ABOVE_SURFACE"
    sw.offset = 0.014

    sm = camel_saddle.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.45
    sm.iterations = 3

    sol = camel_saddle.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.020
    sol.offset = 1.0
    sol.use_rim = True

    bpy.context.view_layer.objects.active = camel_saddle
    for mod_name in ("Shrinkwrap", "Smooth", "Solidify"):
        bpy.ops.object.modifier_apply(modifier=mod_name)

    bm_rim = bmesh.new()
    bm_rim.from_mesh(camel_saddle.data)
    min_sz = min(v.co.z for v in bm_rim.verts)
    for v in bm_rim.verts:
        if v.co.z < min_sz + 0.035:
            v.co.x *= 1.035
    bmesh.ops.recalc_face_normals(bm_rim, faces=bm_rim.faces)
    bm_rim.to_mesh(camel_saddle.data)
    bm_rim.free()

    objs = [camel_body, camel_saddle]
    out_path = export_selected_glb(objs, os.path.join(out_dir, "camel.glb"))
    stats = measure_objects(objs)
    return out_path, stats


def add_box(bm, center, size, bevel_width=0.0, mat_idx=0):
    cx, cy, cz = center
    sx, sy, sz = size
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    for v in verts:
        v.co.x = v.co.x * sx + cx
        v.co.y = v.co.y * sy + cy
        v.co.z = v.co.z * sz + cz

    vset = set(verts)
    box_faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    for f in box_faces:
        f.material_index = mat_idx

    if bevel_width > 0.0:
        box_edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        res = bmesh.ops.bevel(
            bm,
            geom=box_edges,
            offset=bevel_width,
            segments=1,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
        for f in res.get("faces", []):
            f.material_index = mat_idx


def add_pyramid_frustum(bm, z_bot, z_top, w_bot, w_top, mat_idx=0, bevel_top=True):
    hb = w_bot * 0.5
    ht = w_top * 0.5
    vb = [
        bm.verts.new((-hb, -hb, z_bot)),
        bm.verts.new((+hb, -hb, z_bot)),
        bm.verts.new((+hb, +hb, z_bot)),
        bm.verts.new((-hb, +hb, z_bot)),
    ]
    vt = [
        bm.verts.new((-ht, -ht, z_top)),
        bm.verts.new((+ht, -ht, z_top)),
        bm.verts.new((+ht, +ht, z_top)),
        bm.verts.new((-ht, +ht, z_top)),
    ]
    faces = [
        bm.faces.new((vb[0], vb[3], vb[2], vb[1])),
        bm.faces.new((vt[0], vt[1], vt[2], vt[3])),
    ]
    for i in range(4):
        j = (i + 1) % 4
        faces.append(bm.faces.new((vb[i], vb[j], vt[j], vt[i])))
    for f in faces:
        f.material_index = mat_idx

    if bevel_top:
        vt_set = set(vt)
        top_edges = [e for e in bm.edges if e.verts[0] in vt_set and e.verts[1] in vt_set]
        res = bmesh.ops.bevel(
            bm, geom=top_edges, offset=0.020, segments=1, profile=0.5,
            affect="EDGES", clamp_overlap=True
        )
        for f in res.get("faces", []):
            f.material_index = mat_idx


def build_pyramid(out_dir):
    clear_scene()
    mat_stone = make_material("PyramidStone", (0.83, 0.71, 0.49), roughness=0.78, metallic=0.0)
    mat_recess = make_material("PyramidDarkRecess", (0.14, 0.10, 0.07), roughness=0.92, metallic=0.0)
    mat_gold = make_material("PyramidGoldCap", (0.93, 0.75, 0.26), roughness=0.28, metallic=0.78)

    bm = bmesh.new()

    num_tiers = 8
    tier_h = 0.23
    base_w = 3.20
    top_tier_w = 0.78
    for i in range(num_tiers):
        t0 = i / num_tiers
        w_bot = base_w - t0 * (base_w - top_tier_w)
        w_top = w_bot - 0.06
        z0 = i * tier_h
        z1 = z0 + tier_h
        add_pyramid_frustum(bm, z0, z1, w_bot, w_top, mat_idx=0, bevel_top=True)

    add_pyramid_frustum(bm, 1.842, 1.938, 0.64, 0.58, mat_idx=1, bevel_top=False)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(bm, (sx * 0.275, sy * 0.275, 1.890), (0.115, 0.115, 0.098), mat_idx=0)

    apex_z0, apex_z1 = 1.94, 2.30
    hw = 0.34
    vb = [
        bm.verts.new((-hw, -hw, apex_z0)),
        bm.verts.new((+hw, -hw, apex_z0)),
        bm.verts.new((+hw, +hw, apex_z0)),
        bm.verts.new((-hw, +hw, apex_z0)),
    ]
    v_tip = bm.verts.new((0.0, 0.0, apex_z1))
    for f in (
        bm.faces.new((vb[0], vb[3], vb[2], vb[1])),
        bm.faces.new((vb[0], vb[1], v_tip)),
        bm.faces.new((vb[1], vb[2], v_tip)),
        bm.faces.new((vb[2], vb[3], v_tip)),
        bm.faces.new((vb[3], vb[0], v_tip)),
    ):
        f.material_index = 2

    portal_y = -1.26
    add_box(bm, (-0.34, portal_y, 0.365), (0.18, 0.42, 0.725), mat_idx=0)
    add_box(bm, (+0.34, portal_y, 0.365), (0.18, 0.42, 0.725), mat_idx=0)
    add_box(bm, (0.0, portal_y - 0.02, 0.805), (0.98, 0.50, 0.155), bevel_width=0.018, mat_idx=0)
    add_box(bm, (-0.185, portal_y - 0.03, 0.675), (0.125, 0.34, 0.10), mat_idx=0)
    add_box(bm, (+0.185, portal_y - 0.03, 0.675), (0.125, 0.34, 0.10), mat_idx=0)
    add_box(bm, (0.0, portal_y + 0.12, 0.35), (0.49, 0.30, 0.65), mat_idx=1)

    tray_y = -1.68
    add_box(bm, (0.0, tray_y, 0.0525), (0.68, 0.56, 0.105), mat_idx=0)
    add_box(bm, (-0.295, tray_y, 0.161), (0.09, 0.56, 0.110), mat_idx=0)
    add_box(bm, (+0.295, tray_y, 0.161), (0.09, 0.56, 0.110), mat_idx=0)
    add_box(bm, (0.0, tray_y - 0.235, 0.161), (0.498, 0.09, 0.110), mat_idx=0)

    num_steps = 10
    stair_w = 0.56
    x_start, x_end, z_end = 1.66, 0.72, 1.36
    step_dx = (x_start - x_end) / num_steps
    for s in range(num_steps):
        sx = x_start - (s + 0.5) * step_dx
        sz = (s + 1) * (z_end / num_steps)
        add_box(bm, (sx, 0.0, sz * 0.5), (step_dx - 0.002, stair_w, sz), mat_idx=0)

    for sy in (-1.0, 1.0):
        by = sy * (stair_w * 0.5 + 0.062)
        bw = 0.11
        x0, x1 = x_start + 0.04, x_end - 0.02
        z0_top, z1_top = 0.24, z_end + 0.18
        pts = [
            (x0, by - bw * 0.5, 0.0),
            (x0, by + bw * 0.5, 0.0),
            (x1, by + bw * 0.5, 0.0),
            (x1, by - bw * 0.5, 0.0),
            (x0, by - bw * 0.5, z0_top),
            (x0, by + bw * 0.5, z0_top),
            (x1, by + bw * 0.5, z1_top),
            (x1, by - bw * 0.5, z1_top),
        ]
        vs = [bm.verts.new(p) for p in pts]
        for f in (
            bm.faces.new((vs[0], vs[3], vs[2], vs[1])),
            bm.faces.new((vs[4], vs[5], vs[6], vs[7])),
            bm.faces.new((vs[0], vs[1], vs[5], vs[4])),
            bm.faces.new((vs[2], vs[3], vs[7], vs[6])),
            bm.faces.new((vs[1], vs[2], vs[6], vs[5])),
            bm.faces.new((vs[3], vs[0], vs[4], vs[7])),
        ):
            f.material_index = 0

    corner_d = 1.48
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx, cy = sx * corner_d, sy * corner_d
            add_box(bm, (cx, cy, 0.140), (0.30, 0.30, 0.280), mat_idx=0)
            add_box(bm, (cx, cy, 0.331), (0.22, 0.22, 0.100), mat_idx=0)
            ret = bmesh.ops.create_cone(
                bm,
                cap_ends=True,
                cap_tris=False,
                segments=4,
                radius1=0.080,
                radius2=0.010,
                depth=0.22,
                matrix=Matrix.Translation((cx, cy, 0.492)) @ Matrix.Rotation(math.pi / 4.0, 4, "Z"),
            )
            vset = set(ret["verts"])
            for f in bm.faces:
                if all(v in vset for v in f.verts):
                    f.material_index = 2

    obj = create_mesh_obj("Pyramid", bm, mat=None, smooth=False)
    obj.data.materials.append(mat_stone)
    obj.data.materials.append(mat_recess)
    obj.data.materials.append(mat_gold)
    apply_box_uvs(obj, scale=0.65)
    ground_objects([obj])

    out_path = export_selected_glb([obj], os.path.join(out_dir, "pyramid.glb"))
    stats = measure_objects([obj])
    return out_path, stats


def build_palm(out_dir):
    clear_scene()
    mat_trunk = make_material("PalmTrunk", (0.54, 0.36, 0.21), roughness=0.82, metallic=0.0)
    mat_frond = make_material("PalmFrond", (0.24, 0.56, 0.22), roughness=0.62, metallic=0.0)

    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.verify()

    num_segs = 9
    trunk_h = 2.15
    sides = 7

    def trunk_center(t):
        cx = 0.20 * math.sin(t * math.pi * 0.85)
        cy = -0.09 * (t ** 1.6)
        cz = t * trunk_h
        return Vector((cx, cy, cz))

    def trunk_tangent(t):
        dt = 0.01
        p0 = trunk_center(max(0.0, t - dt))
        p1 = trunk_center(min(1.0, t + dt))
        return (p1 - p0).normalized()

    all_rings = []
    for s in range(num_segs):
        t0 = s / num_segs
        t1 = (s + 1) / num_segs
        r_base = 0.160 * (1.0 - 0.52 * t0)
        r_collar = r_base * 1.13

        for sub_t, rad, v_coord in ((t0, r_base, t0), (t1 - 0.008, r_collar, t1)):
            c = trunk_center(sub_t)
            if s == 0 and sub_t == 0.0:
                quat = Matrix.Identity(3).to_quaternion()
            else:
                tang = trunk_tangent(sub_t)
                quat = Vector((0, 0, 1)).rotation_difference(tang)
            ring = []
            for k in range(sides):
                ang = (k / sides) * math.tau
                local = Vector((math.cos(ang) * rad, math.sin(ang) * rad, 0.0))
                p = c + (quat @ local)
                ring.append((bm_t.verts.new(p), k / sides, v_coord))
            all_rings.append(ring)

    for i in range(len(all_rings) - 1):
        r0, r1 = all_rings[i], all_rings[i + 1]
        for k in range(sides):
            kn = (k + 1) % sides
            f = bm_t.faces.new((r0[k][0], r0[kn][0], r1[kn][0], r1[k][0]))
            f.loops[0][uv_t].uv = (r0[k][1], r0[k][2])
            f.loops[1][uv_t].uv = (r0[kn][1], r0[kn][2])
            f.loops[2][uv_t].uv = (r1[kn][1], r1[kn][2])
            f.loops[3][uv_t].uv = (r1[k][1], r1[k][2])

    bm_t.faces.new(tuple(reversed([v for v, _, _ in all_rings[0]])))
    bm_t.faces.new(tuple([v for v, _, _ in all_rings[-1]]))

    crown_pos = trunk_center(1.0)
    for ci in range(3):
        cang = ci * (math.tau / 3.0) + 0.4
        cpos = crown_pos + Vector((math.cos(cang) * 0.105, math.sin(cang) * 0.105, -0.07))
        bmesh.ops.create_icosphere(
            bm_t, subdivisions=1, radius=0.072, matrix=Matrix.Translation(cpos)
        )

    trunk_obj = create_mesh_obj("PalmTrunk", bm_t, mat=mat_trunk, smooth=True)

    bm_f = bmesh.new()
    uv_f = bm_f.loops.layers.uv.verify()

    frond_configs = []
    for i in range(5):
        az = (i / 5.0) * math.tau + 0.18
        frond_configs.append((az, 1.15, 0.34, 0.48, 0.24, -0.03))
    for i in range(3):
        az = (i / 3.0) * math.tau + 0.72
        frond_configs.append((az, 0.90, 0.54, 0.42, 0.21, +0.05))

    for az, length, lift_z, droop_z, max_half_w, z_off in frond_configs:
        n_len = 6
        rot_m = Matrix.Rotation(az, 4, "Z")
        origin = crown_pos + Vector((0.0, 0.0, z_off))

        stations = []
        for s in range(n_len + 1):
            t = s / n_len
            y_loc = t * length
            z_loc = lift_z * math.sin(t * math.pi * 0.72) - droop_z * (t ** 2.2)

            if t < 0.15:
                w = 0.035 + (t / 0.15) * (max_half_w * 0.55)
            else:
                w = max_half_w * math.sin(((t - 0.05) / 0.95) * math.pi) ** 0.72
            w = max(w, 0.004 if s == n_len else 0.025)

            v_drop = w * 0.44
            thick = 0.022 * (1.0 - 0.65 * t)

            p_top = Vector((0.0, y_loc, z_loc + thick))
            p_right = Vector((+w, y_loc, z_loc - v_drop))
            p_bot = Vector((0.0, y_loc, z_loc - thick * 0.5))
            p_left = Vector((-w, y_loc, z_loc - v_drop))

            ring = []
            for idx_u, p in enumerate((p_left, p_top, p_right, p_bot)):
                wp = origin + (rot_m @ p)
                u_val = (0.0, 0.5, 1.0, 0.5)[idx_u]
                ring.append((bm_f.verts.new(wp), u_val, t))
            stations.append(ring)

        for s in range(n_len):
            r0, r1 = stations[s], stations[s + 1]
            for k in range(4):
                kn = (k + 1) % 4
                f = bm_f.faces.new((r0[k][0], r0[kn][0], r1[kn][0], r1[k][0]))
                f.loops[0][uv_f].uv = (r0[k][1], r0[k][2])
                f.loops[1][uv_f].uv = (r0[kn][1], r0[kn][2])
                f.loops[2][uv_f].uv = (r1[kn][1], r1[kn][2])
                f.loops[3][uv_f].uv = (r1[k][1], r1[k][2])

        bm_f.faces.new((stations[0][3][0], stations[0][2][0], stations[0][1][0], stations[0][0][0]))
        bm_f.faces.new((stations[-1][0][0], stations[-1][1][0], stations[-1][2][0], stations[-1][3][0]))

    frond_obj = create_mesh_obj("PalmFrond", bm_f, mat=mat_frond, smooth=True)

    objs = [trunk_obj, frond_obj]
    ground_objects(objs)
    out_path = export_selected_glb(objs, os.path.join(out_dir, "palm.glb"))
    stats = measure_objects(objs)
    return out_path, stats


def add_lathed_urn(bm, center, scale_r=1.0, scale_h=1.0, tilt_euler=(0.0, 0.0, 0.0), segs=8):
    profile = [
        (0.065, 0.00),
        (0.130, 0.13),
        (0.138, 0.24),
        (0.088, 0.34),
        (0.054, 0.40),
        (0.072, 0.45),
        (0.050, 0.45),
        (0.042, 0.39),
    ]
    rot = Euler(tilt_euler, "XYZ").to_matrix().to_4x4()
    trans = Matrix.Translation(center) @ rot

    rings = []
    for rad, z in profile:
        ring = []
        for k in range(segs):
            ang = (k / segs) * math.tau
            p = Vector((math.cos(ang) * rad * scale_r, math.sin(ang) * rad * scale_r, z * scale_h))
            wp = trans @ p
            if wp.z < 0.0:
                wp.z = 0.0
            ring.append(bm.verts.new(wp))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    bm.faces.new(tuple(reversed(rings[0])))
    bm.faces.new(tuple(rings[-1]))


def build_tent(out_dir):
    clear_scene()
    mat_wood = make_material("TentWood", (0.46, 0.29, 0.16), roughness=0.76, metallic=0.0)
    mat_canopy = make_material("TentCanopy", (0.86, 0.34, 0.22), roughness=0.80, metallic=0.0)
    mat_props = make_material("TentProps", (0.72, 0.41, 0.24), roughness=0.72, metallic=0.0)

    px, py = 0.64, 0.48
    pole_h = 0.88
    ridge_z = 1.25

    bm_w = bmesh.new()
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            bmesh.ops.create_cone(
                bm_w,
                cap_ends=True,
                segments=6,
                radius1=0.036,
                radius2=0.028,
                depth=pole_h,
                matrix=Matrix.Translation((sx * px, sy * py, pole_h * 0.5)),
            )

    add_box(bm_w, (0.0, -py, pole_h - 0.03), (px * 1.94, 0.040, 0.040))
    add_box(bm_w, (0.0, +py, pole_h - 0.03), (px * 1.94, 0.040, 0.040))
    add_box(bm_w, (-px, 0.0, pole_h - 0.03), (0.040, py * 1.90, 0.040))
    add_box(bm_w, (+px, 0.0, pole_h - 0.03), (0.040, py * 1.90, 0.040))
    add_box(bm_w, (0.0, 0.0, ridge_z - 0.03), (px * 2.04, 0.044, 0.044))
    for sx in (-1.0, 1.0):
        h_post = ridge_z - pole_h
        add_box(bm_w, (sx * px, 0.0, pole_h + h_post * 0.5 - 0.02), (0.040, 0.040, h_post))

    wood_obj = create_mesh_obj("TentWood", bm_w, mat=mat_wood, smooth=True)
    apply_cylindrical_uvs(wood_obj, scale_u=1.2, scale_v=1.2)

    bm_c = bmesh.new()
    uv_c = bm_c.loops.layers.uv.verify()

    nx = 12
    prof_pts = [
        (-0.58, 0.78, True),
        (-0.57, 0.91, False),
        (-0.30, 1.09, False),
        (0.00,  1.30, False),
        (+0.30, 1.09, False),
        (+0.57, 0.91, False),
        (+0.58, 0.78, True),
    ]
    half_x = 0.75

    grid = []
    for ix in range(nx + 1):
        u = ix / nx
        x = -half_x + u * (2.0 * half_x)
        span_sag = -0.028 * math.sin(u * math.pi)
        scallop = 0.046 * abs(math.sin(u * math.pi * 6.0))
        row = []
        for ip, (py_val, pz_val, is_val) in enumerate(prof_pts):
            v = ip / (len(prof_pts) - 1)
            z = pz_val
            if is_val:
                z -= scallop
            elif ip in (2, 4):
                z += span_sag
            vert = bm_c.verts.new((x, py_val, z))
            row.append((vert, u, v))
        grid.append(row)

    for ix in range(nx):
        for ip in range(len(prof_pts) - 1):
            v00, u00, w00 = grid[ix][ip]
            v10, u10, w10 = grid[ix + 1][ip]
            v11, u11, w11 = grid[ix + 1][ip + 1]
            v01, u01, w01 = grid[ix][ip + 1]
            f = bm_c.faces.new((v00, v10, v11, v01))
            f.loops[0][uv_c].uv = (u00, w00)
            f.loops[1][uv_c].uv = (u10, w10)
            f.loops[2][uv_c].uv = (u11, w11)
            f.loops[3][uv_c].uv = (u01, w01)

    canopy_obj = create_mesh_obj("TentCanopy", bm_c, mat=mat_canopy, smooth=True)
    sol = canopy_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.024
    sol.offset = 0.0
    sol.use_rim = True
    bpy.context.view_layer.objects.active = canopy_obj
    bpy.ops.object.modifier_apply(modifier="Solidify")

    bm_p = bmesh.new()

    cx, cy = -0.22, 0.08
    add_box(bm_p, (cx, cy, 0.15), (0.50, 0.36, 0.30))
    add_box(bm_p, (cx - 0.225, cy, 0.327), (0.05, 0.36, 0.05))
    add_box(bm_p, (cx + 0.225, cy, 0.327), (0.05, 0.36, 0.05))
    add_box(bm_p, (cx, cy - 0.155, 0.327), (0.398, 0.05, 0.05))
    add_box(bm_p, (cx, cy + 0.155, 0.327), (0.398, 0.05, 0.05))
    bmesh.ops.create_icosphere(
        bm_p, subdivisions=1, radius=0.11,
        matrix=Matrix.Translation((cx - 0.10, cy, 0.335)) @ Matrix.Diagonal((1.0, 0.9, 0.65, 1.0))
    )
    bmesh.ops.create_icosphere(
        bm_p, subdivisions=1, radius=0.10,
        matrix=Matrix.Translation((cx + 0.11, cy + 0.02, 0.335)) @ Matrix.Diagonal((1.0, 0.9, 0.62, 1.0))
    )

    add_lathed_urn(bm_p, Vector((0.30, 0.08, 0.0)), scale_r=1.05, scale_h=1.08, segs=8)
    add_lathed_urn(bm_p, Vector((0.46, -0.14, 0.0)), scale_r=0.82, scale_h=0.80, tilt_euler=(0.04, -0.03, 0.4), segs=8)

    props_obj = create_mesh_obj("TentProps", bm_p, mat=mat_props, smooth=True)
    apply_cylindrical_uvs(props_obj, scale_u=1.5, scale_v=1.5)

    objs = [wood_obj, canopy_obj, props_obj]
    ground_objects(objs)
    out_path = export_selected_glb(objs, os.path.join(out_dir, "tent.glb"))
    stats = measure_objects(objs)
    return out_path, stats


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Export Camel Up Oasis 3D GLB assets.")
    parser.add_argument("--out", required=True, help="Output directory for .glb files")
    return parser.parse_args(argv)


def main():
    args = parse_args()
    out_dir = os.path.abspath(args.out)
    os.makedirs(out_dir, exist_ok=True)

    builders = [
        ("camel.glb", build_camel),
        ("pyramid.glb", build_pyramid),
        ("palm.glb", build_palm),
        ("tent.glb", build_tent),
    ]

    total_bytes = 0
    print("\n=== Camel Up Oasis GLB Export Summary (glTF Y-up) ===")
    for fname, fn in builders:
        path, (tris, gmin, gmax, gsize) = fn(out_dir)
        fsize = os.path.getsize(path)
        total_bytes += fsize
        print(
            f"  {fname:12s} | {fsize / 1024:6.2f} KB | {tris:5d} tris | "
            f"size(X,Y,Z)=({gsize[0]:.3f}, {gsize[1]:.3f}, {gsize[2]:.3f}) | "
            f"Y=[{gmin[1]:.3f}, {gmax[1]:.3f}]"
        )
    print(f"  TOTAL        | {total_bytes / 1024:6.2f} KB")
    print("  FORWARD_AXIS = +Z (glTF Y-up) | STACK_STEP_Y = 0.60\n")


if __name__ == "__main__":
    main()
