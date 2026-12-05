// In-app turn-by-turn: Valhalla's maneuvers in the app language, snapping GPS fixes to the route, and when to speak.
import {L,speechLang} from '../shared/lib/i18n.mjs';
import {costingOptions,decodePolyline} from '../shared/lib/routing-utils.mjs';

// Remaining targets of a planned route: the stops from nextStop on, then the destination.
export function navTargets(plan,nextStop=0,direct=false){
 const stops=plan.route?.stops;
 if(!(stops?.length>=2))return [];
 const via=direct?[]:stops.slice(1,-1).slice(nextStop);
 return [...via,stops.at(-1)].filter(s=>Number.isFinite(s?.lat)&&Number.isFinite(s?.lng)).map(s=>({lat:s.lat,lng:s.lng,place:s.place}));
}

export function navRequest(from,targets,plan){
 // Heading lets Valhalla start on the road the rider is already on, in the direction they are going.
 const start={lat:from.lat,lon:from.lng,type:'break',...(from.heading>=0?{heading:Math.round(from.heading),heading_tolerance:45}:{})};
 return {locations:[start,...targets.map(t=>({lat:t.lat,lon:t.lng,type:'break'}))],costing:'auto',
  costing_options:{auto:costingOptions(plan.tolls,plan.routeStyle)},units:'kilometers',language:speechLang(),directions_type:'instructions'};
}

const M_PER_DEG=111320;
const meters=(a,b,cos)=>Math.hypot((b[0]-a[0])*M_PER_DEG*cos,(b[1]-a[1])*M_PER_DEG);

export function parseNav(data){
 const trip=data?.trip;
 if(trip?.status!==0||!trip.legs?.length)throw new Error(L('Navigasyon rotası alınamadı.','Could not get the navigation route.'));
 const shape=[],maneuvers=[];
 for(const leg of trip.legs){
  const offset=shape.length;
  shape.push(...decodePolyline(leg.shape));
  for(const m of leg.maneuvers||[])maneuvers.push({type:m.type,text:m.instruction,alert:m.verbal_transition_alert_instruction||m.verbal_pre_transition_instruction||m.instruction,
   pre:m.verbal_pre_transition_instruction||m.instruction,begin:m.begin_shape_index+offset,end:m.end_shape_index+offset});
 }
 if(shape.length<2||!maneuvers.length)throw new Error(L('Navigasyon rotası boş geldi.','The navigation route came back empty.'));
 const cos=Math.cos(shape[0][1]*Math.PI/180),cum=[0];
 for(let i=1;i<shape.length;i++)cum.push(cum[i-1]+meters(shape[i-1],shape[i],cos));
 return {shape,maneuvers,cum,cos,seconds:trip.summary.time,totalM:cum.at(-1)};
}

// Snaps a fix to the route. Looks near the last match first; a full scan only when that is far off.
export function navProgress(nav,fix,lastSeg=0){
 const p=[fix.lng,fix.lat],{shape,cum,cos}=nav;
 const scan=(from,to)=>{
  let best={seg:0,off:Infinity,along:0};
  for(let i=Math.max(0,from);i<Math.min(shape.length-1,to);i++){
   const a=shape[i],b=shape[i+1],dx=(b[0]-a[0])*cos,dy=b[1]-a[1],len=dx*dx+dy*dy;
   const t=len?Math.max(0,Math.min(1,(((p[0]-a[0])*cos)*dx+(p[1]-a[1])*dy)/len)):0;
   const off=meters(p,[a[0]+(b[0]-a[0])*t,a[1]+dy*t],cos);
   if(off<best.off)best={seg:i,off,along:cum[i]+(cum[i+1]-cum[i])*t};
  }
  return best;
 };
 let best=scan(lastSeg-5,lastSeg+400);
 if(best.off>50)best=scan(0,shape.length);
 const next=nav.maneuvers.findIndex(m=>m.begin>best.seg);
 const remainingM=nav.totalM-best.along;
 return {seg:best.seg,offRouteM:best.off,next,toNextM:next<0?remainingM:cum[nav.maneuvers[next].begin]-best.along,
  remainingM,remainingS:nav.totalM?nav.seconds*remainingM/nav.totalM:0,arrived:remainingM<30};
}

export const formatDistance=m=>m>=1000?L(`${(m/1000).toFixed(m>=10000?0:1).replace('.',',')} kilometre`,`${(m/1000).toFixed(m>=10000?0:1)} kilometres`):L(`${Math.max(50,Math.round(m/50)*50)} metre`,`${Math.max(50,Math.round(m/50)*50)} metres`);

// What to say now, if anything: an early heads-up, then the instruction itself just before the turn.
// spoken maps maneuver index to the last level said, so each level is spoken once.
export function announcement(nav,progress,speedMs,spoken){
 const i=progress.next;
 if(i<0)return null;
 const m=nav.maneuvers[i],d=progress.toNextM,v=Math.max(speedMs||0,8);
 const near=Math.min(300,Math.max(60,v*10)),far=v>19?1500:500;
 if(d<=near&&spoken[i]!=='near'){spoken[i]='near';return m.pre;}
 if(d<=far&&d>near+150&&!spoken[i]){spoken[i]='far';return L(`${formatDistance(d)} sonra, ${m.alert}`,`In ${formatDistance(d)}, ${m.alert}`);}
 return null;
}

// How many targets are behind the rider: Valhalla ends every leg with a destination maneuver (types 4-6).
export const passedTargets=(nav,seg)=>nav.maneuvers.filter(m=>m.type>=4&&m.type<=6&&m.begin<=seg).length;

// Rerouting needs several bad fixes in a row so one GPS jump does not trigger it.
export function shouldReroute(progress,fix,state,now){
 const off=progress.offRouteM>Math.max(60,(fix.accuracy||0)*2);
 state.misses=off?(state.misses||0)+1:0;
 if(state.misses>=3&&now-(state.lastReroute||0)>20000){state.lastReroute=now;state.misses=0;return true;}
 return false;
}
