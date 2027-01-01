from pathlib import Path
import json
import zlib
import numpy as np
from PIL import Image

assets=Path(__file__).resolve().parents[1]/'assets'
folder=assets/'japan'
manifest=json.loads((folder/'idyllic-cn-v1.json').read_text(encoding='utf8'))
data=zlib.decompress((folder/'idyllic-cn-v1.bin').read_bytes())
meshes=manifest['meshes']
instances=[item for item in manifest['instances'] if item[1]!='Train Assets' and not meshes[item[0]]['name'].startswith(('SM_utility_pole','SM_cable'))]
keep={item[0] for item in instances}
keep.update(index for index,record in enumerate(meshes) if record['name']=='SM_train_japan_01')
records=[]
offset=0
mapping={}
chunks=[]
for index,record in enumerate(meshes):
    count=record['vertices']
    vertices=np.frombuffer(data,dtype='<f4',offset=offset,count=count*6).reshape(count,6)
    offset+=count*24
    size=record['count']*(4 if count>=65536 else 2)
    faces=data[offset:offset+size]
    offset+=(size+3)//4*4
    if index not in keep:
        continue
    mapping[index]=len(records)
    values=vertices[:,[0,1,2,4,5]].astype('f8')
    low=values.min(axis=0)
    step=np.maximum(np.ptp(values,axis=0)/65535,1e-10)
    packed=np.rint((values-low)/step).astype('<u2')
    assert np.max(step[:3])<.003
    record.update(low=low.tolist(),step=step.tolist())
    records.append(record)
    chunks.extend([packed.T.copy().view('u1').reshape(5,count,2).transpose(0,2,1).tobytes(),vertices.view('u1')[:,12:16].T.tobytes(),faces])
assert offset==len(data)
for item in instances:
    item[0]=mapping[item[0]]
metadata=json.dumps(dict(meshes=records,instances=instances),separators=(',',':')).encode()
(folder/'town-bay-v1.bin').write_bytes(zlib.compress(len(metadata).to_bytes(4,'little')+metadata+b''.join(chunks),9))
print(len(instances),len(records),(folder/'town-bay-v1.bin').stat().st_size)
for original,target,quality,limit in [
    ('sky-cyan-original.png','sky-bay-v1.webp',91,3840),
    ('japan/buildings-atlas-v1.png','japan/buildings-bay-v1.webp',94,4096),
    ('vehicles/cars-atlas-v1.png','vehicles/cars-bay-v1.webp',97,2048),
    ('motuo_basecolor.jpg','scooter-bay-v1.webp',93,2048)
]:
    with Image.open(assets/original) as image:
        image.thumbnail((limit,limit),Image.Resampling.LANCZOS)
        image.save(assets/target,quality=quality,method=5)
    print(target,(assets/target).stat().st_size)
