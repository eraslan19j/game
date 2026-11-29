"""Procedural night-street environment for the game (Blender side).

Game layout (after the glTF Y-up conversion: Blender +Y -> game +Z):
    * the road runs along the Y axis, from -66 to +66,
    * x < 0  : neon city - shop fronts, apartment blocks, lamps,
    * x > 0  : Bosphorus waterfront - railing, promenade, water, harbour cranes,
                shipping containers, skyline, fireworks.

Export groups
    env_street.glb  - road, kerbs, buildings, shops, lamps, railing (tiled)
    env_far.glb     - water, far shore, cranes, containers, skyline, fireworks
"""
import math
import random
import bpy

from . import common as C

NEON_COLORS = [
    (1.0, 0.10, 0.55),   # magenta
    (0.10, 0.55, 1.0),   # cyan
    (1.0, 0.55, 0.08),   # amber
    (0.45, 0.10, 1.0),   # violet
    (0.10, 1.0, 0.55),   # mint
]

ROAD_HALF = 10.0

STREET_RANGE = (-66.0, 66.0)


# ------------------------------------------------------------------ world ---
def build_world(strength=0.55):
    world = bpy.data.worlds.get("NightSky") or bpy.data.worlds.new("NightSky")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = 'LINEAR'
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    # Generated Z on the world sphere: 0 = straight down, 1 = up
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    madd = nt.nodes.new("ShaderNodeMapRange")
    madd.inputs["From Min"].default_value = -1.0
    madd.inputs["From Max"].default_value = 1.0
    ramp.color_ramp.elements[0].position = 0.02
    ramp.color_ramp.elements[0].color = (0.85, 0.34, 0.15, 1)     # sunset horizon
    ramp.color_ramp.elements[1].position = 0.58
    ramp.color_ramp.elements[1].color = (0.010, 0.014, 0.045, 1)  # deep night
    e = ramp.color_ramp.elements.new(0.17)
    e.color = (0.40, 0.16, 0.28, 1)
    e2 = ramp.color_ramp.elements.new(0.33)
    e2.color = (0.08, 0.06, 0.17, 1)
    texco = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(texco.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], madd.inputs["Value"])
    nt.links.new(madd.outputs["Result"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength
    nt.links.new(bg.outputs[0], out.inputs[0])
    return world


# ------------------------------------------------------------------ street ---
def road(col):
    objs = []
    # glTF cannot carry procedural node trees: a linked Base Color makes the
    # exporter drop baseColorFactor and the runtime paints the tarmac white.
    # Flat dark asphalt + wet metallic response instead (the shader adds the
    # lamp pools and neon reflection at runtime).
    asphalt = C.material("WetAsphalt", (0.020, 0.021, 0.026, 1),
                         metallic=0.30, roughness=0.22)
    objs.append(C.box("Road", (ROAD_HALF * 2, 140.0, 0.2), loc=(0, 0, -0.1),
                      mat=asphalt, collection=col))

    mark = C.material("RoadMark", (0.26, 0.26, 0.24, 1), roughness=0.7)
    # four lanes: dashed lines at x = +-1.8 and a solid-ish centre line
    for lane, lx in ((0, -1.8), (1, 1.8)):
        for i in range(28):
            y = -66 + 2.0 + i * 5.0
            objs.append(C.box(f"Dash{lane}{i}", (0.10, 1.7, 0.010),
                              loc=(lx, y, 0.004), mat=mark, collection=col))
    for i in range(14):
        y = -64 + i * 10.0
        objs.append(C.box(f"Centre{i}", (0.12, 4.0, 0.010), loc=(0, y, 0.004),
                          mat=mark, collection=col))
    # lane edges
    for s in (-1, 1):
        objs.append(C.box(f"Edge{s}", (0.14, 138.0, 0.010),
                          loc=(s * (ROAD_HALF - 0.55), 0, 0.004), mat=mark,
                          collection=col))

    kerb = C.material("Kerb", (0.09, 0.09, 0.10, 1), roughness=0.8)
    pave = C.material("Pavement", (0.05, 0.05, 0.055, 1), roughness=0.7)
    # city side (x < 0): kerb + pavement + building plots
    objs.append(C.box("KerbL", (1.6, 140.0, 0.30),
                      loc=(-(ROAD_HALF + 0.8), 0, 0.05), mat=kerb,
                      collection=col))
    objs.append(C.box("PaveL", (6.0, 140.0, 0.28),
                      loc=(-(ROAD_HALF + 4.6), 0, 0.04), mat=pave,
                      collection=col))
    # water side (x > 0): narrow promenade then the railing
    objs.append(C.box("KerbR", (1.2, 140.0, 0.30),
                      loc=((ROAD_HALF + 0.6), 0, 0.05), mat=kerb,
                      collection=col))
    objs.append(C.box("PaveR", (4.0, 140.0, 0.28),
                      loc=((ROAD_HALF + 3.2), 0, 0.04), mat=pave,
                      collection=col))
    objs.append(C.box("QuayWall", (1.2, 140.0, 1.10),
                      loc=((ROAD_HALF + 5.4), 0, 0.55), mat=kerb,
                      collection=col))
    return objs


def building(col, name, x, y, w, d, h, seed=0, neon=None, facing=1.0):
    """facing=+1: front is on the +X side; facing=-1: front on -X side."""
    rnd = random.Random(seed)
    fc = (0.0022 + rnd.random() * 0.004, 0.0028 + rnd.random() * 0.004,
          0.0045 + rnd.random() * 0.006, 1)
    facade = C.material(f"Facade_{name}", fc, roughness=0.75, metallic=0.05)
    objs = []
    objs.append(C.box(name, (w, d, h), loc=(x, y, h / 2), mat=facade,
                      collection=col))
    # parapet + rooftop clutter
    objs.append(C.box(f"{name}_parapet", (w + 0.35, d + 0.35, 0.40),
                      loc=(x, y, h + 0.18), mat=facade, collection=col))
    for k in range(rnd.randint(1, 3)):
        objs.append(C.box(f"{name}_roof{k}", (rnd.uniform(0.8, 2.0),
                                             rnd.uniform(0.8, 2.0), 1.1),
                          loc=(x + rnd.uniform(-w / 3, w / 3),
                               y + rnd.uniform(-d / 3, d / 3), h + 0.9),
                          mat=facade, collection=col))
    # lit windows on the street-facing facade
    win = C.material(f"Window_{name}", (0.05, 0.045, 0.04, 1), roughness=0.25,
                     emission=(1.0, 0.78, 0.45, 1), emission_strength=0.85)
    win_cool = C.material(f"WindowC_{name}", (0.04, 0.045, 0.05, 1),
                          roughness=0.25, emission=(0.55, 0.75, 1.0, 1),
                          emission_strength=0.75)
    front = x + facing * (w / 2 + 0.02)
    rows = max(1, int(h / 3.3))
    cols = max(1, int(d / 2.9))
    for r in range(rows):
        for c2 in range(cols):
            if rnd.random() > 0.62:
                continue
            z = 2.7 + r * 3.1
            yy = y - d / 2 + 1.7 + c2 * 2.9
            mat = win if rnd.random() > 0.3 else win_cool
            objs.append(C.box(f"{name}_win{r}_{c2}", (0.06, 1.0, 1.3),
                              loc=(front, yy, z), mat=mat, collection=col))
            objs.append(C.box(f"{name}_sill{r}_{c2}", (0.14, 1.2, 0.10),
                              loc=(front + facing * 0.02, yy, z - 0.72),
                              mat=facade, collection=col))
    if neon:
        nm = C.material(f"Neon_{name}", neon, emission=neon,
                        emission_strength=5.0)
        objs.append(C.box(f"{name}_sign", (0.12, min(d * 0.72, 4.5), 0.55),
                          loc=(front + facing * 0.10, y, 3.6), mat=nm,
                          collection=col))
        objs.append(C.box(f"{name}_signframe", (0.16, min(d * 0.72, 4.5) + 0.2,
                                               0.75),
                          loc=(front + facing * 0.03, y, 3.6), mat=facade,
                          collection=col))
    return objs


def shopfront(col, y, x_front, color, facing=-1.0):
    neon = C.material(f"ShopNeon{int(y * 10)}{int(facing)}", color,
                      emission=color, emission_strength=6.5)
    glass = C.material(f"ShopGlass{int(y * 10)}{int(facing)}",
                       (0.05, 0.04, 0.03, 1), roughness=0.12,
                       emission=(1.0, 0.72, 0.42, 1), emission_strength=0.30)
    frame = C.material(f"ShopFrame{int(y * 10)}{int(facing)}",
                       (0.015, 0.015, 0.018, 1), metallic=0.6, roughness=0.4)
    objs = []
    objs.append(C.box(f"ShopGlass{y}", (0.12, 3.3, 2.3),
                      loc=(x_front + facing * 0.06, y, 1.30), mat=glass,
                      collection=col))
    objs.append(C.box(f"ShopFrame{y}", (0.16, 3.6, 2.6),
                      loc=(x_front - facing * 0.04, y, 1.32), mat=frame,
                      collection=col))
    objs.append(C.box(f"ShopSign{y}", (0.12, 3.2, 0.60),
                      loc=(x_front + facing * 0.12, y, 2.95), mat=neon,
                      collection=col))
    objs.append(C.box(f"ShopAwning{y}", (1.15, 3.5, 0.10),
                      loc=(x_front + facing * 0.62, y, 2.62),
                      rot=(0, -facing * 0.16, 0), mat=frame, collection=col))
    objs.append(C.point_light(f"ShopLight{y}", (x_front + facing * -1.2, y, 2.1),
                              energy=45, color=color, radius=1.0,
                              collection=col))
    return objs


def street_lamp(col, x, y, side):
    pole = C.material("LampPole", (0.06, 0.06, 0.07, 1), metallic=0.9,
                      roughness=0.35)
    head = C.material("LampHead", (1.0, 0.95, 0.85, 1),
                      emission=(1.0, 0.92, 0.78, 1), emission_strength=3.4)
    objs = [C.cylinder(f"LampPole{y}", 0.075, 7.4, loc=(x, y, 3.7),
                       mat=pole, collection=col, verts=12)]
    objs.append(C.box(f"LampArm{y}", (1.5, 0.10, 0.10),
                      loc=(x - side * 0.7, y, 7.30), mat=pole, collection=col))
    objs.append(C.box(f"LampHead{y}", (0.62, 0.24, 0.09),
                      loc=(x - side * 1.35, y, 7.18), mat=head, collection=col))
    objs.append(C.area_light(f"LampLight{y}", (x - side * 1.35, y, 7.0),
                             energy=420, color=(1.0, 0.86, 0.66), size=1.2,
                             rot=(0, 0, 0), collection=col))
    return objs


def railing(col, x, y0, y1, step=2.2):
    metal = C.material("RailingMetal", (0.06, 0.07, 0.08, 1), metallic=0.9,
                       roughness=0.3)
    objs = [C.box("RailTop", (0.09, y1 - y0, 0.09),
                  loc=(x, (y0 + y1) / 2, 1.28), mat=metal, collection=col),
            C.box("RailMid", (0.07, y1 - y0, 0.07),
                  loc=(x, (y0 + y1) / 2, 0.85), mat=metal, collection=col)]
    n = int((y1 - y0) / step)
    for i in range(n + 1):
        yy = y0 + i * step
        objs.append(C.cylinder(f"RailPost{i}", 0.05, 1.28, loc=(x, yy, 0.64),
                               mat=metal, collection=col, verts=8))
    return objs


def street_props(col, seed=3):
    """Bins, bollards, planters, ticket machines - small silhouettes that sell scale."""
    rnd = random.Random(seed)
    dark = C.material("PropsDark", (0.02, 0.022, 0.025, 1), metallic=0.5,
                      roughness=0.5)
    objs = []
    for i in range(18):
        y = -60 + i * 7.0 + rnd.uniform(-1.5, 1.5)
        x = -(ROAD_HALF + 1.9)
        if i % 3 == 0:
            objs.append(C.cylinder(f"Bin{i}", 0.24, 0.95, loc=(x, y, 0.55),
                                   mat=dark, collection=col, verts=10))
        elif i % 3 == 1:
            objs.append(C.box(f"Planter{i}", (0.9, 0.9, 0.65),
                              loc=(x, y, 0.40), mat=dark, collection=col,
                              bevel=0.04))
            objs.append(C.box(f"Bush{i}", (0.75, 0.75, 0.55),
                              loc=(x, y, 0.95),
                              mat=C.material("Bush", (0.02, 0.06, 0.03, 1),
                                             roughness=0.9),
                              collection=col, bevel=0.15, smooth=True))
        else:
            objs.append(C.box(f"Machine{i}", (0.55, 0.75, 1.6),
                              loc=(x, y, 0.85), mat=dark, collection=col,
                              bevel=0.03))
    # palms on the promenade
    trunk = C.material("PalmTrunk", (0.05, 0.035, 0.025, 1), roughness=0.85)
    leaf = C.material("PalmLeaf", (0.02, 0.07, 0.03, 1), roughness=0.8)
    for i in range(9):
        y = -58 + i * 14.0
        x = ROAD_HALF + 3.0
        objs.append(C.cylinder(f"Palm{i}", 0.16, 5.0, loc=(x, y, 2.6),
                               mat=trunk, collection=col, verts=10))
        for k in range(7):
            a = k * math.tau / 7
            objs.append(C.box(f"PalmLeaf{i}{k}", (2.3, 0.28, 0.05),
                              loc=(x + math.cos(a) * 1.0, y + math.sin(a) * 1.0,
                                   5.15),
                              rot=(0.12, 0, a), mat=leaf, collection=col,
                              smooth=True))
    return objs


# ---------------------------------------------------------------- backdrop --
def water(col):
    wm = C.material("Bosphorus", (0.002, 0.008, 0.018, 1), roughness=0.09,
                    metallic=0.3, ior=1.33)
    objs = [C.box("Water", (120.0, 300.0, 0.1), loc=(ROAD_HALF + 10 + 60, 0, -0.65),
                  mat=wm, collection=col)]
    sh = C.material("WaterShimmer", (0.1, 0.25, 0.4, 1),
                    emission=(0.35, 0.5, 0.9, 1), emission_strength=1.6)
    rnd = random.Random(3)
    for i in range(90):
        objs.append(C.box(f"Shimmer{i}", (rnd.uniform(1.5, 7.0), 0.18, 0.01),
                          loc=(ROAD_HALF + rnd.uniform(12, 110),
                               rnd.uniform(-140, 140), -0.58),
                          mat=sh, collection=col))
    return objs


def skyline(col, x_far=115.0, seed=7):
    rnd = random.Random(seed)
    bld = C.material("SkylineBlocks", (0.008, 0.012, 0.022, 1), roughness=0.9)
    lit = C.material("SkylineWindows", (0.05, 0.045, 0.04, 1), roughness=0.3,
                     emission=(1.0, 0.78, 0.5, 1), emission_strength=0.75)
    objs = []
    for i in range(60):
        y = -150 + i * 5.0 + rnd.uniform(-1.5, 1.5)
        h = rnd.uniform(8, 46)
        w = rnd.uniform(3.0, 5.5)
        objs.append(C.box(f"Sky{i}", (4.0, w, h),
                          loc=(x_far + rnd.uniform(-10, 12), y, h / 2),
                          mat=bld, collection=col))
        for k in range(int(h / 4)):
            objs.append(C.box(f"SkyWin{i}_{k}", (0.06, w * 0.7, 0.35),
                              loc=(x_far - 2.0 + rnd.uniform(-9, 10), y,
                                   h * 0.3 + k * 3.6),
                              mat=lit, collection=col))
    # mosque silhouettes with minarets
    for my in (-70, 48, 130):
        objs.append(C.box(f"MosqueBase{my}", (9, 11, 13),
                          loc=(x_far - 4, my, 6.5), mat=bld, collection=col))
        objs.append(C.cylinder(f"Dome{my}", 5.4, 5.2, loc=(x_far - 4, my, 15),
                               mat=bld, collection=col))
        for s in (-1, 1):
            objs.append(C.cylinder(f"Minaret{my}{s}", 0.55, 26,
                                   loc=(x_far - 4, my + s * 7.0, 13),
                                   mat=bld, collection=col, verts=12))
            objs.append(C.cylinder(f"MinaretTop{my}{s}", 0.2, 3.4,
                                   loc=(x_far - 4, my + s * 7.0, 27.5),
                                   mat=bld, collection=col, verts=8))
    return objs


def cranes(col, x=52.0):
    steel = C.material("CraneSteel", (0.07, 0.05, 0.04, 1), metallic=0.7,
                       roughness=0.5)
    red = C.material("CraneRed", (1.0, 0.05, 0.02, 1),
                     emission=(1.0, 0.06, 0.02, 1), emission_strength=7.0)
    objs = []
    for i, cy in enumerate((-110, -70, -30, 10, 50, 90, 130)):
        base = 12.0
        for s in (-1, 1):
            objs.append(C.box(f"CraneLeg{i}{s}", (0.8, 0.8, base + 10),
                              loc=(x + s * 3.6, cy, (base + 10) / 2),
                              mat=steel, collection=col))
        objs.append(C.box(f"CraneBeam{i}", (8.0, 0.9, 0.9),
                          loc=(x, cy, base + 10.2), mat=steel, collection=col))
        objs.append(C.box(f"CraneArm{i}", (16.0, 0.9, 0.9),
                          loc=(x - 6.0, cy, base + 15.0), rot=(0, 0.25, 0),
                          mat=steel, collection=col))
        objs.append(C.box(f"CraneTop{i}", (0.9, 0.9, 6.5),
                          loc=(x + 0.5, cy, base + 13.0), mat=steel,
                          collection=col))
        for k in range(3):
            objs.append(C.box(f"CraneLight{i}{k}", (0.38, 0.38, 0.38),
                              loc=(x + 0.5, cy, base + 16.5 + k * 1.7),
                              mat=red, collection=col))
    return objs


def containers(col, x=76.0):
    colors = [(0.02, 0.10, 0.05), (0.13, 0.03, 0.03), (0.03, 0.05, 0.12),
              (0.12, 0.09, 0.02)]
    objs = []
    rnd = random.Random(11)
    for i in range(48):
        y = -150 + (i % 24) * 12.6 + rnd.uniform(-1.0, 1.0)
        z = 1.4 + (i // 24) * 2.7
        m = C.material(f"ContainerC{i % 4}", colors[i % 4] + (1,),
                       roughness=0.6, metallic=0.1)
        objs.append(C.box(f"Container{i}", (2.6, 12.2, 2.6),
                          loc=(x + rnd.uniform(-1.2, 1.2), y, z), mat=m,
                          collection=col))
    return objs


def fireworks(col, count=10, seed=5):
    rnd = random.Random(seed)
    objs = []
    pal = [(1.0, 0.4, 0.7), (0.5, 0.8, 1.0), (1.0, 0.85, 0.4),
           (0.7, 0.5, 1.0), (0.5, 1.0, 0.8)]
    for i in range(count):
        cx = rnd.uniform(60, 130)
        cy = rnd.uniform(-140, 140)
        cz = rnd.uniform(38, 62)
        col_ = pal[i % len(pal)]
        m = C.material(f"Firework{i}", col_, emission=col_,
                       emission_strength=26.0)
        for k in range(26):
            a = rnd.uniform(0, math.tau)
            b = math.acos(rnd.uniform(-1, 1))
            r = rnd.uniform(1.6, 3.8)
            p = (cx + r * math.sin(b) * math.cos(a),
                 cy + r * math.sin(b) * math.sin(a),
                 cz + r * math.cos(b))
            objs.append(C.mesh_object(f"Firework{i}_{k}", _uv_sphere(p, 0.11),
                                      _uv_faces(), mat=m, collection=col,
                                      smooth=True))
    return objs


def _uv_sphere(center, r, seg=6, rings=4):
    verts = []
    for i in range(rings + 1):
        v = math.pi * i / rings
        for j in range(seg):
            u = math.tau * j / seg
            verts.append((center[0] + r * math.sin(v) * math.cos(u),
                          center[1] + r * math.sin(v) * math.sin(u),
                          center[2] + r * math.cos(v)))
    return verts


def _uv_faces(seg=6, rings=4):
    f = []
    for i in range(rings):
        for j in range(seg):
            a = i * seg + j
            b = i * seg + (j + 1) % seg
            c = (i + 1) * seg + (j + 1) % seg
            d = (i + 1) * seg + j
            f.append((a, b, c, d))
    return f


def grading(scene):
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        pass
    scene.view_settings.exposure = 0.55


# ------------------------------------------------------------------- build --
def build_street():
    """Street tiles (road, city side, waterfront promenade)."""
    scene = bpy.context.scene
    grading(scene)
    col = C.new_collection("Street")
    road(col)

    rnd = random.Random(21)
    y = STREET_RANGE[0] + 3
    i = 0
    while y < STREET_RANGE[1] - 4:
        w = rnd.uniform(4.0, 6.5)          # extent along Y
        d = rnd.uniform(9.0, 15.0)         # depth along X
        h = rnd.uniform(9.0, 27.0)
        cx = -(ROAD_HALF + 8.0 + d / 2)
        neon = NEON_COLORS[i % len(NEON_COLORS)] if i % 2 == 0 else None
        building(col, f"Bld{i}", cx, y, d, w, h, seed=i, neon=neon,
                 facing=1.0)
        # shop front tucked between the pavement and the block
        shopfront(col, y, -(ROAD_HALF + 7.6),
                  NEON_COLORS[(i + 2) % len(NEON_COLORS)], facing=1.0)
        y += w + rnd.uniform(2.0, 4.0)
        i += 1

    for k, yy in enumerate(range(-62, 66, 16)):
        street_lamp(col, -(ROAD_HALF + 1.1), yy, -1)
        street_lamp(col, (ROAD_HALF + 1.1), yy + 8, 1)
    railing(col, ROAD_HALF + 5.0, STREET_RANGE[0], STREET_RANGE[1])
    street_props(col)
    return col


def build_backdrop():
    col = C.new_collection("Backdrop")
    water(col)
    skyline(col)
    cranes(col)
    containers(col)
    fireworks(col)
    return col


def build_all():
    C.clear_scene()
    scene = bpy.context.scene
    build_world()
    street = build_street()
    backdrop = build_backdrop()

    # key sunset rim + cool fill
    sun_data = bpy.data.lights.new("SunsetSun", type='SUN')
    sun_data.energy = 2.4
    sun_data.color = (1.0, 0.62, 0.42)
    sun_data.angle = math.radians(2.0)
    sun = bpy.data.objects.new("SunsetSun", sun_data)
    street.objects.link(sun)
    sun.rotation_euler = (math.radians(78), 0, math.radians(-58))

    fill = bpy.data.lights.new("SkyFill", type='SUN')
    fill.energy = 0.6
    fill.color = (0.45, 0.6, 1.0)
    fo = bpy.data.objects.new("SkyFill", fill)
    street.objects.link(fo)
    fo.rotation_euler = (math.radians(30), 0, math.radians(140))
    return street, backdrop
