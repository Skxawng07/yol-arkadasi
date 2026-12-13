import {withRoadTimeFloor} from './tour-geometry.mjs';
import {sectionProfile} from './road-profile.mjs';
import {haversineKm,sampleRoad} from './route-sampling.mjs';
import {calendarDay,departureMorning,morningKey} from './morning-departure.mjs';
import {L} from './i18n.mjs';
export const DEFAULT_SPEEDS={straightKph:100,curvedKph:60};
export const PLAN_SPEEDS={...DEFAULT_SPEEDS,method:'turkey',averageKph:75,lodgings:[]};
export const istanbulInput=(ms=Date.now())=>new Date(ms+3*3600000).toISOString().slice(0,16);
export const istanbulTime=(value)=>new Date(value+'+03:00').getTime();
const clamp=(n,low,high)=>Math.min(high,Math.max(low,n));
const rad=Math.PI/180;
function geometryData(road){
 const points=road.geometry,km=[0];
 for(let i=1;i<points.length;i++)km.push(km[i-1]+haversineKm(points[i-1],points[i]));
 if(!(km.at(-1)>0)||!(road.totalKm>0))throw new Error(L('Güzergâh mesafesi geçersiz.','Invalid route distance.'));
 const scale=road.totalKm/km.at(-1);return {points,km:km.map(v=>v*scale)};
}
const heading=(a,b)=>Math.atan2(Math.sin((b[0]-a[0])*rad)*Math.cos(b[1]*rad),Math.cos(a[1]*rad)*Math.sin(b[1]*rad)-Math.sin(a[1]*rad)*Math.cos(b[1]*rad)*Math.cos((b[0]-a[0])*rad))/rad;
const turn=(a,b)=>Math.abs(((b-a+540)%360)-180);
function interpolate(x,y,v){
 if(v<=0)return y[0];
 if(v>=x.at(-1))return y.at(-1);
 let lo=0,hi=x.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(x[m]<=v)lo=m;else hi=m;}
 const f=(v-x[lo])/(x[hi]-x[lo]||1);return y[lo]+f*(y[hi]-y[lo]);
}
export function travelProfile(road,speeds=DEFAULT_SPEEDS){
 if(speeds.method==='turkey'||speeds.method==='average'){
  const source=sectionProfile(road),custom=Number(speeds.averageKph)||75;
  const seconds=speeds.method==='average'?source.km.map(km=>km/custom*3600):source.seconds;
  return {totalSeconds:seconds[seconds.length-1],curvedKm:0,straightKph:custom,curvedKph:custom,unknownKm:source.unknownKm,lowestLimit:source.lowestLimit,
   secondsAt:(km)=>interpolate(source.km,seconds,km),kmAt:(sec)=>interpolate(seconds,source.km,sec)};
 }
 const {points,km}=geometryData(road);
 const straight=clamp(Number(speeds.straightKph)||100,10,180),curved=clamp(Number(speeds.curvedKph)||60,10,straight);
 const count=Math.min(40000,Math.ceil(road.totalKm/.25)),sampleKm=[],samples=[];
 let idx=1;
 for(let i=0;i<=count;i++){
  const at=road.totalKm*i/count;while(idx<points.length-1&&km[idx]<at)idx++;
  const f=(at-km[idx-1])/(km[idx]-km[idx-1]||1),a=points[idx-1],b=points[idx];
  samples.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);sampleKm.push(at);
 }
 const bearings=samples.slice(1).map((p,i)=>heading(samples[i],p));
 const turns=bearings.map((b,i)=>i?turn(bearings[i-1],b):0),seconds=[0];
 let curvedKm=0;
 for(let i=0;i<count;i++){
  const bends=(turns[i-1]||0)+(turns[i]||0)+(turns[i+1]||0)+(turns[i+2]||0);
  const slower=Math.max(turns[i]||0,turns[i+1]||0)>=18||bends>=40;
  const distance=sampleKm[i+1]-sampleKm[i];if(slower)curvedKm+=distance;
  seconds.push(seconds[i]+distance/(slower?curved:straight)*3600);
 }
 return {totalSeconds:seconds[seconds.length-1],unknownKm:0,lowestLimit:Infinity,curvedKm,straightKph:straight,curvedKph:curved,secondsAt:(km)=>interpolate(sampleKm,seconds,km),kmAt:(sec)=>interpolate(seconds,sampleKm,sec)};
}
/** @param {any} road @param {any} lodging @param {number | null} [priorKm] @param {number | null} [maxAdvance] */
export function projectLodging(road,lodging,priorKm=null,maxAdvance=null){
 const {points,km}=geometryData(road),x=lodging.lng,y=lodging.lat,cos=Math.cos(y*rad);
 let distanceKm=0,gapKm=Infinity,score=Infinity;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],dx=(b[0]-a[0])*cos,dy=b[1]-a[1];
  const f=clamp((((x-a[0])*cos)*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1);
  const gap=haversineKm([x,y],[a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);
  const along=km[i-1]+f*(km[i]-km[i-1]);
  const cost=gap+(priorKm!=null&&maxAdvance!=null&&gap<=.5&&Math.abs(along-priorKm)>maxAdvance ? .65 : 0);
  if(cost<score){score=cost;gapKm=gap;distanceKm=along;}
 }
 if(lodging.routeKey===road.key&&Number.isFinite(lodging.distanceKm))distanceKm=clamp(lodging.distanceKm,0,road.totalKm);
 return {distanceKm,gapKm};
}
export function mergeLodgings(manual,actual){
 return [...manual.filter(p=>!actual.some(a=>haversineKm([p.lng,p.lat],[a.lng,a.lat])<8&&Math.abs(p.startAt-a.startAt)<6*3600000)),...actual];
}
/** @param {any} road @param {any} plan @param {any[]} [lodgings] @param {any} [progress] */
export function buildWeatherTiming(road,plan,lodgings=[],progress=null){
 // The rider chose a fixed stay length over leaving with the morning light.
 if(plan.overnightMode==='hours')plan={...plan,morningDeparture:false};
 const speedProfile=travelProfile(road,plan.weatherSchedule||DEFAULT_SPEEDS);
 const profile=plan.tourHours?withRoadTimeFloor(road,speedProfile):speedProfile;
 const startKm=progress?.distanceKm||0, startSec=profile.secondsAt(startKm);
 const driven=(progress?.drivingMs||0)/1000;
 const remainingDrive=profile.totalSeconds-startSec;
 const departure=progress?.at??istanbulTime(plan.departure);
 if(!Number.isFinite(departure))throw new Error(L('Geçiş planı için hareket tarihini ve saatini seç.','Pick a departure date and time for the pass plan.'));
 const anchors=lodgings.filter(p=>[p.lat,p.lng,p.startAt,p.minutes].every(Number.isFinite)&&p.minutes>0)
  .map(p=>({...p,...projectLodging(road,p)})).filter(p=>p.distanceKm>=startKm-.01&&(!progress||p.status==='planned'||!p.actualEndAt&&(plan.morningDeparture||p.startAt+p.minutes*60000>=departure)))
  .sort((a,b)=>a.distanceKm-b.distanceKm||a.startAt-b.startAt);
 const events=[];
 let offset=departure-startSec*1000+(progress?.pauseMs||0);
 const lastEnd=driven+remainingDrive;
 const interval=(Number(plan.dailyHours)||0)*3600;
 const plannedNight=Number(plan.overnightHours)||0;
 let hour=Math.floor(driven/3600)+1, day=interval?Math.floor(driven/interval)+1:1;
 let dayStart=departure;// when the current riding day began, to spot a ride running past midnight
 function morningEnd(event){
  if(!plan.morningDeparture||Number.isFinite(event.actualEndAt)||!road.geometry?.length)return event;
  const point=Number.isFinite(event.lat)&&Number.isFinite(event.lng)?event:
   sampleRoad(road.geometry,35,road.totalKm,[{distanceKm:event.distanceKm}]).points.find(p=>Math.abs(p.distanceKm-event.distanceKm)<.001);
  if(!point)return event;
  const window=departureMorning(event.startAt,point.lat,point.lng);
  if(!Number.isFinite(window.earliest))return event;
  const morning={...window,lat:point.lat,lng:point.lng};
  const advice=plan.morningAdvice?.[morningKey({...event,...morning})];
  const endAt=advice?.at??morning.earliest;
  return {...event,lat:point.lat,lng:point.lng,endAt,minutes:(endAt-event.startAt)/60000,morning:{...morning,advice}};
 }
 // Explicit lodging stops replace the automatic estimates up to each planned stay.
 const appendBreaks=(until,includeNight)=>{
  while(true){
   const nextRest=hour*3600;
   const nextNight=includeNight&&interval&&plannedNight?day*interval:Infinity;
   const elapsed=Math.min(nextRest,nextNight), driveSeconds=startSec+elapsed-driven;
   if(driveSeconds>=until-.01||elapsed>=lastEnd-.01)break;
   const startAt=driveSeconds*1000+offset;
   // The first break after midnight becomes the night stop, so nobody is planned to ride until dawn.
   const late=nextRest<nextNight&&nextNight<Infinity&&calendarDay(startAt)>calendarDay(dayStart);
   const night=nextNight<=nextRest||late;
   if(late)day=elapsed/interval+1;
   else if(night)day++;
   if(nextRest<=nextNight)hour++;
   const minutes=night?plannedNight*60:elapsed%14400===0?Number(plan.longMinutes)||40:Number(plan.hourlyMinutes)||15;
   const endAt=startAt+minutes*60000;
   const event={id:(night?'night-':'break-')+elapsed,kind:night?'auto-night':'break',label:night?L('Tahmini konaklama','Estimated overnight stay'):elapsed%14400===0?L('4 saatlik mola','4-hour break'):L('Saatlik mola','Hourly break'),distanceKm:profile.kmAt(driveSeconds),driveSeconds,startAt,endAt,minutes};
   const scheduled=night?morningEnd(event):event;
   events.push(scheduled);
   offset=scheduled.endAt-driveSeconds*1000;
   if(night)dayStart=scheduled.endAt;
  }
 };
 for(const lodging of anchors){
  const driveSeconds=Math.max(startSec,profile.secondsAt(lodging.distanceKm));appendBreaks(driveSeconds,false);
  const arrival=driveSeconds*1000+offset;
  const startAt=lodging.status==='planned'?Math.max(arrival,lodging.startAt):lodging.startAt;
  const endAt=Number.isFinite(lodging.actualEndAt)&&lodging.actualEndAt>=startAt?lodging.actualEndAt:startAt+lodging.minutes*60000;
  const scheduled=morningEnd({...lodging,kind:'overnight',driveSeconds,requestedStartAt:lodging.startAt,startAt,endAt,arrival});
  events.push(scheduled);
  offset=Math.max(progress?arrival:0,scheduled.endAt)-driveSeconds*1000;
  dayStart=scheduled.endAt;
  const elapsed=driven+driveSeconds-startSec;
  if(Math.abs(hour*3600-elapsed)<=.01)hour++;
  if(interval)day=elapsed/interval+1;
 }
 appendBreaks(profile.totalSeconds,true);
 const timeAt=(distanceKm)=>{
  const sec=profile.secondsAt(Math.max(startKm,distanceKm));
  let shift=departure-startSec*1000+(progress?.pauseMs||0);
  for(const e of events){if(e.driveSeconds>sec+.01)break;shift=progress?Math.max(shift,e.endAt-e.driveSeconds*1000):e.endAt-e.driveSeconds*1000;}
  return sec*1000+shift;
 };
 return {profile,events,lodgings:events.filter(e=>e.kind==='overnight'),breakMinutes:events.filter(e=>e.kind==='break').reduce((sum,e)=>sum+e.minutes,0),timeAt,arrival:timeAt(road.totalKm)};
}
export function weatherWarnings(h){
 if(!h)return [];
 const warnings=[],freezing=[56,57,66,67].includes(h.code),cold=Number.isFinite(h.temp)&&(h.temp<=0||(h.temp<=3&&(h.rain>0||h.snow>0)));
 if(freezing||cold)warnings.push({kind:'ice',label:freezing?L('Donan yağış · buzlanma ihtimali','Freezing rain · ice risk'):L('Buzlanma ihtimali (','Ice risk (')+Math.round(h.temp)+'°C)'});
 if(h.snow>0||[71,73,75,77,85,86].includes(h.code))warnings.push({kind:'snow',label:L('Kar tahmini','Snow forecast')});
 if(h.rain>0&&!freezing&&!(h.snow>0))warnings.push({kind:'rain',label:L('Yağış · ','Rain · ')+h.rain+' mm'});
 else if(h.prob>=60&&!freezing&&!(h.snow>0))warnings.push({kind:'rain',label:L(`Yağış olasılığı %${h.prob}`,`Rain chance ${h.prob}%`)});
 if(h.gust>=40||h.wind>=35)warnings.push({kind:'wind',label:h.gust>=40?L('Rüzgâr hamlesi ','Wind gusts ')+Math.round(h.gust)+L(' km/sa',' km/h'):L('Rüzgâr ','Wind ')+Math.round(h.wind)+L(' km/sa',' km/h')});
 return warnings.map(w=>({...w,severity:w.kind==='ice'||w.kind==='snow'||(w.kind==='wind'&&(h.gust>=65||h.wind>=50))||(w.kind==='rain'&&h.rain>=5)?2:1}));
}
