// Turn-by-turn state, kept outside React so the background location task can drive it with the screen locked.
import {L,speechLang} from '../shared/lib/i18n.mjs';
import {useSyncExternalStore} from 'react';
import * as Speech from 'expo-speech';
import {announcement,navProgress,navRequest,parseNav,passedTargets,shouldReroute} from './navigation.mjs';
import {cameraWarning,COVER_M,overpassQuery,placeRoadside,routeLine} from './roadside.mjs';

export type Target={lat:number;lng:number;place:string};
export type Fix={lat:number;lng:number;accuracy:number;at:number;speed?:number|null;heading?:number|null};
export type NavState={key:string;plan:any;targets:Target[];nav:any;progress:any;status:string;error:string;muted:boolean;roadside:any[];roadsideNote:string};

let state:NavState|null=null;
let inner={spoken:{} as Record<number,string>,cams:{} as Record<string,boolean>,reroute:{} as any,seg:0,busy:false,failed:false,arrived:false,last:null as Fix|null,coveredTo:0,roadsideBusy:false};
const listeners=new Set<()=>void>();
const set=(patch:Partial<NavState>)=>{if(state){state={...state,...patch};listeners.forEach(fn=>fn());}};
export function useNav(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn);};},()=>state);}

export const short=(m:number)=>m>=1000?(m/1000).toFixed(m>=10000?0:1).replace('.',L(',','.'))+' km':Math.round(m/10)*10+' m';
// A turn instruction cuts off whatever is being said; a camera warning waits its turn.
const say=(text:string,interrupt=true)=>{if(state&&!state.muted){if(interrupt)Speech.stop();Speech.speak(text,{language:speechLang()});}};

// Same key keeps the running guidance; a new key (new ride or accepted new route) starts over.
export function startNav(key:string,plan:any,targets:Target[],muted=false){
 if(state?.key===key)return;
 inner={spoken:{},cams:{},reroute:{},seg:0,busy:false,failed:false,arrived:false,last:inner.last,coveredTo:0,roadsideBusy:false};
 state={key,plan,targets,nav:null,progress:null,status:L('Konum alınıyor…','Getting your location…'),error:'',muted,roadside:[],roadsideNote:''};
 listeners.forEach(fn=>fn());
 if(inner.last&&Date.now()-inner.last.at<30000)void route(inner.last);
}
export function stopNav(){if(state){state=null;Speech.stop();listeners.forEach(fn=>fn());}}
export function setMuted(muted:boolean){set({muted});if(muted)Speech.stop();}
export function retryNav(){inner.failed=false;set({error:''});if(inner.last)void route(inner.last);}

// rerouted: the rider left the route, so the new route is announced.
async function route(from:Fix,rerouted=false){
 if(!state||inner.busy)return;
 const key=state.key;
 inner.busy=true;inner.failed=false;set({status:rerouted?L('Rotadan çıktın, yeniden hesaplanıyor…','Off route, recalculating…'):L('Rota hesaplanıyor…','Calculating route…'),error:''});
 try{
  const url='https://valhalla1.openstreetmap.de/route?'+new URLSearchParams({json:JSON.stringify(navRequest(from,state.targets,state.plan))});
  const r=await fetch(url,{headers:{'X-Client-Id':'yol-arkadasi'},signal:AbortSignal.timeout(30000)});
  const d=await r.json().catch(()=>null);
  if(!r.ok)throw new Error(d?.error||L('Navigasyon rotası alınamadı. İnternetini kontrol et.','Could not get the navigation route. Check your internet.'));
  const nav=parseNav(d);
  if(state?.key!==key)return;// the ride ended or changed while waiting
  inner.spoken={};inner.seg=0;inner.coveredTo=0;set({nav,progress:null,status:'',roadside:[]});
  void loadRoadside(nav,0);
  if(rerouted)say(L('Rota yeniden hesaplandı.','Route recalculated.'));
 }catch(e:any){if(state?.key===key){inner.failed=true;set({error:e?.message||L('Navigasyon rotası alınamadı.','Could not get the navigation route.')});}}
 finally{inner.busy=false;}
}

// Called for every GPS fix, by the screen and by the background task alike.
export function navFix(fix:Fix){
 inner.last=fix;
 if(!state)return;
 if(!state.nav){if(!inner.busy&&!inner.failed)void route(fix);return;}
 if(fix.accuracy>50)return;
 const p=navProgress(state.nav,fix,inner.seg);inner.seg=p.seg;set({progress:p});
 if(p.arrived){if(!inner.arrived){inner.arrived=true;say(L('Hedefinize ulaştınız.','You have arrived.'));}return;}
 if(shouldReroute(p,fix,inner.reroute,Date.now())){
  set({targets:state.targets.slice(passedTargets(state.nav,p.seg))});
  void route(fix,true);return;
 }
 const text=announcement(state.nav,p,fix.speed,inner.spoken);
 if(text)say(text);
 const along=state.nav.totalM-p.remainingM;
 const cam=cameraWarning(state.roadside,along,fix.speed,inner.cams);
 if(cam)say(cam,false);
 if(inner.coveredTo<state.nav.totalM&&along>inner.coveredTo-50000)void loadRoadside(state.nav,inner.coveredTo);
}

// Cameras and stops for the next stretch; a failure only costs the extras, never the guidance.
const OVERPASS=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];
async function loadRoadside(nav:any,fromM:number){
 if(inner.roadsideBusy)return;
 inner.roadsideBusy=true;
 const body=new URLSearchParams({data:overpassQuery(routeLine(nav,fromM))}).toString();
 try{
  for(const url of OVERPASS){
   try{
    const r=await fetch(url,{method:'POST',body,headers:{'Content-Type':'application/x-www-form-urlencoded'},signal:AbortSignal.timeout(45000)});
    if(!r.ok)continue;
    const items=placeRoadside(nav,await r.json());
    if(!state||state.nav!==nav)return;
    inner.coveredTo=fromM+COVER_M;
    const seen=new Set(state.roadside.map(i=>i.id));
    set({roadside:[...state.roadside,...items.filter(i=>!seen.has(i.id))].sort((a,b)=>a.alongM-b.alongM),roadsideNote:''});
    return;
   }catch{}
  }
  if(state?.nav===nav){inner.coveredTo=fromM+COVER_M;set({roadsideNote:L('Hız kamerası ve yol kenarı noktaları alınamadı.','Could not load speed cameras and roadside stops.')});}
 }finally{inner.roadsideBusy=false;}
}

// One line for the lock-screen card. Distance in 50 m steps so the card is not rewritten on every fix.
export function navTurn():string|null{
 const p=state?.progress,nav=state?.nav;
 if(!nav||!p)return null;
 if(p.arrived)return L('Hedefe ulaştın','You have arrived');
 const m=p.next>=0?nav.maneuvers[p.next]:null;
 if(!m)return null;
 const d=p.toNextM<1000?Math.max(50,Math.round(p.toNextM/50)*50)+' m':short(p.toNextM);
 return `${d} · ${m.text}`;
}
