export const REGIONS = {
 東北:[2,3,4,5,6,7], 関東:[8,9,10,11,12,13,14], 中部:[15,16,17,18,19,20,21,22,23],
 近畿:[24,25,26,27,28,29,30], 中国:[31,32,33,34,35], 四国:[36,37,38,39],
 '九州・沖縄':[40,41,42,43,44,45,46,47], 北陸:[15,16,17,18], 甲信越:[15,19,20], 東海:[21,22,23,24],
};
export function tournamentCandidates(catalog, event, area) {
 return catalog.filter(region=>event==='city'
  ? region.kind!=='県' && region.prefectureCode===area
  : region.kind==='県' && (event==='national' || REGIONS[area]?.includes(Number(region.prefectureCode))));
}

export function seededRandom(seed) {
 let state = Number(seed) >>> 0;
 return () => {
  state = (Math.imul(state,1664525)+1013904223) >>> 0;
  return state / 4294967296;
 };
}

function shuffled(items, random) {
 const copy = [...items];
 for(let index=copy.length-1;index>0;index--){
  const other = Math.floor(random()*(index+1));
  [copy[index],copy[other]] = [copy[other],copy[index]];
 }
 return copy;
}

function slot(a=-1,b=-1,winner=-1) {
 return {a,b,winner,aw:0,bw:0,games:0,draws:0};
}

function advance(run, round, index) {
 const {winner} = run.rounds[round][index];
 if(round===run.rounds.length-1){
  run.champion = winner;
  run.ended = true;
 } else {
  run.rounds[round+1][Math.floor(index/2)][index%2===0?'a':'b'] = winner;
 }
}

export function createTournament(catalog, {event,area='',teams=false,spectator=false,firstTo=1,own='',ownRoster=[],seed=Date.now()}) {
 const candidates = tournamentCandidates(catalog,event,area);
 if(!['city','regional','national'].includes(event) || candidates.length<2 || (event==='city'&&teams)){
  throw new Error('大会を開催できる地域を選んでください');
 }
 if(!spectator&&!candidates.some(region=>region.id===own))throw new Error('出場地域を選んでください');
 const random = seededRandom(seed);
 const entries = shuffled(candidates.map(region=>{
  let roster = [region.id];
  if(teams){
   const available = tournamentCandidates(catalog,'city',region.prefectureCode).map(city=>city.id);
   roster = spectator||region.id!==own ? shuffled(available,random).slice(0,3) : [...ownRoster];
   if(roster.length!==3||new Set(roster).size!==3||!roster.every(id=>available.includes(id))){
    throw new Error('同じ都道府県の異なる3都市を選んでください');
   }
  }
  return {id:region.id,name:region.name,roster};
 }),random);
 const slots = 2**Math.ceil(Math.log2(entries.length));
 const paired = entries.length-slots/2;
 let cursor = 0;
 const first = Array.from({length:slots/2},(_,index)=>{
  const a = cursor++;
  return index<paired ? slot(a,cursor++) : slot(a,-1,a);
 });
 const rounds = [shuffled(first,random)];
 for(let count=slots/4;count>=1;count/=2)rounds.push(Array.from({length:count},()=>slot()));
 const run = {schema:1,event,area,teams,spectator,firstTo:Math.min(5,Math.max(1,Math.trunc(firstTo)||1)),own,seed:Number(seed)>>>0,entries,rounds,speed:1,watch:spectator?'all':'skip',ended:false,eliminated:false,champion:-1};
 run.rounds[0].forEach((match,index)=>{if(match.winner>=0)advance(run,0,index);});
 return run;
}

export function nextSeries(run) {
 if(run.ended)return null;
 for(const [round,matches] of run.rounds.entries()){
  const index = matches.findIndex(match=>match.winner<0&&match.a>=0&&match.b>=0);
  if(index>=0)return [round,index];
 }
 return null;
}

export function gameSeed(run,[round,index]) {
 return (run.seed + round*1000003 + index*1009 + run.rounds[round][index].games*173)>>>0;
}

export function autoLaunch(seed,count) {
 const random = seededRandom(seed);
 return Array.from({length:count},()=>({angle:random()*90-45,power:50+random()*50}));
}

export function decideWinner(state,priorDraws,seed) {
 if(state.result.winner!=='draw'||priorDraws<2)return state.result.winner;
 const totals = side => state.bodies.filter(body=>body.side===side).reduce(
  ([hp,raw],body)=>[hp+Math.max(0,body.energy)*(body.maxHpPoints??100),raw+Math.max(0,body.rawEnergy??0)], [0,0]);
 const a = totals('player'), b = totals('cpu');
 for(let index=0;index<a.length;index++){
  if(Math.abs(a[index]-b[index])>1e-6)return a[index]>b[index]?'player':'cpu';
 }
 return seed%2===0?'player':'cpu';
}

export function recordGame(run, [round,index], winner, flipped=false) {
 const match = run.rounds[round][index];
 if(run.ended||match.winner>=0||match.a<0||match.b<0||!['player','cpu','draw'].includes(winner))return false;
 match.games++;
 if(winner==='draw'){
  match.draws++;
  return false;
 }
 match.draws = 0;
 const aWon = (winner==='player')!==flipped;
 const key = aWon?'aw':'bw';
 match[key]++;
 if(match[key]<run.firstTo)return false;
 match.winner = aWon?match.a:match.b;
 advance(run,round,index);
 if(!run.spectator&&run.entries[aWon?match.b:match.a].id===run.own){
  run.ended = true;
  run.eliminated = true;
 }
 return true;
}

const storageKey = 'city-blade-tournament-v1';

export function saveTournament(run,storage) {
 try{
  (storage??globalThis.localStorage).setItem(storageKey,JSON.stringify(run));
  return true;
 } catch{
  return false;
 }
}

export function loadTournament(catalog,storage) {
 try{
  const run = JSON.parse((storage??globalThis.localStorage).getItem(storageKey));
  const catalogIds = new Set(catalog.map(region=>region.id));
  if(run?.schema!==1||!Array.isArray(run.entries)||run.entries.length<2||!Array.isArray(run.rounds)||run.rounds.length<1)return null;
  if(!run.entries.every(entry=>catalogIds.has(entry.id)&&Array.isArray(entry.roster)&&entry.roster.length===(run.teams?3:1)&&entry.roster.every(id=>catalogIds.has(id))))return null;
  if(!run.rounds.every((round,index)=>Array.isArray(round)&&round.length===2**(run.rounds.length-index-1)&&round.every(match=>['a','b','winner'].every(key=>Number.isInteger(match[key])&&match[key]>=-1&&match[key]<run.entries.length)&&['aw','bw','games','draws'].every(key=>Number.isInteger(match[key])&&match[key]>=0))))return null;
  return run;
 } catch{
  return null;
 }
}
