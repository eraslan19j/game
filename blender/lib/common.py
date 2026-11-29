"""Shared helpers for the CarX-style Blender asset pipeline.

Everything is procedural: meshes are generated from code so the whole project can
be rebuilt from scratch on any machine with Blender (or the `bpy` pip module).
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

# ----------------------------------------------------------------------------
# material helpers
# ----------------------------------------------------------------------------


def _set(bsdf, name, value):
    if name in bsdf.inputs:
        try:
            bsdf.inputs[name].default_value = value
            return True
        except Exception:
            return False
    return False


def material(name, base=(0.5, 0.5, 0.5, 1.0), metallic=0.0, roughness=0.5,
             emission=None, emission_strength=0.0, alpha=1.0, transmission=0.0,
             coat=0.0, ior=1.45, coat_rough=0.03):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs[0], nt.nodes["Material Output"].inputs[0])
    _set(bsdf, "Base Color", tuple(base))
    _set(bsdf, "Metallic", metallic)
    _set(bsdf, "Roughness", roughness)
    _set(bsdf, "IOR", ior)
    _set(bsdf, "Alpha", alpha)
    _set(bsdf, "Transmission Weight", transmission)
    _set(bsdf, "Transmission", transmission)
    _set(bsdf, "Coat Weight", coat)
    _set(bsdf, "Clearcoat", coat)
    _set(bsdf, "Coat Roughness", coat_rough)
    _set(bsdf, "Clearcoat Roughness", coat_rough)
    if emission is not None:
        _set(bsdf, "Emission Color", tuple(emission))
        _set(bsdf, "Emission", tuple(emission))
        _set(bsdf, "Emission Strength", emission_strength)
    if alpha < 1.0 or transmission > 0.0:
        mat.blend_method = 'BLEND'
    return mat


def noise_material(name, col_a, col_b, scale=20.0, roughness=0.5, detail=4.0,
                   bump=0.0, emission=None, emission_strength=0.0):
    """Two-colour noise material, optionally with bump - used for asphalt, rubber."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tex = nt.nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = detail
    tex.inputs["Roughness"].default_value = roughness
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = tuple(col_a)
    ramp.color_ramp.elements[1].position = 0.65
    ramp.color_ramp.elements[1].color = tuple(col_b)
    nt.links.new(tex.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    if emission is not None:
        _set(bsdf, "Emission Color", tuple(emission))
        _set(bsdf, "Emission Strength", emission_strength)
    if bump > 0.0:
        bmp = nt.nodes.new("ShaderNodeBump")
        bmp.inputs["Strength"].default_value = bump
        nt.links.new(tex.outputs["Fac"], bmp.inputs["Height"])
        nt.links.new(bmp.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return mat


# ----------------------------------------------------------------------------
# object helpers
# ----------------------------------------------------------------------------


def new_collection(name, parent=None):
    col = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(col)
    return col


def mesh_object(name, verts, faces, mat=None, collection=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate(verbose=False)
    me.update()
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    if mat is not None:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob


def box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, collection=None,
        smooth=False, bevel=0.0):
    sx, sy, sz = size
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sy, sz)), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges) + list(bm.verts), offset=bevel,
                        segments=2, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    if mat is not None:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob


def cylinder(name, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), verts=32,
             mat=None, collection=None, bevel=0.0, smooth=True):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=radius, radius2=radius, depth=depth)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3,
                        affect='EDGES', clamp_overlap=True)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    if mat is not None:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob


def loft(name, sections, contour_fn, mat=None, collection=None, smooth=True,
         cap_start=True, cap_end=True):
    """Build a closed lofted body.

    `sections` is a list of dicts with an "x" key (position along the car) plus
    whatever the contour function needs to build the (y, z) ring.
    """
    rings = []
    for s in sections:
        pts = contour_fn(s)
        rings.append([(s["x"], y, z) for (y, z) in pts])
    n = len(rings[0])
    verts = [v for ring in rings for v in ring]
    faces = []
    for i in range(len(rings) - 1):
        a = i * n
        b = (i + 1) * n
        for j in range(n):
            j2 = (j + 1) % n
            faces.append((a + j, a + j2, b + j2, b + j))
    if cap_start:
        faces.append(tuple(range(n - 1, -1, -1)))
    if cap_end:
        off = (len(rings) - 1) * n
        faces.append(tuple(off + j for j in range(n)))
    return mesh_object(name, verts, faces, mat=mat, collection=collection,
                       smooth=smooth)


def text_object(name, body, size=1.0, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0),
                mat=None, collection=None, extrude=0.02, align='CENTER'):
    cu = bpy.data.curves.new(name, type='FONT')
    cu.body = body
    cu.size = size
    cu.extrude = extrude
    cu.align_x = align
    cu.align_y = 'CENTER'
    ob = bpy.data.objects.new(name, cu)
    (collection or bpy.context.scene.collection).objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    if mat is not None:
        cu.materials.append(mat)
    return ob


def area_light(name, loc, energy, color=(1, 1, 1), size=2.0, size_y=None,
               rot=(0, 0, 0), collection=None, shape='RECTANGLE'):
    ld = bpy.data.lights.new(name, type='AREA')
    ld.energy = energy
    ld.color = color
    if size_y is not None:
        ld.shape = shape
        ld.size = size
        ld.size_y = size_y
    else:
        ld.shape = 'SQUARE'
        ld.size = size
    ob = bpy.data.objects.new(name, ld)
    (collection or bpy.context.scene.collection).objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def point_light(name, loc, energy, color=(1, 1, 1), radius=0.15, collection=None):
    ld = bpy.data.lights.new(name, type='POINT')
    ld.energy = energy
    ld.color = color
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    (collection or bpy.context.scene.collection).objects.link(ob)
    ob.location = loc
    return ob


def look_at(ob, target):
    d = Vector(target) - ob.location
    rot = d.to_track_quat('-Z', 'Y').to_euler()
    ob.rotation_euler = rot


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights,
                  bpy.data.cameras, bpy.data.objects):
        for item in list(block):
            try:
                block.remove(item)
            except Exception:
                pass


def join_objects(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def shade_smooth(ob, angle=math.radians(35)):
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=angle)
    except Exception:
        pass


def add_modifier_subsurf(ob, levels=1):
    m = ob.modifiers.new("Subdivision", 'SUBSURF')
    m.levels = levels
    m.render_levels = levels
    return m
