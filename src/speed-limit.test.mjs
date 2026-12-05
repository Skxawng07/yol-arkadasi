import test from 'node:test';
import assert from 'node:assert/strict';
import {motoLimit,pickEdge} from './speed-limit.mjs';
const e=(cls,{posted=0,def=80,lanes=1,use='road',heading=0,distance=5}={})=>({heading,distance,edge_info:{speed_limit:posted},edge:{classification:{classification:cls,use},speeds:{default:def},lane_count:lanes}});
test('motorcycle limits by road type',()=>{
 assert.equal(motoLimit(e('motorway',{posted:120})).limit,100);
 assert.equal(motoLimit(e('primary',{def:32})).limit,50);
 assert.equal(motoLimit(e('residential')).limit,50);
 assert.equal(motoLimit(e('trunk',{lanes:2,def:90})).limit,90);
 assert.equal(motoLimit(e('secondary',{def:70})).limit,80);
});
test('a lower posted sign wins and is marked posted',()=>{
 assert.deepEqual(motoLimit(e('secondary',{posted:60})),{limit:60,posted:true});
 assert.equal(motoLimit(e('footway',{use:'footway'})),null);
});
test('picks the edge facing the travel direction',()=>{
 const a=e('primary',{heading:90}),b=e('primary',{heading:270});
 assert.equal(pickEdge([a,b],265),b);
 assert.equal(pickEdge([],0),null);
});
