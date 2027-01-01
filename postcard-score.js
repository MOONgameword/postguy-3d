const chords={
  meadow:[38,50,57,61,64,66],cloud:[37,52,57,59,64,69],
  brook:[35,50,54,57,61,66],dawn:[43,50,57,59,62,66],
  swing:[40,52,55,59,62,66],field:[42,52,57,61,64,69],
  bridge:[45,52,55,59,62,64],rose:[46,53,57,62,65,69],
  shade:[47,54,57,62,64,69],rain:[36,52,55,59,62,67],
  sky:[45,52,57,59,61,64],sun:[38,50,54,59,64,69]
};

const walk=[
  ['sun',0,66,2,69,3,71,6,76],['dawn',0,74,3,71,5,69,7,66],
  ['field',1,64,3,69,4,73],['bridge',0,71,4,67,6,64],
  ['meadow',0,66,2,69,3,71,6,78],['shade',0,76,2,74,5,71],
  ['swing',1,67,3,71,5,69,7,64],['sky',0,73,4,69],
  ['dawn',1,71,2,74,4,78,7,76],['cloud',0,73,3,69,5,64],
  ['brook',0,66,2,69,4,73,5,71],['rain',2,67,6,64],
  ['dawn',1,62,3,66,5,71],['field',0,69,2,73,4,76],
  ['bridge',0,74,3,71,5,67,7,64],['sun',0,66,4,62],
  ['shade',1,62,4,71,7,69],['swing',2,67,4,64],
  ['dawn',0,62,2,67,6,69],['rose',0,65,4,62],
  ['sun',1,64,2,66,5,69],['cloud',0,71,3,73,5,76],
  ['swing',2,74,4,67,6,71],['sky',1,69,6,64],
  ['sun',0,66,2,69,3,71,6,76],['dawn',0,74,3,78,4,76,7,74],
  ['field',0,73,2,69,5,64,6,66],['bridge',1,67,4,71],
  ['dawn',0,74,2,71,4,69,7,66],['cloud',0,64,3,69,5,73],
  ['bridge',1,71,3,67,5,64,6,69],['sun',0,62,4,66]
];
const rail=[
  ['dawn',0,67,2,71,4,74],['sun',1,76,3,74],['field',0,73,3,69,5,64],['sky',1,69,4,71],
  ['shade',0,74,3,71],['rain',1,67,2,64,4,62],['swing',0,64,2,67,5,71],['bridge',2,69],
  ['meadow',0,66,2,69,4,76],['cloud',1,73,3,71,5,69],['brook',0,66,3,62],['dawn',2,71,4,74],
  ['swing',0,76,3,74,5,71],['field',1,73,3,69],['bridge',0,67,2,64,5,69],['sun',0,66,3,62]
];

const sampleRate=24000;
const voices={
  guitar:[57,3.4,-.29],felt:[64,4.1,.19],bass:[40,2.7,-.04],
  pluck:[69,1.1,-.09],glass:[76,3.5,.38],paper:[60,.13,.29],tap:[60,.16,-.4]
};
function makeVoice(context,kind){
  const [pitch,duration]=voices[kind];
  const buffer=context.createBuffer(1,Math.ceil(sampleRate*duration),sampleRate);
  const data=buffer.getChannelData(0);
  const omega=2*Math.PI*440*2**((pitch-69)/12);
  let seed=104103,previous=0;
  for(let index=0;index<data.length;index++){
    const time=index/sampleRate;
    const phase=omega*time;
    const noise=(seed=(1664525*seed+1013904223)>>>0)/2147483648-1;
    const grain=noise-previous;
    previous=noise;
    let tone;
    if(kind==='guitar'){
      const string=phase+.093*(1-Math.exp(-43*time));
      tone=(Math.sin(string)+.32*Math.sin(2.002*string)*Math.exp(-3*time)
        +.23*Math.sin(3.004*string)*Math.exp(-6*time)+.086*Math.sin(string*5.017)*Math.exp(-12*time)
        +.23*grain*Math.exp(-111*time))*Math.exp(-2.05*time);
    }else if(kind==='felt'){
      tone=(.61*Math.sin(phase)+.39*Math.sin(phase*1.0026)
        +.24*Math.sin(phase*2.0009)*Math.exp(-2*time)+.14*Math.sin(phase*3.006)*Math.exp(-4*time)
        +.06*noise*Math.exp(-70*time))*Math.exp(-1.29*time);
    }else if(kind==='pluck'){
      const snap=phase+.18*(1-Math.exp(-49*time));
      tone=(Math.sin(snap)+.36*Math.sin(2.001*snap)*Math.exp(-6*time)
        +.11*Math.sin(3.01*snap)*Math.exp(-11*time)+.12*grain*Math.exp(-70*time))*Math.exp(-4.7*time);
    }else if(kind==='glass'){
      tone=(Math.sin(phase)+.18*Math.sin(phase*2.016)*Math.exp(-time*5)
        +.08*Math.sin(phase*4.32)*Math.exp(-time*12))*Math.exp(-1.86*time);
    }else if(kind==='bass'){
      tone=(Math.sin(phase)+.36*Math.sin(2*phase)*Math.exp(-time*2))*Math.exp(-2.08*time);
    }else if(kind==='tap'){
      tone=(Math.sin(phase*.58)+.34*Math.sin(phase*1.21)+.33*noise)*Math.exp(-time*44);
    }else{
      tone=grain*Math.exp(-time*42);
    }
    data[index]=tone*Math.min(1,time*(kind==='felt'?95:kind==='bass'?70:550))*Math.min(1,(duration-time)*8);
  }
  return buffer;
}

export function createScore(context,output){
  const bank=new Map();
  function note(kind,pitch,time,level,length){
    if(!bank.has(kind)){
      const bus=context.createStereoPanner?context.createStereoPanner():context.createGain();
      if(bus.pan)bus.pan.value=voices[kind][2];
      bus.connect(output);
      bank.set(kind,{bus,buffer:makeVoice(context,kind)});
    }
    const {bus,buffer}=bank.get(kind);
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=buffer;
    source.playbackRate.value=2**((pitch-voices[kind][0])/12);
    gain.gain.setValueAtTime(level,time);
    gain.gain.setTargetAtTime(0,time+length,.068);
    source.connect(gain).connect(bus);
    source.start(time);
    source.stop(time+length+.44);
  }
  const fingers=[[1,3,2,5,0,3,4,2],[1,0,4,2,3,5,0,3],[1,3,5,0,2,4,3,0],[1,2,0,4,3,0,2,0]];
  return function schedule(aboard,step,start){
    const bars=aboard?rail:walk;
    const beats=aboard?6:8;
    const bar=Math.floor(step/beats)%bars.length;
    const beat=step%beats;
    const row=bars[bar],chord=chords[row[0]];
    const breath=!aboard&&bar>=16&&bar<24;
    const pulse=30/(aboard?92:91);
    const time=start+(beat%2 ? .023:0)+.005*(1+Math.sin(step*4.087));
    const finger=aboard?[1,3,5,2,4,3][beat]:fingers[bar%4][beat];
    if(finger&&(!breath||beat%2===0)){
      note('guitar',chord[finger],time,(beat%3===0 ? .138:.092)+.012*Math.sin(step*1.14),pulse*2.96);
    }
    if(!beat){
      note('bass',chord[0],time,.17,1.22);
      if(aboard||bar%4===0||breath)note('felt',chord[3],time+.026,.069,1.85);
    }
    if(!breath&&beat===(aboard?3:4)&&bar%4!==3){
      note('bass',chord[1]-12,time,.088,.38);
    }
    if(!aboard&&!breath&&bar<31){
      if(beat%2)note('paper',59+bar%4,time,beat===3||beat===7 ? .046:.025,.105);
      if(beat===2||beat===6)note('tap',60+bar%2,time,.055,.14);
    }
    for(let index=1;index<row.length;index+=2){
      if(row[index]!==beat)continue;
      const pitch=row[index+1];
      const length=Math.min(5,(row[index+2]??beats+1)-beat)*pulse;
      const voice=breath?'guitar':bar%8===3||bar%8===6?'pluck':'felt';
      note(voice,pitch,time+.023,beat%2 ? .177:.205,length);
      if(beat===0&&bar%4===0)note('pluck',chord[2],time+.055,.072,.29);
      if((bar%4===2&&index===1)||(aboard&&beat===0&&bar%2===0)){
        note('glass',pitch+12,time+.057,.04,1.27);
      }
    }
    return pulse;
  };
}
