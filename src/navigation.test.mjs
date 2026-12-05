import test from 'node:test';
import assert from 'node:assert/strict';
import {announcement,formatDistance,navProgress,navTargets,parseNav,shouldReroute} from './navigation.mjs';

// Polyline6 encoder, only for building fixtures.
function encode(points){
 let out='',plat=0,plng=0;
 const put=v=>{v=v<0?~(v<<1):v<<1;while(v>=32){out+=String.fromCharCode((32|(v&31))+63);v>>=5;}out+=String.fromCharCode(v+63);};
 for(const [lng,lat] of points){const la=Math.round(lat*1e6),ln=Math.round(lng*1e6);put(la-plat);put(ln-plng);plat=la;plng=ln;}
 return out;
}
// Straight north 0→0.02° (≈2.2 km) then east; a right turn at index 2.
const pts=[[30,40],[30,40.01],[30,40.02],[30.01,40.02],[30.02,40.02]];
const data={trip:{status:0,summary:{time:300},legs:[{shape:encode(pts),maneuvers:[
 {type:1,instruction:'Kuzeye sürün.',verbal_pre_transition_instruction:'Kuzeye ilerleyin.',begin_shape_index:0,end_shape_index:2},
 {type:10,instruction:'Sağa dönün.',verbal_transition_alert_instruction:'Sağa dönün.',verbal_pre_transition_instruction:'Sağa dönün.',begin_shape_index:2,end_shape_index:4},
 {type:4,instruction:'Varış.',verbal_pre_transition_instruction:'Hedefinize ulaştınız.',begin_shape_index:4,end_shape_index:4}]}]}};
const nav=parseNav(data);

test('parses shape and maneuvers', () => {
 assert.equal(nav.shape.length,5);
 assert.equal(nav.maneuvers[1].begin,2);
 assert.ok(Math.abs(nav.totalM-(2*1113+2*853))<40);
});

test('snaps a fix and finds the next turn', () => {
 const p=navProgress(nav,{lat:40.005,lng:30.0001});
 assert.equal(p.next,1);
 assert.ok(p.offRouteM<15);
 assert.ok(Math.abs(p.toNextM-1670)<30);
 assert.equal(p.arrived,false);
 assert.equal(navProgress(nav,{lat:40.02,lng:30.02}).arrived,true);
});

test('speaks a heads-up once, then the turn', () => {
 const spoken={};
 const at=lat=>navProgress(nav,{lat,lng:30});
 assert.equal(announcement(nav,at(40.0),25,spoken),null);          // 2.2 km out: silent
 assert.match(announcement(nav,at(40.008),25,spoken),/^1,3 kilometre sonra, Sağa dönün\.$/);
 assert.equal(announcement(nav,at(40.009),25,spoken),null);        // already said
 assert.equal(announcement(nav,at(40.0185),25,spoken),'Sağa dönün.');
 assert.equal(announcement(nav,at(40.019),25,spoken),null);
});

test('reroutes only after three off-route fixes', () => {
 const st={},off={offRouteM:200},fix={accuracy:10};
 assert.equal(shouldReroute(off,fix,st,100000),false);
 assert.equal(shouldReroute(off,fix,st,101000),false);
 assert.equal(shouldReroute(off,fix,st,102000),true);
 assert.equal(shouldReroute(off,fix,st,103000),false);
 assert.equal(shouldReroute({offRouteM:5},fix,st,104000),false);
 assert.equal(st.misses,0);
});

test('targets and distance text', () => {
 const plan={route:{stops:[{lat:1,lng:1,place:'A'},{lat:2,lng:2,place:'B'},{lat:3,lng:3,place:'C'}]}};
 assert.deepEqual(navTargets(plan).map(t=>t.place),['B','C']);
 assert.deepEqual(navTargets(plan,0,true).map(t=>t.place),['C']);
 assert.deepEqual(navTargets({}),[]);
 assert.equal(formatDistance(430),'450 metre');
 assert.equal(formatDistance(12400),'12 kilometre');
});
