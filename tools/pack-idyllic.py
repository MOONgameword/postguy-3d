from pathlib import Path
import sys
import json
import numpy as np
from PIL import Image
from localize_idyllic import localize,legacy_props
source=Path(sys.argv[1])
out=Path(__file__).resolve().parents[1]/'assets'/'japan'
tiles=json.loads((source/'tiles.json').read_text())
atlas=Image.new('RGBA',(4096,4096))
for index,material in enumerate(tiles):
    image=Image.open(source/material['image']).convert('RGBA') if material['image'] else Image.new('RGBA',(1,1),'white')
    image=localize(index,image)
    rgb=np.asarray(image.resize((240,240),Image.Resampling.LANCZOS),dtype='f4')/255
    rgb[:,:,:3]*=np.maximum(material['color'][:3],0)**(1/2.2)
    if not material['alpha']:
        rgb[:,:,3]=1
    else:
        rgb[:,:,3]=(rgb[:,:,3]>.33)
    if material['name'].startswith(('M_dirt_decal','M_decal_tomare','M_restrictedzone')):
        rgb[:,:,3]=0
    tile=Image.fromarray(np.pad(np.uint8(np.clip(rgb,0,1)*255),((8,8),(8,8),(0,0)),mode='wrap'))
    atlas.paste(tile,(index%16*256,index//16*256))
atlas.save(out/'idyllic-atlas-cn-v1.webp',quality=94,method=5)
legacy_props(atlas,out)
for name,alias in [('M_curbstones_BaseMap','edge'),('M_curbstones_Normal','edge-normal'),('M_groundtiles_BaseMap','slab'),('M_groundtiles_nrm','slab-normal'),('M_manhole_BaseMap','iron'),('M_manhole_Normal','iron-normal')]:
    image=Image.open(source/(name+'.png')).convert('RGB').resize((512,512),Image.Resampling.LANCZOS)
    image.save(out/('idyllic-'+alias+'-v1.webp'),quality=94)
resolution=1536
mask=Image.open(source/'japan_terrain_-3577680798537926919.png').convert('RGB').getchannel(1).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
mask=mask.transform((resolution,resolution),Image.Transform.EXTENT,(64*1.28,186*1.28,228*1.28,323*1.28),Image.Resampling.BILINEAR)
def pattern(name,period):
    tex=Image.open(source/name).convert('RGB').transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    tex=tex.resize((128,128),Image.Resampling.LANCZOS)
    cols=(np.linspace(64,228,resolution)/period*128).astype(int)%128
    rows=(np.linspace(186,323,resolution)/period*128).astype(int)%128
    return Image.fromarray(np.array(tex)[rows[:,None],cols])
ground=Image.composite(pattern('M_dirttexture_stylized.png',4),pattern('M_grasstexture_stylized 1.png',7),mask)
ground.save(out/'idyllic-ground-v1.webp',quality=87)
