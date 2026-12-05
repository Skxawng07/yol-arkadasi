import {repeatedTourKm,repeatsTourRoad,returnsToStartEarly,hasWaypointReversal,spikeBase,waypointReversals} from './tour-geometry.mjs';
import type {Place} from './places';
import {nearbyPlaces} from './places';
import {calculateRoute,calculateRoad,enrichRoad,type Road,type RoutePlan} from './routing';
import {haversineKm,sampleRoad} from './route-sampling.mjs';
import {buildWeatherTiming,istanbulTime} from './weather-timing.mjs';
import {loadWeatherLocator} from './weather-location';
import type {WeatherSchedule} from './weather-timing-types';
import {L} from './i18n.mjs';

export type TourSettings={departure:string;hourlyMinutes:number;longMinutes:number;dailyHours:number;overnightHours:number;tolls?:'allow'|'avoid';weatherSchedule:WeatherSchedule};
export const tourTiming=(road:Road,settings:TourSettings)=>buildWeatherTiming(road,{...settings,tourHours:1},settings.weatherSchedule.lodgings);
export const tourTotal=(road:Road,settings:TourSettings)=>tourTiming(road,settings).arrival-istanbulTime(settings.departure);

export function tourLegs(road:Road,timing:ReturnType<typeof buildWeatherTiming>,departure:string){
 const lastVisit=road.stops.at(-2);
 if(road.stops.length<3||!lastVisit)return null;
 const km=Math.min(road.totalKm,lastVisit.distanceKm);
 const outbound=timing.timeAt(km)-istanbulTime(departure);
 return {lastVisit:lastVisit.place,outbound,returning:timing.arrival-istanbulTime(departure)-outbound,outboundKm:km,returnKm:road.totalKm-km};
}

export function compatibleScenicStops(regions:(string|null)[]){
 return regions.length<2||!!regions[0]&&regions.every(region=>region===regions[0]);
}

export function tourRequest(home:Place,stops:Place[],scenic:boolean,settings:TourSettings):RoutePlan{
 return {continuousLoop:!scenic,origin:home.label,destination:home.label,originPlace:home,destinationPlace:home,via:stops.map(p=>p.name).join(', '),viaPlaces:stops,routeStyle:scenic?'scenic':'fastest',tolls:settings.tolls};
}

const gap=(a:Place,b:Place)=>haversineKm([a.lng,a.lat],[b.lng,b.lat]);
export async function scenicTourIdeas(home:Place,hours:number,settings:TourSettings){
 const speed=settings.weatherSchedule.method==='average'?settings.weatherSchedule.averageKph||75:75;
 const radius=Math.min(50,hours*speed/2);
 return (await nearbyPlaces(home.lat!,home.lng!)).filter(p=>p.lat!=null&&p.lng!=null&&gap(home,p)>.8&&gap(home,p)<=radius)
  .sort((a,b)=>gap(home,a)-gap(home,b)).slice(0,6).map(p=>[p]);
}

const minutes=(n:number)=>n*60000;

export function closestTour<T extends {total:number}>(current:T|null,candidate:T,target:number,minimum=0){
 return candidate.total>=minimum&&candidate.total<=target&&(!current||candidate.total>current.total)?candidate:current;
}

export function nearTourTarget(total:number,target:number){
 return total<=target&&target-total<=Math.min(minutes(15),target*.15);
}

function sameTourCorridor(a:Road,b:Road){
 const aStops=a.stops.slice(1,-1),bStops=b.stops.slice(1,-1);
 return aStops.length===bStops.length&&aStops.every(stop=>bStops.some(other=>haversineKm([stop.lng,stop.lat],[other.lng,other.lat])<2));
}

// A point km away from `from` on a compass bearing.
function offset(from:{lat:number;lng:number},bearing:number,km:number){
 const angle=bearing*Math.PI/180;
 return {lat:from.lat+Math.cos(angle)*km/111,lng:from.lng+Math.sin(angle)*km/(111*Math.cos(from.lat*Math.PI/180))};
}
// Like GraphHopper's round_trip: home sits on a circle of radius r centred toward `bearing`, and the
// loop points are spread evenly around it.
function circlePoints(home:Place,bearing:number,r:number,count:number){
 const center=offset({lat:home.lat!,lng:home.lng!},bearing,r);
 return Array.from({length:count},(_,i)=>offset(center,bearing+180+(i+1)*360/(count+1),r));
}

// Points snap to tertiary-or-better roads only, so the loop does not detour into a dead-end street.
// (Tried: snapping to nearby villages via Photon. Slower and found fewer loops in Siirt and Van.)
function loopPoints(home:Place,bearing:number,r:number,count:number):Place[]{
 return circlePoints(home,bearing,r,count).map((point,i)=>({id:'tour-'+i,name:L('Tur noktası','Tour point'),label:L('Tur noktası','Tour point'),kind:'Ara durak',minRoadClass:'tertiary',...point}));
}

// Probe with U-turns allowed so a badly snapped point shows up as a spur instead of a long detour,
// then move each spurred generated point ('tour-…') back to where the spur leaves the loop
// (as the earlier APK did). A chosen place keeps its spur: the rider goes there on purpose.
async function probeLoop(home:Place,points:Place[],settings:TourSettings,scenic:boolean,onResponse:()=>void){
 for(let cut=0;cut<3;cut++){
  const request={...tourRequest(home,points,scenic,settings),continuousLoop:false};
  let raw:Road;
  try{raw=await calculateRoad(request);}catch{return null;}
  onResponse();
  const spikes=(waypointReversals(raw) as number[]).filter(i=>points[i].id.startsWith('tour-'));
  if(!spikes.length)return {raw,points,request};
  points=points.flatMap((p,i)=>{
   if(!spikes.includes(i))return [p];
   const base=spikeBase(raw,i);
   return base?[{...p,...base,minRoadClass:undefined}]:[];
  });
  if(points.length<2)return null;
 }
 return null;
}

// Round trip like GraphHopper's round_trip: home plus two points form a triangle facing one bearing.
// The radius learns from every answer, so later bearings land inside the time window.
// onFound receives the ranked list each time it grows, so the screen can show the first tour right away.
export async function findFastTour(home:Place,hours:number,settings:TourSettings,onProgress:(message:string)=>void,minHours=hours/2,onFound?:(found:{tours:TourOption[];shorter:TourOption[]})=>void){
 const target=hours*3600000,minimum=Math.min(minHours*3600000,target),aim=minimum+(target-minimum)*.6;
 const speed=settings.weatherSchedule.method==='average'?settings.weatherSchedule.averageKph||75:70;
 const restSettings={...settings,weatherSchedule:{...settings.weatherSchedule,method:'average' as const,averageKph:speed}};
 let low=0,high=hours*speed;
 for(let i=0;i<14;i++){
  const km=(low+high)/2;
  if(tourTotal({totalKm:km} as Road,restSettings)<=aim)low=km;else high=km;
 }
 const POINTS=3;
 // Loop polygon perimeter is about 5.5 radii; roads add roughly a third.
 let radius=Math.max(1,low/7.3);
 const seed=Math.floor(Math.random()*360);
 const bearings=Array.from({length:8},(_,i)=>(seed+i*135)%360);
 const options:TourOption[]=[];
 // True rings before clovers, then least retraced road, then the longest ride inside the window.
 const ranked=()=>{
  const sorted=[...options].sort((a,b)=>rank(a)-rank(b)||Math.round(a.overlap*20)-Math.round(b.overlap*20)||b.total-a.total);
  return {tours:sorted.filter(o=>o.total>=minimum).slice(0,4),shorter:sorted.filter(o=>o.total<minimum).sort((a,b)=>b.total-a.total).slice(0,3)};
 };
 let closestOver=Infinity,usableResponses=0,tries=0;
 const MAX_TRIES=14,QUICK_TRIES=5;
 for(const bearing of bearings){
  for(let attempt=0;attempt<2&&tries<MAX_TRIES;attempt++){
   tries++;
   onProgress(L('Tur rotası aranıyor… ','Searching for a tour route… ')+tries+' / '+MAX_TRIES);
   const probe=await probeLoop(home,loopPoints(home,bearing,radius,POINTS),settings,false,()=>usableResponses++);
   if(!probe)break;
   const {raw,points}=probe;
   const rough=tourTotal(raw,settings);
   // Move the radius toward the aimed duration; damped so one odd road network does not swing it.
   radius=Math.max(1,radius*Math.min(1.4,Math.max(.7,(aim/rough)**.7)));
   // A clover (passing home mid-tour) is allowed but ranked last; see `rank`.
   if(repeatsTourRoad(raw))break;
   if(rough>target){closestOver=Math.min(closestOver,rough);continue;}
   // Points moved onto the road, so the loop holds when the plan is recalculated later.
   const at=raw.stops.slice(1,-1).map(stop=>({distanceKm:stop.distanceKm}));
   const onRoad=sampleRoad(raw.geometry,35,raw.totalKm,at).points;
   const snapped=points.map((p,i)=>{const q=onRoad.find(x=>Math.abs(x.distanceKm-at[i].distanceKm)<.001)!;return {...p,lat:q.lat,lng:q.lng};});
   let request=tourRequest(home,snapped,false,settings),loop:Road|null=null;
   try{loop=await calculateRoad(request);}catch{/* the probe's loop below still serves */}
   // The through-type loop sometimes adds a U-turn the probe did not need; keep the probe's clean loop then.
   if(!loop||loop.hasUTurn||hasWaypointReversal(loop)||returnsToStartEarly(loop)&&!returnsToStartEarly(raw)||repeatsTourRoad(loop)){loop=raw;request=probe.request;}
   const route=await enrichRoad(loop);
   const total=tourTotal(route,settings);
   if(total>target){closestOver=Math.min(closestOver,total);continue;}
   const option={request,route,total,overlap:repeatedTourKm(route)/route.totalKm,clover:returnsToStartEarly(route)};
   const duplicate=options.findIndex(o=>sameTourCorridor(o.route,route));
   if(duplicate<0)options.push(option);else if(total>options[duplicate].total)options[duplicate]=option;
   onFound?.(ranked());
   if(total>=minimum)break;
  }
  // Don't keep the rider waiting: two true rings are enough; after a few tries, whatever was found will do.
  const rings=options.filter(o=>o.total>=minimum&&!o.clover).length;
  if(rings>=2||tries>=QUICK_TRIES&&options.length>0||tries>=MAX_TRIES)break;
 }
 return {...ranked(),closestOver,usableResponses};
}

export type TourOption={request:RoutePlan;route:Road;total:number;overlap:number;clover:boolean};
const rank=(o:{clover:boolean})=>o.clover?1:0;
const bearingTo=(home:Place,p:Place)=>(Math.atan2((p.lng!-home.lng!)*Math.cos(home.lat!*Math.PI/180),p.lat!-home.lat!)*180/Math.PI+360)%360;

// Discovery loop: picks one or two nearby historic or scenic places itself and rides a ring through them.
// Two places on different sides of home make the ring; a single place gets a road point beside it.
export async function findScenicTour(home:Place,settings:TourSettings,onProgress:(message:string)=>void,maxHours=6,onFound?:(tours:TourOption[])=>void){
 onProgress(L('Yakındaki tarihî ve manzaralı yerler aranıyor…','Searching historic and scenic places nearby…'));
 const places=(await nearbyPlaces(home.lat!,home.lng!)).filter(p=>p.lat!=null&&p.lng!=null&&gap(home,p)>.8&&gap(home,p)<=40)
  .sort((a,b)=>gap(home,a)-gap(home,b)).slice(0,8);
 const pairs:Place[][]=[];
 for(const [i,a] of places.entries())for(const b of places.slice(i+1)){
  const turn=Math.abs((bearingTo(home,b)-bearingTo(home,a)+540)%360-180);
  if(turn>=35&&turn<=150)pairs.push([a,b]);
 }
 const ring=(stops:Place[])=>stops.reduce((km,p,i)=>km+gap(i?stops[i-1]:home,p),0)+gap(stops.at(-1)!,home);
 pairs.sort((x,y)=>ring(x)-ring(y));
 const singles=places.slice(0,3).map(p=>[p,{id:'tour-0',name:L('Tur noktası','Tour point'),label:L('Tur noktası','Tour point'),kind:'Ara durak',minRoadClass:'tertiary',
  ...offset({lat:home.lat!,lng:home.lng!},bearingTo(home,p)+75,Math.max(1.5,gap(home,p)*.7))}]);
 const candidates=[pairs[0],singles[0],pairs[1],singles[1],pairs[2],singles[2]].filter(Boolean);
 const options:TourOption[]=[];
 const ranked=()=>[...options].sort((a,b)=>rank(a)-rank(b)||a.total-b.total).slice(0,3);
 let usableResponses=0;
 for(const [index,stops] of candidates.entries()){
  onProgress(L('Keşif turu hesaplanıyor… ','Calculating discovery tour… ')+(index+1)+' / '+candidates.length);
  const probe=await probeLoop(home,stops,settings,true,()=>usableResponses++);
  if(!probe||repeatsTourRoad(probe.raw))continue;
  const route=await enrichRoad(probe.raw);
  const total=tourTotal(route,settings);
  if(total>maxHours*3600000||options.some(o=>sameTourCorridor(o.route,route)))continue;
  options.push({request:probe.request,route,total,overlap:repeatedTourKm(route)/route.totalKm,clover:returnsToStartEarly(route)});
  onFound?.(ranked());
  if(options.filter(o=>!o.clover).length>=3)break;
 }
 return {tours:ranked(),places:places.length,usableResponses};
}

export async function scenicRegions(places:Place[]){
 const locate=await loadWeatherLocator();
 return places.map(p=>{
  if(p.lat==null||p.lng==null)return null;
  const label=locate({lat:p.lat,lng:p.lng});
  return label.includes(' / ')?label:null;
 });
}

export async function calculateTour(home:Place,stops:Place[],scenic:boolean,settings:TourSettings,budget=Infinity){
 if(scenic&&stops.length>1&&!compatibleScenicStops(await scenicRegions(stops)))throw new Error(L('Manzaralı turda duraklar aynı il ve ilçede olmalı.','Stops on a scenic tour must be in the same province and district.'));
 const orders=[stops];
 if(scenic&&stops.length>1)orders.push([...stops].reverse());
 if(scenic&&stops.length===3){
  const [a,b,c]=stops;
  orders.push([a,c,b],[b,a,c],[b,c,a],[c,a,b]);
 }
 let foundEarlyReturn=false;
 let lastError:unknown;
 let shortest: {request:RoutePlan;route:Road;total:number}|null=null;
 for(const order of orders){
  const request=tourRequest(home,order,scenic,settings);
  try{
   const route=await calculateRoute(request);
   if(returnsToStartEarly(route)){foundEarlyReturn=true;continue;}
   const total=tourTotal(route,settings);
   if(total<=budget)return {request,route,total};
   if(!shortest||total<shortest.total)shortest={request,route,total};
  }catch(error){lastError=error;}
 }
 if(shortest)return shortest;
 if(foundEarlyReturn)throw new Error(L('Bu duraklar tur bitmeden başlangıç noktasına geri götürüyor. Tek bir durak seç veya duraklardan birini çıkar.','These stops lead back to the start before the tour ends. Pick a single stop or remove one.'));
 throw lastError instanceof Error?lastError:new Error(L('Tur rotası bulunamadı.','No tour route found.'));
}
