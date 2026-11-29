"""Reference-driven car critique: render the game's coupe from the same angles
as the CarX/real-car reference photos and print measurable proportions.

The render side uses bpy (Blender 4.5 LTS in this sandbox) with the same asset
builder as the game, so the numbers match what the player sees.

    python3 tools/car_critique.py --out /tmp/carcheck
"""
import argparse
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'blender'))

import bpy                                    # noqa: E402
from lib import common as C                    # noqa: E402
from lib import car as CAR                     # noqa: E402


# Reference proportions (Nissan S15-class JDM coupe with a wide-body kit).
# Measured off the drift-car reference photos, in metres.
# Target: Nissan GT-R Nismo R35 with a Liberty-Walk-class wide body.
# From the blueprint overhead drawing: body 1950 mm, 2050 mm over the wing,
# height 1365 mm, wheelbase/track 2780/1600 mm.
REF = {
    'length': 4.66,
    'width_over_flares': 2.05,
    'height': 1.365,
    'wheelbase': 2.78,
    'front_overhang': 0.83,
    'rear_overhang': 0.90,
    'wheel_radius': 0.34,
    'roof_fraction': 0.32,      # roof + glazing length / total length
}


def measure():
    """Derive the built car's real dimensions from its mesh bounds."""
    car = CAR.build(collection=C.new_collection('Critique'))
    body = bpy.data.objects['Car_Body']
    xs = [v.co.x for v in body.data.vertices]
    ys = [v.co.y for v in body.data.vertices]
    zs = [v.co.z for v in body.data.vertices]
    flares = [bpy.data.objects[n] for n in bpy.data.objects.keys()
              if n.startswith('Car_Flare')]
    fy = 0.0
    for f in flares:
        for v in f.data.vertices:
            fy = max(fy, abs(v.co.y))
    roof_xs = [c[0] for c in CAR.CABIN if c[4] > 1.24]
    glass = bpy.data.objects['Car_Glass']
    gz = [v.co.z for v in glass.data.vertices]
    out = {
        'length': max(xs) - min(xs),
        'width_body': (max(ys) - min(ys)),
        'width_flares': fy * 2,
        'height_body': max(zs),
        'height': max(max(zs), max(gz)),
        'roof_length': max(roof_xs) - min(roof_xs),
        'wheel_radius': CAR.WHEEL_R,
        'wheelbase': CAR.WHEEL_X * 2,
    }
    out['roof_fraction'] = out['roof_length'] / out['length']
    return out, car


def score(m):
    rows = []
    for k, ref in REF.items():
        got = m.get(k, m.get('height') if k == 'height' else None)
        if got is None:
            continue
        err = (got - ref) / ref * 100.0
        rows.append((k, ref, got, err))
    return rows


def render(car, path, shot):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    cam_data = bpy.data.cameras.new('CritCam')
    cam_data.lens = 50
    cam = bpy.data.objects.new('CritCam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    loc, look = shot
    cam.location = loc
    C.look_at(cam, look)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


SHOTS = {
    # reference 1: low rear three-quarter (the drift-car hero angle)
    'rear34': ((5.2, -4.6, 1.30), (0.05, 0.0, 0.82)),
    # reference 2: side profile - the angle that exposes proportions
    'side': ((0.0, 7.4, 0.85), (0.0, 0.0, 0.72)),
    # front three-quarter
    'front34': ((-5.4, -4.2, 1.25), (0.0, 0.0, 0.78)),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/tmp/carcheck')
    ap.add_argument('--render', action='store_true')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    C.clear_scene()
    CAR_STREET = C.new_collection('Ground')
    C.box('Floor', (24, 24, 0.1), loc=(0, 0, -0.05),
          mat=C.material('FloorMat', (0.02, 0.02, 0.025, 1), roughness=0.35,
                         metallic=0.2), collection=CAR_STREET)
    CAR.underglow_lights(collection=CAR_STREET)
    m, car = measure()

    print('MEASURE')
    for k, v in m.items():
        print('  %-14s %6.3f' % (k, v))
    print('VERSUS REFERENCE (% error)')
    fails = 0
    for k, ref, got, err in score(m):
        flag = 'OK ' if abs(err) < 8 else 'FIX'
        if abs(err) >= 8:
            fails += 1
        print('  %s %-14s ref %5.2f  got %5.2f  %+6.1f%%' % (flag, k, ref, got, err))
    print('FAILS', fails)

    if args.render:
        for name, shot in SHOTS.items():
            render(car, os.path.join(args.out, name + '.png'), shot)
        print('rendered to', args.out)


if __name__ == '__main__':
    main()
