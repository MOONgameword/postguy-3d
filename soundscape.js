import {createScore} from './postcard-score.js?v=resort1';
import {createEffects} from './island-effects.js?v=shore1';

const storage='postguy-sound-v1';
const names={music:'背景音乐',fx:'动作与交互',voice:'角色拟声',ambient:'自然环境'};
const clamp=value=>Math.max(0,Math.min(1,value));
const settings={music:.61,fx:.83,voice:.74,ambient:.65,muted:false};
try{
  const saved=JSON.parse(localStorage.getItem(storage));
  if(saved){
    for(const key of Object.keys(names))if(Number.isFinite(saved[key]))settings[key]=clamp(saved[key]);
    settings.muted=saved.muted===true;
  }
}catch{}

export function createSoundscape(){
  let context,mixer,effects,music,master,musicLevel,drive,water,wind,rail;
  let nextBeat=0,step=0,aboard=false,started=false,timer=null,unavailable=false;
  let terrain='paving',stride=0,clacks=0,phase='',nextCall=0,nextWave=0,lastSpeed=0;
  let nextMix=0,oldPanel=false,lastArea=false;
  const cooldown=new Map();
  function save(){try{localStorage.setItem(storage,JSON.stringify(settings));}catch{}}
  function apply(){
    if(!context||!master)return;
    for(const key of Object.keys(names))mixer[key].gain.setTargetAtTime(settings[key],context.currentTime,.019);
    master.gain.setTargetAtTime(settings.muted?0:.87,context.currentTime,.021);
  }
  function schedule(){
    if(!started||context.state!=='running'||document.hidden||settings.muted||!settings.music)return;
    const now=context.currentTime;
    if(nextBeat<now-.03)nextBeat=now+.025;
    while(nextBeat<now+.17)nextBeat+=music(aboard,step++,Math.max(now+.005,nextBeat));
  }
  function startClock(){
    if(!started||!context||context.state!=='running'||document.hidden||timer!==null)return;
    schedule();
    timer=setInterval(schedule,54);
  }
  function initialize(){
    const Engine=window.AudioContext||window.webkitAudioContext;
    if(!Engine)throw new Error('Web Audio unavailable');
    context=new Engine({latencyHint:'interactive'});
    const limiter=context.createDynamicsCompressor();
    limiter.threshold.value=-11;
    limiter.knee.value=9;
    limiter.ratio.value=5;
    limiter.attack.value=.004;
    limiter.release.value=.16;
    master=context.createGain();
    master.gain.value=0;
    master.connect(limiter).connect(context.destination);
    mixer={};
    for(const key of Object.keys(names)){
      mixer[key]=context.createGain();
      mixer[key].connect(master);
    }
    musicLevel=context.createGain();
    musicLevel.connect(mixer.music);
    const echo=context.createDelay(.5);
    echo.delayTime.value=.284;
    const depth=context.createGain();
    depth.gain.value=.124;
    musicLevel.connect(echo).connect(depth).connect(mixer.music);
    music=createScore(context,musicLevel);
    effects=createEffects(context,mixer);
    drive=effects.scooter();
    rail=effects.continuous('noise',310,mixer.fx);
    water=effects.continuous('noise',540,mixer.ambient);
    wind=effects.continuous('noise',880,mixer.ambient);
    apply();
    context.onstatechange=()=>{if(context.state==='running')startClock();};
  }
  function unlock(){
    if(unavailable||document.hidden||settings.muted)return;
    if(context?.state==='running'){startClock();return;}
    try{
      if(!context)initialize();
      if(context.state!=='running')context.resume().catch(()=>{});
      startClock();
    }catch(error){
      unavailable=true;
      console.warn('Sound disabled',error);
    }
  }
  for(const event of ['pointerdown','pointerup','touchend','keydown','click'])window.addEventListener(event,unlock,{capture:true,passive:true});
  function pause(){
    clearInterval(timer);timer=null;
    if(context&&context.state==='running')context.suspend().catch(()=>{});
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else if(started)unlock();});
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',()=>{if(started)unlock();});
  function ready(){
    started=true;
    unlock();
    startClock();
  }
  function cue(name,amount=1){
    if(!effects||!started||settings.muted||document.hidden)return;
    const now=context.currentTime;
    if((cooldown.get(name)||0)>now)return;
    cooldown.set(name,now+(name==='bump'?1.1:name==='brake' ? .95:.055));
    effects.cue(name,now+.005,amount);
  }
  function speak(kind,message){
    if(effects&&!settings.muted&&settings.voice)effects.speak(kind,message);
  }
  function update(delta,info){
    if(!effects||!started||document.hidden||settings.muted||context.state!=='running')return;
    const now=context.currentTime;
    const {speed,bike,swimming,air,walking,passenger,paused,lake,trainDistance,trainSpeed,trainPhase}=info;
    if(passenger!==aboard){
      aboard=passenger;
      step=0;
      nextBeat=now+.21;
      musicLevel.gain.setTargetAtTime(.09,now,.058);
      musicLevel.gain.setTargetAtTime(.94,now+.21,.23);
    }
    if(paused!==oldPanel){
      oldPanel=paused;
      musicLevel.gain.setTargetAtTime(paused ? .47:.94,now,.126);
    }
    const moving=paused?0:speed;
    const intensity=bike?clamp(moving/13):0;
    const trainVolume=passenger ? .78:clamp(1-trainDistance/135)**2;
    const rolling=paused?0:trainVolume*clamp(trainSpeed/19);
    if(phase!==trainPhase){
      if(phase&&trainVolume>.04){
        if(trainPhase==='opening'||trainPhase==='closing')cue(trainPhase,trainVolume);
        if(trainPhase==='running')cue('whistle',trainVolume);
      }
      phase=trainPhase;
    }
    if(rolling>.05){
      clacks+=delta*trainSpeed;
      if(clacks>=8.5){clacks%=8.5;cue('chuff',rolling);}
    }else clacks=0;
    if(now>=nextMix){
      nextMix=now+.065;
      drive(intensity,info.throttle,info.terrain,info.braking);
      rail(rolling*.166,293+trainSpeed*16);
      wind((.026+.028*intensity)*(paused ? .35:1),650+110*Math.sin(now*.65));
      water((.042+.026*Math.sin(now*1.3))*lake*(paused ? .4:1),485+117*Math.sin(now*.7));
    }
    if(paused){lastSpeed=0;return;}
    if(bike&&info.braking&&lastSpeed>4&&lastSpeed-moving>Math.max(.1,delta*15))cue('brake');
    lastSpeed=bike?moving:0;
    if((walking||swimming)&&!air&&moving>.2){
      terrain=info.terrain;
      stride+=delta*moving;
      const interval=swimming ? .98:moving>2.3?1.12:.62;
      if(stride>=interval){
        stride%=interval;
        if(swimming)cue('paddle');else effects.step(terrain,moving>2.3,now);
      }
    }else stride=0;
    if(lake>.4&&now>=nextWave){
      cue('waves');nextWave=now+2.6+Math.random()*2.8;
    }
    const outdoors=!aboard&&!swimming;
    if(outdoors&&now>=nextCall){
      if(lastArea)cue('bird');
      lastArea=true;nextCall=now+7+Math.random()*13;
    }
  }
  function toggle(){
    settings.muted=!settings.muted;
    if(!settings.muted)unlock();
    apply();save();
    if(!settings.muted)cue('tap');
    const control=document.getElementById('soundToggle');
    if(control){
      control.textContent=settings.muted?'开启声音':'全部静音';
      control.setAttribute('aria-pressed',String(settings.muted));
    }
  }
  function controls(list){
    const section=document.createElement('section');
    section.className='sound-settings';
    const heading=document.createElement('header');
    const caption=document.createElement('strong');
    caption.textContent=unavailable?'此浏览器不支持声音':'声音设置';
    const button=document.createElement('button');
    button.id='soundToggle';button.type='button';
    button.textContent=settings.muted?'开启声音':'全部静音';
    button.setAttribute('aria-pressed',String(settings.muted));
    button.disabled=unavailable;
    button.onclick=toggle;
    heading.append(caption,button);section.append(heading);
    for(const [key,title] of Object.entries(names)){
      const label=document.createElement('label');
      const slider=document.createElement('input');
      const value=document.createElement('output');
      slider.type='range';slider.min='0';slider.max='100';slider.value=Math.round(settings[key]*100);
      slider.setAttribute('aria-label',title);
      slider.disabled=unavailable;
      value.textContent=slider.value+'%';
      slider.oninput=()=>{
        settings[key]=Number(slider.value)/100;
        value.textContent=slider.value+'%';
        apply();save();
      };
      slider.onchange=()=>{
        if(key==='voice')speak('panda','你好');
        if(key==='ambient')cue('bird');
        if(key==='fx')cue('tap');
      };
      label.append(title,slider,value);
      section.append(label);
    }
    list.append(section);
  }
  return {ready,update,cue,speak,controls,toggle,hush:()=>effects?.hush()};
}
