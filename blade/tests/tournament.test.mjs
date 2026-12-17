import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTournament, nextSeries, recordGame, gameSeed, loadTournament, saveTournament, decideWinner} from '../tournament.mjs';

const regions = JSON.parse(readFileSync(new URL('../regions.json', import.meta.url)));
const storage = () => {
 const values = new Map();
 return {setItem:(key,value)=>values.set(key,value),getItem:key=>values.get(key)};
};

test('全国47県: 17不戦勝から46対戦で優勝し、同じシードで同じ組み合わせ',()=>{
 const options = {event:'national', spectator:true, seed:5};
 const run = createTournament(regions, options);
 assert.deepEqual(run, createTournament(regions, options));
 assert.equal(run.entries.length,47);
 assert.equal(run.rounds[0].filter(match=>match.b<0).length,17);
 let count = 0;
 for(let location; (location=nextSeries(run)); count++){
  recordGame(run,location,'player');
 }
 assert.equal(count,46);
 assert.ok(run.champion>=0);
});

test('プレイヤー選抜、先取・引き分け、保存した大会の再開',()=>{
 const cities = regions.filter(region=>region.kind!=='県'&&region.prefectureCode==='06').slice(0,3).map(region=>region.id);
 const options = {event:'regional',area:'東北',teams:true,own:regions.find(region=>region.kind==='県'&&region.prefectureCode==='06').id,ownRoster:cities,firstTo:2,seed:15};
 const run = createTournament(regions,options);
 assert.deepEqual(run.entries.find(entry=>entry.id===options.own).roster,cities);
 assert.throws(()=>createTournament(regions,{...options,ownRoster:[cities[0],cities[0],cities[1]]}));
 const location = nextSeries(run);
 const seed = gameSeed(run,location);
 recordGame(run,location,'draw',true);
 assert.notEqual(gameSeed(run,location),seed);
 recordGame(run,location,'cpu',true);
 assert.equal(run.rounds[location[0]][location[1]].aw,1);
 const saved = storage();
 assert.ok(saveTournament(run,saved));
 assert.deepEqual(loadTournament(regions,saved),run);
 recordGame(run,location,'cpu',true);
 assert.notDeepEqual(nextSeries(run),location);
});

test('3連続引き分けは残存HP、次いでシードで決着する',()=>{
 const state = {result:{winner:'draw'},bodies:[
  {side:'player',energy:.5,maxHpPoints:100},{side:'cpu',energy:.2,maxHpPoints:300}
 ]};
 assert.equal(decideWinner(state,1,2),'draw');
 assert.equal(decideWinner(state,2,2),'cpu');
 assert.equal(decideWinner({...state,bodies:[]},2,2),'player');
});
