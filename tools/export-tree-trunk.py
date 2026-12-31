import json
import sys
import zlib
from pathlib import Path

import bpy
import numpy as np

source = Path(sys.argv[sys.argv.index('--') + 1])
output = Path(__file__).resolve().parents[1] / 'assets' / 'trees'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(source), use_image_search=False)
bpy.context.view_layer.update()
tree, = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
tree.data.transform(tree.matrix_world)
tree.matrix_world.identity()
points = np.array([vertex.co[:] for vertex in tree.data.vertices])
height = np.ptp(points[:, 2])
bottom = points[:, 2].min()
stem = points[(points[:, 2] - bottom < .2 * height) & (points[:, 2] - bottom > .08 * height)]
origin = (stem.max(0) + stem.min(0)) * .5
origin[2] = bottom
fit = .79 / height


def extract(mesh):
    mesh.calc_loop_triangles()
    uv = mesh.uv_layers.active.data
    normals = mesh.corner_normals
    rows = []
    for face in mesh.loop_triangles:
        for vertex, corner in zip(face.vertices, face.loops):
            east, north, up = (np.array(mesh.vertices[vertex].co[:]) - origin) * fit
            normal = normals[corner].vector
            rows.append([east, up, -north, normal.x, normal.z, -normal.y, *uv[corner].uv])
    return np.asarray(rows, dtype='<f4')


def export_map(image, name, resolution, quality):
    image.scale(resolution, resolution)
    image.file_format = 'JPEG'
    image.filepath_raw = str(output / name)
    bpy.context.scene.render.image_settings.quality = quality
    image.save(quality=quality)


def pixels(channel):
    image, = [item for item in bpy.data.images if channel in item.filepath.lower()]
    image.scale(512, 512)
    values = np.empty(512 * 512 * 4, dtype=np.float32)
    image.pixels.foreach_get(values)
    return values.reshape(-1, 4)


color, = [image for image in bpy.data.images if 'basecolor' in image.filepath.lower()]
export_map(color, 'tree-bark-v1.jpg', 1024, 93)
detail = pixels('normal_bake')
detail[:, 2] = pixels('roughness')[:, 0]
packed = bpy.data.images.new('BarkNormalsRoughness', 512, 512, alpha=False)
packed.colorspace_settings.name = 'Non-Color'
packed.pixels.foreach_set(detail.ravel())
packed.file_format = 'PNG'
packed.filepath_raw = str(output / 'tree-bark-detail-v1.png')
packed.save()

near = extract(tree.data)
modifier = tree.modifiers.new('DistantBranches', 'DECIMATE')
modifier.ratio = .153
modifier.use_collapse_triangulate = True
evaluated = tree.evaluated_get(bpy.context.evaluated_depsgraph_get())
far = extract(evaluated.to_mesh())
evaluated.to_mesh_clear()
previous = json.loads((output / 'tree2-v1.json').read_text(encoding='utf-8'))
raw = zlib.decompress((output / 'tree2-v1.bin').read_bytes())
template = np.frombuffer(raw, dtype='<f4').reshape(-1, previous['stride'])[:previous['ranges']['near']['count']]
foliage = template[template[:, 6] > 1.5, :6]
crown = np.pad(foliage, ((0, 0), (0, 2)))
arrays = {'crown': crown, 'near': near, 'far': far}
manifest = {'source': source.name, 'stride': 8, 'palettes': {'canopy': previous['palettes']['canopy']}, 'ranges': {}}
offset = 0
for name, data in arrays.items():
    assert np.isfinite(data).all() and len(data) % 3 == 0
    manifest['ranges'][name] = {'start': offset, 'count': len(data)}
    offset += len(data)
(output / 'tree-fbx-v1.bin').write_bytes(zlib.compress(np.concatenate(list(arrays.values())).tobytes(), 9))
(output / 'tree-fbx-v1.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
print('Tree mesh triangles', {name: len(data) // 3 for name, data in arrays.items()})
