import test from 'node:test';
import assert from 'node:assert/strict';
import {addFix,heldSpeed,avgKmh,climbOf,longestStint,nightMs,ridingIntervals} from './ride-stats.mjs';

const at=(lat,lng,sec,extra={})=>({lat,lng,at:sec*1000,accuracy:10,...extra});

test('adds distance; top speed only from a held device speed', () => {
 // 0.01° latitude ≈ 1.11 km in 60 s; a position jump alone never sets the top speed
 const s=addFix(null,at(40,30,0),at(40.01,30,60));
 assert.ok(Math.abs(s.km-1.112)<0.01);
 assert.equal(s.maxKmh,0);
});

test('a single speed spike is ignored, a speed held 3 readings counts', () => {
 const feed=speeds=>speeds.reduce((st,v)=>{const h=heldSpeed(st.recent,v);return {recent:h.recent,max:Math.max(st.max,h.held??0)};},{recent:[],max:0}).max;
 assert.equal(feed([20,20,40,20,20]),20,'one 40 m/s reading between 20s');
 assert.equal(feed([20,26,27,28,20]),26,'26–28 held for 3 readings');
 assert.equal(feed([20,null,40,40,20]),20,'a missing speed breaks the run');
});

test('device speed wins over the computed one', () => {
 const s=addFix(null,at(40,30,0),at(40.01,30,60,{speed:25}));
 assert.equal(s.maxKmh,90);
});

test('skips GPS jumps and standing-still jitter', () => {
 assert.deepEqual(addFix({km:5,maxKmh:80},at(40,30,0),at(41,30,10)),{km:5,maxKmh:80});
 assert.deepEqual(addFix({km:5,maxKmh:80},at(40,30,0),at(40.00005,30,30)),{km:5,maxKmh:80});
 assert.deepEqual(addFix({km:5,maxKmh:80},at(40,30,0),at(40.01,30,60,{speed:120})),{km:5+addFix(null,at(40,30,0),at(40.01,30,60)).km,maxKmh:80});
});

test('average uses riding time', () => {
 assert.equal(avgKmh({drivingMs:3600000,stats:{km:80}}),80);
 assert.equal(avgKmh({drivingMs:30000,stats:{km:1}}),null);
});

const M=60000;
test('riding stretches skip stops, including an open one',()=>{
 const ride={startedAt:0,endedAt:100*M,events:[{startedAt:30*M,endedAt:40*M},{startedAt:90*M,endedAt:null}]};
 assert.deepEqual(ridingIntervals(ride),[[0,30*M],[40*M,90*M]]);
 assert.equal(longestStint(ride),50*M);
});
test('night riding counts only the dark minutes',()=>{
 // Siirt, 1 June 2026: sunset about 16:28 UTC (19:28 local). Ride 16:00–18:00 UTC.
 const start=Date.UTC(2026,5,1,16),ride={startedAt:start,endedAt:start+120*M,events:[],track:[{lat:37.93,lng:41.94}]};
 const night=nightMs(ride);
 assert.ok(night>80*M&&night<100*M,String(night/M));
 assert.equal(nightMs({...ride,track:[],location:null}),null);
});
test('climb ignores small wobbles',()=>{
 assert.equal(climbOf([100,102,99,101,110,108,130,90,95]),35);
});
