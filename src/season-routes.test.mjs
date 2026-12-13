import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {seasonRoutes} from './season-routes.mjs';

const places=JSON.parse(fs.readFileSync(new URL('../shared/lib/data/turkey-places.json',import.meta.url),'utf8')).places;
test('every province has an in-season idea in every month',()=>{
 const missing=[];
 for(const p of places.filter(p=>p.lat!=null))for(let month=1;month<=12;month++){
  const ideas=seasonRoutes(p,month);
  assert.ok(ideas.every(s=>s.months.includes(month)));
  if(!ideas.length)missing.push(p.name+' '+month);
 }
 assert.deepEqual(missing,[]);
});

test('busy provinces can ask for another idea in high summer',()=>{
 for(const name of ['İstanbul','Bursa','Kocaeli','Yalova','Bilecik','Çanakkale','Tekirdağ','Edirne','Kırklareli'])for(const month of [7,8])
  assert.ok(seasonRoutes(places.find(p=>p.name===name),month).length>1,name+' '+month);
});
