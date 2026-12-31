import * as T from 'three';
import {clone} from './vendor/utils/SkeletonUtils.js';
import {makeApparel,makeBike} from './courier-models.js?v=petal1';

const slots={coat:'松林邮差服',helmet:'蜂蜜头盔',gloves:'皮革手套',goggles:'飞行护目镜'};
const rides=[['奶油轻骑',0],['落日巡游',150],['森野货运',320]];
const colors=[['原色',0xffffff,0],['薄荷',0x86ffd9,100],['蜜桃',0xff9b88,100],['晴空',0x91c7ff,200]];
const storageKey='little-planet-courier-v1';

export function createOutfitter({rig,boyRoot,bikeHolder,bikeMesh,state,syncHud,sound}){
  const clothes=makeApparel(rig,boyRoot);
  const bikes=[bikeMesh,makeBike(false),makeBike(true)];
  bikeHolder.add(...bikes.slice(1));
  const owned=new Set(['bike0','paint0']);
  const worn=new Set();
  let bike=0,paint=0;
  try {
    const data=JSON.parse(localStorage.getItem(storageKey));
    if(data){
      for(const key of ['coin','delivered','lv','xp','xpMax']){
        if(Number.isSafeInteger(data[key])&&data[key]>=0)state[key]=data[key];
      }
      for(const key of data.owned)owned.add(key);
      for(const key of data.worn)if(slots[key])worn.add(key);
      if(bikes[data.bike]&&owned.has('bike'+data.bike))bike=data.bike;
      if(colors[data.paint]&&owned.has('paint'+data.paint))paint=data.paint;
    }
  }catch{}
  function save(){
    const {coin,delivered,lv,xp,xpMax}=state;
    try{localStorage.setItem(storageKey,JSON.stringify({coin,delivered,lv,xp,xpMax,owned:[...owned],worn:[...worn],bike,paint}));}catch{}
  }
  function equip(){
    for(const {mesh,slot} of clothes)mesh.visible=worn.has(slot);
    bikes.forEach((model,index)=>{
      model.visible=index===bike;
      model.material.color.setHex(colors[paint][1]);
    });
  }
  equip();
  const studio=new T.Scene(),camera=new T.OrthographicCamera(-4,4,4,-4,.1,80);
  const light=new T.DirectionalLight(0xfff1d7,2.12);
  light.position.set(6,9,5);
  studio.add(light,new T.HemisphereLight(0xfff9eb,0xffe1c7,1.8));
  let renderer,model,angle=0,selected=0,tab,drag;
  const viewport=document.createElement('section');
  viewport.className='fitting';
  const preview=clone(boyRoot);
  const mixer=new T.AnimationMixer(preview);
  mixer.clipAction(boyRoot.animations.find(clip=>clip.name==='idle')).play();
  mixer.update(.01);
  const previews=bikes.map(mesh=>{
    const copy=mesh.clone();
    copy.material=mesh.material.clone();
    copy.visible=true;
    return copy;
  });
  function draw(){
    if(!model||!viewport.isConnected||!viewport.clientWidth)return;
    if(!renderer){
      renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
      renderer.setPixelRatio(Math.min(devicePixelRatio,2));
      viewport.append(renderer.domElement);
    }
    const width=viewport.clientWidth,height=viewport.clientHeight;
    renderer.setSize(width,height,false);
    const outfit=model===preview;
    const half=outfit?3.25:Math.max(2.75,3.6*height/width);
    camera.left=-half*width/height;
    camera.right=-camera.left;
    camera.top=half;
    camera.bottom=-half;
    const middle=outfit?2.72:2.06;
    camera.position.set(Math.cos(angle)*16,middle+(outfit?1.1:3.6),Math.sin(angle)*16);
    camera.lookAt(0,middle,0);
    camera.updateProjectionMatrix();
    renderer.render(studio,camera);
  }
  new ResizeObserver(draw).observe(viewport);
  viewport.onpointerdown=event=>{drag=event.clientX;viewport.setPointerCapture(event.pointerId);};
  viewport.onpointermove=event=>{
    if(drag==null)return;
    angle+=(event.clientX-drag)*.018;
    drag=event.clientX;
    draw();
  };
  viewport.onlostpointercapture=()=>{drag=null;};
  function close(){
    if(model)studio.remove(model);
    model=null;
    viewport.remove();
  }
  function open(panel,list,parcel){
    const bag=panel==='bag';
    tab=bag?'装扮':'载具';
    selected=bike;
    angle=bag ? .48 : 1.06;
    function render(){
      close();
      list.replaceChildren();
      function section(name){
        const part=document.createElement('section');
        part.className=name;
        list.append(part);
        return part;
      }
      function button(parent,label,action,active=false){
        const control=document.createElement('button');
        control.type='button';
        control.textContent=label;
        control.classList.toggle('chosen',active);
        control.onclick=action;
        parent.append(control);
        return control;
      }
      const tabs=section('gear-tabs');
      for(const name of bag?['装扮','物品']:['载具','涂装']){
        button(tabs,name,()=>{sound.cue('tap');tab=name;selected=name==='载具'?bike:paint;render();},tab===name);
      }
      const balance=document.createElement('b');
      balance.textContent=state.coin+' 金币';
      tabs.append(balance);
      list.append(viewport);
      const choices=section('gear-choices');
      if(bag){
        model=preview;
        preview.traverse(mesh=>{
          if(mesh.name.startsWith('Wear_'))mesh.visible=worn.has(mesh.name.split('_')[1]);
        });
        if(tab==='装扮'){
          for(const [slot,label] of Object.entries(slots)){
            button(choices,label+ (worn.has(slot)?'　✓':'　＋'),()=>{
              sound.cue('equip');
              if(worn.has(slot))worn.delete(slot);else worn.add(slot);
              equip();save();render();
            },worn.has(slot));
          }
        }else{
          for(const text of [parcel,'已送达 '+state.delivered+' 单','等级 '+state.lv+' · '+state.xp+'/'+state.xpMax+' 经验',rides[bike][0]+' · '+colors[paint][0]]){
            const row=document.createElement('p');
            row.textContent=text;
            choices.append(row);
          }
        }
      }else{
        const vehicle=tab==='载具';
        const items=vehicle?rides:colors;
        const current=vehicle?bike:paint;
        const key=(vehicle?'bike':'paint')+selected;
        const cost=items[selected].at(-1);
        model=previews[vehicle?selected:bike];
        model.material.color.setHex(colors[vehicle?paint:selected][1]);
        items.forEach(([name],index)=>{
          const option=button(choices,name+(index===current?'　✓':''),()=>{sound.cue('tap');selected=index;render();},index===selected);
          if(!vehicle)option.style.setProperty('--paint','#'+colors[index][1].toString(16).padStart(6,'0'));
        });
        const short=cost-state.coin;
        const label=current===selected?'使用中':owned.has(key)?'立即换上':short>0?cost+' 金币 · 还差 '+short:cost+' 金币购买并换上';
        const buy=button(choices,label,()=>{
          sound.cue(owned.has(key)?'equip':'purchase');
          if(!owned.has(key)){
            if(cost>state.coin)return;
            state.coin-=cost;
            owned.add(key);
          }
          if(vehicle)bike=selected;else paint=selected;
          equip();syncHud();save();render();
        });
        buy.className='purchase';
        buy.disabled=current===selected||(!owned.has(key)&&short>0);
      }
      studio.add(model);
      requestAnimationFrame(draw);
    }
    render();
  }
  return {save,open,close};
}
