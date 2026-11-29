"""Procedural GT-R-class widebody coupe - the player's car.

Built from the reference sheet in the brief (Nissan GT-R Nismo R35): 4.66 m long,
1.90 m over the fenders, 2.78 m wheelbase, 1.36 m roof, silver paint with carbon
lips, red pinstripes, black 20" wheels with gold calipers, quad round tail lamps
and a swan-neck wing.

Everything is generated from sectional lofts so the surface reads like a real
car: a shoulder crease, tumblehome in the greenhouse, haunches over both axles
and a body that tucks under at the sill.
"""
import math
import random

import bmesh
import bpy

from . import common as C

# ------------------------------------------------------------------ palette --
PAINT = (0.365, 0.385, 0.415, 1.0)      # nardo silver
PAINT_DARK = (0.020, 0.021, 0.024, 1.0)  # carbon / trim
CARBON = (0.014, 0.015, 0.018, 1.0)
ACCENT = (0.62, 0.030, 0.035, 1.0)       # nismo red pinstripe
GLASS = (0.008, 0.011, 0.016, 1.0)
CHROME = (0.86, 0.88, 0.92, 1.0)
GOLD = (0.62, 0.36, 0.05, 1.0)           # calipers
RUBBER = (0.013, 0.013, 0.015, 1.0)

# ---------------------------------------------------------------- geometry ---
WHEELBASE = 2.78
WHEEL_X = WHEELBASE / 2.0                 # 1.39
WHEEL_Y = 0.845
WHEEL_R = 0.340                           # 20" + 305/30
TYRE_W = 0.285
ROOF_Z = 1.36
NOSE_X = 2.36
TAIL_X = -2.30


def mats():
    return {
        "paint": C.material("CarPaint_Silver", PAINT, metallic=0.90,
                            roughness=0.26, coat=1.0, coat_rough=0.03),
        "carbon": C.material("Carbon", CARBON, metallic=0.55, roughness=0.30,
                             coat=0.6, coat_rough=0.05),
        "trim": C.material("Trim_Black", PAINT_DARK, metallic=0.4, roughness=0.45),
        "accent": C.material("NismoRed", ACCENT, metallic=0.25, roughness=0.30,
                             emission=ACCENT, emission_strength=0.55),
        "glass": C.material("CarGlass", (0.005, 0.007, 0.010, 1.0),
                            metallic=0.45, roughness=0.020,
                            alpha=0.80, ior=1.52),
        "chrome": C.material("Chrome", CHROME, metallic=1.0, roughness=0.06),
        "gold": C.material("Caliper_Gold", GOLD, metallic=0.85, roughness=0.25),
        "rubber": C.material("Rubber", RUBBER, roughness=0.90),
        "rim": C.material("Rim_Black", (0.024, 0.025, 0.028, 1.0),
                          metallic=0.85, roughness=0.22),
        "rim_lip": C.material("Rim_Lip", (0.55, 0.57, 0.60, 1.0),
                              metallic=1.0, roughness=0.14),
        "disc": C.material("BrakeDisc", (0.26, 0.26, 0.28, 1.0), metallic=0.9,
                           roughness=0.42),
        "headlight": C.material("Headlight_LED", (0.92, 0.95, 1.0, 1.0),
                                emission=(0.82, 0.90, 1.0, 1.0),
                                emission_strength=3.2, roughness=0.08),
        "taillight": C.material("Taillight_Ring", (0.50, 0.02, 0.02, 1.0),
                                emission=(0.95, 0.03, 0.02, 1.0),
                                emission_strength=1.6, roughness=0.15),
        "neon": C.material("Underglow_Neon", (0.05, 0.45, 1.0, 1.0),
                           emission=(0.10, 0.55, 1.0, 1.0),
                           emission_strength=6.0),
        "interior": C.material("Interior", (0.012, 0.012, 0.014, 1.0),
                               roughness=0.85),
        "exhaust": C.material("Titanium", (0.16, 0.15, 0.20, 1.0),
                              metallic=1.0, roughness=0.18),
    }


# --------------------------------------------------------------- profiles ----
# normalised cross-section of a car body: u = 0 at the floor, 1 at the centre of
# the hood/roof.  W gives the half width, Z the height - the shape comes from
# these two curves, which is what makes a car read as a car instead of a tube.
# Body cross-section, from the sill up to the flat hood/deck.
# (z fraction, width fraction) - the flank is near vertical, the shoulder is
# crisp, and the top is a flat plane so panels can lie on it.
FLANK = [(0.00, 0.78), (0.05, 0.905), (0.14, 0.958), (0.28, 0.988),
         (0.44, 1.000), (0.60, 1.000), (0.70, 0.996), (0.80, 0.978),
         (0.87, 0.948), (0.93, 0.900), (0.975, 0.815), (1.00, 0.660)]


def body_ring(hw, zf, zb, tumble=0.06, crest=0.0, sill=0.0):
    """Half section: sill -> flank -> belt edge -> flat run to the centreline."""
    pts = []
    for (fz, fw) in FLANK:
        tw = 1.0 - tumble * max(0.0, (fz - 0.80) / 0.20) ** 1.5
        y = hw * fw * tw
        z = zf + (zb - zf) * (fz ** 0.92)
        if crest:
            y += crest * math.exp(-((fz - 0.42) ** 2) / 0.030)
        if sill and fz < 0.08:
            z += sill * (1.0 - fz / 0.08)
        pts.append((y, z))
    top = pts[-1][1]
    # crowned hood / deck: the centreline sits slightly below the shoulders
    for f in (0.72, 0.42, 0.0):
        pts.append((hw * 0.660 * f, top + 0.010 * (1.0 - f) ** 1.4))
    ring = list(pts)
    ring += [(-y, z) for (y, z) in reversed(pts[:-1])]
    return ring[::-1]


# x, half width, floor z, belt (deck) z, tumblehome, shoulder crest
BODY = [
    (TAIL_X,        0.880, 0.300, 0.995, 0.05, 0.000),   # tail cap
    (TAIL_X + 0.07, 0.940, 0.238, 1.000, 0.05, 0.004),
    (TAIL_X + 0.20, 0.962, 0.190, 1.000, 0.06, 0.010),
    (TAIL_X + 0.44, 0.972, 0.172, 0.998, 0.08, 0.014),
    (-1.62,         0.975, 0.162, 1.002, 0.09, 0.018),   # rear haunch
    (-1.30,         0.968, 0.160, 1.000, 0.10, 0.014),
    (-0.95,         0.952, 0.158, 0.998, 0.10, 0.008),
    (-0.50,         0.942, 0.156, 0.996, 0.10, 0.002),
    (0.10,          0.940, 0.156, 0.996, 0.10, 0.000),
    (0.62,          0.944, 0.157, 0.998, 0.10, 0.004),
    (1.04,          0.954, 0.160, 1.002, 0.10, 0.014),   # cowl
    (1.28,          0.962, 0.162, 0.982, 0.10, 0.018),   # hood
    (1.52,          0.966, 0.166, 0.970, 0.10, 0.018),
    (1.80,          0.958, 0.175, 0.948, 0.09, 0.014),
    (1.98,          0.950, 0.192, 0.918, 0.09, 0.008),
    (2.10,          0.934, 0.204, 0.902, 0.08, 0.004),
    (2.22,          0.884, 0.222, 0.880, 0.07, 0.000),
    (2.31,          0.790, 0.238, 0.862, 0.06, 0.000),
    (NOSE_X,        0.660, 0.258, 0.840, 0.05, 0.000),
]

# cabin station: x, belt half width, belt z, roof half width, roof z
CABIN = [
    (-1.42, 0.700, 1.000, 0.430, 1.016),
    (-1.30, 0.780, 1.002, 0.530, 1.068),
    (-1.14, 0.820, 1.004, 0.576, 1.170),
    (-0.96, 0.840, 1.005, 0.600, 1.256),
    (-0.74, 0.850, 1.006, 0.614, 1.322),
    (-0.46, 0.856, 1.006, 0.620, 1.352),
    (-0.16, 0.856, 1.006, 0.620, 1.360),
    (0.14,  0.852, 1.006, 0.612, 1.348),
    (0.36,  0.846, 1.004, 0.598, 1.318),
    (0.58,  0.834, 1.002, 0.578, 1.252),
    (0.78,  0.820, 1.000, 0.556, 1.132),
    (0.92,  0.808, 0.998, 0.538, 1.038),
    (1.02,  0.798, 0.996, 0.520, 0.988),
]


def _lerp_table(table, x):
    """Interpolate one of the per-station tables along the car's x axis."""
    xs = [r[0] for r in table]
    if x <= xs[0]:
        return table[0]
    if x >= xs[-1]:
        return table[-1]
    for i in range(len(xs) - 1):
        if xs[i] <= x <= xs[i + 1]:
            t = (x - xs[i]) / (xs[i + 1] - xs[i])
            a, b = table[i], table[i + 1]
            return tuple(a[k] + (b[k] - a[k]) * t for k in range(len(a)))
    return table[-1]


def body_top(x):
    """Deck height of the shell at x - panels are laid onto this."""
    return _lerp_table(BODY, x)[3]


def surface_point(x, u):
    """A point on the body skin: u = 0 at the centreline .. 1 at the sill."""
    hw, zf, zb, tw, cr = _lerp_table(BODY, x)[1:]
    ring = body_ring(hw, zf, zb, tumble=tw, crest=cr, sill=0.0)
    half = ring[:len(ring) // 2 + 1]           # sill -> centreline
    idx = (1.0 - u) * (len(half) - 1)
    i0 = min(len(half) - 1, int(idx))
    i1 = min(len(half) - 1, i0 + 1)
    t = idx - i0
    y0, z0 = half[i0]
    y1, z1 = half[i1]
    return (y0 + (y1 - y0) * t, z0 + (z1 - z0) * t)


def panel(name, x0, x1, umax, mat, collection, lift=0.010, thick=0.014,
          steps=16, across=6, umin=0.0, mirror=True, side=1, mat_fn=None,
          mats=None):
    """Thin skin laid onto the real body surface (hood, roof, skirts)."""
    rows = []
    for i in range(steps + 1):
        x = x0 + (x1 - x0) * i / steps
        rows.append((x, [surface_point(x, umin + (umax - umin) * j / across)
                         for j in range(across + 1)]))
    n = across + 1
    span = (2 * n - 1) if mirror else n
    verts, faces = [], []
    for lift_k in (lift, lift - thick):
        for (x, row) in rows:
            for (y, z) in row:
                verts.append((x, side * y, z + lift_k))
            if mirror:
                for (y, z) in reversed(row[:-1]):
                    verts.append((x, side * -y, z + lift_k))
    base = len(verts) // 2
    for i in range(steps):
        for j in range(span - 1):
            a = i * span + j
            b = (i + 1) * span + j
            faces.append((a, a + 1, b + 1, b))
            faces.append((base + b, base + b + 1, base + a + 1, base + a))
    for i in range(steps):
        a0, a1 = i * span, (i + 1) * span
        for (p0, p1) in ((a0, a1), (a0 + span - 1, a1 + span - 1)):
            faces.append((p0, p1, base + p1, base + p0))
    last = steps * span
    for j in range(span - 1):
        faces.append((j + 1, j, base + j, base + j + 1))
        faces.append((last + j, last + j + 1, base + last + j + 1,
                      base + last + j))
    ob = C.mesh_object(name, verts, faces, mat=mat, collection=collection,
                       smooth=True)
    if mat_fn is not None:
        me = ob.data
        me.materials.clear()
        for key in mats:
            me.materials.append(m[key])
        idx = {k: n for n, k in enumerate(mats)}
        k = 0
        for i in range(steps):
            xm = x0 + (x1 - x0) * (i + 0.5) / steps
            for j in range(span - 1):
                u = umin + (umax - umin) * (j + 0.5) / across
                me.polygons[k].material_index = idx[mat_fn(xm, u)]
                k += 1
    _recalc_normals(ob)
    return ob



def width_at(x, z):
    """How wide the body skin is at height z on station x (max |y|)."""
    hw, zf, zb, tw, cr = _lerp_table(BODY, x)[1:]
    ring = body_ring(hw, zf, zb, tumble=tw, crest=cr, sill=0.0)
    best = 0.0
    for i in range(len(ring) // 2):
        y0, z0 = ring[i]
        y1, z1 = ring[i + 1]
        if (z0 - z) * (z1 - z) <= 0 and abs(z1 - z0) > 1e-9:
            t = (z - z0) / (z1 - z0)
            best = max(best, abs(y0 + (y1 - y0) * t))
        elif abs(z0 - z) < 1e-6:
            best = max(best, abs(y0))
    return best


def front_x(y, z, inset=0.012):
    """Frontmost x where the body is still wide enough for (y, z)."""
    lo, hi = 1.2, NOSE_X
    if width_at(hi, z) >= abs(y):
        return hi - inset
    for _ in range(24):
        mid = (lo + hi) / 2.0
        if width_at(mid, z) >= abs(y):
            lo = mid
        else:
            hi = mid
    return lo - inset


def rear_x(y, z, inset=0.012):
    """Rearmost x where the body is still wide enough for (y, z)."""
    lo, hi = TAIL_X, -1.2
    if width_at(lo, z) >= abs(y):
        return lo + inset
    for _ in range(24):
        mid = (lo + hi) / 2.0
        if width_at(mid, z) >= abs(y):
            hi = mid
        else:
            lo = mid
    return hi + inset


def prism_x(name, pts, x, depth, mat, collection):
    """Extrude a 2-D (y, z) outline along x - bumpers, grilles, lamp lenses."""
    verts = [(x, y, z) for (y, z) in pts] + [(x - depth, y, z) for (y, z) in pts]
    n = len(pts)
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    ob = C.mesh_object(name, verts, faces, mat=mat, collection=collection)
    _recalc_normals(ob)
    return ob


def beam(name, p0, p1, w, h, mat, collection, bevel=0.006):
    """A box stretched between two points - pillars, wing struts, trim."""
    from mathutils import Vector
    a, b = Vector(p0), Vector(p1)
    d = b - a
    ob = C.box(name, (d.length, w, h), loc=tuple((a + b) / 2.0),
               mat=mat, collection=collection, bevel=bevel)
    ob.rotation_euler = d.to_track_quat('X', 'Z').to_euler()
    return ob


SIDE_N = 6      # quads from the belt up to the roof rail
ROOF_N = 4      # quads across the roof


def _cabin_half(st):
    """Half ring for one cabin station: (y, z) from the belt to the centreline."""
    x, b, zb, hwr, zt = st
    zb = body_top(x) - 0.010        # seat the shell onto the deck
    pts = []
    for i in range(SIDE_N + 1):
        t = i / SIDE_N
        a = (math.pi / 2) * t
        y = b + (hwr - b) * math.sin(a) ** 0.85
        z = zb + (zt - zb) * (1.0 - math.cos(a) ** 1.25)
        pts.append((y, z))
    top = pts[-1][1]
    for j in range(1, ROOF_N + 1):
        f = 1.0 - j / ROOF_N
        pts.append((hwr * f, top + 0.004 * (1.0 - f)))
    pts[-1] = (0.0, top + 0.004)
    return pts


def cabin_shell(name, m, collection):
    """The greenhouse as a controllable quad grid, painted quad by quad.

    Side quads form the window band (with painted rails and a black B-pillar),
    roof quads become the windshield, the painted roof and the rear screen.
    """
    rings = [_cabin_half(st) for st in CABIN]
    xs = [st[0] for st in CABIN]
    n = SIDE_N + ROOF_N + 1
    verts = []
    for (x, ring) in zip(xs, rings):
        for (y, z) in ring:
            verts.append((x, y, z))
        for (y, z) in reversed(ring[:-1]):
            verts.append((x, -y, z))
    span = 2 * n - 1
    faces, mats = [], []
    for i in range(len(rings) - 1):
        xm = (xs[i] + xs[i + 1]) * 0.5
        for j in range(span - 1):
            a = i * span + j
            b = (i + 1) * span + j
            faces.append((a, a + 1, b + 1, b))
            # which part of the section is this quad?
            jj = j if j < n else (span - 1 - j)
            if jj < SIDE_N:                       # belt -> roof rail
                t = jj / SIDE_N
                if t < 0.055 or t > 0.93:
                    mat = "paint"                 # belt trim + roof rail
                elif jj == 1 or jj == SIDE_N - 1:
                    mat = "paint"                 # window frame edge
                elif -0.06 < xm < 0.06:
                    mat = "trim"                  # blacked-out B-pillar
                elif -1.06 < xm < 0.40:
                    mat = "glass"                 # door + quarter glass
                else:
                    mat = "paint"                 # A- and C-pillar
            else:                                 # roof band
                if 0.30 < xm < 0.92:
                    mat = "glass"                 # windshield
                elif -1.30 < xm < -0.98:
                    mat = "glass"                 # rear screen
                else:
                    mat = "paint"
            mats.append(mat)
    # rear edge closes the shell against the deck
    off = (len(rings) - 1) * span
    faces.append(tuple(off + j for j in range(span)))
    mats.append("paint")
    ob = C.mesh_object(name, verts, faces, collection=collection, smooth=True)
    me = ob.data
    for key in ("paint", "glass", "trim", "chrome"):
        me.materials.append(m[key])
    idx = {"paint": 0, "glass": 1, "trim": 2, "chrome": 3}
    for poly, key in zip(me.polygons, mats):
        poly.material_index = idx[key]
    _recalc_normals(ob)
    return ob


# ------------------------------------------------------------------ wheels ---
def wheel(name, m, loc, side=1.0, collection=None, wide=False):
    """20" forged wheel, low-profile tyre, gold caliper, drilled disc."""
    x, y, z = loc
    r = WHEEL_R
    t = TYRE_W if wide else TYRE_W * 1.0
    parts = []
    # tyre: carcass + rounded shoulders so it is not a flat cylinder
    parts.append(C.cylinder(f"{name}_Tire", r, t, loc=(x, y, z),
                            rot=(math.pi / 2, 0, 0), verts=48,
                            mat=m["rubber"], collection=collection, bevel=0.055))
    for s in (-1, 1):
        parts.append(C.cylinder(f"{name}_Shoulder{s}", r * 0.955, 0.02,
                                loc=(x, y + s * (t * 0.47), z),
                                rot=(math.pi / 2, 0, 0), verts=40,
                                mat=m["rubber"], collection=collection,
                                bevel=0.02))
    yface = y + side * (t * 0.5)
    # barrel + polished lip
    parts.append(C.cylinder(f"{name}_Barrel", r * 0.80, 0.012,
                            loc=(x, yface - side * 0.028, z),
                            rot=(math.pi / 2, 0, 0), verts=48,
                            mat=m["rim"], collection=collection))
    parts.append(C.cylinder(f"{name}_Lip", r * 0.815, 0.022,
                            loc=(x, yface + side * 0.004, z),
                            rot=(math.pi / 2, 0, 0), verts=56,
                            mat=m["rim_lip"], collection=collection, bevel=0.006))
    # 10-spoke forged face (5 split spokes) - GT-R style
    for i in range(5):
        a = i * math.tau / 5
        for off in (-0.115, 0.115):
            aa = a + off
            R0, R1 = 0.055, r * 0.775
            mid = (R0 + R1) * 0.5
            length = R1 - R0
            parts.append(C.box(f"{name}_Spoke{i}{off}",
                               (length, 0.028, 0.052),
                               loc=(x + math.cos(aa) * mid,
                                    yface + side * 0.006,
                                    z + math.sin(aa) * mid),
                               rot=(0, -aa, 0), mat=m["rim"],
                               collection=collection, bevel=0.005))
            # spoke shoulders taper towards the lip
            parts.append(C.box(f"{name}_SpokeTip{i}{off}",
                               (0.085, 0.026, 0.048),
                               loc=(x + math.cos(aa) * (R1 - 0.02),
                                    yface + side * 0.008,
                                    z + math.sin(aa) * (R1 - 0.02)),
                               rot=(0, -aa, 0), mat=m["rim_lip"],
                               collection=collection, bevel=0.004))
    parts.append(C.cylinder(f"{name}_Hub", r * 0.22, 0.03,
                            loc=(x, yface + side * 0.012, z),
                            rot=(math.pi / 2, 0, 0), verts=24,
                            mat=m["rim"], collection=collection))
    parts.append(C.cylinder(f"{name}_Nut", 0.052, 0.036,
                            loc=(x, yface + side * 0.020, z),
                            rot=(math.pi / 2, 0, 0), verts=6,
                            mat=m["accent"], collection=collection))
    # 390 mm drilled disc + 6-pot gold caliper
    parts.append(C.cylinder(f"{name}_Disc", r * 0.60, 0.024,
                            loc=(x, y - side * 0.012, z),
                            rot=(math.pi / 2, 0, 0), verts=36,
                            mat=m["disc"], collection=collection))
    parts.append(C.box(f"{name}_Caliper", (0.135, 0.075, 0.20),
                       loc=(x + r * 0.44, y - side * 0.012, z + 0.045),
                       rot=(0, 0.25, 0), mat=m["gold"], collection=collection,
                       bevel=0.012))
    return C.join_objects(parts, name)


def _face_u(x, y, z):
    """Which point of the section a vertex corresponds to, as u in 0..1."""
    wm, zf, zt, tw, cr = _lerp_table(BODY, x)[1:]
    ring = body_ring(wm, zf, zt, tumble=tw, crest=cr, sill=0.0)
    half = ring[:len(ring) // 2 + 1]          # sill -> centreline
    best, bu = 1e9, 0.0
    for i, (py, pz) in enumerate(half):
        d = (abs(py) - abs(y)) ** 2 + (pz - z) ** 2
        if d < best:
            best, bu = d, i / (len(half) - 1)
    return bu


def _recalc_normals(ob):
    """Lofts can end up inside-out; force every island to face outward."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    me.update()


def _arch_cut(body, x, y, collection, r=WHEEL_R + 0.055, depth=0.68):
    cutter = C.cylinder(f"_cut{x}{y}", r, depth,
                        loc=(x, y, WHEEL_R + 0.02), rot=(math.pi / 2, 0, 0),
                        verts=48, collection=collection)
    cutter.hide_render = True
    mod = body.modifiers.new("ArchCut", 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cutter
    mod.solver = 'EXACT'
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def _flare(name, x, y, width, mat, collection, r0=WHEEL_R + 0.028,
           r1=WHEEL_R + 0.135, a0=-0.15, a1=math.pi + 0.15, seg=18):
    """Swept wide-body flare around an arch - the signature GT-R haunch."""
    verts, faces = [], []
    prof = [(r0, 0.0), (r1 * 0.994, width * 0.16), (r1, width * 0.46),
            (r1 * 0.992, width * 0.80), (r0, width)]
    n = len(prof)
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        ca, sa = math.cos(a), math.sin(a)
        for (rr, yy) in prof:
            verts.append((x + ca * rr, y - width / 2 + yy,
                          WHEEL_R + 0.02 + sa * rr))
        if i > 0:
            prev = (i - 1) * n
            base = i * n
            for k in range(n):
                k2 = (k + 1) % n
                faces.append((prev + k, prev + k2, base + k2, base + k))
    faces.append(tuple(range(n - 1, -1, -1)))
    off = seg * n
    faces.append(tuple(off + k for k in range(n)))
    ob = C.mesh_object(name, verts, faces, mat=mat, collection=collection,
                       smooth=True)
    _recalc_normals(ob)
    return ob


# ------------------------------------------------------------------- build ---
def build(collection=None, location=(0, 0, 0), name_prefix="Car"):
    m = mats()
    col = collection or bpy.context.scene.collection
    parts = []

    # ---- main body ------------------------------------------------------
    body = C.loft(
        f"{name_prefix}_Body",
        [{"x": x, "wm": wm, "zf": zf, "zb": zb, "tw": tw, "cr": cr}
         for (x, wm, zf, zb, tw, cr) in BODY],
        lambda s: body_ring(s["wm"], s["zf"], s["zb"], tumble=s["tw"],
                            crest=s["cr"], sill=0.012),
        mat=m["paint"], collection=col, smooth=True, cap_start=True,
        cap_end=True)
    sub = body.modifiers.new("Subdivision", 'SUBSURF')
    sub.levels = 1

    sub.render_levels = 1
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=sub.name)
    for x in (WHEEL_X, -WHEEL_X):
        for y in (WHEEL_Y, -WHEEL_Y):
            _arch_cut(body, x, y, col)
    _recalc_normals(body)
    C.shade_smooth(body, math.radians(40))

    # ---- greenhouse: parametric shell with per-quad materials ------------
    glass = cabin_shell(f"{name_prefix}_Glass", m, col)
    parts.append(glass)

    # ---- carbon panels: Nismo hood, roof skin, deck lid -------------------
    parts.append(panel(f"{name_prefix}_HoodCarbon", 1.02, 2.26, 0.42,
                       m["carbon"], col, lift=0.008, thick=0.012))

    for s_ in (-1, 1):
        # hood louvre pair (Nismo vented bonnet) - sits on the hood skin
        parts.append(panel(f"{name_prefix}_HoodVent{s_}", 1.52, 1.80, 0.30,
                           m["trim"], col, lift=0.014, thick=0.006,
                           steps=4, across=1, umin=0.10, mirror=False,
                           side=s_))

    # ---- side / body details --------------------------------------------
    for s in (-1, 1):
        # carbon side skirt with a red pinstripe along its top edge
        parts.append(panel(f"{name_prefix}_Skirt{s}", -1.10, 1.12, 0.995,
                           m["carbon"], col, lift=0.014, thick=0.030,
                           steps=12, across=2, umin=0.94, mirror=False,
                           side=s))
        parts.append(beam(f"{name_prefix}_SkirtLine{s}",
                          (1.14, s * 0.945, 0.300), (-1.12, s * 0.948, 0.300),
                          0.012, 0.014, m["accent"], col, bevel=0.002))
        # fender vent behind the front wheel (GT-R has a big one)
        parts.append(C.box(f"{name_prefix}_FenderVent{s}", (0.26, 0.028, 0.115),
                           loc=(0.96, s * 0.948, 0.735), rot=(0, 0.30, 0),
                           mat=m["trim"], collection=col, bevel=0.008))
        parts.append(C.box(f"{name_prefix}_VentBlade{s}", (0.22, 0.016, 0.018),
                           loc=(0.96, s * 0.956, 0.782), rot=(0, 0.30, 0),
                           mat=m["chrome"], collection=col))
        # door seam, flush handle, mirror on a stalk
        parts.append(C.box(f"{name_prefix}_DoorSeam{s}", (0.010, 0.018, 0.52),
                           loc=(-0.14, s * 0.938, 0.62), mat=m["trim"],
                           collection=col))
        parts.append(C.box(f"{name_prefix}_Handle{s}", (0.15, 0.03, 0.035),
                           loc=(0.24, s * 0.942, 0.83), mat=m["chrome"],
                           collection=col, bevel=0.008))
        parts.append(C.box(f"{name_prefix}_MirrorArm{s}", (0.10, 0.11, 0.018),
                           loc=(0.74, s * 0.735, 1.005), mat=m["carbon"],
                           collection=col, bevel=0.006))
        parts.append(C.box(f"{name_prefix}_Mirror{s}", (0.085, 0.16, 0.065),
                           loc=(0.72, s * 0.845, 1.030), rot=(0, 0.12, 0),
                           mat=m["paint"], collection=col, bevel=0.016))
        parts.append(C.box(f"{name_prefix}_MirrorEdge{s}", (0.088, 0.012, 0.012),
                           loc=(0.72, s * 0.922, 1.012), rot=(0, 0.12, 0),
                           mat=m["accent"], collection=col))
        # wide-body flares on both axles
        for x in (WHEEL_X, -WHEEL_X):
            parts.append(_flare(f"{name_prefix}_Flare{s}{x}", x, s * 0.918,
                                0.150, m["paint"], col))

    # ---- front end: the GT-R's wide, tall, blunt face ---------------------
    # splitter running the full width, with a red leading edge
    parts.append(C.box(f"{name_prefix}_Splitter", (0.52, 1.72, 0.030),
                       loc=(2.14, 0, 0.200), mat=m["carbon"], collection=col,
                       bevel=0.010))
    parts.append(C.box(f"{name_prefix}_SplitterLip", (0.05, 1.72, 0.026),
                       loc=(2.352, 0, 0.202), mat=m["accent"], collection=col))
    for s in (-1, 1):
        parts.append(C.box(f"{name_prefix}_Canard{s}", (0.22, 0.24, 0.014),
                           loc=(2.20, s * 0.76, 0.330), rot=(0, -0.08, 0),
                           mat=m["carbon"], collection=col, bevel=0.005))
    # the big "mouth": carbon grille, red frame, chrome bar - GT-R face
    gx = front_x(0.0, 0.46, inset=0.020)
    parts.append(prism_x(f"{name_prefix}_Grille",
                         [(-0.54, 0.315), (0.54, 0.315), (0.46, 0.545),
                          (-0.46, 0.545)], NOSE_X - 0.030, 0.16,
                         m["carbon"], col))
    parts.append(prism_x(f"{name_prefix}_GrilleFrame",
                         [(-0.62, 0.278), (0.62, 0.278), (0.62, 0.315),
                          (-0.62, 0.315)], front_x(0.0, 0.30, 0.006),
                         0.06, m["accent"], col))
    parts.append(prism_x(f"{name_prefix}_GrilleBar",
                         [(-0.44, 0.545), (0.44, 0.545), (0.44, 0.572),
                          (-0.44, 0.572)], front_x(0.0, 0.55, 0.006),
                         0.06, m["chrome"], col))
    parts.append(C.box(f"{name_prefix}_GrilleSplit", (0.026, 0.016, 0.27),
                       loc=(gx + 0.020, 0, 0.455), mat=m["trim"],
                       collection=col))
    # bumper corner intakes + vertical LED strips
    for s in (-1, 1):
        ix = front_x(s * 0.74, 0.45, 0.010)
        parts.append(prism_x(f"{name_prefix}_Intake{s}",
                             [(s * 0.615, 0.310), (s * 0.845, 0.310),
                              (s * 0.830, 0.590), (s * 0.612, 0.590)],
                             ix, 0.09, m["carbon"], col))
        parts.append(C.box(f"{name_prefix}_IntakeLED{s}", (0.024, 0.016, 0.150),
                           loc=(ix + 0.012, s * 0.745, 0.450),
                           mat=m["headlight"], collection=col))
    # ---- headlights: swept lens, 3 LEDs, boomerang DRL ------------------
    for s in (-1, 1):
        hx = front_x(s * 0.62, 0.76, 0.004)
        housing = [(s * 0.30, 0.700), (s * 0.800, 0.800), (s * 0.828, 0.735),
                   (s * 0.38, 0.664)]
        if s < 0:
            housing = [(y, z) for (y, z) in reversed(housing)]
        parts.append(prism_x(f"{name_prefix}_HeadHousing{s}", housing, hx,
                             0.07, m["trim"], col))
        for k in range(3):
            parts.append(C.cylinder(f"{name_prefix}_Proj{s}{k}", 0.034, 0.012,
                                    loc=(hx - 0.010,
                                         s * (0.45 + k * 0.125),
                                         0.722 + k * 0.026),
                                    rot=(0, math.pi / 2, 0), verts=18,
                                    mat=m["headlight"], collection=col))
        # smoked lens over the projectors
        lens = [(s * 0.31, 0.706), (s * 0.805, 0.804), (s * 0.830, 0.742),
                (s * 0.39, 0.668)]
        if s < 0:
            lens = [(y, z) for (y, z) in reversed(lens)]
        parts.append(prism_x(f"{name_prefix}_HeadLens{s}", lens, hx + 0.004,
                             0.012, m["glass"], col))
        parts.append(beam(f"{name_prefix}_DRL{s}",
                          (hx + 0.006, s * 0.34, 0.688),
                          (hx + 0.004, s * 0.812, 0.752),
                          0.013, 0.020, m["headlight"], col, bevel=0.004))

    # ---- rear end --------------------------------------------------------
    parts.append(C.box(f"{name_prefix}_Diffuser", (0.28, 1.16, 0.17),
                       loc=(TAIL_X + 0.26, 0, 0.285), mat=m["carbon"],
                       collection=col, bevel=0.018))
    for i in range(5):
        fx = -0.44 + i * 0.22
        parts.append(C.box(f"{name_prefix}_DiffFin{i}", (0.26, 0.020, 0.20),
                           loc=(TAIL_X + 0.18, fx, 0.29), mat=m["carbon"],
                           collection=col))
    parts.append(C.box(f"{name_prefix}_DiffLip", (0.045, 1.46, 0.018),
                       loc=(TAIL_X + 0.10, 0, 0.205), mat=m["accent"],
                       collection=col))
    # quad titanium tips (GT-R Nismo)
    for s in (-1, 1):
        for k in (0, 1):
            parts.append(C.cylinder(f"{name_prefix}_Tip{s}{k}", 0.055, 0.13,
                                    loc=(TAIL_X + 0.22, s * (0.345 + k * 0.135),
                                         0.300),
                                    rot=(0, math.pi / 2, 0), verts=20,
                                    mat=m["exhaust"], collection=col,
                                    bevel=0.006))
    # ---- quad round tail lamps (the GT-R signature) ----------------------
    for s in (-1, 1):
        # black lamp bezel recessed into the tail
        bx = rear_x(s * 0.50, 0.830, 0.006)
        parts.append(prism_x(f"{name_prefix}_TailBezel{s}",
                             [(s * 0.20, 0.745), (s * 0.66, 0.745),
                              (s * 0.68, 0.895), (s * 0.22, 0.895)],
                             bx, -0.05, m["trim"], col))
        for k in range(2):
            cx = bx - 0.005
            cy = s * (0.315 + k * 0.205)
            parts.append(C.cylinder(f"{name_prefix}_TailRim{s}{k}", 0.104, 0.045,
                                    loc=(cx + 0.004, cy, 0.830),
                                    rot=(0, math.pi / 2, 0), verts=30,
                                    mat=m["trim"], collection=col))
            # red ring, then a dark core -> the classic quad round lamp
            parts.append(C.cylinder(f"{name_prefix}_TailRing{s}{k}", 0.090, 0.052,
                                    loc=(cx - 0.006, cy, 0.830),
                                    rot=(0, math.pi / 2, 0), verts=30,
                                    mat=m["taillight"], collection=col))
            parts.append(C.cylinder(f"{name_prefix}_TailCore{s}{k}", 0.050, 0.058,
                                    loc=(cx - 0.014, cy, 0.830),
                                    rot=(0, math.pi / 2, 0), verts=24,
                                    mat=m["trim"], collection=col))
    parts.append(C.box(f"{name_prefix}_TailBar", (0.03, 0.24, 0.020),
                       loc=(-2.32, 0, 0.855), mat=m["taillight"],
                       collection=col))
    # rear valance + red line across the tail
    parts.append(prism_x(f"{name_prefix}_RearValance",
                         [(-0.52, 0.215), (0.52, 0.215), (0.64, 0.470),
                          (-0.64, 0.470)], rear_x(0.0, 0.34, 0.012), -0.06,
                         m["carbon"], col))
    parts.append(C.box(f"{name_prefix}_RearLine", (0.040, 1.24, 0.014),
                       loc=(rear_x(0.0, 0.455, 0.010), 0, 0.455),
                       mat=m["accent"], collection=col))

    # ---- Nismo swan-neck wing -------------------------------------------
    parts.append(C.box(f"{name_prefix}_WingBlade", (0.44, 1.78, 0.042),
                       loc=(-2.10, 0, 1.190), rot=(0, -0.08, 0),
                       mat=m["carbon"], collection=col, bevel=0.010))
    parts.append(C.box(f"{name_prefix}_WingGurney", (0.030, 1.76, 0.070),
                       loc=(-2.30, 0, 1.238), rot=(0, -0.08, 0),
                       mat=m["carbon"], collection=col))
    for s in (-1, 1):
        parts.append(C.box(f"{name_prefix}_WingPlate{s}", (0.46, 0.020, 0.26),
                           loc=(-2.08, s * 0.875, 1.165), mat=m["carbon"],
                           collection=col, bevel=0.008))
        parts.append(C.box(f"{name_prefix}_WingPlateRed{s}", (0.42, 0.010, 0.016),
                           loc=(-2.06, s * 0.880, 1.070), mat=m["accent"],
                           collection=col))
        # swan-neck uprights: up from the deck, hooking over the blade
        parts.append(C.box(f"{name_prefix}_WingNeck{s}", (0.085, 0.048, 0.30),
                           loc=(-1.94, s * 0.520, 1.060), rot=(0, 0.16, 0),
                           mat=m["carbon"], collection=col, bevel=0.008))
        parts.append(C.box(f"{name_prefix}_WingHook{s}", (0.13, 0.042, 0.055),
                           loc=(-2.03, s * 0.520, 1.200), rot=(0, 0.10, 0),
                           mat=m["carbon"], collection=col, bevel=0.006))

    # ---- livery: Nismo pinstripes flanking the carbon hood ---------------
    for s in (-1, 1):
        parts.append(panel(f"{name_prefix}_Stripe{s}", 0.90, 2.24, 0.405,
                           m["accent"], col, lift=0.012, thick=0.004,
                           steps=22, across=1, umin=0.37, mirror=False,
                           side=s))

    # ---- neon underglow --------------------------------------------------
    for s in (-1, 1):
        parts.append(C.box(f"{name_prefix}_Neon{s}", (2.20, 0.055, 0.012),
                           loc=(-0.10, s * 0.60, 0.135), mat=m["neon"],
                           collection=col))

    # ---- wheels ----------------------------------------------------------
    wheels = []
    for i, (x, y) in enumerate([(WHEEL_X, WHEEL_Y), (WHEEL_X, -WHEEL_Y),
                                (-WHEEL_X, WHEEL_Y), (-WHEEL_X, -WHEEL_Y)]):
        wheels.append(wheel(f"{name_prefix}_Wheel{i}", m, (x, y, WHEEL_R),
                            side=1.0 if y > 0 else -1.0, collection=col))

    pivot = bpy.data.objects.new(f"{name_prefix}_Root", None)
    col.objects.link(pivot)
    pivot.location = location
    for ob in [body] + parts + wheels:
        ob.parent = pivot
    pivot.empty_display_size = 0.5
    return {"root": pivot, "body": body, "glass": glass,
            "extras": parts, "wheels": wheels}


def underglow_lights(location=(0, 0, 0), collection=None):
    lights = []
    for s in (-1, 1):
        ld = C.area_light(f"Underglow{s}", (0, s * 0.70, 0.10), energy=110,
                          color=(0.10, 0.55, 1.0), size=2.2, size_y=0.30,
                          collection=collection)
        ld.rotation_euler = (math.pi, 0, 0)
        lights.append(ld)
    for s in (-1, 1):
        lights.append(C.point_light(f"HeadLight{s}", (2.60, s * 0.55, 0.74),
                                    energy=70, color=(0.85, 0.93, 1.0),
                                    radius=0.3, collection=collection))
    return lights
