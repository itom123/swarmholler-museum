import json
import sys

import bpy
from mathutils import Matrix, Vector

COLOURS = {
    "wall": (0.80, 0.79, 0.77), "floor": (0.10, 0.10, 0.10), "ceiling": (0.80, 0.80, 0.80), "skirting": (0.02, 0.02, 0.02),
    "edge": (0.75, 0.75, 0.73), "work": (0.50, 0.50, 0.50), "door": (0.60, 0.59, 0.56), "paper": (0.85, 0.85, 0.86),
    "projection": (0.45, 0.62, 0.62), "socket": (0.30, 0.30, 0.30), "object": (0.40, 0.40, 0.39),
}


def place(point):
    x, up, out = point
    return Vector((x, -out, up)) / 100


def material(name, colour, image=None, one_sided=False):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    made.use_backface_culling = one_sided
    surface = made.node_tree.nodes["Principled BSDF"]
    surface.inputs["Base Color"].default_value = (*colour, 1)
    surface.inputs["Roughness"].default_value = 0.85
    if image:
        node = made.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(image)
        made.node_tree.links.new(node.outputs["Color"], surface.inputs["Base Color"])
    return made


def solid(name, points, faces, materials, indexes, extras):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([place(point) for point in points], [], faces)
    for made in materials:
        mesh.materials.append(made)
    layer = mesh.uv_layers.new()
    for face, index in zip(mesh.polygons, indexes):
        face.material_index = index
        if len(face.loop_indices) == 4:
            for loop, at in zip(face.loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
                layer.data[loop].uv = at
    thing = bpy.data.objects.new(name, mesh)
    for key, value in extras.items():
        thing[key] = value
    bpy.context.scene.collection.objects.link(thing)
    return thing


def flat(name, corners, made, extras):
    top_left, top_right, bottom_right, bottom_left = corners
    return solid(name, [bottom_left, bottom_right, top_right, top_left], [(0, 1, 2, 3)], [made], [0], extras)


def panel(entry, edge, extras):
    front = material(entry["id"], COLOURS[entry["kind"]], entry["image"])
    order = (3, 2, 1, 0)
    points = [entry["corners"][index] for index in order] + [entry["back"][index] for index in order]
    faces = [(0, 1, 2, 3), (4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3)]
    return solid(f"{entry['kind']}-{entry['id']}", points, faces, [front, edge], [0, 1, 1, 1, 1], extras)


def build(room):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    made = {name: material(name, COLOURS[name], one_sided=name in ("wall", "floor", "ceiling")) for name in ("wall", "floor", "ceiling", "skirting", "edge")}
    for wall in room["walls"]:
        flat(f"wall-{wall['id']}", wall["corners"], made["wall"], {"kind": "wall", "wall": wall["id"]})
        if wall["skirting"]:
            flat(f"skirting-{wall['id']}", wall["skirting"], made["skirting"], {"kind": "skirting"})
    floor = [(x, 0, z) for x, z in reversed(room["floor"])]
    solid("floor", floor, [tuple(range(len(floor)))], [made["floor"]], [0], {"kind": "floor"})
    if room["ceilingCm"]:
        ceiling = [(x, room["ceilingCm"], z) for x, z in room["floor"]]
        solid("ceiling", ceiling, [tuple(range(len(ceiling)))], [made["ceiling"]], [0], {"kind": "ceiling"}).visible_shadow = False
    for entry in room["works"]:
        panel(entry, made["edge"], {
            "kind": "work", "catalogueId": entry["id"], "title": entry["title"], "widthCm": entry["widthCm"], "heightCm": entry["heightCm"],
            "position": room["position"],
        })
    for entry in room["fittings"]:
        panel(entry, made["edge"], {"kind": entry["kind"], "fittingId": entry["id"], "title": entry["title"]})


def picture(view, target):
    scene = bpy.context.scene
    lens = bpy.data.cameras.new("photo")
    lens.sensor_fit, lens.sensor_width, lens.lens = "HORIZONTAL", 36, 36 * view["focal"] / view["width"]
    camera = bpy.data.objects.new("photo", lens)
    axes = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    turn = axes @ Matrix(view["rotation"]).transposed() @ Matrix(((1, 0, 0), (0, -1, 0), (0, 0, -1)))
    camera.matrix_world = Matrix.Translation(place(view["centre"])) @ turn.to_4x4()
    scene.collection.objects.link(camera)
    scene.camera = camera
    world = bpy.data.worlds.new("light")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    scene.world = world
    scene.render.engine = "CYCLES"
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = "CPU", 24, True
    scene.render.threads_mode, scene.render.threads = "FIXED", view["threads"]
    scene.render.resolution_x, scene.render.resolution_y = view["width"], view["height"]
    scene.view_settings.view_transform = "Standard"
    scene.render.filepath = target
    bpy.ops.render.render(write_still=True)


def main(source, model, view=None, target=None):
    with open(source, encoding="utf-8") as stream:
        build(json.load(stream))
    bpy.ops.export_scene.gltf(filepath=model, export_format="GLB", export_extras=True, export_yup=True, export_image_format="JPEG", export_jpeg_quality=85)
    if view:
        with open(view, encoding="utf-8") as stream:
            picture(json.load(stream), target)


if __name__ == "__main__":
    main(*sys.argv[sys.argv.index("--") + 1:])
