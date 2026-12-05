// Live speed and the motorcycle speed limit for any real ride, with or without a route.
// Fed by every GPS fix (also from the background task), independent of turn-by-turn navigation.
import {useSyncExternalStore} from 'react';
import {fixListeners,load,type GpsFix} from './store';
import {motoLimit,pickEdge} from './speed-limit.mjs';

export type Limit={limit:number;posted:boolean};
// trail: this ride's fixes 20 m apart, for drawing where the rider has been (the stored track keeps one a minute).
type Live={fix:GpsFix|null;limit:Limit|null;limitAt:number;rideId:string;trail:[number,number,number][]};
let live:Live={fix:null,limit:null,limitAt:0,rideId:'',trail:[]};
const subs=new Set<()=>void>();
const set=(patch:Partial<Live>)=>{live={...live,...patch};subs.forEach(fn=>fn());};
export const useLive=()=>useSyncExternalStore(fn=>{subs.add(fn);return()=>{subs.delete(fn);};},()=>live);

/** km/h from a fix no older than 5 s, else null. */
export const liveKmh=(l:Live,now:number)=>l.fix&&now-l.fix.at<5000&&l.fix.speed!=null&&l.fix.speed>=0?l.fix.speed*3.6:null;
/** The limit, while it still belongs to where the rider is (looked up in the last 2 min). */
export const liveLimit=(l:Live,now:number)=>now-l.limitAt<120000?l.limit:null;

let asked=0,askedAt:GpsFix|null=null;
fixListeners.add(fix=>{
 const a=load().active;
 if(!a||a.demo)return;
 const trail=a.id===live.rideId?live.trail:[],last=trail.at(-1);
 const moved=fix.accuracy<=50&&(!last||Math.hypot(fix.lat-last[1],(fix.lng-last[0])*.77)>.00018);
 set({fix,rideId:a.id,trail:moved?[...trail.slice(-4000),[fix.lng,fix.lat,fix.at]]:trail});
 if(fix.accuracy<=50)void loadLimit(fix);
});

// At most every 15 s, and only after moving 100 m.
async function loadLimit(fix:GpsFix){
 const now=Date.now();
 if(now-asked<15000||askedAt&&Math.hypot(fix.lat-askedAt.lat,(fix.lng-askedAt.lng)*.77)<.0009){if(live.limit)set({limitAt:now});return;}
 asked=now;askedAt=fix;
 try{
  const body=JSON.stringify({locations:[{lat:fix.lat,lon:fix.lng}],costing:'motorcycle',verbose:true});
  const r=await fetch('https://valhalla1.openstreetmap.de/locate',{method:'POST',body,headers:{'Content-Type':'application/json','X-Client-Id':'yol-arkadasi'},signal:AbortSignal.timeout(10000)});
  if(!r.ok)return;
  const edge=pickEdge((await r.json())?.[0]?.edges,fix.heading);
  set({limit:edge&&edge.distance<40?motoLimit(edge):null,limitAt:Date.now()});
 }catch{askedAt=null;}
}
