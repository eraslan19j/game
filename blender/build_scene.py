"""Build the CarX-style drift game asset set with Blender.

Usage (Blender 4.4+ / 5.x, headless):
    blender -b -P blender/build_scene.py -- --out dist/assets

It writes:
    car.glb        - the tuner coupe (body, glass, wheels, lights)
    env.glb        - the neon night street set
    city_loop.glb  - road strip + props, tiled by the game engine
    shots/*.png    - renders used to review the project visually
    carx_blender.blend - the editable Blender project
"""
import argparse
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from lib import common as C          # noqa: E402
from lib import car as CAR           # noqa: E402
from lib import street as ST         # noqa: E402


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="dist/assets")
    p.add_argument("--shots", default="art/shots")
    p.add_argument("--render", action="store_true")
    p.add_argument("--samples", type=int, default=64)
    p.add_argument("--res", type=int, default=1280, help="width, 16:9")
    return p.parse_args(argv)


def build(out_dir, shots_dir, render=False, samples=64, res=1280):
    os.makedirs(out_dir, exist_ok=True)
    os.makedirs(shots_dir, exist_ok=True)

    env_col, far_col = ST.build_all()
    scene = bpy.context.scene
    car_col = C.new_collection("Car")
    car = CAR.build(collection=car_col, location=(0, 0, 0))
    # slight drift angle so the hero car reads as "sideways"
    car["root"].rotation_euler = (0, 0, math.radians(-14))
    CAR.underglow_lights(collection=car_col)

    # camera
    cam_data = bpy.data.cameras.new("HeroCam")
    cam_data.lens = 35
    cam = bpy.data.objects.new("HeroCam", cam_data)
    env_col.objects.link(cam)
    scene.camera = cam
    cam.location = (4.6, -6.4, 2.05)
    C.look_at(cam, (0.35, 0.1, 0.95))

    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.resolution_x = res
    sc.render.resolution_y = int(res * 9 / 16)
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'

    # ------------------------------------------------------------ export ----
    def export(obj_names, path):
        bpy.ops.object.select_all(action='DESELECT')
        for n in obj_names:
            ob = bpy.data.objects.get(n)
            if ob:
                ob.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=path, export_format='GLB', use_selection=True,
            export_apply=True, export_yup=True, export_cameras=False,
            export_lights=False, export_materials='EXPORT')
        print("EXPORTED", path, os.path.getsize(path))

    car_objs = [o.name for o in car_col.all_objects]
    export(car_objs, os.path.join(out_dir, "car.glb"))

    # the street (tiled by the engine) and the static backdrop
    export([o.name for o in env_col.all_objects], os.path.join(out_dir, "env_street.glb"))
    export([o.name for o in far_col.all_objects], os.path.join(out_dir, "env_far.glb"))

    # ------------------------------------------------------------- shots ----
    if render:
        shots = [
            ("hero", (4.6, -6.4, 2.05), (0.35, 0.1, 0.95), 35),
            ("rear_drift", (-6.2, -4.4, 1.55), (-0.4, 0.2, 0.85), 45),
            ("top_car", (0.2, -4.0, 6.5), (0.0, 0.0, 0.5), 40),
            ("street_wide", (-9.0, -22.0, 5.2), (0.0, 8.0, 1.2), 26),
            ("city_hero", (-13.0, -30.0, 3.0), (-2.0, 4.0, 2.0), 30),
        ]
        for name, loc, tgt, lens in shots:
            cam.location = loc
            cam_data.lens = lens
            C.look_at(cam, tgt)
            sc.render.filepath = os.path.join(shots_dir, f"{name}.png")
            bpy.ops.render.render(write_still=True)
            print("SHOT", sc.render.filepath)

    blend = os.path.join(os.path.dirname(out_dir.rstrip("/")), "carx_blender.blend")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))
    print("SAVED", os.path.abspath(blend))
    return car


if __name__ == "__main__":
    a = parse_args()
    build(a.out, a.shots, a.render, a.samples, a.res)
