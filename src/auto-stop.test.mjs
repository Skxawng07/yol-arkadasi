import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRide,pauseRide,startBreak} from '../shared/lib/engine.mjs';
import {autoTraffic,claimStop,STILL_MS} from './auto-stop.mjs';

const plan={hourlyMinutes:15,longMinutes:40,overnightHours:10,dailyHours:8};
const t0=1_000_000;
const ride=()=>createRide(plan,t0);

test('a minute standing still becomes traffic, back-dated, and moving ends it',()=>{
 let r=ride();
 r=autoTraffic(r,{speed:20},t0+600000);
 r=autoTraffic(r,{speed:0},t0+600000);
 assert.equal(r.stillSince,t0+600000);
 r=autoTraffic(r,{speed:.4},t0+600000+STILL_MS-1000);
 assert.equal(r.mode,'riding');
 r=autoTraffic(r,{speed:.2},t0+600000+STILL_MS);
 assert.equal(r.mode,'traffic');
 assert.equal(r.drivingMs,600000);
 assert.equal(r.events.at(-1).startedAt,t0+600000);
 r=autoTraffic(r,{speed:8},t0+900000);
 assert.equal(r.mode,'riding');
 assert.equal(r.events.at(-1).endedAt,t0+900000);
});

test('slow rolling, unknown speed and chosen stops are left alone',()=>{
 const r=ride();
 assert.equal(autoTraffic(r,{speed:2},t0+5000),r);
 assert.equal(autoTraffic(r,{speed:null},t0+5000),r);
 let fuel=pauseRide(r,'fuel',t0+5000);
 fuel=autoTraffic(fuel,{speed:0},t0+10000);
 fuel=autoTraffic(fuel,{speed:9},t0+200000);
 assert.equal(fuel.mode,'fuel');
});

test('choosing a break during automatic traffic replaces it from the stop',()=>{
 let r=autoTraffic(ride(),{speed:0},t0+60000);
 r=autoTraffic(r,{speed:0},t0+60000+STILL_MS);
 const {ride:base,at}=claimStop(r,t0+300000);
 assert.equal(at,t0+60000);
 const b=startBreak(base,'rest',at);
 assert.equal(b.mode,'break');
 assert.equal(b.events.length,1);
 assert.equal(b.events[0].type,'break');
 assert.equal(b.drivingMs,60000);
});
