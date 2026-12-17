import {autoLaunch,createTournament,decideWinner,gameSeed,loadTournament,nextSeries,recordGame,REGIONS,saveTournament,tournamentCandidates} from './tournament.mjs';
import {createMatch,createTeamMatch,launch,launchTeam,step} from './engine.mjs?v=20261122-quest';

const eventNames = {city:'県内最強都市決定戦',regional:'地方大会',national:'全国大会'};
const el = (tag,text) => {
 const node = document.createElement(tag);
 if(text!==undefined)node.textContent = text;
 return node;
};

export function launchPlan({angle,power}) {
 const radians=angle*Math.PI/180;
 return {direction:{x:Math.sin(radians),y:-Math.cos(radians)},power:power/100};
}

export function mountTournament({container,regions,show,pick,onBattle,onExit}) {
 const byId=new Map(regions.map(region=>[region.id,region]));
 let run=loadTournament(regions),setup,task=0,currentBattle;
 const updateSave=()=>saveTournament(run);

 function panel(title,subtitle) {
  show();
  const heading=el('h2',title);
  heading.tabIndex=-1;
  container.replaceChildren(heading);
  if(subtitle)container.append(el('p',subtitle));
  heading.focus({preventScroll:true});
 }
 function action(label,callback,className='quest-primary') {
  const button=el('button',label);
  button.type='button';
  button.className=className;
  button.addEventListener('click',callback);
  container.append(button);
  return button;
 }
 function options(title,choices,apply,back=home) {
  panel(title,'項目を選び、説明を確認してから「決定」を押してください。');
  let value;
  const buttons=[];
  const description=el('p');
  description.setAttribute('role','status');
  for(const [key,label,note] of choices){
   const button=action(label,()=>{
    value=key;
    for(const item of buttons)item.setAttribute('aria-pressed',String(item===button));
    description.textContent=note;
    confirm.disabled=false;
   },'quest-reward-option');
   button.setAttribute('aria-pressed','false');
   buttons.push(button);
  }
  container.append(description);
  const confirm=action('決定',()=>apply(value));
  confirm.disabled=true;
  action('← もどる',back,'quest-secondary');
 }
 function home() {
  task++;
  panel('トーナメント','地元の街から全国の都道府県まで、勝ち抜き戦で優勝を目指そう。');
  if(run&&!run.ended)action('保存中の大会を続ける',bracket);
  if(run?.ended)action('前回の大会結果を見る',bracket,'quest-secondary');
  action('新しい大会',()=>{
   if(run&&!run.ended&&!window.confirm('保存中の大会を終了して、新しい大会を始めますか？'))return;
   chooseEvent();
  });
  action('← タイトルへ',onExit,'quest-secondary');
 }
 function chooseEvent(){
  options('大会を選ぼう',[
   ['city',eventNames.city,'同じ都道府県の市区町村で最強の都市を決めます。'],
   ['regional',eventNames.regional,'同じ地方の都道府県が対戦します。'],
   ['national',eventNames.national,'47都道府県が出場します。'],
  ],event=>{setup={event};chooseArea();});
 }
 function prefecturePicker(heading,allowRegion,onConfirm,onBack) {
  pick({heading,count:1,prefecturesOnly:true,allowRegion:region=>region.kind==='県'&&allowRegion(region),
   onConfirm:([region])=>onConfirm(region),onBack});
 }
 function chooseArea() {
  if(setup.event==='city'){
   prefecturePicker('開催する都道府県を選ぼう',region=>tournamentCandidates(regions,'city',region.prefectureCode).length>=2,
    region=>{setup.area=region.prefectureCode;setup.areaName=region.name;choosePlay();},chooseEvent);
  }else if(setup.event==='regional'){
   const areas=region=>Object.entries(REGIONS).filter(([,codes])=>codes.includes(Number(region.prefectureCode)));
   prefecturePicker('開催する地方の都道府県を選ぼう',region=>areas(region).length>0,region=>{
    const choices=areas(region).map(([name,codes])=>[
     name,name,regions.filter(item=>item.kind==='県'&&codes.includes(Number(item.prefectureCode))).map(item=>item.name).join('・')
    ]);
    const confirm=area=>{setup.area=area;chooseFormat();};
    if(choices.length===1)confirm(choices[0][0]);
    else options('地方を選ぼう',choices,confirm,chooseArea);
   },chooseEvent);
  }else chooseFormat();
 }
 function chooseFormat(){
  options('対戦形式を選ぼう',[
   [false,'県ピース 1対1','都道府県の形そのものを使って戦います。'],
   [true,'3都市対抗 3対3','各県の異なる3市区町村を選抜し、一斉に発射します。'],
  ],teams=>{setup.teams=teams;choosePlay();},setup.event==='regional'?chooseArea:chooseEvent);
 }
 function choosePlay(){
  options('遊び方を選ぼう！',[
   [false,'プレイヤーで遊ぶ','自分の地域を選び、自分の試合で発射を操作します。'],
   [true,'観戦モード','CPU同士の対戦を見ながら大会を進めます。'],
  ],spectator=>{setup.spectator=spectator;chooseFirstTo();},setup.event==='city'?chooseArea:chooseFormat);
 }
 function chooseFirstTo(){
  options('先取勝数を選ぼう',[1,2,3,4,5].map(count=>[count,count+'勝先取','先に'+count+'勝した地域が次の回戦へ進みます。']),firstTo=>{
   setup.firstTo=firstTo;
   if(setup.spectator){start();return;}
   const ids=new Set(tournamentCandidates(regions,setup.event,setup.area).map(region=>region.id));
   const confirm=region=>{
    setup.own=region.id;
    if(setup.teams){
     pick({heading:'出場する3都市を選ぼう',count:3,prefecture:region.prefecture,
      allowRegion:city=>city.kind!=='県'&&city.prefectureCode===region.prefectureCode,
      onConfirm:cities=>{setup.ownRoster=cities.map(city=>city.id);start();},onBack:chooseFirstTo});
    }else start();
   };
   if(setup.event==='city')pick({heading:'出場する都市を選ぼう',count:1,prefecture:setup.areaName,
    allowRegion:region=>ids.has(region.id),onConfirm:([region])=>confirm(region),onBack:chooseFirstTo});
   else prefecturePicker('出場する都道府県を選ぼう',region=>ids.has(region.id),confirm,chooseFirstTo);
  },choosePlay);
 }
 function start(){
  try{
   run=createTournament(regions,setup);
   updateSave();
   bracket();
  }catch(error){
   panel('大会を開始できませんでした',error.message);
   action('← 大会メニューへ',home,'quest-secondary');
  }
 }
 function roundLabel(round){
  const remaining=run.rounds.length-round;
  return remaining===1?'決勝':remaining===2?'準決勝':(round+1)+'回戦';
 }
 function setting(text,values,current,change){
  const label=el('label',text+' ');
  const select=el('select');
  for(const [value,name] of values){
   const option=el('option',name);
   option.value=value;
   select.append(option);
  }
  select.value=current;
  select.addEventListener('change',()=>{change(select.value);updateSave();});
  label.append(select);
  container.append(label);
 }
 function bracket(){
  task++;
  currentBattle=null;
  const location=nextSeries(run);
  const area=run.event==='city'?regions.find(region=>region.kind==='県'&&region.prefectureCode===run.area)?.name:run.area;
  panel([area,eventNames[run.event]].filter(Boolean).join(' '),
   run.eliminated?'敗退しました':run.ended?'優勝　'+run.entries[run.champion]?.name:run.entries.length+'地域 ／ '+run.firstTo+'勝先取');
  if(location){
   const [round,index]=location,match=run.rounds[round][index];
   const [a,b]=[match.a,match.b].map(id=>run.entries[id].name);
   action(roundLabel(round)+'　'+a+' vs '+b+'　'+match.aw+'–'+match.bw+' →',()=>begin(location));
   setting('CPU戦',[['all','見る'],['semi','準決勝から見る'],['skip','決勝まで飛ばす']],run.watch,value=>run.watch=value);
   setting('観戦速度',[[1,'等速'],[2,'2倍速'],[4,'4倍速']],run.speed,value=>run.speed=Number(value));
  }
  const tree=el('div');
  tree.className='tournament-bracket';
  for(const [round,matches] of run.rounds.entries()){
   const column=el('details');
   column.open=round===(location?.[0]??run.rounds.length-1);
   column.append(el('summary',roundLabel(round)));
   for(const match of matches){
    const a=run.entries[match.a],b=run.entries[match.b];
    const name=entry=>entry?.name??'未定';
    const winner=run.entries[match.winner];
    column.append(el('p',winner&&!b?name(a)+'　不戦勝':name(a)+'  '+match.aw+'–'+match.bw+'  '+name(b)+(winner?'  ✓ '+winner.name:'')));
   }
   tree.append(column);
  }
  container.append(tree);
  action('← 大会メニューへ',home,'quest-secondary');
 }
 function begin(location){
  const [round,index]=location,match=run.rounds[round][index];
  const a=run.entries[match.a],b=run.entries[match.b];
  const player=!run.spectator&&[a.id,b.id].includes(run.own);
  const flipped=player&&b.id===run.own;
  const left=flipped?b:a,right=flipped?a:b;
  const seed=gameSeed(run,location);
  currentBattle={location,flipped,player,seed,teams:run.teams,speed:player?1:run.speed,
   left:left.roster.map(id=>byId.get(id)),right:right.roster.map(id=>byId.get(id))};
  const roundsLeft=run.rounds.length-round;
  if(player||roundsLeft===1||run.watch==='all'||(run.watch==='semi'&&roundsLeft===2)){
   onBattle(currentBattle);
  }else simulate(currentBattle);
 }
 function simulate(battle){
  panel('CPU戦を進めています',battle.left.map(region=>region.name).join('・')+' vs '+battle.right.map(region=>region.name).join('・'));
  action('← トーナメント表へ',bracket,'quest-secondary');
  const ticket=++task;
  const settings=autoLaunch(battle.seed,battle.left.length).map(launchPlan);
  const single=settings[0];
  let state=battle.teams?launchTeam(createTeamMatch(battle.left,battle.right,battle.seed),settings)
   :launch(createMatch(battle.left[0],battle.right[0],battle.seed),single.direction,single.power);
  function batch(){
   if(ticket!==task)return;
   for(let count=0;count<180&&state.phase==='active';count++)state=step(state,1/120);
   if(state.phase==='finished')finish(state);
   else setTimeout(batch,0);
  }
  setTimeout(batch,0);
 }
 function finish(state,showBracket=true){
  if(!currentBattle)return;
  const {location,flipped,seed}=currentBattle;
  const match=run.rounds[location[0]][location[1]];
  const winner=decideWinner(state,match.draws,seed);
  recordGame(run,location,winner,flipped);
  currentBattle=null;
  updateSave();
  if(showBracket)bracket();
  return winner;
 }
 return {home,bracket,finish};
}
