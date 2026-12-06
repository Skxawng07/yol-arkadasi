import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildWeatherTiming,istanbulTime} from '../shared/lib/weather-timing.mjs';
import {departureMorning} from '../shared/lib/morning-departure.mjs';

const H=3600000;
const road={key:'night-road',totalKm:1500,geometry:[[30.7,36.9],[32.8,39.9]],stops:[]};
const plan=departure=>({departure,hourlyMinutes:15,longMinutes:40,dailyHours:10,overnightHours:8,morningDeparture:true,weatherSchedule:{method:'average',averageKph:100}});
const nights=t=>t.events.filter(e=>e.kind==='auto-night');

test('a ride running past midnight stops for the night at the first break after it',()=>{
 const t=buildWeatherTiming(road,plan('2026-12-06T16:30'));
 const n=nights(t)[0],midnight=istanbulTime('2026-12-07T00:00');
 assert.ok(n.startAt>=midnight&&n.startAt<midnight+1.5*H,'night starts just after midnight');
 assert.ok(n.endAt>istanbulTime('2026-12-07T07:00')&&n.endAt<istanbulTime('2026-12-07T10:00'),'leaves the same morning');
 assert.ok(!t.events.some(e=>e.startAt>n.startAt&&e.startAt<n.endAt),'no break planned during the night');
});

test('a ride that starts after midnight is not stopped by the midnight rule',()=>{
 const t=buildWeatherTiming(road,plan('2026-12-07T02:00'));
 assert.ok(nights(t)[0].driveSeconds>=9.9*3600,'night comes only at the daily limit');
});

test('the morning after a night stop',()=>{
 const late=istanbulTime('2026-12-07T00:26');
 const m=departureMorning(late,39.9,32.8).earliest-late;
 assert.ok(m>4*H&&m<10*H,'after midnight → same morning');
 const evening=istanbulTime('2026-12-06T21:00');
 assert.ok(departureMorning(evening,39.9,32.8).earliest-evening<14*H,'evening → next morning');
});
