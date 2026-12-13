// Coordinates are measured in tiles. One tick is 1/120 second.
const W=32, H=20, R=.28, speed=13/120;
function newMatch(seed,teamSize=1,players=2){
  const W=players===3?48:32,H=players===3?30:20;
  const cells=Array.from({length:W*H},(_,i)=>players===3?(i%W<16?0:i<720?1:2):Number(i%W>=W/2));
  const balls=Array.from({length:players},(_,side)=>({side,x:side?24.5:7.5,y:10.5,vx:0,vy:0,r:R,level:1,energy:0,speed:13,pierce:0,pierceSteps:0,used:0,growth:0,until:{boost:0,big:0,drill:0,shield:0}}));
  // One lead ball per side owns the team stats. Partners have their own motion and penetration.

  for(let k=0;k<teamSize;k++)for(let side=0;side<players;side++){
    const b=k?{side,x:balls[side].x,r:R,vx:0,vy:0,used:0}:balls[side];
    if(players===3){
      b.x=side?32.5:7.5;
      b.y=(side===2?15:0)+Math.floor((side?15:H)*(k+1)/(teamSize+1))+.5;
    }else if(teamSize>1)b.y=Math.floor(H*(k+1)/(teamSize+1))+.5;
    if(k)balls.push(b);
  }
  return {W,H,players,teamSize,out:new Set(),scores:Array(players).fill(W*H/players),
    get playerTiles(){return this.scores[0]},set playerTiles(v){this.scores[0]=v;if(players===2)this.scores[1]=W*H-v},
    cracked:new Set(),cells,balls,items:[],clones:[],nextDrop:960,seed,tick:0,danger:Array(players).fill(0),winner:null,choices:null};
}
function activeBalls(g){return g.balls.concat(g.clones).filter(b=>!g.out.has(b.side))}
function random(g){
  g.seed=(Math.imul(g.seed,1664525)+1013904223)>>>0;
  return g.seed/4294967296;
}
function launch(g){
  for(const b of g.balls){
    const angle=(.22+random(g)*.8)*(random(g)<.5?-1:1);
    b.vx=(b.side?-1:1)*speed*Math.cos(angle);
    b.vy=speed*Math.sin(angle);
  }
}
function clamp(x,a,b){return Math.max(a,Math.min(x,b))}
function overlaps(b,x,y){
  const dx=b.x-clamp(b.x,x,x+1),dy=b.y-clamp(b.y,y,y+1);
  return dx*dx+dy*dy<b.r*b.r;
}

const SPEED_GAIN=3;
const PIERCE_CAP=5,PIERCE_COST=3;
const pool=['speed','pierce','growth'];
// Per-upgrade energy. Quadratic scaling offsets faster tile capture later on.
const openingCosts=[3,5,9];
function cost(b){
  const n=b.level-1;
  return openingCosts[n]??Math.round(5+2*n+0.4*n*n+0.085*Math.max(0,n-3)**3);
}
function upgrade(b,key){
  b.energy-=cost(b);
  b.level++;
  if(key==='pierce'){
    if(++b.pierceSteps<PIERCE_COST)return;
    b.pierceSteps=0;
  }
  const previousSpeed=b.speed;
  b[key]+=key==='speed'?SPEED_GAIN:1;
  if(key==='speed'){
    b.vx*=b.speed/previousSpeed;
    b.vy*=b.speed/previousSpeed;
  }
}
function offer(g){
  const b=g.balls[0];
  g.choices=null;
  if(b.energy<cost(b))return;
  const bag=pool.slice();
  g.choices=[];
  while(bag.length && g.choices.length<3)
    g.choices.push(bag.splice(Math.floor(random(g)*bag.length),1)[0]);
  // Match the order of the persistent stats and the 1/2/3 shortcuts.
  g.choices.sort((a,b)=>pool.indexOf(a)-pool.indexOf(b));
}
function choose(g,index){
  if(!g.choices?.[index])return;
  if(g.choices[index]==='pierce' && g.balls[0].pierce>=PIERCE_CAP)return;
  upgrade(g.balls[0],g.choices[index]);
  g.choices=null;
  if(!g.choices)offer(g);
}
function contacts(g,b){
  const {W,H}=g;
  const hits=[];
  for(let y=Math.max(0,Math.floor(b.y-b.r));y<=Math.min(H-1,b.y+b.r);y++){
    for(let x=Math.max(0,Math.floor(b.x-b.r));x<=Math.min(W-1,b.x+b.r);x++){
      if(g.cells[y*W+x]!==b.side && overlaps(b,x,y))hits.push({x,y});
    }
  }
  return hits;
}
const drops=['boost','big','drill','one','two','hole','shield'];
const pickupSounds={boost:15,big:16,drill:17,one:18,two:18,shield:12,hole:17};
function penetration(g,owner){return owner.pierce+(owner.until.drill>g.tick?8:0)}
function dropDelay(tick,roll){
  const scale=1-0.5*Math.min(tick/(150*120),1);
  const min=Math.round(960*scale),max=Math.round(1440*scale);
  return min+Math.floor(roll*(max-min+1));
}
function spawnItem(g){
  const {W,H}=g;
  g.nextDrop=g.tick+dropDelay(g.tick,random(g));
  const active=activeBalls(g);
  for(let attempt=0;attempt<30;attempt++){
    const x=Math.floor(random(g)*W)+.5,y=Math.floor(random(g)*H)+.5;
    if(active.some(b=>Math.hypot(b.x-x,b.y-y)<b.r+1) ||
       g.items.some(i=>Math.hypot(i.x-x,i.y-y)<2))continue;
    g.items.push({x,y,type:drops[Math.floor(random(g)*drops.length)],end:g.tick+2400});
    g.onSound?.(13,null,g.tick,null);
    return;
  }
}
function collect(g,b,tick=g.tick){
  const owner=g.balls[b.side];
  for(let i=g.items.length-1;i>=0;i--){
    const item=g.items[i];
    if(!overlaps(b,item.x-.5,item.y-.5))continue;
    g.items.splice(i,1);
    if(item.type==='hole'){
      b.orbit={x:item.x,y:item.y,start:g.tick};
      g.onSound?.(17,b.side,tick,b);
      return;
    }
    if(item.type==='shield'){
      owner.until.shield=g.tick+720;
      for(const i of g.cracked)if(g.cells[i]===b.side)g.cracked.delete(i);
    }else if(item.type==='one'||item.type==='two'){
      const heading=Math.atan2(b.vy,b.vx);
      const angles=item.type==='one'?[random(g)<.5?-1:1]:[-1,1];
      for(const offset of angles){
        const a=heading+offset*Math.PI/3;
        g.clones.push({side:b.side,x:b.x,y:b.y,r:b.r,used:0,end:g.tick+960,
          vx:Math.cos(a)*owner.speed/120,vy:Math.sin(a)*owner.speed/120});
      }
    }else owner.until[item.type]=g.tick+600;
    g.onSound?.(14,b.side,tick,b);
    g.onSound?.(pickupSounds[item.type],b.side,tick,b);
  }
}
// Reflect only inward motion. Newly spawned clones can separate freely.
function bounceBalls(a,b,x,y){
  const dx=b.x-x,dy=b.y-y;
  const d2=dx*dx+dy*dy;
  if(!d2 || d2>(a.r+b.r)**2)return false;
  const va=(a.vx*dx+a.vy*dy)/d2;
  const vb=(b.vx*dx+b.vy*dy)/d2;
  if(va<=vb)return false;
  if(va>0){
    a.used=0;
    a.vx-=2*va*dx;
    a.vy-=2*va*dy;
  }
  if(vb<0){
    b.used=0;
    b.vx-=2*vb*dx;
    b.vy-=2*vb*dy;
  }
  return true;
}
function orbitPoint(b,tick,{W=32,H=20}={}){
  const o=b.orbit;
  if(!o)return b;
  const t=(tick-o.start)/120;
  const angle=o.angle+Math.PI*2*(t+t*t);
  const r=Math.min(b.r,.34);
  const radius=(1-t)*(.82+o.radius*.25)+.32;
  return {...b,r,x:clamp(o.x+radius*Math.cos(angle),r,W-r),y:clamp(o.y+radius*Math.sin(angle),r,H-r),angle};
}
function move(g,b,actors){
  const {W,H}=g;
  const owner=g.balls[b.side];
  const boost=(owner.until.boost>g.tick?2:1)*(b.bumpEnd>g.tick?1.15:1);
  if(owner.until.drill===g.tick)b.used=0;
  if(b.orbit){
    if(g.tick-b.orbit.start<120)return;
    const p=orbitPoint(b,g.tick,g);
    if(p.x>=b.r && p.x<=W-b.r && p.y>=b.r && p.y<=H-b.r && !contacts(g,{...p,r:b.r}).length){
      b.x=p.x;b.y=p.y;
    }
    const direction=p.angle+Math.PI/2+.04;
    b.vx=Math.cos(direction)*owner.speed/120;
    b.vy=Math.sin(direction)*owner.speed/120;
    delete b.orbit;
    return;
  }
  if(b!==owner){
    const ratio=owner.speed/(120*Math.hypot(b.vx,b.vy)||owner.speed);
    b.vx*=ratio;
    b.vy*=ratio;
  }
  // Apply growth as soon as the larger circle fits in friendly territory.
  const oldRadius=b.r;
  const big=owner.until.big>g.tick;
  const reach=1.1*owner.growth/(owner.growth+2)+(big?1:0);
  b.r=Math.min(1.1,R+.10*owner.growth)*(big?2:1);
  if(b.x<b.r||b.x>W-b.r||b.y<b.r||b.y>H-b.r||contacts(g,b).length)b.r=oldRadius;
  const steps=Math.ceil(owner.speed*boost/13);
  for(let n=0;n<steps;n++){
    const tick=g.tick+(n+1)/steps-1;
    const ox=b.x,oy=b.y;
    b.x+=b.vx*boost/steps;
    b.y+=b.vy*boost/steps;
    let flipX=b.x<b.r||b.x>W-b.r,flipY=b.y<b.r||b.y>H-b.r;
    b.x=clamp(b.x,b.r,W-b.r);
    b.y=clamp(b.y,b.r,H-b.r);
    const hit=actors.find(other=>{
      if(other===b||other.orbit)return false;
      // Spawn and growth can overlap. Only block re-entry after separation.
      if(other.side===b.side && (other.x-ox)**2+(other.y-oy)**2<(other.r+b.r)**2)return false;
      return bounceBalls(b,other,b.x,b.y);
    });
    if(hit){
      if(hit.side===b.side){
        b.bumpEnd=hit.bumpEnd=g.tick+72;
        g.onSound?.(6,b.side,tick,b);
        g.onSound?.(7,b.side,tick,b);
      }else g.onSound?.(5,b.side,tick,b);
      b.x=ox;
      b.y=oy;
      continue;
    }
    // At this point only the arena walls can have set the flip flags.
    if(flipX||flipY)g.onSound?.(2,b.side,tick,b);
    let count=0,protectedTile=false,nx=0,ny=0;
    const shield=g.balls.slice(0,g.players).some(o=>o.side!==b.side && o.until.shield>g.tick);
    const damaged=shield?new Set():null;
    function capture(i){
      const previous=g.cells[i];
      if(shield && previous<g.players && g.balls[previous].until.shield>g.tick && (!g.cracked.has(i)||damaged.has(i))){
        g.cracked.add(i);
        damaged.add(i);
        return;
      }
      g.cracked.delete(i);
      g.cells[i]=b.side;
      if(previous<g.players)g.scores[previous]--;
      g.scores[b.side]++;
      count++;
    }
    for(const {x,y} of contacts(g,b)){
      if(actors.some(c=>c.side!==b.side && overlaps(c,x,y)))protectedTile=true;
      else{
        capture(y*W+x);
      }
      nx+=clamp(ox,x,x+1)-ox;
      ny+=clamp(oy,y,y+1)-oy;
    }
    // Extra area only applies on a real capture. Keep one hit and the original normal.
    if(count && reach){
      for(const {x,y} of contacts(g,{x:b.x,y:b.y,side:b.side,r:b.r+reach})){
        if(actors.some(other=>other.side!==b.side && overlaps(other,x,y)))continue;
        capture(y*W+x);
      }
    }
    owner.energy+=count;
    if(count){
      g.onCapture?.(b,count,tick);
      g.onSound?.(3,b.side,tick,b);
    }
    collect(g,b,tick);
    const limit=penetration(g,owner);
    if(count>0)b.used++; // One hit per contact batch, even across multiple tiles.
    if(protectedTile || damaged?.size || b.used>limit){
      if(Math.abs(nx)>=Math.abs(ny))flipX=true;
      if(Math.abs(ny)>=Math.abs(nx))flipY=true;
    }
    if(flipX||flipY){
      // A wall, shield or protected tile also ends the current attack.
      b.used=0;
      // Keep tangential motion on a clear wall to avoid pinning at corners.
      if(count||protectedTile||damaged?.size){
        b.x=ox;
        b.y=oy;
      }
      const angle=clamp(Math.atan2(Math.abs(b.vy),Math.abs(b.vx))+(random(g)-.5)*.32,.24,1.33);
      b.vx=(flipX?-1:1)*Math.sign(b.vx)*owner.speed/120*Math.cos(angle);
      b.vy=(flipY?-1:1)*Math.sign(b.vy)*owner.speed/120*Math.sin(angle);
    }

    if(b.orbit){
      b.orbit.angle=Math.atan2(b.y-b.orbit.y,b.x-b.orbit.x);
      b.orbit.radius=Math.hypot(b.x-b.orbit.x,b.y-b.orbit.y);
      return;
    }
  }
}
const DANGER_TICKS=5*120;
function dangerLine(g){
  return Math.min((g.W??W)*(g.H??H)/2-1,10+Math.floor(g.tick/480)+Math.floor(Math.max(0,g.tick-180*120)/42));
}
function checkDanger(g){
  const line=dangerLine(g);

  const alive=g.scores.map((_,i)=>i).filter(i=>!g.out.has(i));
  for(const i of alive)g.danger[i]=g.scores[i]<=line?g.danger[i]+1:0;
  const losing=alive.filter(i=>g.danger[i]>=DANGER_TICKS).sort((a,b)=>g.scores[a]-g.scores[b]);
  for(const side of losing){
    if(g.players-g.out.size<=1)break;
    g.out.add(side);
    g.danger[side]=0;
    if(g.players-g.out.size===1){
      g.winner=alive.find(i=>!g.out.has(i));
      g.choices=null;
      return;
    }
    if(side===0)g.choices=null;
    g.balls[side].until.shield=0;
    g.clones=g.clones.filter(c=>c.side!==side);
    g.cells.forEach((owner,i)=>{if(owner===side){g.cells[i]=3;g.cracked.delete(i)}});
    g.scores[side]=0;
  }
}
function step(g){
  if(g.winner!==null)return;
  const first=g.tick++%g.players;
  if(g.cracked.size)for(const i of g.cracked)if(g.balls[g.cells[i]].until.shield<=g.tick)g.cracked.delete(i);
  g.clones=g.clones.filter(c=>c.end>g.tick);
  g.items=g.items.filter(i=>i.end>g.tick);
  if(g.tick>=g.nextDrop)spawnItem(g);
  const actors=[];
  for(let k=0;k<g.teamSize;k++)for(let i=0;i<g.players;i++){
    const side=(first+i)%g.players;
    if(!g.out.has(side))actors.push(g.balls[k*g.players+side]);
  }
  actors.push(...g.clones);
  for(const b of actors){
    move(g,b,actors);
  }
  checkDanger(g);
  if(g.winner!==null)return;
  for(const cpu of g.balls.slice(1,g.players)){
  if(g.out.has(cpu.side))continue;
  while(cpu.energy>=cost(cpu)){
    const available=cpu.pierce>=PIERCE_CAP?pool.filter(k=>k!=='pierce'):pool;
    upgrade(cpu,available[Math.floor(random(g)*available.length)]);
  }
  }
  if(!g.out.has(0)&&!g.choices)offer(g);
}
if(typeof module!=='undefined')module.exports={newMatch,launch,step,overlaps,W,H,R,choose,cost,dangerLine,checkDanger,dropDelay};






















