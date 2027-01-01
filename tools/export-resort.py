import bpy
import sys
import json
import numpy as np
from pathlib import Path

target=Path(sys.argv[sys.argv.index('--')+1])
target.mkdir(exist_ok=True,parents=True)
tiles={}
models={}
buffers={}
def material_tile(material):
    key=material.name
    if key not in tiles:
        images=[node.image for node in material.node_tree.nodes if node.type=='TEX_IMAGE' and node.image]
        base=next((item for item in images if '_BC' in item.name),None)
        if not base:
            base=next((item for item in images if '_A.' not in item.name and '_N.' not in item.name),None)
        alpha=next((item for item in images if '_A.' in item.name),None)
        for item in [base,alpha]:
            if item and not (target/item.name).exists():
                (target/item.name).write_bytes(bytes(item.packed_file.data))
        tiles[key]=dict(id=196+len(tiles),base=base.name if base else None,alpha=alpha.name if alpha else None)
    return tiles[key]['id']

def export(name,items,rotation=0,standalone=False):
    faces=[]
    cosine,sine=np.cos(rotation),np.sin(rotation)
    basis=np.array([[cosine,-sine,0],[0,0,1],[-sine,-cosine,0]])
    for obj in items:
        mesh=obj.data
        mesh.calc_loop_triangles()
        transform=np.identity(4) if standalone else np.array(obj.matrix_world)
        matrix=basis@transform[:3,:3]
        positions=np.empty((len(mesh.vertices),3),'f4')
        mesh.vertices.foreach_get('co',positions.ravel())
        positions=positions@matrix.T+basis@transform[:3,3]
        indices=np.empty(len(mesh.loops),'i4')
        mesh.loops.foreach_get('vertex_index',indices)
        uv=np.zeros((len(indices),2),'f4')
        if mesh.uv_layers.active:
            mesh.uv_layers.active.data.foreach_get('uv',uv.ravel())
        normals=np.empty((len(indices),3),'f4')
        mesh.corner_normals.foreach_get('vector',normals.ravel())
        normals=normals@np.linalg.inv(matrix)
        normals/=np.maximum(1e-9,np.linalg.norm(normals,axis=1,keepdims=True))
        triangles=np.empty((len(mesh.loop_triangles),3),'i4')
        mesh.loop_triangles.foreach_get('loops',triangles.ravel())
        material_ids=np.empty(len(triangles),'i4')
        mesh.loop_triangles.foreach_get('material_index',material_ids)
        tile=np.array([material_tile(slot.material) for slot in obj.material_slots])[material_ids]
        values=np.column_stack([positions[indices],normals,uv,np.zeros(len(indices))])[triangles]
        values[:,:,8]=tile[:,None]
        if np.linalg.det(matrix)<0:
            values=values[:,::-1]
        faces.append(values)
    data=np.concatenate(faces).reshape(-1,9)
    pos=data[:,:3]
    origin=(pos.max(axis=0)+pos.min(axis=0))/2
    origin[1]=pos[:,1].min()
    if name.startswith(('Palm','Bush')):
        origin[[0,2]]=0
    pos-=origin
    vertices,indices=np.unique(data.astype('<f4'),axis=0,return_inverse=True)
    buffers[name]=vertices
    buffers[name+'_faces']=indices.ravel()
    models[name]=[float(value) for value in np.ptp(pos,axis=0)]

for suffix in ['Palm_1','Palm_2','Palm_3','Palm_4','Palm_5','Bush_1','Bush_2','Bush_3','Table','Chair','Umbrella']:
    export(suffix,[bpy.data.objects['SM_'+suffix]],standalone=True)
for number,rotation in [(1,0),(2,0),(3,np.pi/2),(4,0)]:
    export('Villa_'+str(number),bpy.data.collections['Building_'+str(number)+'_Blueprint'].objects,rotation)
for label,paint,angle in [('Forest','red',-np.pi/2),('Sunset','blue',np.pi/2)]:
    export(label,bpy.data.collections['Motorbike_'+paint+'_Blueprint2'].objects,angle)
assert len(tiles)<=60
np.savez(target/'resort.npz',**buffers)
(target/'resort.json').write_text(json.dumps(dict(models=models,tiles=tiles)),encoding='utf8')
print(len(tiles),[(name,tuple(round(value,2) for value in size)) for name,size in models.items()])
print([name for name,tile in tiles.items() if not tile['base']])
