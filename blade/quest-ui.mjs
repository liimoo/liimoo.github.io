import {createQuest,startQuestStage,applyReward,completeReward,resolveQuestBattle,reviveAfterLoss,saveQuest,loadQuest,clearQuest,calculateQuestScore,STAT_KEYS,STAT_LABELS} from './quest-core.mjs?v=20261217-web';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn,cls='')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;};
export function mountQuest({container,regions,pick,onResume,onBattle,onExit}){
 let quest=null,selected=[];
 const persist=()=>{if(quest)saveQuest(quest);};
 const region=id=>regions.find(r=>r.id===id);
 function panel(title,subtitle='') {container.replaceChildren();const h=el('h2','quest-heading',title);container.append(h);if(subtitle)container.append(el('p','quest-subtitle',subtitle));}
 function action(label,fn,cls='quest-primary'){container.append(button(label,fn,cls));}
 function memberCard(member,index,highlight={}){
  const r=region(member.regionId),card=el('article','quest-member');const identity=el('div','quest-member-identity');const map=document.createElementNS('http://www.w3.org/2000/svg','svg');map.setAttribute('viewBox','-1.1 -1.1 2.2 2.2');map.setAttribute('aria-hidden','true');const poly=document.createElementNS('http://www.w3.org/2000/svg','polygon');poly.setAttribute('points',r.points.map(p=>p.join(',')).join(' '));map.append(poly);identity.append(map,el('small','',r.prefecture||''),el('strong','',r.name));card.append(identity);
  const stats=el('div','quest-member-stats'),hp=el('div','quest-hp');hp.append(el('b','','HP'));const track=el('span','quest-hp-track'),fill=el('i');fill.style.width=`${Math.max(0,Math.min(100,member.hp/member.maxHp*100))}%`;track.append(fill);hp.append(track,el('small','',`${Math.ceil(member.hp)}/${member.maxHp}`));stats.append(hp);
  const grid=el('div','quest-stat-grid');for(const key of ['attack','spin','grit','knockback']){const before=el('span','',`${STAT_LABELS[key]} `),value=el('b',highlight[key]?'raised':'',String(member.stats[key]));before.append(value);grid.append(before);}stats.append(grid);card.append(stats);return card;
 }
 function showHome(){container.hidden=false;container.replaceChildren();container.append(el('p','step','CITY BLADE / QUEST'),el('h2','quest-heading','クエスト'));container.append(el('p','quest-subtitle','全国の市区町村から仲間を5人選び、育てながら30勝を目指そう。'));
  const candidate=loadQuest(),saved=candidate&&candidate.roster.every(m=>region(m.regionId))?candidate:null;if(saved)container.append(button(`続きから（第${saved.stage}戦・${saved.wins}勝）`,()=>{quest=saved;render();},'quest-primary'));
  container.append(button('新しく始める',()=>{
   if(saved&&!['cleared','ended'].includes(saved.phase)&&!window.confirm('保存中の挑戦を終了して、新しく始めますか？'))return;
   pick({heading:'仲間にする5都市を選ぼう',count:5,allowRegion:city=>city.kind==='市',
    onConfirm:cities=>{quest=createQuest(regions,Date.now(),cities.map(city=>city.id));selected=[];onResume();render();},
    onBack:()=>{onResume();showHome();}});
  },'quest-primary'),button('タイトルへ戻る',onExit,'quest-secondary'));
  showRanking(2);
  showRanking(1);
 }
 function render(){if(!quest){showHome();return;}persist();container.hidden=false;
  if(quest.phase==='initial_bonus')return showInitial();if(quest.phase==='stage_intro')return showStage();if(quest.phase==='enemy_preview')return showEnemyPreview();if(quest.phase==='deploy')return showDeploy();if(quest.phase==='battle')return showBattleNote();if(quest.phase==='result')return showResult();if(quest.phase==='reward')return showRewards();if(quest.phase==='swap_target')return showSwapTarget();if(quest.phase==='reward_target')return showRewardTarget();if(quest.phase==='reward_confirm')return showRewardConfirm();if(quest.phase==='loss')return showLoss();if(['ended','cleared'].includes(quest.phase))return showEnd();
 }
 function showInitial(){panel('初期能力ボーナス','合計100ポイントを仲間5人へランダム配分しました。各能力は上限100です。');const list=el('div','quest-member-list');for(const m of quest.roster)list.append(memberCard(m));container.append(list);action('クエスト開始',()=>{quest={...quest,phase:'stage_intro'};render();});}
 function showStage(){panel(`第${quest.stage}戦`,`現在 ${quest.wins}勝　スコア ${quest.score.toLocaleString()}　係数 ×${quest.scoreCoefficient.toFixed(2)}`);container.append(el('p','quest-subtitle','仲間を選んで、次の対戦に備えよう。'));const list=el('div','quest-member-list compact');for(const m of quest.roster)list.append(memberCard(m));container.append(list);action('対戦相手を確認',()=>{quest={...startQuestStage(quest,regions),phase:'enemy_preview'};persist();render();});action('クエストを終了',()=>{
  if(window.confirm('現在の成績でクエストを終了しますか？')){quest={...quest,phase:'ended'};render();}
 },'quest-secondary');action('タイトルへ戻る',onExit,'quest-secondary');}
 function showEnemyPreview(){panel(`第${quest.stage}戦　対戦相手`,'相手チームと能力を確認してください。');for(const enemy of quest.battle.enemies){const fake={...enemy,hp:enemy.hp,maxHp:enemy.maxHp,stats:enemy.stats};const card=memberCard(fake,-1);card.classList.add('quest-enemy');container.append(card);}action('仲間を選ぶ',()=>{quest={...quest,phase:'deploy'};selected=[];render();});}
 function showDeploy(){panel('出撃する仲間を選ぶ','HPの残る仲間から1〜3人を選択');const list=el('div','quest-member-list compact');quest.roster.forEach((m,i)=>{const label=el('label','quest-select-member');const check=document.createElement('input');check.type='checkbox';check.checked=selected.includes(i);check.disabled=m.hp<=0||(!check.checked&&selected.length>=3);check.addEventListener('change',()=>{selected=check.checked?[...selected,i]:selected.filter(x=>x!==i);render();});label.append(check,memberCard(m,i));list.append(label);});container.append(list);const launch=button('出撃',()=>{
  if(quest.rules===2&&selected.length<3&&quest.roster.filter(member=>member.hp>0).length>=3&&!window.confirm('仲間を3人選べます。この人数で出撃しますか？'))return;
  quest={...quest,phase:'battle',battle:{...quest.battle,playerIndices:[...selected]}};persist();onBattle(quest,selected.map(i=>quest.roster[i]),quest.battle.enemies);},'quest-primary');launch.disabled=selected.length<1;container.append(launch);action('戻る',()=>{quest={...quest,phase:'enemy_preview'};render();},'quest-secondary');}
 function showBattleNote(){panel('対戦中',quest.battle?.battleState?.phase==='active'?'前回の対戦を続きから再開できます。':'戦闘が終わると結果がここに表示されます。');action('対戦画面へ戻る',()=>onBattle(quest,quest.battle.playerIndices.map(i=>quest.roster[i]),quest.battle.enemies),'quest-primary');}
 function showResult(){const r=quest.lastResult;panel(r.winner==='player'?'勝利！':'敗北…',`第${quest.stage}戦　獲得スコア ${r.score.toLocaleString()}`);container.append(el('p','quest-result-score',`合計スコア　${quest.score.toLocaleString()}　／　${quest.wins}勝`));const ids=quest.battle.playerIndices||[];const list=el('div','quest-member-list compact');for(const i of ids)list.append(memberCard(quest.roster[i],i));container.append(list);action(quest.resultPhase==='reward'?'報酬を選ぶ':'次へ',()=>{quest={...quest,phase:quest.resultPhase};render();});}
 function showRewards(){panel('報酬を選ぶ','次の対戦に向けて、ひとつ選んでください。');for(const reward of quest.rewardOptions){const labels={attack:'全員の攻撃力',attack_member:'1人の攻撃力',parameter_all:'全員の能力',parameter_member:'1人の能力',knockback:'全員の弾き力',knockback_member:'1人の弾き力',spin:'全員の回転力',spin_member:'1人の回転力',grit:'全員の底力',grit_member:'1人の底力',max_hp:'全員の最大HP',max_hp_member:'1人の最大HP',score:'スコア倍率',swap:'仲間を交代',heal:'全員のHP回復',heal_member:'1人のHP回復'};container.append(button(`${labels[reward.id]||reward.id}　+${reward.amount}`,()=>{quest={...quest,pendingReward:reward,parameterAllocation:null,phase:['attack_member','parameter_member','knockback_member','spin_member','grit_member','max_hp_member','heal_member','swap'].includes(reward.id)?'reward_target':'reward_confirm'};render();},'quest-reward-option'));}}
 function showSwapTarget(){
  panel('加入する敵の都市を選ぶ');
  for(const enemy of quest.battle.enemies.filter(enemy=>!quest.roster.some(member=>member.regionId===enemy.regionId))){
   action(region(enemy.regionId).name,()=>{
    quest={...quest,pendingSwap:enemy.regionId,phase:'reward_confirm'};
    render();
   },'quest-reward-option');
  }
  action('← 報酬を選び直す',()=>{quest={...quest,phase:'reward'};render();},'quest-secondary');
 }
 function showRewardTarget(){const reward=quest.pendingReward;panel(reward.id==='swap'?'交代する仲間を選ぶ':'対象の仲間を選ぶ');quest.roster.forEach((m,i)=>{if(quest.rules===2&&reward.id!=='swap'&&m.hp<=0)return;container.append(button(`${region(m.regionId).name}　HP ${Math.ceil(m.hp)}/${m.maxHp}`,()=>{quest={...quest,pendingMember:i,phase:reward.id==='swap'&&quest.rules===2?'swap_target':'reward_confirm'};render();},'quest-reward-option'));});}
 function showCurrentAllocation(reward,index){
  const targets=reward.id==='parameter_all'?quest.roster:[quest.roster[index]];
  const budget=reward.amount;
  const fieldset=el('fieldset','quest-allocation-member');
  fieldset.append(el('legend','',reward.id==='parameter_all'?'全員に適用':'対象：'+region(targets[0].regionId).name));
  const inputs=new Map();
  const remaining=el('p','quest-allocation-remaining');
  const preview=el('div','quest-member-list compact');
  const allocation=()=>Object.fromEntries([...inputs].map(([key,input])=>[key,input.valueAsNumber]));
  function update(){
   const values=[...inputs.values()];
   const total=values.reduce((sum,input)=>sum+(input.valueAsNumber||0),0);
   const valid=values.every(input=>Number.isInteger(input.valueAsNumber)&&input.validity.valid);
   remaining.textContent='割り振り済み '+total+' / '+budget;
   confirm.disabled=!valid||total!==budget;
   const updated=applyReward(quest,reward,index,valid?allocation():{});
   preview.replaceChildren(...updated.roster.map(member=>memberCard(member)));
  }
  for(const key of [...STAT_KEYS,'maxHp']){
   const input=el('input');
   input.type='number';
   input.min='0';
   input.max=String(key==='maxHp'?budget:Math.min(budget,Math.max(...targets.map(member=>Math.floor(100-member.stats[key])))));
   input.step='1';
   input.value=String(quest.parameterAllocation?.[key]??0);
   input.addEventListener('input',()=>{
    const values=allocation();
    if(Object.values(values).every(Number.isInteger)){quest={...quest,parameterAllocation:values};persist();}
    update();
   });
   const label=el('label','quest-allocation-row',STAT_LABELS[key]);
   label.append(input);
   fieldset.append(label);
   inputs.set(key,input);
  }
  const confirm=button('この内容で決定',()=>{
   const {pendingReward,pendingMember,parameterAllocation,...clean}=applyReward(quest,reward,index,allocation());
   quest=completeReward(clean);
   render();
  },'quest-primary');
  container.append(fieldset,remaining,preview,confirm);
  action('← 報酬を選び直す',()=>{quest={...quest,phase:'reward',parameterAllocation:null};render();},'quest-secondary');
  update();
 }
 function showRewardConfirm(){
  const reward=quest.pendingReward,index=quest.pendingMember;panel('報酬の確認');let allocation=[];
  if(quest.rules===2&&['parameter_all','parameter_member'].includes(reward.id))return showCurrentAllocation(reward,index);
  if(['parameter_all','parameter_member'].includes(reward.id)){
   const targets=reward.id==='parameter_member'?[index]:quest.roster.map((_,i)=>i);const available=targets.reduce((sum,i)=>sum+STAT_KEYS.reduce((n,k)=>n+100-quest.roster[i].stats[k],0),0),budget=Math.min(reward.amount,available);container.append(el('p','quest-subtitle',`合計${budget}ポイントを能力へ自由に配分できます。各能力の上限は100です。`));
   const grid=el('div','quest-allocation-list');for(const memberIndex of targets){const member=quest.roster[memberIndex],row=el('fieldset','quest-allocation-member');row.append(el('legend','',region(member.regionId).name));for(const key of STAT_KEYS){const label=el('label','quest-allocation-row',STAT_LABELS[key]);const input=document.createElement('input');input.type='number';input.min='0';input.max=String(100-member.stats[key]);input.step='1';input.value='0';input.dataset.member=String(memberIndex);input.dataset.stat=key;input.addEventListener('input',updateAllocation);label.append(input,el('small','',`${member.stats[key]} → 上限100`));row.append(label);}grid.append(row);}container.append(grid);
   const remain=el('p','quest-allocation-remaining');remain.id='quest-allocation-remaining';container.append(remain);
  }else{
   const targetMember=index===undefined?null:quest.roster[index];container.append(el('p','quest-subtitle',`${targetMember?region(targetMember.regionId).name+'に適用：':''}${reward.id==='score'?'スコア倍率':reward.id.includes('heal')?'HP回復':STAT_LABELS[reward.id.replace('_member','')]||'仲間交代'} +${reward.amount}`));
  }
  const previewList=el('div','quest-member-list compact');let chosen=allocation;function updatePreview(){const preview=applyReward(quest,reward,index,chosen);previewList.replaceChildren();preview.roster.forEach((member,i)=>{const changed=STAT_KEYS.filter(k=>member.stats[k]!==quest.roster[i].stats[k]);previewList.append(memberCard(member,i,Object.fromEntries(changed.map(k=>[k,true]))));});}
  function updateAllocation(){const inputs=[...container.querySelectorAll('.quest-allocation-row input')];const values=inputs.map(input=>({input,value:input.valueAsNumber,cap:Number(input.max)}));const total=values.reduce((sum,item)=>sum+(Number.isFinite(item.value)?item.value:0),0);const valid=values.every(item=>item.input.value!==''&&Number.isInteger(item.value)&&item.value>=0&&item.value<=item.cap);allocation=valid?values.filter(item=>item.value>0).map(item=>({memberIndex:Number(item.input.dataset.member),key:item.input.dataset.stat,amount:item.value})):[];chosen=allocation;const left=container.querySelector('#quest-allocation-remaining');if(left)left.textContent=`残り ${budget-total} ポイント`;confirm.disabled=!valid||total!==budget;updatePreview();}
  updatePreview();container.append(previewList);const confirm=button('この内容で決定',()=>{quest=applyReward(quest,reward,index,allocation);const r=quest.pendingReward;if(r?.id==='swap'){const memberIndex=quest.pendingMember,pool=eligibleRegions().filter(x=>!quest.roster.some(m=>m.regionId===x.id));if(pool.length&&(quest.rules!==2||region(quest.pendingSwap))){const next=quest.rules===2?region(quest.pendingSwap):pool[(quest.stage*17+memberIndex)%pool.length];quest={...quest,roster:quest.roster.map((m,i)=>i===memberIndex?(quest.rules===2
    ?{regionId:next.id,maxHp:quest.teamMaxHp??100,hp:(quest.teamMaxHp??100)*r.amount,stats:Object.fromEntries(STAT_KEYS.map(key=>[key,10]))}
    :{...m,regionId:next.id,hp:Math.max(1,Math.round(m.maxHp*r.amount))}):m)};}}const {pendingReward,pendingMember,pendingSwap,...clean}=quest;quest=completeReward(clean);render();},'quest-primary');container.append(confirm);action('← 報酬を選び直す',()=>{quest={...quest,phase:'reward'};render();},'quest-secondary');if(['parameter_all','parameter_member'].includes(reward.id)){confirm.disabled=true;updateAllocation();}
 }
 function showLoss(){panel('敗北…',quest.rules===2?'控えの仲間で次の対戦に進めます。':'次の戦いへ進むと、戦闘不能の仲間はHP1で復活します。');action('次の戦いへ',()=>{quest=reviveAfterLoss(quest);render();});action('クエストを終了',()=>{quest={...quest,phase:'ended'};render();},'quest-secondary');}
 function rankingKey(rules){return rules===2?'city-blade-quest-ranking-v2':'city-blade-quest-ranking-v1';}
 function readRanking(rules){
  try{
   const rows=JSON.parse(localStorage.getItem(rankingKey(rules))??'[]');
   return Array.isArray(rows)?rows.filter(row=>Number.isFinite(row?.wins)&&Number.isFinite(row?.score)&&Number.isFinite(row?.stage)):[];
  }catch{return [];}
 }
 function showRanking(rules,rows=readRanking(rules)){
  if(!rows.length)return;
  container.append(el('h3','',rules===2?'自己ベスト TOP 5':'旧ルールの自己ベスト'));
  for(const [index,row] of rows.entries()){
   container.append(el('p','quest-ranking-row',(index+1)+'. 第'+row.stage+'戦　'+row.wins+'勝　'+row.score.toLocaleString()+'点'));
  }
 }
 function showEnd(){
  panel(quest.phase==='cleared'?'クエスト30勝達成！':'クエスト終了',
   '到達：第'+quest.stage+'戦　勝利：'+quest.wins+'戦　スコア：'+quest.score.toLocaleString());
  let rows=readRanking(quest.rules);
  if(!quest.recorded){
   const id=String(quest.seed)+'-'+String(quest.createdAt);
   if(!rows.some(row=>row.id===id)){
    rows.push({id,stage:quest.stage,wins:quest.wins,score:quest.score,date:new Date().toISOString()});
    rows.sort((a,b)=>quest.rules===2?b.score-a.score||b.wins-a.wins:b.stage-a.stage||b.score-a.score);
    rows=rows.slice(0,5);
   }
   try{
    localStorage.setItem(rankingKey(quest.rules),JSON.stringify(rows));
    quest={...quest,recorded:true};
    persist();
   }catch{/* Storage can be unavailable. The result is still displayed. */}
  }
  showRanking(quest.rules,rows);
  action('もう一度',()=>{clearQuest();quest=null;showHome();});
  action('タイトルへ戻る',onExit,'quest-secondary');
 }
 function eligibleRegions(){return regions.filter(r=>r.kind==='市'&&r.points?.length>=3);}
 return {show:showHome,render,saveBattleState(match){if(!quest||quest.phase!=='battle'||match?.phase!=='active')return;quest={...quest,battle:{...quest.battle,battleState:match}};persist();},finishBattle(match){if(!quest||quest.phase!=='battle')return;const player=match.bodies.filter(b=>b.side==='player'),cpu=match.bodies.filter(b=>b.side==='cpu');const score=calculateQuestScore(cpu,quest.scoreCoefficient,quest.rules);const resolved=resolveQuestBattle(quest,{winner:match.result.winner,playerHp:Object.fromEntries(player.map((b,i)=>[quest.battle.playerIndices[i],b.eliminated?0:Math.max(0,b.energy*quest.roster[quest.battle.playerIndices[i]].maxHp)])),playerIndices:quest.battle.playerIndices,score});const resultPhase=resolved.phase;quest={...resolved,battle:{...resolved.battle,battleState:null},phase:'result',resultPhase,lastResult:{winner:match.result.winner,score}};persist();render();},get state(){return quest;}};
}
