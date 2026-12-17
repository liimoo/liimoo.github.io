import {validTeam as validRoster,validPrefectureTeam} from './team-roster.mjs?v=20261106-pref-team';
import {mountPicker} from './picker.mjs?v=20261217-web';
const $=id=>document.getElementById(id);
const SVG='http://www.w3.org/2000/svg';
function preview(region,side){
 const panel=document.createElement('article');panel.className=`preview-fighter ${side}`;
 const label=document.createElement('small');label.textContent=side==='player'?'YOU':'CPU';
 if(!region){const title=document.createElement('h3');title.textContent='未選択';const help=document.createElement('p');help.textContent='地域を選んでください';panel.append(label,title,help);return panel;}
 const map=document.createElementNS(SVG,'svg');map.setAttribute('viewBox','-1.1 -1.1 2.2 2.2');map.setAttribute('aria-hidden','true');
 const polygon=document.createElementNS(SVG,'polygon');polygon.setAttribute('points',region.points.map(p=>p.join(',')).join(' '));map.append(polygon);
 const title=document.createElement('h3');title.textContent=region.name;
 const details=document.createElement('p');details.textContent=region.name===region.prefecture?'県全体':region.prefecture;
 panel.append(label,map,title,details);return panel;
}
export function mountFlow({regions,getSelection,select,startBattle,leave,setMode=()=>{},onVersus=()=>{},onBattleBack=()=>false,removeTeam}){
 let screen='title',side='player',timer=null,picker=null,customPicker=null;
 const selection=$('choose-region'),topbar=document.createElement('div'),actions=document.createElement('div');
 topbar.className='selection-topbar';topbar.append($('title-back'),selection.querySelector('.section-heading'));
 actions.className='selection-actions';actions.append(selection.querySelector('.opponent-row'),$('confirm-match'));
 const info=document.createElement('details');info.id='selection-info';
 const summary=document.createElement('summary');summary.textContent='説明・編成を確認';
 info.append(summary,selection.querySelector('.selection-scope'),$('match-preview'),selection.querySelector('.selection-note'),selection.querySelector('.prototype-note'));
 info.addEventListener('toggle',()=>{summary.textContent=info.open?'地域選択に戻る':'説明・編成を確認';for(const child of selection.children)if(child!==info)child.inert=info.open;});
 info.addEventListener('keydown',event=>{if(event.key==='Escape'&&info.open){event.preventDefault();info.open=false;summary.focus({preventScroll:true});}});
 selection.prepend(topbar);selection.append(actions,info);

 const prefectureTeam=()=>customPicker?customPicker.prefecturesOnly:getSelection().mode==='pref-team';
 const teamMode=()=>!customPicker&&['team','pref-team'].includes(getSelection().mode);
 const unit=()=>prefectureTeam()?'県':'都市';
 const roster=name=>getSelection()[name==='player'?'playerTeam':'cpuTeam']||[];
 const validTeam=items=>(prefectureTeam()?validPrefectureTeam:validRoster)(regions,items);
 const teamName=name=>prefectureTeam()?(roster(name).map(i=>regions[i]?.name).filter(Boolean).join('・')||'県チーム'):(regions[roster(name)[0]]?.prefecture||'県を選択');
 const canStart=()=>teamMode()?validTeam(roster('player'))&&validTeam(roster('cpu')):Boolean(regions[getSelection().selected]&&regions[getSelection().opponent]);
 function teamPreview(name){
  const panel=document.createElement('article');panel.className=`preview-team ${name}`;
  const heading=document.createElement('h3');heading.textContent=`${name==='player'?'YOU':'CPU'} / ${teamName(name)}`;panel.append(heading);
  const cities=document.createElement('div');cities.className='preview-cities';
  for(const i of roster(name))cities.append(preview(regions[i],name));panel.append(cities);return panel;
 }
 function refreshRoster(){
  const team=teamMode();document.querySelector('#vs-screen>.step').textContent=team?`EXHIBITION / 3 vs 3 (${prefectureTeam()?'県対抗':'都市対抗'})`:'EXHIBITION / 1 vs 1';$('team-roster').hidden=!team;$('team-selection-status').hidden=!team;
  $('selection-heading').textContent=team?(prefectureTeam()?'異なる3県を選ぼう':'県の3都市を選ぼう'):'地域を選ぼう';
  $('select-player').textContent=team?`あなた ${roster('player').length}/3${unit()}`:'あなたの地域';$('select-cpu').textContent=team?`CPU ${roster('cpu').length}/3${unit()}`:'CPUの地域';
  info.querySelector('.selection-scope').textContent=prefectureTeam()?'全国から異なる3都道府県を選んでチームを作ります。選択済みの県を押すと外せます。':team?'1チームは同じ都道府県の3都市です。別の県の都市を選ぶと、そのチームの選択をやり直します。':'全国の都道府県・市区町村から選べます。左の都道府県から、使う地域を選ぼう。';
  const indices=roster(side),fragment=document.createDocumentFragment();
  for(let slot=0;slot<3;slot++){const index=indices[slot],button=document.createElement('button');button.type='button';button.className='team-slot';button.disabled=index===undefined;button.textContent=index===undefined?`${slot+1}. ${unit()}を選択`:`${slot+1}. ${regions[index].name} ×`;if(index!==undefined){button.setAttribute('aria-label',`${regions[index].name}をチームから外す`);button.addEventListener('click',()=>{(removeTeam||select)(index,side);refresh();});}fragment.append(button);}
  $('team-roster').replaceChildren(fragment);
  $('team-selection-status').textContent=`${side==='player'?'あなた':'CPU'}：${indices.length}/3${unit()}${indices.length===3?`。変更するときは先に1${unit()}を外してください。`:''}`;
  $('confirm-match').textContent=canStart()?'この編成で対戦 →':teamMode()?(prefectureTeam()?'異なる3県を選ぼう':'同じ県の3都市を選ぼう'):'あなたの地域を選ぼう';
  $('confirm-match').disabled=!canStart();
 }
 const screens={title:$('title-screen'),select:$('choose-region'),vs:$('vs-screen'),battle:$('battle'),quest:$('quest-screen'),tournament:$('tournament-screen')};
 function refresh(){
  if(customPicker){refreshCustomPicker();picker.refresh();return;}
  const {selected,opponent}=getSelection();
  for(const id of ['match-preview','vs-preview']){
   const vs=document.createElement('b');vs.className='versus-mark';vs.textContent='VS';
   $(id).classList.toggle('team-preview',teamMode());
   $(id).replaceChildren(teamMode()?teamPreview('player'):preview(regions[selected],'player'),vs,teamMode()?teamPreview('cpu'):preview(regions[opponent],'cpu'));

  }
  $('select-player').setAttribute('aria-pressed',String(side==='player'));
  $('select-cpu').setAttribute('aria-pressed',String(side==='cpu'));
  $('opponent-name').textContent=teamMode()?`${teamName('cpu')} / ${roster('cpu').length}${unit()}`:regions[opponent]?.name||'未選択';
  refreshRoster();
  const region=regions[side==='player'?selected:opponent];
  $('region-kind').textContent=!region?'未選択':region.name!==region.prefecture?`${region.prefecture} / 市区町村のかたち`:'都道府県のかたち';
  $('region-hint').textContent=region?.hint||'一覧または地図から地域を選んでください。';$('region-link').hidden=!region;if(region)$('region-link').href=region.url;
  picker?.refresh();
 }
 function show(next){
  if(!Object.hasOwn(screens,next))return;
  if(next!=='select'){customPicker=null;selection.classList.remove('custom-picker');}
  if((next==='vs'||next==='battle')&&getSelection().mode!=='quest'&&!canStart())return;
  clearTimeout(timer);timer=null;
  if(next!=='battle')leave();
  screen=next;
  for(const [name,element] of Object.entries(screens))element.hidden=name!==next;
  document.body.dataset.screen=next;info.open=false;
  for(const element of document.querySelectorAll('main > :not(.game-layout),.site-head'))element.inert=next==='select';
  if(next==='select'&&customPicker){refreshCustomPicker();picker.refresh();}
  else if(next==='select'||next==='vs')refresh();
  if(next==='vs')onVersus();
  if(next==='battle')startBattle();
  const focus={title:'mode-heading',select:'selection-heading',vs:'vs-heading',battle:'battle',quest:'quest-screen',tournament:'tournament-screen'}[next];
  $(focus).focus({preventScroll:true});screens[next].scrollIntoView({block:'start',behavior:'instant'});
  if(next==='vs')timer=setTimeout(()=>{if(screen==='vs')show('battle');},4000);
 }
 function refreshCustomPicker(){
  $('selection-heading').textContent=customPicker.heading;
  $('team-roster').hidden=true;
  const status=$('team-selection-status');
  status.hidden=false;
  const names=customPicker.indices.map(index=>regions[index].name);
  status.textContent=names.length ? names.join(' ／ ') : '地図から地域を選んでください';
  $('confirm-match').textContent='この地域で決定 →';
  $('confirm-match').disabled=names.length!==customPicker.count;
 }
 picker=mountPicker({
  regions,
  getSelected:()=>customPicker?customPicker.indices.at(-1):(side==='player'?getSelection().selected:getSelection().opponent),
  getSelectedIndices:()=>customPicker?customPicker.indices:teamMode()?roster(side):[side==='player'?getSelection().selected:getSelection().opponent].filter(i=>Number.isInteger(i)&&Boolean(regions[i])),
  isTeam:teamMode,isPrefectureTeam:prefectureTeam,
  allowRegion:region=>customPicker?.allowRegion(region)??true,
  onSelect:index=>{
   if(customPicker){
    const {indices,count}=customPicker;
    if(indices.includes(index))indices.splice(indices.indexOf(index),1);
    else if(count===1)indices.splice(0,indices.length,index);
    else if(indices.length<count)indices.push(index);
    refreshCustomPicker();
   }else{select(index,side);refresh();}
  }
 });
 for(const name of ['player','cpu'])$('select-'+name).addEventListener('click',()=>{side=name;picker.reset();refresh();});
 for(const [id,target] of Object.entries({'skip-vs':'battle','vs-back':'select','reselect':'select','result-title-home':'title','battle-back':'select'}))$(id).addEventListener('click',()=>{
  if(['vs-back','battle-back'].includes(id)&&onBattleBack())return;
  show(target);
 });
 $('title-back').addEventListener('click',()=>customPicker?customPicker.onBack():show('title'));
 $('confirm-match').addEventListener('click',()=>{
  if(customPicker)customPicker.onConfirm(customPicker.indices.map(index=>regions[index]));
  else show('vs');
 });
 screens.vs.addEventListener('click',event=>{
  if(screen!=='vs'||event.target.closest('button,a,input,select,textarea'))return;
  show('battle');
 });
 $('start-quest').addEventListener('click',()=>show('quest'));
 for(const [id,mode] of [['start-exhibition','single'],['start-team','team'],['start-pref-team','pref-team']]){$(id).addEventListener('click',()=>{setMode(mode);side='player';picker.reset();show('select');});$(id).disabled=false;}
 show('title');
 function chooseRegions(options){
  customPicker={...options,indices:[]};
  selection.classList.add('custom-picker');
  picker.reset(options.prefecture);
  show('select');
 }
 return {show,refresh,chooseRegions,get screen(){return screen;},get side(){return side;}};
}
