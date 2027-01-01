import bpy
import json
import sys
import zlib
from pathlib import Path
import numpy as np

root=Path(__file__).resolve().parents[1]
target=root/'assets'/'japan'
scratch=Path(sys.argv[sys.argv.index('--')+1])
scratch.mkdir(exist_ok=True,parents=True)
tiles={}
textures=[]
meshes=[]
cache={}
chunks=[]
instances=[]
basis=np.array([[1,0,0,0],[0,0,1,0],[0,-1,0,0],[0,0,0,1]],dtype=float)
lettering={'chinesefood':'家常小馆','flowerstore':'鲜花','konbini':'便利店','library':'书屋','manga':'漫画屋','postoffice':'星球邮局'}
font=bpy.data.fonts.load('C:/Windows/Fonts/simhei.ttf')

def chineseSign(source,label):
    curve=bpy.data.curves.new('Storefront','FONT')
    curve.font=font
    curve.body=label
    curve.resolution_u=3
    curve.extrude=.045
    curve.bevel_depth=.006
    curve.bevel_resolution=0
    obj=bpy.data.objects.new('ShopName',curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bounds=np.array([vertex.co[:] for vertex in source.vertices])
    coords=np.array([vertex.co[:] for vertex in mesh.vertices])
    centered=(coords-coords.min(0))/np.ptp(coords,axis=0)-.5
    transformed=centered[:,[0,2,1]]*np.array([1,-1,1])*np.ptp(bounds,axis=0)+(bounds.min(0)+bounds.max(0))*.5
    mesh.vertices.foreach_set('co',transformed.astype('f4').ravel())
    mesh.update()
    bpy.data.objects.remove(obj,do_unlink=True)
    return mesh

def materialInfo(mat):
    key=mat.name if mat else ''
    if key in tiles:
        return tiles[key]
    tint=[.52,.52,.52,1]
    scale=[1,1,0,0]
    image=None
    alpha=False
    if mat:
        shader=next(node for node in mat.node_tree.nodes if node.type=='BSDF_PRINCIPLED')
        tint=list(shader.inputs['Base Color'].default_value)
        link=shader.inputs['Base Color'].links
        if link:
            node=link[0].from_node
            if node.type=='MIX_RGB':
                tint=list(node.inputs[2].default_value)
                node=node.inputs[1].links[0].from_node if node.inputs[1].links else None
            if node and node.type=='TEX_IMAGE' and node.image:
                image=node.image.name
                if node.inputs['Vector'].links:
                    mapping=node.inputs['Vector'].links[0].from_node
                    if mapping.type=='MAPPING':
                        scale=[*mapping.inputs['Scale'].default_value[:2],*mapping.inputs['Location'].default_value[:2]]
        alpha=bool(shader.inputs['Alpha'].links)
    tiles[key]=(len(textures),scale)
    textures.append(dict(name=key,image=image,color=tint,alpha=alpha))
    return tiles[key]

def refine(rows,limit):
    complete=[]
    while len(rows):
        edge=rows[:,:,:3]-np.roll(rows[:,:,:3],1,axis=1)
        split=np.max(np.sum(edge*edge,axis=2),axis=1)>limit*limit
        complete.append(rows[~split])
        if not split.any():
            break
        faces=rows[split]
        midpoints=(faces+np.roll(faces,-1,axis=1))*.5
        rows=np.concatenate([midpoints]+[np.stack((faces[:,index],midpoints[:,index],midpoints[:,index-1]),axis=1) for index in range(3)])
    return np.concatenate(complete)

def export(obj):
    name='TerrainGrass' if obj.name.startswith('Terrain Grass ') else obj.name.split(' (')[0]
    mesh=obj.data
    slots=tuple(slot.name for slot in obj.material_slots)
    key=(mesh.name,slots)
    if key in cache:
        return cache[key]
    if name.startswith('SM_sign_3d_'):
        mesh=chineseSign(mesh,lettering[name.removeprefix('SM_sign_3d_')])
    mesh.calc_loop_triangles()
    corners=len(mesh.loops)
    positions=np.empty((len(mesh.vertices),3),dtype='<f4')
    mesh.vertices.foreach_get('co',positions.ravel())
    ids=np.empty(corners,dtype='i4')
    mesh.loops.foreach_get('vertex_index',ids)
    normals=np.empty((corners,3),dtype='<f4')
    mesh.corner_normals.foreach_get('vector',normals.ravel())
    uv=np.zeros((corners,2),dtype='<f4')
    if mesh.uv_layers.active:
        mesh.uv_layers.active.data.foreach_get('uv',uv.ravel())
    triangles=np.empty((len(mesh.loop_triangles),3),dtype='i4')
    mesh.loop_triangles.foreach_get('loops',triangles.ravel())
    materials=np.empty(len(mesh.loop_triangles),dtype='i4')
    mesh.loop_triangles.foreach_get('material_index',materials)
    values=np.column_stack((positions[ids],normals,uv,np.zeros(corners,dtype='f4')))[triangles]
    values[:,:,[1,2,4,5]]=values[:,:,[2,1,5,4]]
    values[:,:,[2,5]]*=-1
    glass=np.zeros(len(triangles),dtype=bool)
    mask=np.ones(len(triangles),dtype=bool)
    for index,slot in enumerate(obj.material_slots):
        selected=materials==index
        if slot.name=='M_invisible':
            mask[selected]=False
            continue
        if name=='SM_train_japan_01' and slot.name.startswith('M_glass'):
            glass[selected]=True
        tile,scale=materialInfo(slot.material)
        values[selected,:,6:8]=values[selected,:,6:8]*scale[:2]+scale[2:]
        values[selected,:,8]=tile
    values=np.concatenate([values[mask & ~glass],values[glass]])
    if name.startswith(('SM_street','SM_sidewalk','SM_asphalt_circle','SM_platform','SM_curbs')):
        values=refine(values,1.22 if name.startswith('SM_street') else 2.1)
    records=values.reshape(-1,9)
    dtype=np.dtype([('position','<f4',3),('normal','i1',3),('tile','u1'),('uv','<f4',2)])
    packed=np.empty(len(records),dtype=dtype)
    packed['position']=records[:,:3]
    packed['normal']=np.rint(np.clip(records[:,3:6],-1,1)*127)
    packed['tile']=records[:,8]
    packed['uv']=records[:,6:8]
    unique,indices=np.unique(packed,return_inverse=True)
    assert len(textures)<256
    wide=len(unique)>=65536
    chunks.extend([unique.tobytes(),indices.astype('<u4' if wide else '<u2').tobytes()])
    if indices.size%2 and not wide:
        chunks.append(bytes(2))
    cache[key]=len(meshes)
    meshes.append(dict(name=name,vertices=len(unique),count=indices.size,glass=int(glass.sum())*3))
    return cache[key]

objects=sorted((obj for obj in bpy.context.scene.objects if obj.type=='MESH' and obj.name.startswith('SM_')),key=lambda obj:obj.name)
assert len(objects)==2295
objects.extend(obj for obj in bpy.data.collections['Terrain Grass - Density Reconstruction'].objects
               if 64<-obj.location.x<228 and 186<-obj.location.y<323)
for obj in objects:
    mesh=export(obj)
    matrix=basis@np.array(obj.matrix_world)@basis.T
    instances.append([mesh,obj.users_collection[0].name,[round(float(value),7) for value in matrix[:3].ravel()]])
terrain=['japan_terrain_-3577680798537926919.png','M_grasstexture_stylized 1.png','M_dirttexture_stylized.png','M_curbstones_Normal.png','M_curbstones_BaseMap.png','M_groundtiles_BaseMap.png','M_groundtiles_nrm.png','M_manhole_Normal.png','M_signs_traffic_BaseMap.png','M_trafficsigns_02_BaseMap.png']
for image in set(terrain+[entry['image'] for entry in textures if entry['image']]):
    (scratch/image).write_bytes(bytes(bpy.data.images[image].packed_file.data))
(scratch/'tiles.json').write_text(json.dumps(textures),encoding='utf-8')
assert len(instances)>2295
payload=zlib.compress(b''.join(chunks),8)
(target/'idyllic-cn-v1.bin').write_bytes(payload)
(target/'idyllic-cn-v1.json').write_text(json.dumps(dict(source=Path(bpy.data.filepath).name,meshes=meshes,instances=instances),separators=(',',':')),encoding='utf-8')
print(len(instances),'instances',len(meshes),'meshes',len(textures),'tiles',len(payload),'bytes',sum(mesh['count']//3 for mesh in meshes),'triangles')
