from pathlib import Path
import sys
import json
import zlib
import numpy as np
from PIL import Image,ImageDraw

source=Path(sys.argv[1])
assets=Path(__file__).resolve().parents[1]/'assets'/'japan'
info=json.loads((source/'resort.json').read_text(encoding='utf8'))
raw=zlib.decompress((assets/'town-bay-v1.bin').read_bytes())
length=int.from_bytes(raw[:4],'little')
library=json.loads(raw[4:4+length])
meshes=library['meshes']
chunks=[raw[4+length:]]
atlas=Image.open(assets/'idyllic-atlas-cn-v1.webp').convert('RGBA')

for name,tile in info['tiles'].items():
    image=Image.open(source/tile['base']).convert('RGB')
    if name.startswith('M_Motorbike'):
        image.thumbnail((768,768),Image.Resampling.LANCZOS)
        hsv=np.array(image.convert('HSV'))
        body=(hsv[:,:,1]>85)&(hsv[:,:,2]>48)
        if name.endswith('blue'):
            body&=(hsv[:,:,0]<62)
            hsv[:,:,0][body]=8
            label='sunset'
        else:
            body&=(hsv[:,:,0]>129)&(hsv[:,:,0]<201)
            hsv[:,:,0][body]=107
            hsv[:,:,1][body]=hsv[:,:,1][body]*.72
            label='forest'
        Image.fromarray(hsv,'HSV').convert('RGB').save(assets/(label+'-resort-v1.webp'),quality=94)
        continue
    red,green,blue=image.split()
    image=Image.merge('RGB',(blue,green,red)).resize((240,240),Image.Resampling.LANCZOS).convert('RGBA')
    if tile['alpha']:
        mask=Image.open(source/tile['alpha']).getchannel(0).resize(image.size,Image.Resampling.LANCZOS)
        image.putalpha(mask.point(lambda value:255 if value>88 else 0))
    padded=Image.fromarray(np.pad(np.array(image),((8,8),(8,8),(0,0)),mode='wrap'))
    atlas.paste(padded,(tile['id']%16*256,tile['id']//16*256))
atlas.save(assets/'town-resort-v1.webp',quality=95,method=5)

extra=np.load(source/'resort.npz')
for name in info['models']:
    vertices=extra[name]
    indices=extra[name+'_faces']
    count=len(vertices)
    values=vertices[:,[0,1,2,6,7]].astype('f8')
    low=values.min(axis=0)
    step=np.maximum(np.ptp(values,axis=0)/65535,1e-10)
    packed=np.rint((values-low)/step).astype('<u2')
    normals=np.rint(np.clip(vertices[:,3:6],-1,1)*127).astype('i1').view('u1')
    attributes=np.column_stack((normals,vertices[:,8].astype('u1')))
    chunks.extend([packed.T.copy().view('u1').reshape(5,count,2).transpose(0,2,1).tobytes(),attributes.T.tobytes(),indices.astype('<u4' if count>=65536 else '<u2').tobytes()])
    meshes.append(dict(name='Resort_'+name,vertices=count,count=len(indices),glass=0,low=low.tolist(),step=step.tolist()))

placements=library['instances']
def place(model,category,east,south,angle=0,width=1,height=1,depth=1,base=0):
    cosine,sine=np.cos(angle),np.sin(angle)
    matrix=[cosine*width,0,sine*depth,-east,0,height,0,base,-sine*width,0,cosine*depth,south]
    index=next(i for i,mesh in enumerate(meshes) if mesh['name']==model)
    placements.append([index,category,matrix])

for number,east,south,angle in [(1,75,277.6,0),(2,86,275.51,np.pi/2),(3,98.6,275.45,0),(4,95,299.45,np.pi)]:
    place('Resort_Villa_'+str(number),'buildings',east,south,angle,1.11,1,1.11,-.03)
for east in (78,98):
    place('SM_sidewalk_thin_long','Modular',east,281.2,0,1,1,1)
place('SM_sidewalk_thin_long','Modular',97,293.8,np.pi,1,1,1)
for index,(east,south) in enumerate([(69.8,279),(80.2,279),(92.2,279),(105,279),(87.3,296),(102.4,296)]):
    place('Resort_Palm_'+str(1+index%5),'Nature',east,south,index*1.73,.95,.89,.95,-.11)
    for side in (-1,1):
        place('Resort_Bush_'+str(1+(index+side)%3),'Nature',east+side*.88,south+.22,index+side,.75,.67,.68,-.1)

geometry=b"".join(chunks)
offset=0
vertices=[]
triangles=[]
for mesh in meshes:
    count=mesh['vertices']
    size=count*10
    packed=np.frombuffer(geometry,'u1',size,offset).reshape(5,2,count)
    decoded=packed[:,0].astype('f8')+256*packed[:,1].astype('f8')
    vertices.append((decoded.T*mesh['step']+mesh['low'])[:,:3])
    offset+=count*14
    faces=np.frombuffer(geometry,'<u4' if count>=65536 else '<u2',mesh['count'],offset)
    triangles.append(faces.reshape(-1,3))
    offset+=faces.nbytes
assert offset==len(geometry)
ground=Image.new('L',(2304,1920))
draw=ImageDraw.Draw(ground)
kept=[]
grass=[]
for instance in placements:
    index,category,values=instance
    name=meshes[index]['name']
    transform=np.array(values).reshape(3,4)
    points=vertices[index]@transform[:3,:3].T+transform[:,3]
    pixels=(points[:,[0,2]]*[-1,1]-[50,175])*12
    if name=='TerrainGrass':
        grass.append((instance,pixels))
        continue
    if name.startswith(('SM_street','SM_curbs','SM_sidewalk','SM_asphalt','SM_platform','Resort_Villa')):
        for triangle in pixels[triangles[index]]:
            draw.polygon([tuple(point) for point in triangle],fill=255)
    kept.append(instance)
mask=np.asarray(ground)
for instance,pixels in grass:
    left,top=np.floor(pixels.min(axis=0)-4).astype(int)
    right,bottom=np.ceil(pixels.max(axis=0)+5).astype(int)
    if mask[max(0,top):bottom,max(0,left):right].any():
        continue
    kept.append(instance)
library['instances']=kept
metadata=json.dumps(library,separators=(',',':')).encode()
archive=zlib.compress(len(metadata).to_bytes(4,'little')+metadata+geometry,9)
(assets/'town-resort-v1.bin').write_bytes(archive)
print('grass retained',len(kept)-len(placements)+len(grass),'models',len(placements)-len(grass),'bytes',len(archive))
