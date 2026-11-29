"""Procedural CarX-style tuner coupe.

Reference: CarX Street key art - wide-body Japanese coupe, low stance, big GT
wing, neon underglow, glowing LED headlights, deep-dish green wheels.

The car faces +X, is ~4.6 m long and 2.0 m wide over the flares.
"""
import math
import bpy
from mathutils import Vector

from . import common as C

# ---------------------------------------------------------------- palette ---
PAINT = (0.022, 0.075, 0.230, 1.0)         # midnight blue metallic
TRIM = (0.010, 0.010, 0.013, 1.0)
ACCENT = (0.12, 0.92, 0.22, 1.0)          # "superspeed" green
GLASS = (0.010, 0.015, 0.025, 1.0)
CHROME = (0.82, 0.84, 0.88, 1.0)
RUBBER = (0.016, 0.016, 0.018, 1.0)


def mats():
    return {
        "paint": C.material("CarPaint_Midnight", PAINT, metallic=0.9,
                            roughness=0.13, coat=1.0, coat_rough=0.02),
        "trim": C.material("CarTrim_Black", TRIM, metallic=0.5, roughness=0.4),
        "accent": C.material("Livery_Green", ACCENT, metallic=0.35,
                             roughness=0.22, emission=ACCENT,
                             emission_strength=0.3),
        "glass": C.material("CarGlass", GLASS, metallic=0.0, roughness=0.09,
                            transmission=0.15, alpha=0.92, ior=1.5),
        "chrome": C.material("Chrome", CHROME, metallic=1.0, roughness=0.07),
        "rubber": C.material("Rubber", RUBBER, roughness=0.88),
        "rim": C.material("Rim_Green", (0.10, 0.62, 0.14, 1.0), metallic=0.95,
                          roughness=0.14, emission=(0.06, 0.55, 0.10, 1.0),
                          emission_strength=0.35),
        "rim_dark": C.material("Rim_Dark", (0.02, 0.022, 0.025, 1.0),
                               metallic=0.8, roughness=0.35),
        "face": C.material("Rim_Face", (0.055, 0.058, 0.065, 1.0),
                           metallic=0.4, roughness=0.65),
        "disc": C.material("BrakeDisc", (0.30, 0.30, 0.33, 1.0), metallic=0.9,
                           roughness=0.4),
        "spoke": C.material("Spoke_Silver", (0.78, 0.80, 0.85, 1.0),
                            metallic=1.0, roughness=0.22),
        "caliper": C.material("Caliper_Red", (0.55, 0.02, 0.02, 1.0),
                              metallic=0.4, roughness=0.3),
        "headlight": C.material("Headlight_LED", (0.9, 0.95, 1.0, 1.0),
                                emission=(0.85, 0.93, 1.0, 1.0),
                                emission_strength=4.0, roughness=0.1),
        "taillight": C.material("Taillight_Red", (0.55, 0.02, 0.02, 1.0),
                                emission=(1.0, 0.06, 0.03, 1.0),
                                emission_strength=1.8, roughness=0.15),
        "neon": C.material("Underglow_Neon", (0.05, 0.5, 1.0, 1.0),
                           emission=(0.12, 0.55, 1.0, 1.0),
                           emission_strength=7.0),
        "interior": C.material("Interior_Black", (0.015, 0.015, 0.017, 1.0),
                               roughness=0.7),
    }


# --------------------------------------------------------------- contours ---
def _ring(hw, z0, z1, taper=0.22, n=20, round_pow=3.4):
    """Rounded-box cross-section in (y, z) - half width hw, from z0 to z1."""
    h = (z1 - z0) * 0.5
    zc = (z0 + z1) * 0.5
    pts = []
    for i in range(n):
        u = 2.0 * math.pi * i / n
        c, s = math.cos(u), math.sin(u)
        y = hw * math.copysign(abs(c) ** (2.0 / round_pow), c)
        z = h * math.copysign(abs(s) ** (2.0 / round_pow), s)
        t = (z + h) / (2.0 * h)              # 0 bottom .. 1 top
        # top tapers in (shoulder), bottom tucks under slightly
        y *= 1.0 - taper * max(0.0, (t - 0.5) / 0.5)
        if z < 0:
            y *= 0.94
        pts.append((y, zc + z))
    return pts


BODY_SECTIONS = [
    # x,     half-width, bottom z, beltline z, taper
    (-2.28, 0.68, 0.36, 0.70, 0.16),
    (-2.16, 0.88, 0.28, 0.78, 0.18),
    (-2.00, 0.96, 0.24, 0.82, 0.20),
    (-1.70, 1.00, 0.22, 0.85, 0.20),
    (-1.20, 1.01, 0.22, 0.87, 0.20),
    (-0.70, 1.00, 0.22, 0.88, 0.20),
    (-0.20, 0.99, 0.22, 0.89, 0.20),
    (0.35, 0.99, 0.22, 0.88, 0.20),
    (0.80, 1.00, 0.22, 0.87, 0.20),
    (1.20, 1.00, 0.22, 0.85, 0.20),
    (1.60, 0.99, 0.23, 0.83, 0.20),
    (1.95, 0.94, 0.25, 0.80, 0.20),
    (2.14, 0.86, 0.30, 0.76, 0.18),
    (2.26, 0.70, 0.36, 0.70, 0.16),
]

# greenhouse: x, base half-width, base z, roof half-width, roof z
CABIN_SECTIONS = [
    (-1.12, 0.86, 0.80, 0.58, 0.87),
    (-0.99, 0.88, 0.83, 0.64, 1.03),
    (-0.72, 0.87, 0.85, 0.68, 1.17),
    (-0.40, 0.86, 0.85, 0.70, 1.23),
    (0.02, 0.86, 0.85, 0.69, 1.23),
    (0.42, 0.86, 0.84, 0.65, 1.15),
    (0.78, 0.86, 0.82, 0.60, 1.00),
    (1.00, 0.87, 0.79, 0.56, 0.87),
]

WHEEL_X = 1.31      # 2.62 m wheelbase (was 2.80 -> looked like a limo)
WHEEL_Y = 0.875
WHEEL_R = 0.322     # 20" wheel + low profile tyre, matches the reference stance


def _cabin_contour(s):
    hw0, z0, hw1, z1 = s["hw0"], s["z0"], s["hw1"], s["z1"]
    n = 20
    pts = []
    for i in range(n):
        u = 2.0 * math.pi * i / n
        c, s_ = math.cos(u), math.sin(u)
        p = 3.0
        a = math.copysign(abs(c) ** (2.0 / p), c)
        b = math.copysign(abs(s_) ** (2.0 / p), s_)
        t = (b + 1) * 0.5
        hw = hw0 * (1 - t) + hw1 * t
        zc = (z0 + z1) * 0.5
        hz = (z1 - z0) * 0.5
        pts.append((hw * a, zc + hz * b))
    return pts


# ------------------------------------------------------------------ wheels --
def wheel(name, m, loc, side=1.0, collection=None):
    """Low-profile tyre with a deep green-lipped rim.

    Local layout: spin axis = world Y, outboard face = +Y*side.
    """
    x, y, z = loc
    r = WHEEL_R
    t = 0.26
    parts = []
    # tyre carcass with rounded shoulders
    parts.append(C.cylinder(f"{name}_Tire", r, t, loc=(x, y, z),
                            rot=(math.pi / 2, 0, 0), verts=44,
                            mat=m["rubber"], collection=collection,
                            bevel=0.05))
    # flat sidewall discs so the tyre reads like rubber, not foam
    for s in (-1, 1):
        parts.append(C.cylinder(f"{name}_Wall{s}", r * 0.86, 0.018,
                                loc=(x, y + s * (t * 0.5), z),
                                rot=(math.pi / 2, 0, 0), verts=40,
                                mat=m["rubber"], collection=collection))
    yface = y + side * (t * 0.5)
    # recessed dark rim face (the "gaps" between spokes)
    parts.append(C.cylinder(f"{name}_Face", r * 0.80, 0.020,
                            loc=(x, yface - side * 0.030, z),
                            rot=(math.pi / 2, 0, 0), verts=44,
                            mat=m["face"], collection=collection))
    # bright green outer lip
    parts.append(C.cylinder(f"{name}_Lip", r * 0.845, 0.045,
                            loc=(x, yface + side * 0.012, z),
                            rot=(math.pi / 2, 0, 0), verts=48,
                            mat=m["rim"], collection=collection, bevel=0.012))
    parts.append(C.cylinder(f"{name}_LipHole", r * 0.755, 0.060,
                            loc=(x, yface + side * 0.016, z),
                            rot=(math.pi / 2, 0, 0), verts=48,
                            mat=m["rim_dark"], collection=collection))
    # 5 twin polished spokes standing proud of the dark face
    for i in range(5):
        a = i * math.tau / 5
        for off in (-0.10, 0.10):
            aa = a + off / 0.42
            R0, R1 = 0.05, r * 0.76
            mid = (R0 + R1) * 0.5
            length = R1 - R0
            parts.append(C.box(f"{name}_Spoke{i}{off}",
                               (length, 0.030, 0.065),
                               loc=(x + math.cos(aa) * mid,
                                    yface + side * 0.008,
                                    z + math.sin(aa) * mid),
                               rot=(0, -aa, 0), mat=m["spoke"],
                               collection=collection, bevel=0.006))
            parts.append(C.box(f"{name}_SpokeTip{i}{off}",
                               (0.075, 0.034, 0.075),
                               loc=(x + math.cos(aa) * (R1 - 0.03),
                                    yface + side * 0.010,
                                    z + math.sin(aa) * (R1 - 0.03)),
                               rot=(0, -aa, 0), mat=m["rim"],
                               collection=collection, bevel=0.006))
    # hub + chrome nut
    parts.append(C.cylinder(f"{name}_Hub", r * 0.20, 0.035,
                            loc=(x, yface + side * 0.010, z),
                            rot=(math.pi / 2, 0, 0), verts=28,
                            mat=m["rim_dark"], collection=collection))
    parts.append(C.cylinder(f"{name}_Nut", 0.048, 0.045,
                            loc=(x, yface + side * 0.020, z),
                            rot=(math.pi / 2, 0, 0), verts=6,
                            mat=m["chrome"], collection=collection))
    # brake disc + caliper peeking through the spokes
    parts.append(C.cylinder(f"{name}_Disc", r * 0.56, 0.026,
                            loc=(x, y - side * 0.02, z),
                            rot=(math.pi / 2, 0, 0), verts=32,
                            mat=m["disc"], collection=collection))
    parts.append(C.box(f"{name}_Caliper", (0.11, 0.06, 0.17),
                       loc=(x + r * 0.40, y - side * 0.02, z + 0.04),
                       mat=m["caliper"], collection=collection, bevel=0.01))
    return C.join_objects(parts, name)


def _arch_flare(name, x, y, mat, collection, r0=0.395, r1=0.455,
                width=0.13, a0=0.12, a1=math.pi - 0.12, seg=14):
    """Sweep a rounded band around the wheel arch - a proper wide-body flare."""
    verts = []
    faces = []
    ys = (y - width / 2, y + width / 2)
    ring = 2  # cross-section points per radius step
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        ca, sa = math.cos(a), math.sin(a)
        # cross-section: half-torus-like profile (radius band, width band)
        prof = [(r0, 0.0), (r1 - 0.012, 0.0), (r1, width * 0.30),
                (r1, width * 0.70), (r1 - 0.012, width), (r0, width)]
        base = len(verts)
        for (rr, yy) in prof:
            verts.append((x + ca * rr, y - width / 2 + yy, WHEEL_R + sa * rr))
        if i > 0:
            prev = base - len(prof)
            for k in range(len(prof)):
                k2 = (k + 1) % len(prof)
                faces.append((prev + k, prev + k2, base + k2, base + k))
    for idx in (0,):  # cap both ends
        pass
    n = len(prof)
    faces.append(tuple(range(n - 1, -1, -1)))
    off = seg * n
    faces.append(tuple(off + k for k in range(n)))
    return C.mesh_object(name, verts, faces, mat=mat, collection=collection,
                         smooth=True)


def _cut_arch(body, x, y, collection, mats_d):
    """Boolean a wheel arch into the body and cap it with a dark liner."""
    cutter = C.cylinder(f"_cut{x}{y}", WHEEL_R + 0.075, 0.60,
                        loc=(x, y, WHEEL_R + 0.03), rot=(math.pi / 2, 0, 0),
                        verts=40, collection=collection)
    cutter.hide_render = True
    mod = body.modifiers.new("ArchCut", 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cutter
    mod.solver = 'EXACT'
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    return None


# ------------------------------------------------------------------- build --
def build(collection=None, location=(0, 0, 0), name_prefix="Car"):
    m = mats()
    col = collection or bpy.context.scene.collection

    body = C.loft(
        f"{name_prefix}_Body",
        [{"x": x, "hw": hw, "z0": z0, "z1": z1, "t": ta}
         for (x, hw, z0, z1, ta) in BODY_SECTIONS],
        lambda s: _ring(s["hw"], s["z0"], s["z1"], taper=s["t"]),
        mat=m["paint"], collection=col, smooth=True)
    sub = body.modifiers.new("Subdivision", 'SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=sub.name)

    for x in (WHEEL_X, -WHEEL_X):
        for y in (WHEEL_Y, -WHEEL_Y):
            _cut_arch(body, x, y, col, m)
    C.shade_smooth(body, math.radians(50))

    # glass house + body-colour roof
    cabin = C.loft(
        f"{name_prefix}_Glass",
        [{"x": x, "hw0": a, "z0": b, "hw1": c, "z1": d}
         for (x, a, b, c, d) in CABIN_SECTIONS],
        _cabin_contour, mat=m["glass"], collection=col, smooth=True)
    roof = C.loft(
        f"{name_prefix}_Roof",
        [{"x": x, "hw0": a, "z0": b, "hw1": c, "z1": d}
         for (x, a, b, c, d) in CABIN_SECTIONS[1:7]],
        lambda s: _cabin_contour({**s,
                                  "hw0": s["hw0"] * 0.80,
                                  "hw1": s["hw1"] * 1.02,
                                  "z0": s["z1"] - 0.10,
                                  "z1": s["z1"] + 0.015}),
        mat=m["paint"], collection=col, smooth=True)

    extras = []
    # ---- body add-ons ----
    # belt trim closing the bottom of the greenhouse
    for s in (-1, 1):
        extras.append(C.box(f"{name_prefix}_BeltTrim{s}", (1.95, 0.045, 0.045),
                            loc=(-0.10, s * 0.865, 0.845), rot=(0, 0.0, 0),
                            mat=m["trim"], collection=col, bevel=0.004))
        # B-pillar
        extras.append(C.box(f"{name_prefix}_Pillar{s}", (0.06, 0.05, 0.34),
                            loc=(0.18, s * 0.845, 1.02), rot=(0, 0.06, 0),
                            mat=m["trim"], collection=col, bevel=0.004))
        # door seam + handle
        extras.append(C.box(f"{name_prefix}_DoorSeam{s}", (0.012, 0.03, 0.52),
                            loc=(-0.28, s * 0.978, 0.58), mat=m["trim"],
                            collection=col))
        extras.append(C.box(f"{name_prefix}_Handle{s}", (0.16, 0.035, 0.04),
                            loc=(0.34, s * 0.982, 0.66), mat=m["chrome"],
                            collection=col, bevel=0.008))
        # side vent behind the front wheel
        extras.append(C.box(f"{name_prefix}_Vent{s}", (0.24, 0.03, 0.10),
                            loc=(0.80, s * 0.972, 0.55), rot=(0, 0.12, 0),
                            mat=m["trim"], collection=col, bevel=0.006))
    extras.append(C.box(f"{name_prefix}_HoodVent", (0.52, 0.58, 0.025),
                        loc=(1.36, 0, 0.815), mat=m["trim"], collection=col,
                        bevel=0.008))
    extras.append(C.box(f"{name_prefix}_Splitter", (0.34, 1.80, 0.05),
                        loc=(2.06, 0, 0.225), mat=m["trim"], collection=col,
                        bevel=0.01))
    extras.append(C.box(f"{name_prefix}_Grille", (0.12, 1.10, 0.20),
                        loc=(2.19, 0, 0.55), mat=m["trim"], collection=col,
                        bevel=0.02))
    for s in (-1, 1):
        extras.append(C.box(f"{name_prefix}_Skirt{s}", (1.85, 0.09, 0.10),
                            loc=(0.0, s * 0.96, 0.205), mat=m["trim"],
                            collection=col, bevel=0.015))
        # wide-body flares swept around each arch
        for x in (WHEEL_X, -WHEEL_X):
            extras.append(_arch_flare(f"{name_prefix}_Flare{s}{x}", x,
                                      s * 0.915, m["paint"], col))
    # rear end
    extras.append(C.box(f"{name_prefix}_Diffuser", (0.30, 1.46, 0.17),
                        loc=(-2.10, 0, 0.26), mat=m["trim"], collection=col,
                        bevel=0.02))
    for s in (-1, 1):
        extras.append(C.cylinder(f"{name_prefix}_Exhaust{s}", 0.072, 0.26,
                                 loc=(-2.18, s * 0.40, 0.34),
                                 rot=(0, math.pi / 2, 0), verts=20,
                                 mat=m["chrome"], collection=col))
    # GT wing
    extras.append(C.box(f"{name_prefix}_WingBlade", (0.40, 1.70, 0.042),
                        loc=(-1.84, 0, 1.03), rot=(0, -0.10, 0),
                        mat=m["trim"], collection=col, bevel=0.01))
    extras.append(C.box(f"{name_prefix}_WingGurney", (0.04, 1.68, 0.06),
                        loc=(-2.00, 0, 1.07), rot=(0, -0.10, 0),
                        mat=m["accent"], collection=col))
    for s in (-1, 1):
        extras.append(C.box(f"{name_prefix}_WingStand{s}", (0.26, 0.045, 0.30),
                            loc=(-1.82, s * 0.60, 0.90), rot=(0, 0.10, 0),
                            mat=m["trim"], collection=col, bevel=0.008))
        extras.append(C.box(f"{name_prefix}_WingPlate{s}", (0.44, 0.025, 0.15),
                            loc=(-1.84, s * 0.85, 1.02),
                            mat=m["accent"], collection=col, bevel=0.006))
        # mirrors
        extras.append(C.box(f"{name_prefix}_Mirror{s}", (0.09, 0.15, 0.08),
                            loc=(0.66, s * 0.94, 0.90), rot=(0, 0.06, 0),
                            mat=m["paint"], collection=col, bevel=0.018))
        extras.append(C.box(f"{name_prefix}_MirrorArm{s}", (0.15, 0.12, 0.025),
                            loc=(0.70, s * 0.87, 0.865), mat=m["trim"],
                            collection=col))

    # ---- lights ----
    for s in (-1, 1):
        # twin LED strips, swept back along the fender
        # dark lens housing + two bright LED blades, swept back
        extras.append(C.box(f"{name_prefix}_HeadHousing{s}", (0.10, 0.62, 0.16),
                            loc=(2.120, s * 0.50, 0.700), rot=(0, 0.14, 0),
                            mat=m["trim"], collection=col, bevel=0.02))
        for k, (dy, ln, dz) in enumerate(((0.22, 0.44, 0.035),
                                          (0.30, 0.34, -0.030))):
            extras.append(C.box(f"{name_prefix}_Headlight{s}{k}",
                                (0.075, ln, 0.05),
                                loc=(2.160 - k * 0.012, s * (0.18 + dy),
                                     0.715 + dz),
                                rot=(0, 0.14, 0.0), mat=m["headlight"],
                                collection=col, bevel=0.008))
        extras.append(C.box(f"{name_prefix}_Taillight{s}", (0.05, 0.34, 0.10),
                            loc=(-2.245, s * 0.46, 0.745), rot=(0, -0.06, 0),
                            mat=m["taillight"], collection=col, bevel=0.008))
    extras.append(C.box(f"{name_prefix}_TailBar", (0.045, 0.50, 0.035),
                        loc=(-2.255, 0, 0.755), mat=m["taillight"],
                        collection=col))

    # ---- livery ----
    for s in (-1, 1):
        extras.append(C.box(f"{name_prefix}_Stripe{s}", (1.95, 0.035, 0.06),
                            loc=(0.02, s * 0.972, 0.52), rot=(0, 0.02, 0),
                            mat=m["accent"], collection=col, bevel=0.003))
    # twin hood stripes (thin, flush)
    for s in (-1, 1):
        extras.append(C.box(f"{name_prefix}_HoodStripe{s}", (1.05, 0.075, 0.008),
                            loc=(1.40, s * 0.26, 0.822), rot=(0, 0.045, 0),
                            mat=m["accent"], collection=col))

    # ---- neon underglow ----
    for s in (-1, 1):
        extras.append(C.box(f"{name_prefix}_Neon{s}", (2.10, 0.10, 0.015),
                            loc=(0.0, s * 0.66, 0.155), mat=m["neon"],
                            collection=col))

    # ---- wheels ----
    wheels = []
    for i, (x, y) in enumerate([(WHEEL_X, WHEEL_Y), (WHEEL_X, -WHEEL_Y),
                                (-WHEEL_X, WHEEL_Y), (-WHEEL_X, -WHEEL_Y)]):
        wheels.append(wheel(f"{name_prefix}_Wheel{i}", m, (x, y, WHEEL_R),
                            side=1.0 if y > 0 else -1.0, collection=col))

    pivot = bpy.data.objects.new(f"{name_prefix}_Root", None)
    col.objects.link(pivot)
    pivot.location = location
    for ob in [body, cabin, roof] + extras + wheels:
        ob.parent = pivot
    pivot.empty_display_size = 0.5
    return {"root": pivot, "body": body, "glass": cabin,
            "extras": extras, "wheels": wheels}


def underglow_lights(location=(0, 0, 0), collection=None):
    """Real lights so the neon paints the road in renders."""
    lights = []
    for s in (-1, 1):
        ld = C.area_light(
            f"Underglow{s}", (location[0], location[1] + s * 0.70, 0.10),
            energy=90, color=(0.10, 0.55, 1.0), size=2.0, size_y=0.30,
            collection=collection)
        ld.rotation_euler = (math.pi, 0, 0)
        lights.append(ld)
    # headlight throw lights
    for s in (-1, 1):
        lights.append(C.point_light(f"HeadLight{s}",
                                    (2.55, s * 0.55, 0.70), energy=60,
                                    color=(0.85, 0.93, 1.0), radius=0.3,
                                    collection=collection))
    return lights
