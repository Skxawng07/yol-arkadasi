import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraWarning,overpassQuery,placeRoadside,routeLine,upcoming} from './roadside.mjs';

// A straight 2.2 km road north along lng 30.
const shape=[[30,40],[30,40.01],[30,40.02]];
const nav={shape,cum:[0,1113,2226],cos:Math.cos(40*Math.PI/180),totalM:2226,seconds:120,maneuvers:[{type:1,begin:0,end:2},{type:4,begin:2,end:2}]};
const data={elements:[
 {type:'node',id:1,lat:40.005,lon:30.0001,tags:{highway:'speed_camera',maxspeed:'90'}},
 {type:'node',id:6,lat:40.0051,lon:30.0,tags:{highway:'speed_camera'}},           // same spot, other lane
 {type:'node',id:2,lat:40.005,lon:30.002,tags:{highway:'speed_camera'}},          // 170 m off: another road
 {type:'way',id:3,center:{lat:40.015,lon:30.002},tags:{amenity:'fuel',brand:'Opet'}},
 {type:'node',id:4,lat:40.012,lon:30.0,tags:{shop:'motorcycle_repair'}},
 {type:'node',id:5,lat:40.01,lon:30.0,tags:{amenity:'bench'}},
]};

test('places items on the route and drops far or unknown ones', () => {
 const items=placeRoadside(nav,data);
 assert.deepEqual(items.map(i=>i.id),['node1','node6','node4','way3']);
 assert.equal(items[0].maxspeed,90);
 assert.equal(items[3].name,'Opet');
 assert.ok(Math.abs(items[0].alongM-556)<15);
});

test('next of each kind ahead', () => {
 const next=upcoming(placeRoadside(nav,data),600);
 assert.equal(next.camera,undefined);
 assert.ok(Math.abs(next.fuel.aheadM-1069)<20);
 assert.equal(next.moto.id,'node4');
});

test('camera warning once, within reach', () => {
 const items=placeRoadside(nav,data),spoken={};
 assert.equal(cameraWarning(items,0,15,spoken),null);                    // 556 m out at 54 km/h
 assert.equal(cameraWarning(items,100,15,spoken),'450 metre ileride hız kamerası. Hız sınırı 90.');
 assert.equal(cameraWarning(items,200,15,spoken),null);
});

test('route line and query', () => {
 const line=routeLine(nav);
 assert.equal(line.split(',').length,6);
 assert.equal(routeLine(nav,1500).split(',').length,2);
 assert.match(overpassQuery(line),/speed_camera"\]\(around:80,40\.00000,30\.00000/);
});
