const harmonies={
  F6:[41,57,60,62,65],Am7:[45,55,60,64,69],Bb9:[46,57,60,62,65],C7:[36,55,58,60,64],
  Dm7:[38,53,57,60,65],Gm7:[43,53,58,62,65],A7:[45,55,57,61,64],Eb6:[39,55,58,60,63],
  D7:[38,54,57,60,62],G7:[43,53,55,59,62],C6:[36,55,60,64,69],Em7:[40,55,59,62,64]
};
const street=[
  ['F6',0,69,1,72,3,77,5,76,6,72],['Am7',1,69,2,67,4,64],
  ['Bb9',0,65,2,69,3,72,4,74,7,72],['C7',0,67,3,64,4,62,6,60],
  ['Dm7',1,65,2,69,4,72,5,69,7,65],['G7',0,67,3,71,4,74],
  ['Gm7',0,70,1,69,3,65,5,62],['C7',0,64,3,67,6,72,7,76],
  ['F6',0,77,2,72,3,69,5,67,6,65],['Am7',1,64,3,67,4,69],
  ['Bb9',0,70,2,74,4,77,6,81],['A7',1,79,2,76,4,73,7,69],
  ['Dm7',0,74,3,72,4,69,6,65],['Gm7',1,62,3,65,4,67],
  ['C7',0,64,2,67,3,70,4,69,5,67],['F6',0,65,5,60],
  ['Bb9',0,62,1,65,3,69,6,72],['Am7',0,71,2,69,5,64,7,67],
  ['Gm7',0,70,3,74,4,77,7,74],['F6',0,72,4,69],
  ['Eb6',0,67,1,70,2,72,5,75],['D7',0,74,3,69,5,66],
  ['Gm7',0,67,2,70,4,74,6,77],['C7',0,76,3,72,5,67,7,64],
  ['F6',0,69,1,72,3,77,5,79,6,81],['Am7',0,76,3,72,4,69],
  ['Bb9',1,74,2,77,4,81,5,79,7,77],['A7',0,76,3,73,4,69],
  ['Dm7',0,65,2,69,3,72,4,74,6,69],['Gm7',0,70,1,69,3,67,5,62],
  ['C7',0,64,2,67,4,72,6,70],['F6',0,69,2,65]
];
const lake=[
  ['C6',0,76,3,74,4,72],['Em7',0,71,2,67,5,64],
  ['F6',0,65,2,69,3,72,4,77],['G7',0,74,4,71],
  ['Am7',0,72,1,76,3,79,4,81],['Em7',0,79,2,76,4,71],
  ['Dm7',0,69,2,65,4,62],['G7',0,67,5,71],
  ['C6',0,72,2,79,4,76],['Em7',1,74,2,71,4,67],
  ['F6',0,69,1,72,2,77,4,81],['G7',0,79,3,77,4,74],
  ['Am7',0,76,2,72,3,69,5,72],['Dm7',0,74,2,69,4,65],
  ['G7',0,67,2,71,3,74,5,76],['C6',0,72]
];

const rate=24000;
const tau=2*Math.PI;
function sample(context,kind){
  const duration={bass:1.8,nylon:1.95,keys:2.25,wood:1.3,flute:2.4,kick:.27,brush:.14,rim:.12}[kind];
  const buffer=context.createBuffer(1,Math.ceil(rate*duration),rate);
  const data=buffer.getChannelData(0);
  const base=kind==='bass'?110:kind==='flute'?523.251:261.626;
  let seed=17483,low=0;
  for(let index=0;index<data.length;index++){
    const time=index/rate;
    const phase=tau*base*time;
    const grain=((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648)-1;
    low+=.58*(grain-low);
    let value=0;
    if(kind==='nylon'){
      const string=phase+.024*Math.sin(phase*1.003);
      value=(Math.sin(string)+.49*Math.sin(string*2.002)*Math.exp(-time*4)
        +.22*Math.sin(string*3.007)*Math.exp(-time*8)+.11*Math.sin(string*5.01)*Math.exp(-time*13)
        +.21*low*Math.exp(-time*80))*Math.exp(-3.25*time);
    }else if(kind==='keys'){
      value=(Math.sin(phase+.7*Math.exp(-time*6)*Math.sin(phase*2))+.21*Math.sin(phase*1.005)+
        .14*Math.sin(phase*3.99)*Math.exp(-time*11))*Math.exp(-time*1.84);
    }else if(kind==='wood'){
      value=Math.sin(phase)*Math.exp(-time*4.9)+.26*Math.sin(phase*3.97)*Math.exp(-time*18)
        +.22*Math.sin(phase*2.03)*Math.exp(-time*14)+.12*low*Math.exp(-time*98);
    }else if(kind==='bass'){
      value=(Math.sin(phase)+.51*Math.sin(phase*2)*Math.exp(-time*2.5)+.21*Math.sin(phase*3)*Math.exp(-time*5))*Math.exp(-time*3.3);
    }else if(kind==='flute'){
      const reed=phase+.25*Math.sin(time*31)*Math.min(1,time*3)-.58*(1-Math.exp(-time*33));
      value=(Math.sin(reed)+.14*Math.sin(reed*2)+.066*Math.sin(reed*3)+.06*low)*Math.min(1,time*18)*Math.exp(-time*1.35);
    }else if(kind==='kick'){
      value=Math.sin(tau*(73*time+1.7*(1-Math.exp(-48*time))))*Math.exp(-time*17);
    }else if(kind==='rim'){
      value=(Math.sin(phase*3.2)+.45*Math.sin(phase*5.11)+low)*Math.exp(-time*51);
    }else value=(grain-low)*Math.exp(-time*27);
    data[index]=Math.tanh(value)*Math.min(1,time*280,(duration-time)*70);
  }
  return buffer;
}

export function createScore(context,output){
  const samples=new Map();
  const buses=new Map();
  function channel(kind,pan){
    if(!samples.has(kind))samples.set(kind,sample(context,kind));
    if(!buses.has(kind)){
      const bus=context.createStereoPanner?context.createStereoPanner():context.createGain();
      if(bus.pan)bus.pan.value=pan;
      bus.connect(output);
      buses.set(kind,bus);
    }
    return buses.get(kind);
  }
  const pans={nylon:-.37,keys:.32,wood:.12,flute:-.11,bass:0,brush:.43,rim:-.23,kick:0};
  function play(kind,pitch,start,level,duration){
    const bus=channel(kind,pans[kind]);
    const source=context.createBufferSource(),env=context.createGain();
    source.buffer=samples.get(kind);
    const base=kind==='bass'?45:kind==='flute'?72:60;
    source.playbackRate.value=2**((pitch-base)/12);
    env.gain.setValueAtTime(level,start);
    env.gain.setTargetAtTime(.00001,start+duration,.032);
    source.connect(env).connect(bus);
    source.start(start);
    source.stop(start+duration+.17);
  }
  function schedule(aboard,step,when){
    const bars=aboard?lake:street;
    const beats=aboard?6:8;
    const bar=Math.floor(step/beats)%bars.length,beat=step%beats;
    const row=bars[bar],chord=harmonies[row[0]];
    const pulse=30/(aboard?88:96);
    const swing=!aboard&&beat%2 ? .031:0;
    const time=when+swing;
    const middle=bar>=16&&bar<24;
    if(beat===0||(!aboard&&beat===4)){
      play('bass',chord[0]+(beat===4&&bar%2?7:0),time,.255,pulse*2.35);
      if(!aboard&&!middle)play('kick',60,time,.128,.19);
    }
    if(aboard||middle){
      play('nylon',chord[[1,2,3,4,3,2,4,3][beat]],time,.097,pulse*1.8);
      if(beat===2||beat===4)for(let index=1;index<4;index++)play('keys',chord[index],time+.009*index,.047,.47);
    }else{
      if(beat===0||beat===3||beat===6){
        for(let index=1;index<=4;index++){
          play('nylon',chord[index],time+.014*index,beat===3 ? .074:.066,beat===6 ? .32:.55);
        }
      }
      if(beat===2||beat===6)play('rim',59+bar%2,time,.042,.1);
      if(beat%2)play('brush',60+beat%3,time,beat===7 ? .13:.092,.13);
      if(bar%4===3&&beat===5)play('keys',chord[3]+12,time,.075,.32);
    }
    for(let index=1;index<row.length;index+=2){
      if(row[index]!==beat)continue;
      const pitch=row[index+1];
      const instrument=aboard?(bar<8?'flute':'keys'):middle?'flute':bar<8||bar>=24?'wood':'keys';
      const length=Math.min((row[index+2]??beats)-beat,3)*pulse*.84;
      play(instrument,pitch,time+.012,instrument==='flute' ? .148:.207,length);
      if(beat===0&&bar%4===0)play('wood',pitch+12,time+.018,.049,.3);
    }
    return pulse;
  }
  return schedule;
}
