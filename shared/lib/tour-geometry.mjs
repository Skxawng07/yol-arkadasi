import {haversineKm,sampleRoad} from './route-sampling.mjs';

export function returnsToStartEarly(road){
 const points=road.geometry;
 if(!points||points.length<3)return false;
 const home=points[0];
 const earlyRadius=.07, outerRadius=.30;
 let left=false, returned=false;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  const aGap=haversineKm(home,a),bGap=haversineKm(home,b);
  // Test the nearest point on the segment too: the route may pass home between vertices.
  const cos=Math.cos(home[1]*Math.PI/180);
  const x=(a[0]-home[0])*cos,y=a[1]-home[1],dx=(b[0]-a[0])*cos,dy=b[1]-a[1];
  const f=Math.max(0,Math.min(1,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
  const near=haversineKm(home,[a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);
  if(left&&(aGap<=earlyRadius||near<=earlyRadius))returned=true;
  if(returned&&bGap>=outerRadius)return true;
  if(bGap>=outerRadius)left=true;
 }
 return false;
}

/** Prefer the actual travel time of each leg when the speed profile is faster. */
export function withRoadTimeFloor(road,profile){
 const stops=road.stops;
 if(!stops||stops.length<2||!(road.durationSeconds>0))return profile;
 const distances=[0],times=[0],original=[0];
 const steps=[];
 for(let i=1;i<stops.length;i++){
  const start=stops[i-1],end=stops[i];
  const km=i===stops.length-1?road.totalKm:Math.min(road.totalKm,end.distanceKm);
  const calculated=profile.secondsAt(km)-original[original.length-1];
  const providerTime=(i===stops.length-1?road.durationSeconds:end.elapsedSeconds)-start.elapsedSeconds;
  if(!Number.isFinite(providerTime)||km<=distances[distances.length-1])return profile;
  distances.push(km);
  original.push(profile.secondsAt(km));
  times.push(times[times.length-1]+Math.max(calculated,providerTime));
  steps.push(calculated);
 }
 const find=(values,value)=>{
  const index=values.findIndex(end=>value<=end);
  return index<=0?index===0?1:values.length-1:index;
 };
 const secondsAt=km=>{
  const i=find(distances,km);
  const fraction=steps[i-1]>0?(profile.secondsAt(km)-original[i-1])/steps[i-1]:0;
  return times[i-1]+Math.max(0,Math.min(1,fraction))*(times[i]-times[i-1]);
 };
 const kmAt=sec=>{
  const i=find(times,sec);
  const fraction=(sec-times[i-1])/(times[i]-times[i-1]||1);
  return profile.kmAt(original[i-1]+Math.max(0,Math.min(1,fraction))*steps[i-1]);
 };
 return {...profile,totalSeconds:times[times.length-1],secondsAt,kmAt};
}

/** A short common access road is fine; reject routes that mostly retrace earlier roads. */
// 25%, as in the earlier APK's detour check: small towns often have one shared road in and out.
export function repeatsTourRoad(road){
 const km=repeatedTourKm(road);
 return !(km>=0)||km>road.totalKm*.25;
}

/** Kilometres driven back over a road already used earlier in the loop; NaN without geometry. */
export function repeatedTourKm(road){
 const {geometry,totalKm}=road;
 if(!geometry||geometry.length<3||!(totalKm>0))return NaN;
 const spacing=totalKm>150?1:.25;
 const {points}=sampleRoad(geometry,spacing,totalKm);
 const cos=Math.cos(geometry[0][1]*Math.PI/180);
 const flat=points.map(p=>[(p.lng-geometry[0][0])*111*cos,(p.lat-geometry[0][1])*111]);
 let repeated=0;
 for(let i=1;i<flat.length;i++){
  const [x,y]=flat[i], [px,py]=flat[i-1];
  const currentLength=Math.hypot(x-px,y-py);
  for(let j=1;j<i-1;j++){
   const [ax,ay]=flat[j-1], [bx,by]=flat[j];
   const dx=bx-ax,dy=by-ay;
   if((x-px)*dx+(y-py)*dy>=-.7*currentLength*Math.hypot(dx,dy))continue;
   const f=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
   if(Math.hypot(x-ax-f*dx,y-ay-f*dy)>.075)continue;
   repeated+=points[i].distanceKm-points[i-1].distanceKm;
   break;
  }
 }
 // Repeated distance is counted on the return traversal only.
 return repeated;
}

/** Detect short out-and-back spurs around a forced waypoint, even on a long loop. */
export function hasWaypointReversal(road){
 return waypointReversals(road).length>0;
}

/** Indexes (into the via stops) of waypoints the route reaches and leaves the way it came. */
export function waypointReversals(road){
 const stops=road.stops?.slice(1,-1)||[];
 if(!stops.length||!road.geometry?.length)return [];
 const distances=stops.flatMap(stop=>[-.18,-.09,0,.09,.18].map(offset=>({distanceKm:stop.distanceKm+offset})));
 const {points}=sampleRoad(road.geometry,35,road.totalKm,distances);
 return stops.flatMap((stop,index)=>{
  if(stop.distanceKm<.18||stop.distanceKm>road.totalKm-.18)return [];
  const nearby=offset=>points.find(p=>Math.abs(p.distanceKm-stop.distanceKm-offset)<.001);
  return [.09,.18].some(offset=>{
   const a=nearby(-offset),b=nearby(offset);
   return a&&b&&haversineKm([a.lng,a.lat],[b.lng,b.lat])<offset*.45;
  })?[index]:[];
 });
}

/** Where an out-and-back spur to via stop `index` leaves the loop: the last point the route passes
 * both going in and coming out. Moving the stop there keeps the loop and drops the spur. */
export function spikeBase(road,index,maxKm=15){
 const stop=road.stops?.[index+1];
 if(!stop||!road.geometry?.length)return null;
 const offsets=[];
 for(let s=.1;s<=maxKm;s+=.1)offsets.push(+s.toFixed(1));
 const at=offsets.flatMap(s=>[{distanceKm:stop.distanceKm-s},{distanceKm:stop.distanceKm+s}]);
 const {points}=sampleRoad(road.geometry,35,road.totalKm,at);
 const near=km=>points.find(p=>Math.abs(p.distanceKm-km)<.001);
 let base=null,misses=0;
 for(const s of offsets){
  if(stop.distanceKm-s<=0||stop.distanceKm+s>=road.totalKm)break;
  const a=near(stop.distanceKm-s),b=near(stop.distanceKm+s);
  if(a&&b&&haversineKm([a.lng,a.lat],[b.lng,b.lat])<.08){base=a;misses=0;}
  else if(++misses>2)break;
 }
 return base&&{lat:base.lat,lng:base.lng};
}
