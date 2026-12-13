const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const el=id=>document.getElementById(id);
let game,running,last,acc,shown;
const icons={
  shield:['#8fffcf','M15 3 25 7V14Q25 22 15 27Q5 22 5 14V7ZM15 7V23Q21 19 21 14V10Z'],
  hole:['#ce92ff','M15 4C30 4 30 25 15 26C4 27 1 11 13 10C4 16 14 25 20 19C27 10 16 4 7 10Q10 4 15 4Z'],
  boost:['#ffda52','M16 3 6 16H13L10 27 24 12H16L21 3Z'],
  big:['#6cf1ac','M5 12V5H12V8H8V12ZM18 5H25V12H22V8H18ZM5 18H8V22H12V25H5ZM22 18H25V25H18V22H22ZM15 10a5 5 0 1 0 .01 0Z'],
  drill:['#6ceaff','M5 13H18V7L27 15 18 23V17H5ZM11 4H14V11H11ZM11 19H14V26H11Z'],
  one:['#e0b6ff','M10 7a5 5 0 1 0 .01 0ZM20 13a5 5 0 1 0 .01 0Z'],
  two:['#ffa875','M15 4a4.5 4.5 0 1 0 .01 0ZM9 15a4.5 4.5 0 1 0 .01 0ZM21 15a4.5 4.5 0 1 0 .01 0Z']
};
const itemPaths={};
function drawItem(item,size){
  const [color,path]=icons[item.type];
  ctx.save();
  ctx.translate(item.x*size,item.y*size);
  if(matchMedia('(orientation:portrait)').matches)ctx.rotate(Math.PI/2);
  if(item.type==='hole'&&!reduceMotion.matches)ctx.rotate(game.tick*.045);
  ctx.translate(-15,-15);
  ctx.fillStyle='#10182c';
  ctx.beginPath();
  if(item.type==='hole')ctx.arc(15,15,14,0,Math.PI*2);
  else if(ctx.roundRect)ctx.roundRect(1,1,28,28,8);
  else ctx.rect(1,1,28,28);
  ctx.fill();
  ctx.lineWidth=2;
  ctx.strokeStyle=color;
  ctx.stroke();
  ctx.fillStyle=color;
  ctx.fill(itemPaths[item.type]??=new Path2D(path));
  ctx.restore();
}
function effects(b){
  const active=Object.entries(b.until).map(([k,end])=>[k,end,k==='shield'?720:600]);
  const groups=new Map();
  for(const c of game.clones)if(c.side===b.side)groups.set(c.end,(groups.get(c.end)||0)+1);
  for(const [end,n] of groups)for(let j=n;j>0;j-=2)active.push([j>=2?'two':'one',end,960]);
  return active.filter(([,end])=>end>game.tick).map(([k,end,duration])=>{
    const [color,path]=icons[k];
    const remaining=Math.ceil((end-game.tick)*40/duration);
    return '<svg viewBox="0 0 30 30" style="color:'+color+'"><path fill="currentColor" d="'+path+'"/><circle cx="15" cy="15" r="14" fill="none" stroke="currentColor" stroke-width="2" pathLength="40" stroke-dasharray="'+remaining+' 40" transform="rotate(-90 15 15)"/></svg>';
  }).join('');
}
function showEffects(id,html){
  const elmt=el(id);
  if(elmt.lastIcons!==html){elmt.innerHTML=html;elmt.lastIcons=html}
}
const trails=new Map();
const trailLife=260;
function recordTrails(time){
  for(const b of activeBalls(game)){
    if(!trails.has(b))trails.set(b,[]);
    const p=orbitPoint(b,game.tick,game);
    trails.get(b).push({x:p.x,y:p.y,r:p.r,time});
  }
}
function drawTrails(size,time){
  ctx.save();
  ctx.strokeStyle='#fff';
  ctx.lineCap='round';
  for(const [ball,path] of trails){
    while(path.length && time-path[0].time>=trailLife)path.shift();
    if(!path.length){trails.delete(ball);continue}
    let distance=0;
    for(let i=path.length-1;i>0;i--){
      const a=path[i],b=path[i-1];
      const length=Math.hypot(b.x-a.x,b.y-a.y);
      if(!length)continue;
      const fade=Math.min(1-(time-a.time)/trailLife,1-distance/6,1);
      if(fade<=0)break;
      ctx.globalAlpha=.42*fade*fade;
      ctx.lineWidth=Math.min(a.r, .65)*size*1.25*fade;
      ctx.beginPath();
      ctx.moveTo(a.x*size,a.y*size);
      ctx.lineTo(b.x*size,b.y*size);
      ctx.stroke();
      distance+=length;
    }
  }
  ctx.restore();
}
const inks=['#df4251','#267bca','#249e70','#596779'];
const fresh=['#ff8873','#73dfff','#74ffbc','#bcc3cc'];
let previousPaint=[],splashes=[];
function paintDot(x,y,r){
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fill();
}
function paintBorders(cells,size){
  const W=game.W;
  // Draw each shared boundary once, with overlapping ends at corners.
  ctx.beginPath();
  ctx.lineWidth=2;
  ctx.lineCap='square';
  ctx.strokeStyle='rgba(255,255,255,.72)';
  cells.forEach((side,i)=>{
    const x=i%W*size,y=Math.floor(i/W)*size;
    if(x && cells[i-1]!==side){
      ctx.moveTo(x,y);
      ctx.lineTo(x,y+size);
    }
    if(y && cells[i-W]!==side){
      ctx.moveTo(x,y);
      ctx.lineTo(x+size,y);
    }
  });
  ctx.stroke();
}
function drawArena(cells,size,time){
  const {W,H}=game;
  ctx.save();
  cells.forEach((side,i)=>{
    const x=i%W*size,y=Math.floor(i/W)*size;
    ctx.fillStyle=inks[side];
    ctx.fillRect(x,y,size,size);
    if(previousPaint.length && previousPaint[i]!==side)
      splashes.push({x:x+size/2,y:y+size/2,time,side,i});
  });
  previousPaint=cells.slice();
  ctx.fillStyle='rgba(18,24,56,.22)';
  for(let x=1;x<W;x++)ctx.fillRect(x*size,0,1,H*size);
  for(let y=1;y<H;y++)ctx.fillRect(0,y*size,W*size,1);
  paintBorders(cells,size);
  ctx.strokeStyle="#fff3c4";ctx.lineWidth=2;
  for(const i of game.cracked){
    const x=i%W*size,y=Math.floor(i/W)*size;
    ctx.beginPath();ctx.moveTo(x+18,y+2);ctx.lineTo(x+10,y+16);
    ctx.lineTo(x+19,y+13);ctx.lineTo(x+11,y+28);ctx.stroke();
  }
  splashes=splashes.filter(s=>time-s.time<320).slice(-30);
  for(const s of splashes){
    const t=clamp((time-s.time)/320,0,1);
    ctx.globalAlpha=(1-t)**2;
    for(let j=0;j<9;j++){
      const a=j*2.4+s.i;
      const d=(12+j*3)*(1-(1-t)**3);
      ctx.fillStyle=j%3?inks[s.side]:fresh[s.side];
      paintDot(s.x+d*Math.cos(a),s.y+d*Math.sin(a),(1-t)*(2+j%4));
    }
  }
  ctx.restore();
}
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
function drawHalo(b,size,tick){
  const r=b.r*size,x=b.x*size,y=b.y*size;
  const phase=reduceMotion.matches?0:tick*Math.PI/120;
  const pulse=.5+.5*Math.sin(phase);
  const gap=Math.min(5,r*.34)+pulse*1.3;
  const alpha=b.end ? .65 : 1;
  ctx.save();
  ctx.strokeStyle=b.side===2?'#9effcf':b.side?'#a2edff':'#ffb8a3';
  // Feather the halo outward from the physical white rim.
  for(let i=3;i>=1;i--){
    ctx.globalAlpha=alpha*(.08+.045*pulse)*(4-i);
    ctx.lineWidth=gap*i;
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.stroke();
  }
  ctx.lineCap='round';
  ctx.lineWidth=1.4;
  ctx.globalAlpha=alpha*(.62+.24*pulse);
  ctx.strokeStyle=b.side===2?'#deffea':b.side?'#dcfaff':'#fff0de';
  const angle=b.side?-phase:phase;
  for(const start of [angle,angle+Math.PI]){
    ctx.beginPath();
    ctx.arc(x,y,r+gap,start,start+Math.PI*.68);
    ctx.stroke();
  }
  ctx.restore();
}
function draw(time=performance.now()){

  canvas.style.cursor=running || game.winner!==null?'default':'pointer';
  const size=canvas.width/game.W;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawArena(game.cells,size,time);
  drawTrails(size,time);
  for(const item of game.items)drawItem(item,size);
  const actors=activeBalls(game).map(b=>{
    if(b.orbit)drawItem({...b.orbit,type:"hole"},size);
    return orbitPoint(b,game.tick,game);
  });
  for(const b of actors)drawHalo(b,size,game.tick);
  for(const b of actors){
    // Keep the whole white ring inside the collision radius.
    const radius=b.r*size;
    const rim=Math.min(4,radius*.32);
    ctx.beginPath();
    ctx.arc(b.x*size,b.y*size,radius-rim/2,0,2*Math.PI);
    ctx.fillStyle=['#fa193b','#0064ef','#00d774'][b.side];
    ctx.fill();
    ctx.strokeStyle='#ffffff';
    ctx.lineWidth=rim;
    ctx.stroke();
  }
  drawHud();
}
const abilityNames={speed:'速度',pierce:'穿透',growth:'变大'};
function abilityMarkup(key,value){
  const b=game.balls[0];
  if(key==='pierce'){
    const max=b.pierce>=PIERCE_CAP;
    const step=max?'满级':'<span class="pierce-dots" role="img" aria-label="穿透进度 '+b.pierceSteps+'/'+PIERCE_COST+'">'+
      Array.from({length:PIERCE_COST},(_,i)=>i<b.pierceSteps?'<i class="lit"></i>':'<i></i>').join('')+'</span>';
    return '<svg aria-hidden="true"><use href="#i-pierce"/></svg>穿透<b>'+value+'<small>'+step+'</small></b>';
  }
  return '<svg aria-hidden="true"><use href="#i-'+key+'"/></svg>'+abilityNames[key]+'<b>'+value+'</b>';
}
function displayTime(tick){
  const seconds=Math.floor(tick/120);
  return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function updateText(id,text){
  const element=el(id);
  if(element.textContent!==text)element.textContent=text;
}
function numbers(b){
  return {speed:b.speed*(b.until.boost>game.tick?2:1),pierce:penetration(game,b),growth:b.growth};
}
function drawComparison(){
  if(el('detailsPanel').hidden)return;
  const [red,blue]=game.balls;
  if(game.players===3){
    const green=game.balls[2],teams=[red,green,blue];
    const rows=[['你','属性','绿方','蓝方']];
    for(const key of ['energy',...pool]){
      const row=teams.map(b=>game.out.has(b.side)?'出局':key==='energy'?b.energy+'/'+cost(b):numbers(b)[key]);
      row.splice(1,0,abilityNames[key]||'能量');
      rows.push(row);
    }
    const html=rows.map(r=>'<div><span>'+r.join('</span><span>')+'</span></div>').join('');
    if(el('comparison').innerHTML!==html)el('comparison').innerHTML=html;
    return;
  }
  const a=numbers(red),b=numbers(blue);
  const html=[['你','属性','电脑'],[red.energy+'/'+cost(red),'能量',blue.energy+'/'+cost(blue)],
    ...pool.map(key=>[a[key],abilityNames[key],b[key]])].map(row=>
    '<div>'+row.map(v=>'<span>'+v+'</span>').join('')+'</div>').join('');
  if(el('comparison').innerHTML!==html)el('comparison').innerHTML=html;
}
let statCache='';
function drawHud(){
  const [red,blue]=game.balls;
  const {W,H,scores,out}=game;
  const three=game.players===3;
  const names=['红','蓝','绿'];
  const ended=game.winner!==null;
  const waiting=!ended&&!running&&!red.vx;
  const paused=!ended&&!running&&!waiting;
  updateText('status',displayTime(game.tick));
  updateText('phase',ended?'已结束':waiting?'等待发球':paused?'已暂停':out.has(0)?'出局观战':'对战中');
  updateText('playerScore',String(game.playerTiles));
  updateText('cpuScore',String(scores[1]));
  updateText('redLevel','Lv.'+red.level);
  updateText('blueLevel',out.has(1)?'出局':'Lv.'+blue.level);
  if(out.has(0))updateText('redLevel','出局');
  if(three){
    updateText('greenScore',String(scores[2]));
    updateText('greenLevel',out.has(2)?'出局':'Lv.'+game.balls[2].level);
    el('greenShare').style.width=100*scores[2]/(W*H)+'%';
    el('blueShare').style.width=100*scores[1]/(W*H)+'%';
  }
  el('redShare').style.width=100*game.playerTiles/(W*H)+'%';
  const side=game.danger.findIndex(t=>t>0);
  const threshold=dangerLine(game);
  const alert=side>=0&&!ended;
  const seconds=alert?(Math.ceil((DANGER_TICKS-game.danger[side])/12)/10).toFixed(1):'';
  updateText('danger',alert?names[side]+'方 '+seconds+'s · '+threshold+'格':'斩杀线 '+threshold+' 格');
  el('details').style.color=alert?['#ff818d','#79c3ff','#65e7ab'][side]:'';
  el('notice').hidden=!paused&&!ended;
  if(paused||ended){
    updateText('noticeTitle',paused?'PAUSE':game.winner?'DEFEAT':'VICTORY');
    updateText('noticeText',paused?'已暂停':game.winner?(three?names[game.winner]+'方获胜':'电脑获胜'):'你赢了！');
    updateText('noticeDetail',paused?'点击球场继续':scores.map((v,i)=>names[i]+' '+v+' 格').join(' / '));
  }
  const re=out.has(0)?'':effects(red),be=out.has(1)?'':effects(blue);
  const ge=three&&!out.has(2)?effects(game.balls[2]):'';
  showEffects('greenEffect',ge);
  el('effects').hidden=ended||!(re||be||ge);
  showEffects('redEffect',re);
  showEffects('blueEffect',be);
  updateText('energyLabel',game.choices?'选择强化':'升级能量');
  updateText('charge',red.energy+' / '+cost(red));
  el('bar').max=cost(red);
  el('bar').value=red.energy;
  const values=numbers(red);
  const statKey=pool.map(k=>values[k]).join('/')+'/'+red.pierceSteps+'/'+red.pierce;
  if(statKey!==statCache){
    statCache=statKey;
    el('stats').innerHTML=pool.map(k=>'<div class="ability '+k+'">'+abilityMarkup(k,values[k])+'</div>').join('');
  }
  el('pick').hidden=!game.choices;
  el('stats').hidden=!!game.choices;
  if(game.choices && shown!==game.choices){
    el('options').replaceChildren(...game.choices.map((key,i)=>{
      const btn=document.createElement('button');
      btn.className='ability '+key;
      const increment=key==='speed'?SPEED_GAIN:1;
      btn.disabled=key==='pierce' && red.pierce>=PIERCE_CAP;
      btn.innerHTML=abilityMarkup(key,key==='pierce'?red.pierce:'+'+increment);
      btn.title='按 '+(i+1)+' 选择'+abilityNames[key]+'，当前 '+values[key];
      btn.onclick=()=>selectUpgrade(i);
      return btn;
    }));
  }
  shown=game.choices;
  updateText('playText',ended?'再来一局':running?'暂停':paused?'继续对战':'发球开战');
  el('play').className=running?'running':'';
  drawComparison();
}
function showDetails(open){
  el('detailsPanel').hidden=!open;
  el('details').setAttribute('aria-expanded',String(open));
  if(open)drawComparison();
}
el('details').onclick=()=>showDetails(el('detailsPanel').hidden);
el('closePanel').onclick=()=>showDetails(false);
function soundButton(id,on,label){
  const button=el(id);
  button.title=label;
  button.setAttribute('aria-label',label);
  button.setAttribute('aria-pressed',String(on));
}
const sounds=createGameSounds();
const track=el('track');
track.volume=.24;
let musicOn=true;
function syncMusic(){
  if(!running || !musicOn){track.pause();return}
  track.play().catch(()=>{
    if(running && musicOn)soundButton('music',false,'重试音乐');
  });
}
el('sfx').onclick=()=>{
  sounds.toggle();
  soundButton('sfx',sounds.enabled,sounds.enabled?'音效开':'音效关');
  if(sounds.enabled && running)sounds.updateDanger(game);
};
el('music').onclick=()=>{
  sounds.unlock();
  sounds.play(24);
  musicOn=el('music').title==='重试音乐'||!musicOn;
  soundButton('music',musicOn,musicOn?'音乐开':'音乐关');
  syncMusic();
};
let teamSize=1,players=2,selectedPlayers=2;
function reset(){
  showDetails(false);
  sounds.clear();
  track.volume=.24;
  previousPaint=[];
  splashes=[];
  track.pause();
  track.currentTime=0;
  trails.clear();
  game=newMatch(Math.floor(Math.random()*4294967296),teamSize,players);
  canvas.width=game.W*30;canvas.height=game.H*30;
  el('arena').className=players===3?'three':'';
  for(const id of ['greenTeam','greenShare','blueShare'])el(id).hidden=players!==3;
  updateText('modeTitle',['','单球模式','双球模式','三球模式'][teamSize]);
  game.onSound=sounds.play;
  running=false;
  acc=0;
  draw();
}
function selectUpgrade(index){
  const key=game.choices?.[index];
  if(!key || (key==='pierce' && game.balls[0].pierce>=PIERCE_CAP))return;
  sounds.unlock();
  choose(game,index);
  sounds.play(9);
  sounds.play({speed:10,pierce:11,growth:12}[key]);
  draw();
}
function toggle(){
  showDetails(false);
  if(game.winner!==null)reset();
  sounds.unlock();
  const serving=!game.tick&&!running&&!game.balls[0].vx;
  if(serving)launch(game);
  running=!running;
  if(!running)sounds.clear();
  sounds.play(serving?1:24);
  if(running)sounds.updateDanger(game);
  syncMusic();
  last=performance.now();
  draw();
}
function frame(now){
  if(running){
    sounds.beginFrame(game.tick);
    acc+=clamp(now-last,0,100)*.12;
    last=now;
    while(acc>=1 && running){
      const previous=game.choices;
      step(game);
      acc--;
      recordTrails(now-acc/.12);
      if(game.winner!==null){
        showDetails(false);
        running=false;
        syncMusic();
        sounds.clear();
        sounds.play(game.winner===0?22:23);
      }else if(!previous && game.choices)sounds.play(8);
    }
    if(running){
      sounds.updateDanger(game);
      const volume=game.danger[0] ? .12 : .24;
      if(Math.abs(track.volume-volume)>.001)track.volume=volume;
    }
  }
  if(running || trails.size)draw(now);
  requestAnimationFrame(frame);
}
el('reset').onclick=()=>{
  reset();
  sounds.unlock();
  sounds.play(24);
};
el('play').onclick=toggle;
canvas.onclick=()=>{
  if(!running && game.winner===null)toggle();
};
function menu(open){
  el('home').hidden=!open;
  el('arena').inert=open;
  el('resumeMatch').hidden=game.winner!==null || !game.balls[0].vx;
}
function pickMode(size){
  players=selectedPlayers;
  teamSize=size;
  menu(false);
  reset();
}
function selectPlayers(n){
  selectedPlayers=n;
  el('twoP').setAttribute('aria-pressed',String(n===2));
  el('threeP').setAttribute('aria-pressed',String(n===3));
}
el('twoP').onclick=()=>selectPlayers(2);
el('threeP').onclick=()=>selectPlayers(3);
el('trio').onclick=()=>pickMode(3);
el('solo').onclick=()=>pickMode(1);
el('duo').onclick=()=>pickMode(2);
el('backHome').onclick=()=>{
  if(running)toggle();
  showDetails(false);
  menu(true);
};
el('resumeMatch').onclick=()=>{
  menu(false);
  if(!running)toggle();
};
document.addEventListener('keydown',e=>{
  if(!el('home').hidden)return;
  if(e.key==='Escape')showDetails(false);
  if(game.choices && /^[123]$/.test(e.key) && !e.repeat)selectUpgrade(Number(e.key)-1);
  if(e.code==='Space'){
    e.preventDefault();
    if(!e.repeat)toggle();
  }
});
reset();
menu(true);

requestAnimationFrame(frame);







