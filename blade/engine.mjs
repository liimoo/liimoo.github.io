/** Small deterministic 2D prototype. All public state transitions return copies. */
export const ARENA_RADIUS = 180;
export const BODY_RADIUS = 32;
export const MATCH_SECONDS = 45;
const EPSILON = 1e-8;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const statTuningFactor=(power,value10,value50,value100)=>{
 const stat=clamp(power,0,100);
 return Math.max(0,stat<=50?value10+(value50-value10)*(stat-10)/40:value50+(value100-value50)*(stat-50)/50);
};
const cross = (a, b) => a.x * b.y - a.y * b.x;
const dot = (a, b) => a.x * b.x + a.y * b.y;
const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });

export function hull(points) {
 if (!Array.isArray(points)) throw new Error('Invalid polygon points');
 const list = points.map(p => ({ x: p.x ?? p[0], y: p.y ?? p[1] }));
 if (list.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) throw new Error('Invalid polygon coordinates');
 const sorted = list.sort((a,b) => a.x-b.x || a.y-b.y)
  .filter((p,i,a) => !i || p.x !== a[i-1].x || p.y !== a[i-1].y);
 const half = values => values.reduce((out,p) => {
  while (out.length>1 && cross(subtract(out.at(-1),out.at(-2)),subtract(p,out.at(-1)))<=EPSILON) out.pop();
  out.push(p); return out;
 },[]);
 if(sorted.length<3) return sorted;
 return [...half(sorted).slice(0,-1), ...half([...sorted].reverse()).slice(0,-1)];
}

function regionShape(region) {
 const polygon = hull(region.points);
 if(polygon.length<3) throw new Error('A polygon requires at least three non-collinear points');
 const maxRadius = Math.max(...polygon.map(p=>Math.hypot(p.x,p.y)));
 return polygon.map(p=>({x:p.x/maxRadius*BODY_RADIUS,y:p.y/maxRadius*BODY_RADIUS}));
}

function statOverride(region,key,fallback) {
 if(region[key]===undefined) return fallback;
 if(!Number.isFinite(region[key])||region[key]<0||region[key]>100) throw new Error(`Invalid ${key}`);
 return region[key];
}

export function regionStats(region) {
 const shape=regionShape(region);
 const shapeInertia=shape.reduce((sum,p)=>sum+dot(p,p),0)/shape.length*.6;
 const area=Math.abs(shape.reduce((sum,p,i)=>sum+cross(p,shape[(i+1)%shape.length]),0))/2;
 const perimeter=shape.reduce((sum,p,i)=>sum+Math.hypot(p.x-shape[(i+1)%shape.length].x,p.y-shape[(i+1)%shape.length].y),0);
 return {
  grit:statOverride(region,'grit',Math.round(clamp((shapeInertia-180)/(BODY_RADIUS**2*.6-180),0,1)*100)),
  spinPower:statOverride(region,'spinPower',Math.round(clamp(4*Math.PI*area/perimeter**2,0,1)*100))
 };
}

export function combatBonuses(body) {
 const grit=clamp(body.grit??50,0,100),lowEnergy=(1-clamp(body.energy,0,1))**2;
 const gritDamage=body.quest?statTuningFactor(grit,.1,1,2):grit/100;
 const bonus=1+gritDamage*lowEnergy;
 const stat=clamp(body.attack??50,10,100);
 const attackScale=statTuningFactor(stat,.8,1.1,1.3);
 return {attack:bonus*(body.quest?attackScale:1),resistance:bonus};
}

export function criticalChance(body) {
 const grit=clamp(body.grit??50,0,100),bonus=body.quest?statTuningFactor(grit,.008,.4,.8):.08*grit/100;
 return .08+bonus*(1-clamp(body.energy,0,1))**2;
}
const nextCriticalRandom = seed => (Math.imul(seed,1664525)+1013904223)>>>0;

function body(region, side) {
 const shape=regionShape(region),{grit,spinPower}=regionStats(region);
 return { region, shape, side, mass:1, radius:BODY_RADIUS, inertia:400, grit, spinPower,
  x:0, y:side==='player'?95:-95, vx:0, vy:0, angle:0, spin:0, energy:1 };
}

export function createMatch(playerRegion, cpuRegion, seed=1) {
 return { bodies:[body(playerRegion,'player'),body(cpuRegion,'cpu')], seed:Number(seed)>>>0,
  elapsed:0, phase:'ready', result:null, impacts:[],
  criticalRng:(Number(seed)^0x9e3779b9)>>>0, criticalContact:{spent:false,separation:0}, impactSerial:0 };
}

function launchSettings(direction,power) {
 if(!Number.isFinite(direction?.x)||!Number.isFinite(direction?.y)) throw new Error('Invalid direction');
 if(!Number.isFinite(power)) throw new Error('Invalid power');
 const length=Math.hypot(direction.x,direction.y);
 const aim=length>EPSILON?{x:direction.x/length,y:direction.y/length}:{x:0,y:-1};
 return {aim,strength:clamp(power,0,1)};
}

export function launch(match, direction, power) {
 if(match.phase!=='ready') return match;
 const {aim,strength}=launchSettings(direction,power);
 const variation=((Math.imul(match.seed,1664525)+1013904223)>>>0)/4294967296;
 const cpuAngle=(variation-.5)*.42;
 return {...match,phase:'active',bodies:match.bodies.map((b,i)=>{
  const cpu=match.mode==='team'?b.side==='cpu':Boolean(i);
  return {...b,vx:cpu?Math.sin(cpuAngle)*190:aim.x*(80+strength*160),
   vy:cpu?Math.cos(cpuAngle)*190:aim.y*(80+strength*160),
   spin:cpu?-13:12+strength*3,cruiseSpin:cpu?-13:12+strength*3,energy:match.quest?b.energy:1};
 })};
}


// Plans follow player roster order; CPU launch remains seed-driven.
export function launchTeam(match,settings) {
 if(match.phase!=='ready') return match;
 if((match.mode!=='team'&&!match.quest)||!Array.isArray(settings)||settings.length!==match.bodies.filter(b=>b.side==='player').length||settings.length<1||settings.length>3) throw new Error('Invalid team launch settings');
 const plans=Array.from(settings,setting=>launchSettings(setting?.direction,setting?.power));
 const launched=launch(match,{x:0,y:-1},.75);
 return {...launched,bodies:launched.bodies.map((b,i)=>{
  if(b.side!=='player') return b;
  const {aim,strength}=plans[i];
  return {...b,vx:aim.x*(80+strength*160),vy:aim.y*(80+strength*160),spin:12+strength*3,cruiseSpin:12+strength*3};
 })};
}

function vertices(b) {
 const c=Math.cos(b.angle),s=Math.sin(b.angle);
 return b.shape.map(p=>({x:b.x+p.x*c-p.y*s,y:b.y+p.x*s+p.y*c}));
}

function collision(a,b) {
 if(Math.hypot(a.x-b.x,a.y-b.y)>a.radius+b.radius) return null;
 const av=vertices(a),bv=vertices(b);
 let depth=Infinity,normal=null;
 for(const polygon of [av,bv]) for(let i=0;i<polygon.length;i++) {
  const edge=subtract(polygon[(i+1)%polygon.length],polygon[i]);
  const size=Math.hypot(edge.x,edge.y);
  if(size<EPSILON) continue;
  const axis={x:-edge.y/size,y:edge.x/size};
  const ap=av.map(p=>dot(p,axis)),bp=bv.map(p=>dot(p,axis));
  const overlap=Math.min(Math.max(...ap),Math.max(...bp))-Math.max(Math.min(...ap),Math.min(...bp));
  if(overlap<=0) return null;
  if(overlap<depth) {depth=overlap;normal=axis;}
 }
 if(!normal) return null;
 if(dot(subtract(b,a),normal)<0) normal={x:-normal.x,y:-normal.y};
 const support=(vs,sign)=>{
  const far=Math.max(...vs.map(p=>dot(p,normal)*sign));
  const face=vs.filter(p=>Math.abs(dot(p,normal)*sign-far)<.1);
  return {x:face.reduce((sum,p)=>sum+p.x,0)/face.length,y:face.reduce((sum,p)=>sum+p.y,0)/face.length};
 };
 const pa=support(av,1),pb=support(bv,-1);
 return {normal,depth,point:{x:(pa.x+pb.x)/2,y:(pa.y+pb.y)/2}};
}

function sustainedSpin(body,spin,energy) {
 // Preserve launch direction through repeated impacts while stamina remains.
 // Collision torque still determines damage; the arcade floor prevents stalled shoving.
 if(energy<=0) return 0;
 const direction=Math.sign(body.cruiseSpin);
 return direction*clamp(spin*direction,8,24);
}

function resolve(a,b,hit,criticalAttackers=[]) {
 const {normal:n,depth,point:p}=hit;
 const ra=subtract(p,a),rb=subtract(p,b);
 const relative={x:b.vx-b.spin*rb.y-a.vx+a.spin*ra.y,y:b.vy+b.spin*rb.x-a.vy-a.spin*ra.x};
 const along=dot(relative,n);
 const effective=2+cross(ra,n)**2/a.inertia+cross(rb,n)**2/b.inertia;
 const impulse=Math.max(0,-1.72*along/effective);
 const tangent={x:-n.y,y:n.x};
 const friction=clamp(-dot(relative,tangent)/(2+cross(ra,tangent)**2/a.inertia+cross(rb,tangent)**2/b.inertia),-impulse*.3,impulse*.3);
 const force={x:n.x*impulse+tangent.x*friction,y:n.y*impulse+tangent.y*friction};
 const correction=(depth+.05)/2;

 return [a,b].map((v,i)=>{
  const sign=i?1:-1,offset=i?rb:ra;
  const source=i?a:b,knockbackStat=clamp(source.knockback??50,10,100);
  const knockbackScale=v.quest?statTuningFactor(knockbackStat,.8,1,1.25):1;
  const vx=v.vx+sign*force.x*knockbackScale,vy=v.vy+sign*force.y*knockbackScale;
  const speed=Math.hypot(vx,vy),scale=speed>340?340/speed:1;
  const {resistance}=combatBonuses(v),{attack}=combatBonuses(i?a:b);
  const angularChange=sign*cross(offset,force)/v.inertia/resistance;
  // Grit resists torque and boosts stamina damage, never the linear collision impulse.
  const multiplier=criticalAttackers.includes(i?0:1)?1.5:1;
  const hpDurability=v.quest?100/Math.max(1,v.maxHpPoints??100):1;
  const damageCap=v.quest ? .29*hpDurability : .18;
  const drain=Math.min(damageCap,(impulse*.00012+Math.abs(angularChange)*.012)*attack)*multiplier*hpDurability;
  const rawEnergy=(v.rawEnergy??v.energy)-drain;
  const energy=Math.max(0,rawEnergy);
  return {...v,x:v.x+sign*n.x*correction,y:v.y+sign*n.y*correction,
   vx:vx*scale,vy:vy*scale,
   spin:sustainedSpin(v,v.spin+angularChange,energy),energy,rawEnergy};
 });
}

function move(b,dt,openingAssist=0) {
 // Quest combat follows Godot's spin stamina tuning and max-HP scaling.
 const spinPower=clamp(b.spinPower??50,0,100);
 const endurance=b.quest?statTuningFactor(spinPower,1.05,.75,.5):1-.30*spinPower/100;
 const hpDrainScale=b.quest?100/Math.max(1,b.maxHpPoints??100):1;
 const rawEnergy=b.energy-dt*.035*endurance*hpDrainScale;
 const energy=Math.max(0,rawEnergy);
 const recoveryRate=b.quest?statTuningFactor(spinPower,2.4,6,10):4;
 const recovery=1-Math.exp(-recoveryRate*dt);
 const spin=sustainedSpin(b,b.spin+(b.cruiseSpin-b.spin)*recovery,energy);
 const bowl=2.8,damping=Math.exp(-(.13+openingAssist)*dt);
 const vx=(b.vx-b.x*bowl*dt)*damping,vy=(b.vy-b.y*bowl*dt)*damping;
 const speed=Math.hypot(vx,vy);
 // Smooth low-speed assistance keeps collisions from leaving inert tops together.
 // No teleport, wall bounce or boost to already fast launches.
 const assist=energy>0?Math.max(0,40-speed)*(1-Math.exp(-2*dt)):0;
 const distance=Math.hypot(b.x,b.y);
 const dx=speed>EPSILON?vx/speed:distance>EPSILON?-b.x/distance:1;
 const dy=speed>EPSILON?vy/speed:distance>EPSILON?-b.y/distance:0;
 const nextX=vx+dx*assist,nextY=vy+dy*assist;
 const limit=Math.min(1,340/Math.max(EPSILON,Math.hypot(nextX,nextY)));
 return {...b,vx:nextX*limit,vy:nextY*limit,
  x:b.x+nextX*limit*dt,y:b.y+nextY*limit*dt,
  angle:(b.angle+spin*dt)%(Math.PI*2),spin,energy,rawEnergy};
}

function outcome(bodies,elapsed) {
 const outside=bodies.map(b=>Math.hypot(b.x,b.y)>ARENA_RADIUS+8);
 const exhausted=bodies.map(b=>b.energy<=0);
 // Preserve ringout priority; compare overkill only when both gauges are exhausted.
 if(!outside.some(Boolean)&&exhausted.every(Boolean)) {
  const difference=(bodies[0].rawEnergy??bodies[0].energy)-(bodies[1].rawEnergy??bodies[1].energy);
  if(Math.abs(difference)>EPSILON)
   return {winner:difference>0?'player':'cpu',reason:'spin',tiebreak:'remaining-energy'};
 }
 const loser=outside.some(Boolean)?outside:exhausted;
 if(loser.some(Boolean)) return {winner:loser[0]&&loser[1]?'draw':loser[0]?'cpu':'player',reason:outside.some(Boolean)?'ringout':'spin'};
 return elapsed>=MATCH_SECONDS?{winner:'draw',reason:'time'}:null;
}

// One lottery per damaging contact episode, not one lottery per physics frame.
// At least 100 ms without contact rearms it, ignoring tiny SAT separation jitter.
function criticalCollision(current,bodies,hit,slice) {
 const contact=current.criticalContact??{spent:false,separation:0};
 let rng=current.criticalRng??((current.seed^0x9e3779b9)>>>0);
 if(!hit) {
  const separation=contact.separation+slice;
  return {bodies,rng,contact:{spent:separation>=.1-EPSILON?false:contact.spent,separation},attackers:[]};
 }
 const ordinary=resolve(...bodies,hit),attackers=[];
 let spent=contact.spent;
 if(!spent) for(let attacker=0;attacker<2;attacker++) {
  const defender=1-attacker;
  const damage=(bodies[defender].rawEnergy??bodies[defender].energy)-ordinary[defender].rawEnergy;
  if(damage<=EPSILON) continue;
  spent=true;rng=nextCriticalRandom(rng);
  if(rng/4294967296<criticalChance(bodies[attacker])) attackers.push(attacker);
 }
 return {bodies:attackers.length?resolve(...bodies,hit,attackers):ordinary,rng,
  contact:{spent,separation:0},attackers};
}

export function step(match,dt) {
 if(match.mode==='team') return stepTeam(match,dt);
 if(match.phase!=='active'||!Number.isFinite(dt)||dt<=0) return match;
 // Substeps prevent a delayed frame from tunneling through narrow shapes.
 const duration=Math.min(dt,.1),count=Math.ceil(duration/(1/120)),slice=duration/count;
 let current=match;
 for(let i=0;i<count;i++) {
  // Let the opening aim play out, then gradually shrink unproductive orbits.
  // Symmetric, solo-only assistance ends permanently at the first contact.
  const openingAssist=(current.impactSerial??0)===0?1.4*clamp((current.elapsed-1)/1.5,0,1):0;
  let bodies=current.bodies.map(b=>move(b,slice,openingAssist));
  let impacts=current.impacts.map(p=>({...p,age:p.age+slice})).filter(p=>p.age<.45);
  const hit=collision(...bodies);
  const critical=criticalCollision(current,bodies,hit,slice);
  bodies=critical.bodies;
  const impactSerial=(current.impactSerial??0)+(hit?1:0);
  if(hit) impacts=[...impacts.slice(-11),{...hit.point,age:0,id:impactSerial,participants:[0,1],
   critical:critical.attackers.length>0,criticalAttackers:critical.attackers}];
  const elapsed=current.elapsed+slice,result=outcome(bodies,elapsed);
  current={...current,bodies,impacts,elapsed,result,phase:result?'finished':'active',
   criticalRng:critical.rng,criticalContact:critical.contact,impactSerial};
  if(result) break;
 }
 return current;
}


function validateTeam(regions) {
 if(!Array.isArray(regions)||regions.length!==3) throw new Error('A team requires three cities');
 const prefecture=regions[0]?.prefectureCode??regions[0]?.prefecture;
 if(!prefecture||regions.some(r=>!r||r.kind!=='市'||!r.id||(r.prefectureCode??r.prefecture)!==prefecture))
  throw new Error('Choose three municipalities from the same prefecture');
 if(new Set(regions.map(r=>r.id)).size!==3) throw new Error('Choose three distinct municipalities');
}

export function createTeamMatch(playerRegions,cpuRegions,seed=1) {
 validateTeam(playerRegions);validateTeam(cpuRegions);
 return buildTeamMatch(playerRegions,cpuRegions,seed);
}
export function createPrefectureTeamMatch(playerRegions,cpuRegions,seed=1) {
 for(const regions of [playerRegions,cpuRegions]){
  if(!Array.isArray(regions)||regions.length!==3||regions.some(r=>!r||r.kind!=='県'||!r.id||!r.prefecture||r.name!==r.prefecture)||new Set(regions.map(r=>r.id)).size!==3||new Set(regions.map(r=>r.prefectureCode??r.prefecture)).size!==3)
   throw new Error('Choose three distinct prefectures');
 }
 return buildTeamMatch(playerRegions,cpuRegions,seed);
}
function buildTeamMatch(playerRegions,cpuRegions,seed) {
 const base=createMatch(playerRegions[0],cpuRegions[0],seed);
 const bodies=[...playerRegions,...cpuRegions].map((region,i)=>({...body(region,i<3?'player':'cpu'),
  x:(i%3-1)*72,y:i<3?95:-95,eliminated:false}));
 return {...base,mode:'team',bodies,criticalContacts:{},eliminations:[],eliminationSerial:0};
}

function teamResult(bodies,elapsed,events) {
 const alive=['player','cpu'].map(side=>bodies.filter(b=>b.side===side&&!b.eliminated));
 if(alive.every(team=>team.length===0)) {
  const last=events;
  const spinOnly=last.length>0&&last.every(e=>e.reason==='spin');
  const energies=['player','cpu'].map(side=>last.filter(e=>e.body.side===side)
   .reduce((sum,e)=>sum+(e.body.rawEnergy??e.body.energy),0));
  const difference=energies[0]-energies[1];
  return {winner:spinOnly&&Math.abs(difference)>EPSILON?(difference>0?'player':'cpu'):'draw',
   reason:spinOnly?'spin':'ringout',...(spinOnly&&Math.abs(difference)>EPSILON?{tiebreak:'remaining-energy',survivorIndices:last.filter(e=>e.body.side===(difference>0?'player':'cpu')).map(e=>e.index)}:{})};
 }
 if(alive.some(team=>team.length===0)) return {winner:alive[0].length?'player':'cpu',reason:events.some(e=>e.reason==='ringout')?'ringout':'spin'};
 if(elapsed<MATCH_SECONDS) return null;
 const countDifference=alive[0].length-alive[1].length;
 const energyDifference=alive[0].reduce((sum,b)=>sum+b.energy,0)-alive[1].reduce((sum,b)=>sum+b.energy,0);
 const difference=countDifference||energyDifference;
 return {winner:Math.abs(difference)<EPSILON?'draw':difference>0?'player':'cpu',reason:'time'};
}

function teamCollisions(current,moved,slice) {
 let bodies=moved,rng=current.criticalRng,contacts={...current.criticalContacts},serial=current.impactSerial;
 let impacts=current.impacts.map(p=>({...p,age:p.age+slice})).filter(p=>p.age<.45);
 for(let a=0;a<bodies.length;a++) for(let b=a+1;b<bodies.length;b++) {
  const pair=[bodies[a],bodies[b]];
  if(pair.some(v=>v.eliminated||v.energy<=0||Math.hypot(v.x,v.y)>ARENA_RADIUS+8)) continue;
  const hit=collision(...pair),key=`${a}:${b}`,friendly=pair[0].side===pair[1].side;
  if(friendly&&!hit) continue;
  const critical=friendly?{bodies:resolve(...pair,hit).map((v,i)=>({...v,energy:pair[i].energy,
   rawEnergy:pair[i].rawEnergy,spin:sustainedSpin(pair[i],v.spin,pair[i].energy)})),rng,attackers:[]}
   :criticalCollision({...current,criticalRng:rng,criticalContact:contacts[key]},pair,hit,slice);
  rng=critical.rng;if(!friendly) contacts={...contacts,[key]:critical.contact};
  bodies=bodies.map((v,i)=>i===a?critical.bodies[0]:i===b?critical.bodies[1]:v);
  if(hit) impacts=[...impacts.slice(-31),{...hit.point,age:0,id:++serial,participants:[a,b],critical:critical.attackers.length>0,
   criticalAttackers:critical.attackers.map(i=>i===0?a:b),friendly}];
 }
 return {bodies,criticalRng:rng,criticalContacts:contacts,impactSerial:serial,impacts};
}

function eliminateTeamBodies(bodies,previous,serial) {
 let events=[];
 const next=bodies.map((b,index)=>{
  if(b.eliminated) return b;
  const reason=Math.hypot(b.x,b.y)>ARENA_RADIUS+8?'ringout':b.energy<=0?'spin':null;
  if(!reason) return b;
  const eliminated={...b,eliminated:true,eliminationReason:reason};
  events=[...events,{id:++serial,index,reason,body:eliminated,previousBody:previous[index]}];
  return eliminated;
 });
 return {bodies:next,events,serial};
}

function stepTeam(match,dt) {
 if(match.phase!=='active'||!Number.isFinite(dt)||dt<=0) return match;
 const duration=Math.min(dt,.1),count=Math.ceil(duration/(1/120)),slice=duration/count;
 let current=match;
 for(let i=0;i<count;i++) {
  const moved=current.bodies.map(b=>b.eliminated||b.energy<=0?b:move(b,slice));
  const collisionState=teamCollisions(current,moved,slice);
  const eliminated=eliminateTeamBodies(collisionState.bodies,current.bodies,current.eliminationSerial);
  const elapsed=current.elapsed+slice,result=teamResult(eliminated.bodies,elapsed,eliminated.events);
  current={...current,...collisionState,bodies:eliminated.bodies,elapsed,result,phase:result?'finished':'active',
   eliminations:[...current.eliminations,...eliminated.events],eliminationSerial:eliminated.serial};
  if(result) break;
 }
 return current;
}

// Quest battles use the same collision simulation with one to three members per side.
export function createQuestMatch(playerMembers,cpuMembers,seed=1){
 if(!Array.isArray(playerMembers)||!playerMembers.length||playerMembers.length>3||!Array.isArray(cpuMembers)||!cpuMembers.length||cpuMembers.length>3)throw new Error('Quest teams must contain one to three members');
 const base=createMatch(playerMembers[0].region,cpuMembers[0].region,seed);
 const bodies=[...playerMembers.map(m=>({...body(m.region,'player'),...questBodyStats(m),energy:m.hp/m.maxHp,rawEnergy:m.hp/m.maxHp,maxHpPoints:m.maxHp,eliminated:m.hp<=0})),...cpuMembers.map(m=>({...body(m.region,'cpu'),...questBodyStats(m),energy:m.hp/m.maxHp,rawEnergy:m.hp/m.maxHp,maxHpPoints:m.maxHp,eliminated:false}))].map((b,i)=>({...b,x:(i%3-1)*72,y:i<playerMembers.length?95:-95}));
 return {...base,mode:'team',quest:true,bodies,criticalContacts:{},eliminations:[],eliminationSerial:0};
}
function questBodyStats(member){
 const stats=member.stats||{};
 return {quest:true,attack:stats.attack??10,knockback:stats.knockback??10,spinPower:stats.spin??10,grit:stats.grit??10,maxHpPoints:member.maxHp,startHpPoints:member.hp};
}
