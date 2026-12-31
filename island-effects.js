const profiles={
  rabbit:[383,.79],penguin:[286,1.05],cat:[340,.9],koala:[203,1.22],
  monkey:[354,.77],alpaca:[226,1.01],hippo:[159,1.24],raccoon:[268,.82],
  bear:[183,1.08],fox:[319,.84],frog:[235,1.13],beaver:[259,.94],panda:[365,.92]
};
const vowels=[[780,1250,2520],[465,2020,2820],[395,950,2180],[620,1610,2400]];
function syllable(context,kind,index){
  const [pitch,pace]=profiles[kind];
  const formants=vowels[index];
  const buffer=context.createBuffer(1,Math.round(24000*.112*pace),24000);
  const data=buffer.getChannelData(0);
  for(let harmonic=1;harmonic<=14;harmonic++){
    const hz=harmonic*pitch;
    let strength=.32/harmonic;
    for(const formant of formants)strength+=Math.exp(-.5*((hz-formant)/(90+.05*formant))**2)*.36;
    for(let sample=0;sample<data.length;sample++){
      const time=sample/24000;
      const phase=pitch*time*(.94+.08*sample/data.length)+.05*Math.sin(56*time);
      data[sample]+=strength*Math.sin(2*Math.PI*harmonic*phase);
    }
  }
  for(let sample=0;sample<data.length;sample++){
    const fraction=sample/data.length;
    const croak=kind==='frog' ? .78+.22*Math.cos(fraction*21):1;
    data[sample]=Math.tanh(data[sample]*1.2)*Math.sin(fraction*Math.PI)**.56*croak;
  }
  return buffer;
}

export function createEffects(context,buses){
  const noise=context.createBuffer(1,24000*3,24000);
  const raw=noise.getChannelData(0);
  for(let index=0;index<raw.length;index++)raw[index]=Math.random()*2-1;
  const syllables=new Map(),voices=new Set();
  function envelope(source,target,time,length,level,fade=.007){
    const volume=context.createGain();
    volume.gain.setValueAtTime(0,time);
    volume.gain.linearRampToValueAtTime(level,time+fade);
    volume.gain.exponentialRampToValueAtTime(.00001,time+length);
    source.connect(volume).connect(target);
  }
  function tone(start,end,length,level,when,type='sine',target=buses.fx){
    const oscillator=context.createOscillator();
    oscillator.type=type;
    oscillator.frequency.setValueAtTime(start,when);
    oscillator.frequency.exponentialRampToValueAtTime(end,when+length*.67);
    envelope(oscillator,target,when,length,level);
    oscillator.start(when);oscillator.stop(when+length+.01);
  }
  function rustle(frequency,length,level,when,target=buses.fx){
    const source=context.createBufferSource(),filter=context.createBiquadFilter();
    source.buffer=noise;
    filter.type='bandpass';
    filter.frequency.value=frequency;
    filter.Q.value=.65;
    source.connect(filter);
    envelope(filter,target,when,length,level,Math.min(length*.21,.085));
    source.start(when,Math.random());source.stop(when+length);
  }
  function hush(){
    for(const source of voices)source.stop();
    voices.clear();
  }
  function speak(kind='panda',text='呀',when=context.currentTime){
    hush();
    const [,pace]=profiles[kind]||profiles.panda;
    const letters=Array.from(text.replace(/[，。！？、 ·]/g,'')).slice(0,13);
    let start=when;
    letters.forEach((letter,index)=>{
      const code=letter.codePointAt(0)+index*3;
      const vowel=code%4,key=kind+vowel;
      if(!syllables.has(key))syllables.set(key,syllable(context,profiles[kind]?kind:'panda',vowel));
      const source=context.createBufferSource(),volume=context.createGain();
      source.buffer=syllables.get(key);
      const tail=index===letters.length-1;
      source.playbackRate.value=.91+(code%7)*.038+(tail?(text.includes('？') ? .16:-.08):0);
      volume.gain.value=tail ? .208:.165;
      source.connect(volume).connect(buses.voice);
      voices.add(source);
      source.onended=()=>voices.delete(source);
      source.start(start);
      start+=pace*(.094+.007*(code%4)+(index===4 ? .085:0));
    });
  }
  function chime(notes,when,spacing=.089,level=.178){
    notes.forEach((hz,index)=>{
      const start=when+index*spacing;
      tone(hz,hz,.49,level,start);
      tone(hz*2.004,hz*2,.23,level*.23,start);
    });
  }
  function cue(name,when=context.currentTime,amount=1){
    switch(name){
      case 'tap': tone(860,535,.085,.135,when); break;
      case 'bag': rustle(2200,.24,.19,when);tone(255,524,.19,.19,when);break;
      case 'task': rustle(3450,.17,.15,when);rustle(1650,.18,.21,when+.065);break;
      case 'shop': chime([659,988],when,.076,.133);break;
      case 'close': tone(525,245,.125,.175,when);break;
      case 'map': tone(328,974,.34,.13,when);rustle(770,.55,.22,when);break;
      case 'equip': rustle(2600,.16,.18,when);tone(560,816,.13,.183,when+.045,'triangle');break;
      case 'purchase': chime([784,1175,1568],when);rustle(5400,.3,.125,when);break;
      case 'accept': rustle(2380,.26,.2,when);chime([523,659,880],when+.045);speak('panda','嗯好',when+.36);break;
      case 'delivery': chime([587,740,880,1175],when,.104);speak('panda','好耶！',when+.54);break;
      case 'level': chime([659,880,1109,1319,1760],when+.85,.092,.15);break;
      case 'mount': tone(123,215,.24,.2,when);chime([988,1319],when+.08,.057,.11);break;
      case 'dismount': rustle(930,.21,.16,when);tone(322,131,.15,.23,when+.052);break;
      case 'jump': tone(295,641,.232,.18,when,'triangle');speak('panda','嘿',when+.025);break;
      case 'land': tone(181,74,.165,.21,when);rustle(1240,.214,.17,when);break;
      case 'bump': tone(193,69,.23,.3,when,'triangle');rustle(740,.28,.29,when);speak('panda','哎',when+.09);break;
      case 'brake': rustle(1520,.29,.097,when);rustle(640,.22,.126,when+.06);break;
      case 'splash': rustle(1200,.65,.37,when);rustle(3900,.49,.21,when+.05);tone(305,711,.15,.12,when+.147);break;
      case 'paddle': rustle(980,.37,.21,when);tone(484,720,.093,.062,when+.11);break;
      case 'board': chime([587,784],when,.145,.115);speak('panda','出发',when+.32);break;
      case 'chuff': tone(131,81,.166,.22*amount,when);tone(192,132,.125,.16*amount,when+.063);rustle(1790,.15,.15*amount,when);break;
      case 'opening': chime([880,659],when,.16,.135*amount);rustle(880,.77,.24*amount,when+.14);break;
      case 'closing': chime([740,988],when,.14,.142*amount);rustle(940,.6,.25*amount,when+.23);tone(144,95,.17,.23*amount,when+.74);break;
      case 'whistle': for(const hz of [494,622])tone(hz*.964,hz,.93,.099*amount,when,'triangle');break;
      case 'bird': tone(2190,3170,.16,.067,when,'sine',buses.ambient);tone(3020,1960,.18,.049,when+.185,'sine',buses.ambient);break;
      case 'waves': rustle(560,1.8,.174,when,buses.ambient);rustle(2340,1.37,.056,when+.24,buses.ambient);break;
    }
  }
  function step(terrain,running,when){
    const pitch={wood:182,sand:72,grass:92,paving:140}[terrain]*(.94+Math.random()*.12);
    const volume=running?1:.78;
    tone(pitch*1.34,pitch,.117,(terrain==='sand' ? .079:.158)*volume,when);
    rustle({wood:874,sand:3210,grass:2180,paving:1430}[terrain],terrain==='sand' ? .235:.132,.164*volume,when);
    if(terrain==='wood')tone(386,358,.16,.069*volume,when+.01);
  }
  function continuous(type,frequency,bus){
    const source=type==='noise'?context.createBufferSource():context.createOscillator();
    let out=source;
    if(type==='noise'){
      source.buffer=noise;source.loop=true;
      out=context.createBiquadFilter();out.type='lowpass';out.frequency.value=frequency;
      source.connect(out);
    }else{
      source.type=type;source.frequency.value=frequency;
    }
    const volume=context.createGain();
    volume.gain.value=0;out.connect(volume).connect(bus);
    source.start();
    return (level,pitch)=>{
      volume.gain.setTargetAtTime(level,context.currentTime,.115);
      if(pitch)out.frequency.setTargetAtTime(pitch,context.currentTime,.093);
    };
  }
  function scooter(){
    const hub=continuous('sine',70,buses.fx);
    const winding=continuous('sine',200,buses.fx);
    const tread=continuous('noise',490,buses.fx);
    const road=continuous('noise',160,buses.fx);
    return (speed,throttle,ground,braking)=>{
      const velocity=Math.sqrt(speed);
      const load=velocity*throttle*(1-.65*speed);
      const pitch=54+speed*117;
      const soft=ground==='sand'||ground==='grass';
      hub(.022*load,pitch);
      winding(.007*load,2.99*pitch+8);
      tread(speed*(soft ? .054:.037)+(braking ? .024*velocity:0), (soft?1050:660)+speed*780);
      road(.125*velocity*(ground==='wood'?1.25:1),120+speed*225);
    };
  }
  return {cue,step,speak,hush,continuous,scooter};
}
