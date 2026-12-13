// Browser audio stays outside the simulation. The bank is embedded so local
// games don't rely on fetch() or a server, including inside the phone preview.
function createGameSounds(){
  let context,bus,enabled=true;
  const buffers=new Map(),active=new Set(),lastPlayed=new Map();
  let tickOrigin=0,timeOrigin=0,pressure=0,lastHit=-Infinity;
  let danger=-1,beat=-1;
  const levels=[0,.52,.29,.39,0,.46,.32,.24,.55,.34,.42,.40,.58,
                .29,.35,.40,.45,.48,.47,.55,.59,.46,.56,.55,.30];
  const gaps={2:.046,5:.08,6:.09,7:.15,8:.3,13:.18,14:.06,19:1.1,21:.95};
  function unlock(){
    if(!enabled)return;
    const AudioEngine=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!AudioEngine||typeof soundBank==='undefined')return;
    try{
      if(!context){
        context=new AudioEngine();
        bus=context.createDynamicsCompressor();
        bus.threshold.value=-13;
        bus.knee.value=9;
        bus.ratio.value=5;
        bus.attack.value=.003;
        bus.release.value=.12;
        bus.connect(context.destination);
      }
      if(context.state!=='running')context.resume().catch(()=>{});
    }catch{context=null}
  }
  function buffer(id){
    if(!buffers.has(id)){
      const bytes=atob(soundBank[id]);
      const clip=context.createBuffer(1,bytes.length/2,44100);
      const pcm=clip.getChannelData(0);
      for(let i=0;i<pcm.length;i++){
        const value=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);
        pcm[i]=(value<<16>>16)/32768;
      }
      buffers.set(id,clip);
    }
    return buffers.get(id);
  }
  function fade(voice){
    const t=context.currentTime;
    const a=voice.gain.gain;
    a.cancelScheduledValues(t);
    a.setValueAtTime(voice.volume,t);
    a.linearRampToValueAtTime(0,t+.008);
    voice.source.stop(t+.009);
    active.delete(voice);
  }
  function clear(){
    for(const v of active)fade(v);
    lastPlayed.clear();
    pressure=0;
    lastHit=-Infinity;
    danger=beat=-1;
  }
  function beginFrame(tick){
    tickOrigin=tick;
    timeOrigin=context?.currentTime||0;
  }
  function play(id,side=null,tick=null,ball=null,offset=0){
    if(!enabled||!context||!soundBank[id])return;
    const now=context.currentTime;
    const delay=id===7 ? .025 : id>=15 && id<=18 ? .055 : 0;
    const when=(tick==null?now:Math.max(now,timeOrigin+(tick-tickOrigin)/120))+delay;
    if(when-(lastPlayed.get(id)??-Infinity)<(gaps[id]||0))return;
    let volume=levels[id]*(side===1 ? .52 : 1)*(ball?.end ? .7 : 1);
    if(id===3){
      // Preserve the actual contact rhythm. Separate hits attenuate one another
      // for about 36 ms. Simultaneous actors share a single hit at extreme rates.
      const dt=Math.max(0,when-lastHit);
      if(dt<.004)return;
      pressure*=Math.exp(-dt/.036);
      volume/=1+.95*pressure;
      pressure++;
      lastHit=when;
    }
    if(id===2||id===3||id===5||id===6||id===7){
      let busy=0;
      for(const v of active)if(v.id<=7 && v.until>when)busy++;
      if(busy>=9)return;
      if(danger===0)volume*=.56;
    }
    if(active.size>=20)fade(active.values().next().value);
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=buffer(id);
    const pitch=side===1 && id<19 ? .93:1;
    source.playbackRate.value=pitch;
    gain.gain.value=volume;
    source.connect(gain);
    gain.connect(bus);
    const length=id===20?Math.min(1-offset%1,5-offset):source.buffer.duration;
    const voice={id,source,gain,volume,until:when+length/pitch};
    active.add(voice);
    source.onended=()=>{active.delete(voice);source.disconnect();gain.disconnect()};
    if(offset%1){
      gain.gain.setValueAtTime(0,when);
      gain.gain.linearRampToValueAtTime(volume,when+.006);
    }
    source.start(when,offset,length);
    lastPlayed.set(id,when);
  }
  function updateDanger(g){
    const side=g.danger.findIndex(n=>n>0);
    if(side!==danger){
      for(const v of active)if(v.id>=19 && v.id<=21)fade(v);
      const prior=danger;
      danger=side;
      beat=-1;
      if(side<0)play(21,prior);
      else if(g.danger[side]<=12)play(19,side);
    }
    if(side<0)return;
    // Schedule one heartbeat at a time. Resuming halfway through a second
    // must not restart the full five-second warning.
    const elapsed=(g.danger[side]-1)/120;
    if(Math.floor(elapsed)!==beat){
      beat=Math.floor(elapsed);
      play(20,side,null,null,elapsed-beat<.1 ? beat : elapsed);
    }
  }
  return {unlock,beginFrame,play,clear,updateDanger,
    get enabled(){return enabled},
    toggle(){
      enabled=!enabled;
      clear();
      if(enabled){unlock();play(24)}
    }
  };
}

