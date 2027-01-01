import * as T from 'three';

export const townExits=[
  {id:'west',east:69.25,south:287.5,dx:-1,dz:0,width:8.06,height:.02,outer:10.22,end:16.62,slope:-.505},
  {id:'flowers',east:115.4,south:258.6,dx:-1,dz:0,width:8.3,height:.08,outer:41.26,end:47.64,slope:-.545},
  {id:'east',east:222.3,south:244.75,dx:1,dz:0,width:6.9,height:.08,outer:16.92,end:24.62,slope:.89},
  {id:'south',east:164.54,south:291.86,dx:0,dz:1,width:4.27,height:.08,outer:32.4,end:38.18,slope:-.225},
  {id:'north',east:172.74,south:209.06,dx:0,dz:-1,width:3.68,height:.1,outer:32.1,end:39.84,slope:.93}
];

export function exitPoint(path,along,side=0){
  return [path.east+along*path.dx+side*path.dz,path.south+along*path.dz+side*path.dx];
}

export function exitZone(east,south,margin=0){
  for(const path of townExits){
    const along=(east-path.east)*path.dx+(south-path.south)*path.dz;
    const side=(east-path.east)*path.dz+(south-path.south)*path.dx;
    if(Math.abs(side)<=path.width/2+margin&&along>=-margin&&along<=path.end+side*path.slope+margin)return true;
  }
  return false;
}

export function clearLane(name,center){
  const east=-center.x,south=center.z;
  if(name.startsWith('SM_curbs_'))return true;
  if(name==='TerrainGrass')return exitZone(east,south,1.8);
  if(name.startsWith('SM_sidewalk')){
    return exitZone(east,south,.32)&&!name.startsWith('SM_sidewalk_curve')&&!name.startsWith('SM_sidewalk_island');
  }
  if(name==='SM_wall_01')return exitZone(east,south,1.29);
  if(/^SM_(wall_|fence_|tree_|bush_|lamp_|fusebox_large)/.test(name))return exitZone(east,south,.31);
  return false;
}

function markerTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=384;
  canvas.height=160;
  const pen=canvas.getContext('2d');
  pen.fillStyle='#175878';
  pen.fillRect(0,0,384,160);
  pen.strokeStyle=pen.fillStyle='#fff9de';
  pen.lineWidth=6;
  pen.strokeRect(10,10,364,140);
  pen.font='bold 105px "Microsoft YaHei",sans-serif';
  pen.textAlign='center';
  pen.textBaseline='middle';
  pen.fillText('出口',151,84);
  pen.beginPath();
  pen.moveTo(306,123);pen.lineTo(306,44);pen.moveTo(275,76);pen.lineTo(306,44);pen.lineTo(337,76);
  pen.lineWidth=14;
  pen.lineJoin='round';
  pen.stroke();
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

export function installExits(city,townPoint){
  const vertices=[],uv=[],indices=[];
  const inverse=city.matrixWorld.clone().invert();
  const material=typeof document==='undefined'?null:new T.MeshBasicMaterial({map:markerTexture()});
  const post=new T.MeshStandardMaterial({color:0x667880,roughness:.76});
  const base=new T.CylinderGeometry(.13,.15,9.2,8);
  const bracket=new T.BoxGeometry(1,.22,.22);
  const panel=new T.PlaneGeometry(6.2,2.58);
  const backing=new T.BoxGeometry(6.3,2.68,.16);
  for(const path of townExits){
    const sample=(along,side)=>townPoint(...exitPoint(path,along,side));
    const rows=Math.ceil(path.outer/1.25);
    const columns=8;
    const offset=vertices.length/3;
    for(let row=0;row<=rows+5;row++){
      for(let column=0;column<=columns;column++){
        const side=(column/columns-.5)*path.width;
        const edge=path.outer+side*path.slope,end=path.end+side*path.slope;
        const along=row<=rows ? (edge-.7)*row/rows : [edge,edge+1.4,end-1.2,end+.08,end+.85][row-rows-1];
        let height=602.49+path.height*2.75+.042;
        if(path.id==='north')height+=.72*T.MathUtils.smoothstep(along,.1,1.7)*(1-T.MathUtils.smoothstep(along,8,11));
        height=T.MathUtils.lerp(height,603.165,T.MathUtils.smoothstep(along,edge-3,edge-.7));
        if(row===rows+5)height=601.975;
        const point=sample(along,side).setLength(height).applyMatrix4(inverse);
        vertices.push(point.x,point.y,point.z);
        uv.push(128,128);
        if(row&&column){
          const current=offset+row*(columns+1)+column;
          indices.push(current-columns-2,current-1,current,current-columns-2,current,current-columns-1);
        }
      }
    }
    for(const column of [0,columns]){
      for(let row=0;row<=rows+5;row++){
        const top=offset+row*(columns+1)+column;
        const point=new T.Vector3().fromArray(vertices,top*3).applyMatrix4(city.matrixWorld).setLength(599.98).applyMatrix4(inverse);
        const bottom=vertices.length/3;
        vertices.push(point.x,point.y,point.z);
        uv.push(128,128);
        if(row)indices.push(top-columns-1,top,bottom,top-columns-1,bottom,bottom-1);
      }
    }
    if(!material)continue;
    const side=-path.width*.5-.58;
    const distance=Math.min(path.outer-2,path.width>6?15:19);
    const origin=sample(distance,side).setLength(602.28);
    const up=origin.clone().normalize();
    const facing=sample(distance-1,side).sub(origin).projectOnPlane(up).normalize();
    const right=up.clone().cross(facing);
    const frame=new T.Matrix4().makeBasis(right,up,facing).setPosition(origin).premultiply(inverse);
    const pole=new T.Group();
    pole.name='Exit_'+path.id;
    frame.decompose(pole.position,pole.quaternion,pole.scale);
    const stem=new T.Mesh(base,post),plate=new T.Mesh(backing,post),label=new T.Mesh(panel,material);
    const arm=new T.Mesh(bracket,post);
    const reach=sample(distance,0).sub(origin).dot(right)*.8;
    arm.scale.x=Math.abs(reach);
    arm.position.set(reach*.5,8.87,0);
    stem.position.y=4.42;
    plate.position.x=label.position.x=reach;
    plate.position.y=label.position.y=8.87;
    label.position.z=.09;
    pole.add(stem,arm,plate,label);
    city.add(pole);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const road=new T.Mesh(geometry,new T.MeshStandardMaterial({name:'City_Road',side:T.DoubleSide}));
  road.name='Roads_IdyllicEntry';
  road.receiveShadow=true;
  city.add(road);
}
