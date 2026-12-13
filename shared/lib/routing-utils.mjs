import {L} from './i18n.mjs';
export function routeKey(plan) {
 const base=[plan.origin.trim(),plan.via.split(',').map(v=>v.trim()).filter(Boolean),plan.destination.trim(),plan.tolls||'allow',plan.routeStyle||'shortest'];
 const point=p=>p?[p.id,p.label,p.lat??null,p.lng??null]:null;
 if(plan.originPlace||plan.destinationPlace||plan.viaPlaces||(plan.routeStyle==='scenic'&&plan.selectedStops?.length))base.push([point(plan.originPlace),point(plan.destinationPlace),plan.viaPlaces?.map(point)??null,plan.routeStyle==='scenic'?(plan.selectedStops||[]).map(point):[]]);
 if(plan.lodgingStops?.length)base.push(plan.lodgingStops.map(point));
 if(plan.continuousLoop)base.push("continuous-loop");
 return JSON.stringify(base);
}
export function costingOptions(tolls='allow',style='shortest') {
 return {shortest:style==='shortest',use_distance:style==='shortest'?1:0,use_tolls:tolls==='avoid'?0:1,exclude_tolls:tolls==='avoid',toll_booth_cost:tolls==='avoid'?36000:15,toll_booth_penalty:tolls==='avoid'?36000:0,use_highways:style==='scenic'?0.2:1,use_ferry:0,exclude_unpaved:true};
}
export function routeRequest(plan) {
 const {origin,destination,via,tolls,routeStyle,originPlace,destinationPlace,viaPlaces,selectedStops,lodgingStops,continuousLoop}=plan;
 return {origin,destination,via,tolls,routeStyle,originPlace,destinationPlace,viaPlaces,selectedStops,lodgingStops,continuousLoop};
}
export function decodePolyline(encoded) {
 let i=0,lat=0,lng=0;const points=[];
 const read=()=>{let b,shift=0,value=0;do{if(i>=encoded.length||shift>30)throw new Error(L('Yol çizgisi geçersiz.','The road line is invalid.'));b=encoded.charCodeAt(i++)-63;value|=(b&31)<<shift;shift+=5;}while(b>=32);return value&1?~(value>>1):value>>1;};
 while(i<encoded.length){lat+=read();lng+=read();points.push([lng/1e6,lat/1e6]);}
 return points;
}
export function elapsedSecondsAt(route,km) {
 const stops=route.stops;
 for(let i=1;i<stops.length;i++)if(km<=stops[i].distanceKm){const a=stops[i-1],b=stops[i];const span=b.distanceKm-a.distanceKm;return a.elapsedSeconds+(b.elapsedSeconds-a.elapsedSeconds)*(span?(km-a.distanceKm)/span:0);}
 return route.durationSeconds;
}
