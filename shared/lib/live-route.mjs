import {projectLodging} from './weather-timing.mjs';
import {sampleRoad,haversineKm} from './route-sampling.mjs';

export function reliableLocation(location, now=Date.now()){
 return location && !location.demo && Number.isFinite(location.at) && now-location.at<=120000 &&
  Number.isFinite(location.lat) && Number.isFinite(location.lng) && Number.isFinite(location.accuracy) && location.accuracy<=100;
}

/** @param {any} road @param {any} location @param {any} [previous] */
export function matchRideLocation(road,location,previous=null){
 if(!road?.geometry?.length||!reliableLocation(location))return previous;
 if(previous?.key!==road.key)previous=null;
 const match=projectLodging(road,location,previous?.distanceKm,previous?.at?Math.max(2,(location.at-previous.at)/3600000*150):null);
 const offRoad=match.gapKm>Math.max(.5,location.accuracy/500);
 const misses=offRoad?(previous?.misses||0)+1:0;
 const nearKm=offRoad&&previous?previous.distanceKm:match.distanceKm;
 return {key:road.key,distanceKm:nearKm,gapKm:match.gapKm,at:location.at,misses,deviated:misses>=2,uncertain:offRoad};
}

export function upcomingPoint(road,distanceKm,spacing=35){
 const km=Math.min(road.totalKm,distanceKm+spacing);
 return sampleRoad(road.geometry,35,road.totalKm,[{distanceKm:km}]).points.find(p=>Math.abs(p.distanceKm-km)<.001);
}

/** @param {any} ride @param {number | null} distanceKm @param {number} now @param {number | null} [overnightEnd] */
export function liveTimingAnchor(ride,distanceKm,now,overnightEnd=null){
 const current=ride.breakCurrent;
 const pauseMs=current ? Math.max(0,(current.type==='overnight'&&overnightEnd!=null?overnightEnd:current.startedAt+current.minutes*60000)-now) : 0;
 const claimed=new Set(current?.claims||[]);
 const endedClaims=new Set((ride.events||[]).filter(event=>event.type==='overnight'&&event.endedAt).flatMap(event=>event.overnightClaims||[]));
 const due=ride.pending.reduce((sum,p)=>sum+(claimed.has(p.id)||endedClaims.has(p.id)?0:p.minutes*60000),0);
 return {distanceKm,at:now,drivingMs:ride.drivingMs,pauseMs:pauseMs+due};
}

/** Remove manually planned stays that already took place during the ride. */
export function futureLodgings(ride){
 return (ride.plan.weatherSchedule?.lodgings||[]).filter(stay=>!ride.events.some(event=>
  event.type==='overnight'&&event.location&&Math.abs(event.startedAt-stay.startAt)<21600000&&
  haversineKm([event.location.lng,event.location.lat],[stay.lng,stay.lat])<8));
}
