"""Offline Blender 4.5 asset renders. Run from the WORDOPOLIS repository.

blender -b --threads 4 --python tools/render_wordopolis.py -- --only board
Omit --only to render every static asset. No external textures are loaded.
"""

import argparse
import json
import math
import string
import sys
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "game" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
FONT = bpy.data.fonts.load("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
ELEVATION = math.radians(35)
VALUES = dict(zip(string.ascii_uppercase, [1, 3, 3, 2, 1, 4, 2, 4, 1, 8, 5, 1, 3, 1, 1, 3, 10, 1, 1, 1, 1, 4, 4, 8, 4, 10]))
COLORS = {
    "blue": (0.025, 0.25, 0.77, 1),
    "red": (0.72, 0.055, 0.045, 1),
    "yellow": (1.0, 0.64, 0.035, 1),
    "green": (0.025, 0.43, 0.17, 1),
    "teal": (0.015, 0.41, 0.37, 1),
    "purple": (0.40, 0.11, 0.58, 1),
}


def material(name, color, roughness=0.4, metallic=0, coat=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = color
    p.inputs["Roughness"].default_value = roughness
    p.inputs["Metallic"].default_value = metallic
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = 0.22
    return m


def textured(name, dark, light, kind="wood", roughness=0.4, coat=0):
    m = material(name, light, roughness, coat=coat)
    n, l = m.node_tree.nodes, m.node_tree.links
    p = n.get("Principled BSDF")
    coord = n.new("ShaderNodeTexCoord")
    mapping = n.new("ShaderNodeVectorMath")
    mapping.operation = "MULTIPLY"
    mapping.inputs[1].default_value = (3, 90, 7) if kind == "wood" else ((1, 5, 1) if kind == "paper" else (1, 1, 1))
    l.new(coord.outputs["Generated"], mapping.inputs[0])
    noise = n.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3 if kind == "wood" else 145
    noise.inputs["Detail"].default_value = 3
    noise.inputs["Roughness"].default_value = 0.7
    l.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[0].color = dark
    ramp.color_ramp.elements[1].position = 0.83
    ramp.color_ramp.elements[1].color = light
    l.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    l.new(ramp.outputs["Color"], p.inputs["Base Color"])
    fine = n.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = 210 if kind in ("felt", "paper") else 145
    fine.inputs["Detail"].default_value = 2
    l.new(mapping.outputs["Vector"], fine.inputs["Vector"])
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = {"wood": 0.20, "felt": 0.36, "ceramic": 0.12, "paper": 0.3}.get(kind, 0.15)
    bump.inputs["Distance"].default_value = 0.018 if kind == "felt" else 0.009
    l.new(fine.outputs["Fac"], bump.inputs["Height"])
    l.new(bump.outputs["Normal"], p.inputs["Normal"])
    if kind == "felt":
        p.inputs["Sheen Weight"].default_value = 0.10
        p.inputs["Sheen Tint"].default_value = (0.10, 0.24, 0.12, 1)
        p.inputs["Sheen Roughness"].default_value = 0.75
        # Two crossing thread directions add actual woven relief.
        waves = []
        for direction in ("X", "Y"):
            w = n.new("ShaderNodeTexWave")
            w.wave_type = "BANDS"
            w.bands_direction = direction
            w.inputs["Scale"].default_value = 220
            w.inputs["Distortion"].default_value = 2
            l.new(coord.outputs["Generated"], w.inputs["Vector"])
            waves.append(w)
        mix = n.new("ShaderNodeMath")
        mix.operation = "MULTIPLY"
        l.new(waves[0].outputs["Fac"], mix.inputs[0])
        l.new(waves[1].outputs["Fac"], mix.inputs[1])
        weave = n.new("ShaderNodeBump")
        weave.inputs["Strength"].default_value = 0.17
        weave.inputs["Distance"].default_value = 0.008
        l.new(mix.outputs[0], weave.inputs["Height"])
        l.new(bump.outputs["Normal"], weave.inputs["Normal"])
        l.new(weave.outputs["Normal"], p.inputs["Normal"])
    return m


def cube(name, loc, size, mat, bevel=0.06):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Soft manufactured edges", "BEVEL")
        mod.width = bevel
        mod.segments = 5
        obj.modifiers.new("Weighted face normals", "WEIGHTED_NORMAL")
    return obj


def cylinder(name, loc, radius, depth, mat, bevel=0.04):
    bpy.ops.mesh.primitive_cylinder_add(vertices=80, radius=radius, depth=depth, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    mod = obj.modifiers.new("Rounded edges", "BEVEL")
    mod.width = bevel
    mod.segments = 4
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def sphere(name, loc, scale, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def text_obj(body, loc, size, mat, standing=False, depth=0.008):
    curve = bpy.data.curves.new("Embossed " + body, "FONT")
    curve.body = body
    curve.font = FONT
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.size = size
    curve.extrude = depth
    curve.bevel_depth = 0.003
    curve.bevel_resolution = 3
    obj = bpy.data.objects.new("Lettering " + body, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    if standing:
        obj.rotation_euler.x = math.pi / 2
    obj.data.materials.append(mat)
    return obj


def curve_line(name, points, mat, radius=0.014, cyclic=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 16
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for p, co in zip(spline.points, points):
        p.co = (*co, 1)
    spline.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def frame(name, x, y, z, width, height, mat, radius=0.01):
    return curve_line(name, [(x-width/2, y-height/2, z), (x+width/2, y-height/2, z), (x+width/2, y+height/2, z), (x-width/2, y+height/2, z)], mat, radius, True)


def area(name, loc, power, size, color=(1, 1, 1)):
    bpy.ops.object.light_add(type="AREA", location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.data.energy = power
    obj.data.shape = "DISK"
    obj.data.size = size
    obj.data.color = color
    obj.rotation_euler = (Vector((0, 0, 0.4)) - obj.location).to_track_quat("-Z", "Y").to_euler()


def scene_setup(width, height, ortho, target_z=0.3, board=False):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48 if board else 32
    scene.cycles.use_denoising = True
    scene.cycles.adaptive_threshold = 0.045
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB" if board else "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 100
    scene.render.film_transparent = not board
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.31, 0.37, 0.43, 1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.42
    bpy.ops.object.camera_add()
    cam = bpy.context.object
    cam.name = "Camera 35 degrees above table"
    horizontal = Vector((0, -17, 0)) if board else Vector((2.0, -9.0, 0))
    cam.location = horizontal + Vector((0, 0, target_z + horizontal.length * math.tan(ELEVATION)))
    target = Vector((0, 0, target_z))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = ortho
    cam.data.lens = 50
    scene.camera = cam
    if board:
        area("Warm large softbox", (-6, -4, 11), 1900, 7, (1, 0.85, 0.65))
        area("Cool window fill", (6, 1, 8), 1150, 7, (0.78, 0.88, 1))
        area("Rear rim light", (-1, 7, 10), 1250, 5, (1, 0.94, 0.78))
    else:
        area("Softbox key", (-3, -4, 7), 450, 4, (1, 0.92, 0.80))
        area("Softbox fill", (4, -1, 4), 240, 3, (0.80, 0.90, 1))
        area("Top edge softbox", (0, 4, 6), 370, 3)
    return scene


def render(name):
    scene = bpy.context.scene
    scene.render.filepath = str(ASSETS / (name + ".png"))
    bpy.ops.render.render(write_still=True)
    print("WORDOPOLIS_RENDER_OK", name, flush=True)


def board():
    scene = scene_setup(1280, 720, 14.7, target_z=0.2, board=True)
    walnut = textured("Honey walnut / longitudinal fine grain", (0.105, 0.037, 0.012, 1), (0.38, 0.19, 0.065, 1), roughness=0.33, coat=0.26)
    edgewood = textured("Deep walnut edge", (0.055, 0.018, 0.007, 1), (0.19, 0.075, 0.018, 1), roughness=0.35, coat=0.18)
    felt = textured("Forest green woven felt", (0.012, 0.075, 0.037, 1), (0.025, 0.16, 0.075, 1), "felt", 0.9)
    ivory = textured("Warm ivory ceramic track", (0.69, 0.65, 0.49, 1), (0.86, 0.82, 0.67, 1), "ceramic", 0.32, 0.12)
    brass = material("Brushed warm brass inlay", (0.52, 0.31, 0.095, 1), 0.36, 0.65)
    seam = material("Felt stitching", (0.18, 0.32, 0.14, 1), 0.85)
    table = textured("Warm deep green table", (0.017, 0.031, 0.025, 1), (0.033, 0.052, 0.039, 1), "felt", 0.95)
    cube("Table catching broad soft shadow", (0, 0, -0.40), (200, 200, 0.15), table)
    cube("Solid walnut underside", (0, 0, -0.05), (12.55, 12.55, 0.52), edgewood, 0.18)
    cube("Recessed green felt bed", (0, 0, 0.24), (11.65, 11.65, 0.16), felt, 0.10)
    for x in (-6.0, 6.0):
        # Build with local grain along X, then rotate the whole rail along Y.
        # Reassigning dimensions after rotation would stretch it across the bed.
        obj = cube("Raised walnut side rail", (x, 0, 0.30), (12.1, 0.50, 0.50), walnut, 0.13)
        obj.rotation_euler.z = math.pi / 2
    for y in (-6.0, 6.0):
        cube("Raised walnut end rail", (0, y, 0.30), (11.65, 0.50, 0.50), walnut, 0.13)
    frame("Inner brass keyline", 0, 0, 0.365, 11.48, 11.48, brass, 0.022)
    frame("Outer brass keyline", 0, 0, 0.535, 12.16, 12.16, brass, 0.012)
    frame("Inside felt stitched border", 0, 0, 0.331, 7.62, 7.62, seam, 0.008)
    frame("Inside felt second stitch", 0, 0, 0.332, 7.48, 7.48, seam, 0.004)
    for x in (-5.99, 5.99):
        for y in (-5.99, 5.99):
            cylinder("Flush brass corner pin", (x, y, 0.551), 0.06, 0.014, brass, 0.006)
    step = 9.38 / 7
    positions = [(-4.69+i*step, -4.69) for i in range(8)]
    positions += [(4.69, -4.69+i*step) for i in range(1, 8)]
    positions += [(4.69-i*step, 4.69) for i in range(1, 8)]
    positions += [(-4.69, 4.69-i*step) for i in range(1, 7)]
    kinds = ["START", "CAT", "CAT", "Fate Card", "CAT", "CAT", "Word Tax", "MOON", "MOON", "Word Jail", "MOON", "MOON", "Fate Card", "STAR", "STAR", "Free Parking Jackpot", "STAR", "STAR", "Word Tax", "WIND", "WIND", "Go To Jail", "WIND", "WIND", "LIGHT", "LIGHT", "LIGHT", "LIGHT"]
    groups = {"CAT": "red", "MOON": "blue", "STAR": "yellow", "WIND": "teal", "LIGHT": "purple"}
    bands = {k: material("Set strip " + k, COLORS[v], 0.4, coat=0.12) for k, v in groups.items()}
    special = material("Special cell dark green strip", (0.045, 0.17, 0.10, 1), 0.5)
    slots = []
    for i, ((x, y), kind) in enumerate(zip(positions, kinds)):
        cube("Track cell %02d %s" % (i, kind), (x, y, 0.37), (1.245, 1.245, 0.10), ivory, 0.075)
        if abs(y) > 4.68:
            strip_loc = (x, y - math.copysign(0.445, y), 0.427)
            strip_size = (1.12, 0.16, 0.022)
        else:
            strip_loc = (x - math.copysign(0.445, x), y, 0.427)
            strip_size = (0.16, 1.12, 0.022)
        cube("Cell %02d inset set band" % i, strip_loc, strip_size, bands.get(kind, special), 0.025)
        bpy.context.view_layer.update()
        def project(co):
            p = world_to_camera_view(scene, scene.camera, Vector(co))
            return [round(p.x * 1280, 3), round((1-p.y) * 720, 3)]
        slots.append({"index": i, "kind": kind, "center_px": project((x, y, 0.43)), "corners_px": [project((x+dx, y+dy, 0.43)) for dx, dy in [(-0.6225, -0.6225), (0.6225, -0.6225), (0.6225, 0.6225), (-0.6225, 0.6225)]], "world_center": [x, y, 0.43]})
    # A restrained, blind-stamped centre medallion leaves the felt usable for UI.
    for a in range(4):
        angle = math.pi / 4 + a * math.pi / 2
        x, y = math.cos(angle)*0.25, math.sin(angle)*0.25
        obj = cube("Quiet felt centre lozenge", (x, y, 0.329), (0.12, 0.12, 0.008), seam, 0.025)
        obj.rotation_euler.z = math.pi / 4
    render("board")
    (ASSETS / "board-layout.json").write_text(json.dumps({"image": "board.png", "width": 1280, "height": 720, "origin": "top left; image pixels", "camera_elevation_degrees": 35, "camera_projection": "orthographic", "order": "clockwise from near-left corner", "slots": slots}, indent=2) + "\n")


def letter_assets(selected):
    scene_setup(256, 224, 2.38, target_z=0.12)
    ceramic = textured("Ivory fired ceramic / fine grain", (0.73, 0.70, 0.59, 1), (0.94, 0.91, 0.79, 1), "ceramic", 0.26, 0.24)
    ink = material("Deep forest letter enamel", (0.012, 0.054, 0.033, 1), 0.25, coat=0.2)
    cube("Thick bevelled ivory letter tile", (0, 0, 0.13), (1.7, 1.7, 0.26), ceramic, 0.10)
    glyph = text_obj("A", (-0.015, 0.015, 0.264), 1.25, ink, depth=0.004)
    score = text_obj("1", (0.565, -0.52, 0.267), 0.24, ink, depth=0.003)
    for letter in ["blank"] + list(string.ascii_lowercase):
        name = "tile-" + letter
        if selected and name not in selected:
            continue
        glyph.hide_render = score.hide_render = letter == "blank"
        if letter != "blank":
            glyph.data.body = letter.upper()
            score.data.body = str(VALUES[letter.upper()])
        render(name)


def token(player, color, letter):
    scene_setup(320, 384, 2.8, target_z=0.85)
    plastic = material(player + " glossy colored plastic", COLORS[color], 0.22, coat=0.48)
    white = material("Warm white plastic lettering", (0.96, 0.95, 0.86, 1), 0.26, coat=0.3)
    dark = material("Friendly dark eyes", (0.009, 0.018, 0.025, 1), 0.2, coat=0.35)
    blush = material("Warm cheek accent", (1.0, 0.29, 0.20, 1), 0.4)
    cylinder("Stable colored token foot", (0, 0, 0.115), 0.69, 0.23, plastic, 0.07)
    cylinder("Ivory base pinstripe", (0, 0, 0.18), 0.675, 0.038, white, 0.013)
    cylinder("Rounded top of token foot", (0, 0, 0.23), 0.63, 0.10, plastic, 0.045)
    cube("Chunky rounded letter character", (0, 0, 1.0), (1.06, 0.44, 1.45), plastic, 0.19)
    text_obj(letter, (0, -0.243, 1.28), 0.78, white, standing=True, depth=0.018)
    for x in (-0.22, 0.22):
        sphere("Ivory eye", (x, -0.245, 0.86), (0.115, 0.053, 0.132), white)
        sphere("Curious pupil", (x+0.013, -0.291, 0.86), (0.052, 0.021, 0.067), dark)
        sphere("Eye highlight", (x-0.005, -0.311, 0.886), (0.016, 0.008, 0.021), white)
        sphere("Cheek", (x*1.50, -0.248, 0.67), (0.063, 0.017, 0.035), blush)
    smile = [(0.16*math.cos(t), -0.266, 0.665 + 0.10*math.sin(t)) for t in [math.pi + i*math.pi/18 for i in range(19)]]
    curve_line("Happy curved smile", smile, dark, 0.018)
    render("token-" + player)


def roof(name, width, depth, bottom, peak, mat):
    x, y = width/2, depth/2
    verts = [(-x, -y, bottom), (x, -y, bottom), (0, -y, peak), (-x, y, bottom), (x, y, bottom), (0, y, peak)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (0, 3, 5, 2), (1, 2, 5, 4)])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bevel = obj.modifiers.new("Hand-painted rounded roof edges", "BEVEL")
    bevel.width = 0.045
    bevel.segments = 3
    obj.modifiers.new("Weighted roof normals", "WEIGHTED_NORMAL")
    return obj


def building(hotel=False):
    scene_setup(320, 320, 3.5 if hotel else 2.9, target_z=0.82 if hotel else 0.65)
    color = "red" if hotel else "green"
    base = COLORS[color]
    light = tuple(min(c*1.18+0.015, 1) for c in base[:3]) + (1,)
    dark = tuple(c*0.6 for c in base[:3]) + (1,)
    wood = textured("Painted wood with visible grain", dark, light, "wood", 0.43, 0.08)
    roofmat = textured("Dark painted wood roof", tuple(c*0.42 for c in base[:3])+(1,), tuple(c*0.80 for c in base[:3])+(1,), "wood", 0.42, 0.06)
    cream = material("Warm cream painted joinery", (0.92, 0.82, 0.59, 1), 0.5)
    glass = material("Deep blue window enamel", (0.035, 0.13, 0.15, 1), 0.23, coat=0.25)
    brass = material("Tiny brass door hardware", (0.64, 0.39, 0.10, 1), 0.27, 0.6)
    width, depth, height = (1.95, 1.30, 1.45) if hotel else (1.30, 1.15, 0.95)
    cube("Bevelled wooden plinth", (0, 0, 0.085), (width+0.18, depth+0.18, 0.17), roofmat, 0.06)
    cube("Solid painted wood building", (0, 0, height/2+0.12), (width, depth, height), wood, 0.055)
    roof("Carved wooden gable roof", width+0.27, depth+0.26, height+0.10, height+0.66, roofmat)
    # Fine horizontal joins expose the miniature's wood construction.
    for z in [0.30+i*0.19 for i in range(int(height/0.19))]:
        cube("Front siding join", (0, -depth/2-0.004, z), (width-0.08, 0.012, 0.009), roofmat, 0.002)
        cube("Side siding join", (width/2+0.004, 0, z), (0.012, depth-0.08, 0.009), roofmat, 0.002)
    cube("Cream door frame", (0, -depth/2-0.021, 0.42), (0.32, 0.055, 0.58), cream, 0.025)
    cube("Painted door", (0, -depth/2-0.054, 0.42), (0.24, 0.022, 0.51), roofmat, 0.018)
    sphere("Brass knob", (0.073, -depth/2-0.077, 0.41), (0.025, 0.016, 0.025), brass)
    def window(x, z):
        cube("Cream window frame", (x, -depth/2-0.022, z), (0.29, 0.052, 0.30), cream, 0.018)
        cube("Window glass", (x, -depth/2-0.054, z), (0.22, 0.014, 0.23), glass, 0.012)
        cube("Window crossbar", (x, -depth/2-0.064, z), (0.018, 0.012, 0.23), cream, 0.003)
        cube("Window crossbar", (x, -depth/2-0.065, z), (0.22, 0.012, 0.018), cream, 0.003)
    for x in (-width*0.32, width*0.32):
        window(x, 0.54)
        if hotel:
            window(x, 1.12)
    if hotel:
        cube("Cream hotel badge", (0, -depth/2-0.025, 1.15), (0.40, 0.055, 0.39), cream, 0.035)
        text_obj("H", (0, -depth/2-0.059, 1.15), 0.31, roofmat, standing=True)
    else:
        cube("Wooden chimney", (0.36, 0.25, height+0.51), (0.20, 0.22, 0.45), wood, 0.035)
    render("hotel-red" if hotel else "house-green")


def fate_card():
    scene_setup(384, 320, 3.9, target_z=0.04)
    paper = textured("Cream rag paper with fine fibres", (0.73, 0.66, 0.48, 1), (0.95, 0.89, 0.73, 1), "paper", 0.83)
    green = material("Forest green letterpress", (0.016, 0.11, 0.064, 1), 0.7)
    gold = material("Muted golden letterpress", (0.52, 0.30, 0.075, 1), 0.57, 0.15)
    cube("Thick rounded cream fate card", (0, 0, 0.045), (1.90, 2.70, 0.09), paper, 0.075)
    frame("Outer printed border", 0, 0, 0.094, 1.66, 2.44, green, 0.012)
    frame("Inner printed border", 0, 0, 0.095, 1.53, 2.31, gold, 0.007)
    # Radial letterpress seal, all built from curves and geometry.
    for i in range(36):
        a = i*math.tau/36
        r1 = 0.49 if i%2 else 0.46
        r2 = 0.64 if i%2 else 0.70
        curve_line("Sunburst ink ray", [(r1*math.cos(a), r1*math.sin(a), 0.098), (r2*math.cos(a), r2*math.sin(a), 0.098)], gold, 0.009)
    for radius in (0.38, 0.43):
        curve_line("Seal ring", [(radius*math.cos(i*math.tau/80), radius*math.sin(i*math.tau/80), 0.099) for i in range(80)], green, 0.010, True)
    text_obj("?", (0, 0.01, 0.103), 0.79, green, depth=0.001)
    text_obj("FATE", (0, 0.93, 0.099), 0.27, green, depth=0.001)
    text_obj("WORDOPOLIS", (0, -0.95, 0.099), 0.15, green, depth=0.001)
    for x in (-0.66, 0.66):
        for y in (-1.05, 1.05):
            obj = cube("Corner diamond print", (x, y, 0.098), (0.075, 0.075, 0.006), gold, 0.008)
            obj.rotation_euler.z = math.pi/4
    render("fate-card-back")


def main():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="", help="Comma separated asset names")
    selected = set(filter(None, parser.parse_args(args).only.split(",")))
    if not selected or "board" in selected:
        board()
    if not selected or any(s.startswith("tile-") for s in selected):
        letter_assets(selected)
    for player, color, letter in [("you", "blue", "Y"), ("lex", "red", "L"), ("vera", "yellow", "V"), ("milo", "green", "M")]:
        if not selected or "token-"+player in selected:
            token(player, color, letter)
    if not selected or "house-green" in selected:
        building()
    if not selected or "hotel-red" in selected:
        building(True)
    if not selected or "fate-card-back" in selected:
        fate_card()
    print("WORDOPOLIS_RENDER_BATCH_COMPLETE", flush=True)


if __name__ == "__main__":
    main()
