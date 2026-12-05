import test from 'node:test';
import assert from 'node:assert/strict';
import {crashGravity,crashMonitor,crashSpeed,leanAngle,stillFor} from './motion.mjs';

const rad=d=>d*Math.PI/180;
const close=(a,b)=>assert.ok(Math.abs(a-b)<0.5,`${a} ≈ ${b}`);

test('lean on the handlebar mount, right positive, pitch ignored', () => {
 const up=[0,9.81,0];
 close(leanAngle(up,[-9.81*Math.sin(rad(30)),9.81*Math.cos(rad(30)),0],'bar'),30);
 close(leanAngle(up,[9.81*Math.sin(rad(20)),9.81*Math.cos(rad(20)),0],'bar'),-20);
 close(leanAngle(up,[0,9.81*Math.cos(rad(10)),9.81*Math.sin(rad(10))],'bar'),0); // uphill
});

test('lean on the tank mount', () => {
 close(leanAngle([0,0,9.81],[-9.81*Math.sin(rad(40)),0,9.81*Math.cos(rad(40))],'tank'),40);
});

test('crash needs both a sudden stop and a sudden tilt', () => {
 const up=[0,9.81,0],side=[9.81,0,0];
 const m=crashMonitor();
 crashGravity(m,0,up);crashGravity(m,500,up);
 assert.equal(crashSpeed(m,1000,60),false);
 assert.equal(crashGravity(m,1600,side),false);   // fell over
 assert.equal(crashSpeed(m,4000,2),true);          // and stopped
 assert.equal(crashSpeed(m,5000,0),false);          // once

 const brake=crashMonitor();                        // hard stop, phone level: no alarm
 crashGravity(brake,0,up);crashSpeed(brake,0,70);crashGravity(brake,1500,up);
 assert.equal(crashSpeed(brake,4000,0),false);

 const drop=crashMonitor();                         // phone knocked over while parked: no alarm
 crashSpeed(drop,0,0);crashGravity(drop,0,up);
 assert.equal(crashGravity(drop,1500,side),false);
});

test('stillness clock restarts on movement', () => {
 const s={},g=[0,0,9.81];
 assert.equal(stillFor(s,0,0,g),0);
 assert.equal(stillFor(s,60000,0,g),60000);
 assert.equal(stillFor(s,61000,0,[9.81,0,0]),0);    // phone picked up
 assert.equal(stillFor(s,120000,0,[9.81,0,0]),59000);
 assert.equal(stillFor(s,121000,12,[9.81,0,0]),0);  // rode off
});
