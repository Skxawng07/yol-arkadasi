import {resolveNamedPlace,resolveSelection,nearbyPlaces,type Place} from './places';
import {sampleRoad,haversineKm} from './route-sampling.mjs';
import {roadSections} from './road-profile.mjs';
import {projectLodging} from './weather-timing.mjs';
import {costingOptions,decodePolyline,routeKey,routeRequest} from './routing-utils.mjs';
import {L} from './i18n.mjs';

export type RoutePlan={continuousLoop?:boolean;origin:string;destination:string;via:string;tolls?:'allow'|'avoid';routeStyle?:'shortest'|'fastest'|'scenic';originPlace?:Place|null;destinationPlace?:Place|null;viaPlaces?:Place[];selectedStops?:Place[];lodgingStops?:Place[]};
export type RouteStop={place:string;lat:number;lng:number;distanceKm:number;elapsedSeconds:number;kind?:string;osmUrl?:string};
export type Road={key:string;geometry:number[][];totalKm:number;durationSeconds:number;stops:RouteStop[];hasToll:boolean;source:string;fetchedAt:number;notices:string[];hasUTurn?:boolean;sections?:ReturnType<typeof roadSections>;encodedLegs?:{shape:string;length:number}[]};
const cache=new Map<string,Road>();
async function json(url:string,options:RequestInit={}) {
 const timeout=AbortSignal.timeout(30000),signal=options.signal?(typeof AbortSignal.any==='function'?AbortSignal.any([options.signal,timeout]):options.signal):timeout;
 const r=await fetch(url,{...options,signal}),d:any=await r.json();
 if(!r.ok)throw new Error(d.error||d.message||L('Rota kaynağına ulaşılamadı.','Could not reach the routing service.'));
 return d;
}
let routeQueue:Promise<void>=Promise.resolve(),nextRouteAt=0;
function checkAbort(signal?:AbortSignal){if(signal?.aborted)throw new DOMException(L('Hesaplama iptal edildi.','Calculation cancelled.'),'AbortError');}
function waitForRoute(ms:number,signal?:AbortSignal){return new Promise<void>((resolve,reject)=>{checkAbort(signal);const abort=()=>{clearTimeout(timer);reject(new DOMException(L('Hesaplama iptal edildi.','Calculation cancelled.'),'AbortError'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);signal?.addEventListener('abort',abort,{once:true});});}
function queuedRoute<T>(action:()=>Promise<T>,signal?:AbortSignal){
 const result=routeQueue.then(async()=>{checkAbort(signal);await waitForRoute(Math.max(0,nextRouteAt-Date.now()),signal);checkAbort(signal);nextRouteAt=Date.now()+1100;return action();});
 routeQueue=result.then(()=>{},()=>{});return result;
}
async function requestRoute(places:any[],plan:RoutePlan,signal?:AbortSignal):Promise<Road> {
 const input=(roadClass?:string)=>({locations:places.map((p,i)=>({lat:p.lat,lon:p.lng,type:plan.continuousLoop&&i>0&&i<places.length-1?'break_through':'break',...(p.minRoadClass||roadClass?{search_filter:{min_road_class:p.minRoadClass||roadClass}}:{})})),costing:'auto',costing_options:{auto:costingOptions(plan.tolls,plan.routeStyle)},units:'kilometers',language:'en-US',directions_type:plan.continuousLoop?'maneuvers':'none'});
 const ask=(roadClass?:string)=>queuedRoute(()=>json('https://valhalla1.openstreetmap.de/route?'+new URLSearchParams({json:JSON.stringify(input(roadClass))}),{headers:{'X-Client-Id':'yol-arkadasi'},signal}),signal);
 // The nearest road can be a track that joins no other road; then ask once more from the nearest public road.
 const noPath=(e:any)=>/^No path could be found/.test(e?.message);
 const data=await ask().catch(e=>{if(!noPath(e))throw e;return ask('residential').catch(again=>{throw noPath(again)?new Error(L('Bu noktalar arasında araç yolu bulunamadı. Başka bir nokta seç.','No road was found between these points. Pick another point.')):again;});});
 const trip=data.trip;
 if(trip?.status!==0||!trip.summary?.length||!trip.legs?.length)throw new Error(L('Seçilen tercihlerle güzergâh bulunamadı.','No route found with the chosen preferences.'));
 const tollKnown=typeof trip.summary.has_toll==='boolean'||trip.legs.every((l:any)=>typeof l.summary?.has_toll==='boolean');
 const hasToll=trip.summary.has_toll===true||trip.legs.some((l:any)=>l.summary.has_toll===true);
 if(plan.tolls==='avoid'&&(!tollKnown||hasToll))throw new Error(L('Ücretsiz güzergâh doğrulanamadı. Başka duraklar seç veya ücretli geçişe izin ver.','A toll-free route could not be confirmed. Pick other stops or allow tolls.'));
 const hasUTurn=plan.continuousLoop?trip.legs.some((leg:any)=>leg.maneuvers?.some((m:any)=>m.type===12||m.type===13)):undefined;
 const geometry:number[][]=[];
 const legEndpoints:number[][]=[];
 for(const leg of trip.legs){
  const points=decodePolyline(leg.shape);
  geometry.push(...(geometry.length?points.slice(1):points));
  legEndpoints.push(points.at(-1)??[]);
 }
 // Keep the stored snapshot bounded while retaining the road's course.
 const stride=Math.max(1,Math.ceil(geometry.length/8000));
 const reduced=geometry.filter((_,i)=>i%stride===0||i===geometry.length-1);
 let distanceKm=0,elapsedSeconds=0;
 const stops=places.map((p,i)=>{if(i){distanceKm+=trip.legs[i-1].summary.length;elapsedSeconds+=trip.legs[i-1].summary.time;}const [lng,lat]=plan.continuousLoop&&i>0&&i<places.length-1?legEndpoints[i-1]:[];return {...p,lat:lat??p.lat,lng:lng??p.lng,place:p.place||p.label||p.name,distanceKm,elapsedSeconds};});
 return {key:routeKey(plan),geometry:reduced,totalKm:trip.summary.length,durationSeconds:trip.summary.time,stops,hasToll,hasUTurn,source:'Valhalla · OpenStreetMap',fetchedAt:Date.now(),notices:[],encodedLegs:trip.legs.map((leg:any)=>({shape:leg.shape,length:leg.summary.length}))};
}
async function manualPlaces(plan:RoutePlan){
 const origin=plan.originPlace&&plan.originPlace.label===plan.origin?resolveSelection(plan.originPlace):resolveNamedPlace(plan.origin);
 const destination=plan.destinationPlace&&plan.destinationPlace.label===plan.destination?resolveSelection(plan.destinationPlace):resolveNamedPlace(plan.destination);
 const via=plan.viaPlaces?plan.viaPlaces.map(resolveSelection):plan.via.split(',').map(v=>v.trim()).filter(Boolean).slice(0,3).map(resolveNamedPlace);
 return Promise.all([origin,...via,destination]);
}
const positionOnRoad=(road:Road,place:Place)=>projectLodging(road,place);
const provider='https://valhalla1.openstreetmap.de/';
const enriched=new Map<string,Road>();
export async function enrichRoad(road:Road):Promise<Road> {
 const cached=enriched.get(road.key);
 if(cached?.fetchedAt===road.fetchedAt)return cached;
 const {encodedLegs,...snapshot}=road;
 if(!encodedLegs?.length)return snapshot;
 let offset=0;
 const sections:NonNullable<Road['sections']>=[];
 for(const leg of encodedLegs){
  let matched:ReturnType<typeof roadSections>=[];
  if(leg.shape.length<=60000){
   try {
    const input={encoded_polyline:leg.shape,shape_match:'edge_walk',costing:'auto',units:'kilometers',filters:{action:'include',attributes:['edge.length','edge.road_class','edge.use','edge.traversability','edge.speed_limit','edge.density']}};
    const data=await queuedRoute(()=>json(provider+'trace_attributes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(6000)}));
    if(Array.isArray(data.edges))matched=roadSections(data.edges,leg.length);
   } catch { /* the speed planner labels missing coverage as estimated */ }
  }
  sections.push(...(matched.length?matched:[{endKm:leg.length,kind:'unknown',speed:70,limit:0}]).map(section=>({...section,endKm:section.endKm+offset})));
  offset+=leg.length;
 }
 const result={...snapshot,sections};
 if(enriched.size>=30)enriched.delete(enriched.keys().next().value!);
 if(sections.some(s=>s.limit>0))enriched.set(road.key,result);
 return result;
}
export async function calculateRoad(plan:RoutePlan,signal?:AbortSignal):Promise<Road> {
 checkAbort(signal);
 const key=routeKey(plan),saved=cache.get(key);
 if(saved&&Date.now()-saved.fetchedAt<1800000)return saved;
 const selected=plan.routeStyle==='scenic'?(plan.selectedStops||[]).slice(0,3):[];
 let road:Road;
 const extra=[...selected,...(plan.lodgingStops||[])];
 if(extra.length){
  road=await calculateRoad({...plan,selectedStops:[],lodgingStops:[]},signal);
  const resolved=await Promise.all(extra.map(resolveSelection));
  const ordered=[road.stops[0],...[
   ...road.stops.slice(1,-1),
   ...resolved.map(p=>({...p,...projectLodging(road,p,p.distanceKm,8)})),
  ].sort((a,b)=>a.distanceKm-b.distanceKm),road.stops.at(-1)!];
  road=await requestRoute(ordered,plan,signal);
  road.notices.push(L('Seçtiğin ziyaret noktaları rotaya eklendi. Ziyaret süreleri sürüş süresine dahil değildir.','Your chosen places were added to the route. Visit times are not included in riding time.'));
 }else road=await requestRoute(await manualPlaces(plan),plan,signal);
 checkAbort(signal);
 if(cache.size>=60)cache.delete(cache.keys().next().value!);
 cache.set(key,road);return road;
}
const suggestionsCache=new Map<string,{at:number;value:any}>();
export async function suggestStops(plan:RoutePlan){
 if(plan.routeStyle!=='scenic')return {places:[],road:null,warning:''};
 const base={...plan,selectedStops:[]},key=routeKey(base),saved=suggestionsCache.get(key);
 if(saved&&Date.now()-saved.at<600000)return saved.value;
 const road=await calculateRoad(base);
 const samples=sampleRoad(road.geometry,35,road.totalKm).points;
 const count=Math.min(9,Math.max(2,Math.ceil(road.totalKm/100)+1));
 const indices=Array.from({length:count},(_,i)=>Math.round((samples.length-1)*i/(count-1)));
 const anchors=[...new Set(indices)].map(i=>samples[i]);
 const results=await Promise.allSettled(anchors.map(p=>nearbyPlaces(p.lat,p.lng)));
 const unique=new Map<string,Place>();
 for(const r of results)if(r.status==='fulfilled')for(const p of r.value)unique.set(p.id,p);
 const used=road.stops;
 const places=[...unique.values()].filter(p=>!used.some(u=>haversineKm([p.lng!,p.lat!],[u.lng,u.lat])<.5)).map(p=>({...p,...positionOnRoad(road,p)})).filter(p=>p.gapKm<=30).sort((a,b)=>a.gapKm-b.gapKm).slice(0,12).sort((a,b)=>a.distanceKm-b.distanceKm);
 const failed=results.filter(r=>r.status==='rejected').length;
 const warning=failed?(places.length?L('Bazı bölgelerdeki yerler alınamadı. Gösterilenler arasından seçebilir veya yeniden deneyebilirsin.','Places in some areas could not be loaded. Pick from those shown or try again.'):L('Yer önerileri şu anda alınamadı. Yeniden dene veya arama alanından kendi durağını ekle.','Place suggestions could not be loaded right now. Try again or add your own stop from search.')):(places.length?'':L('Bu güzergâh çevresinde uygun kayıtlı yer bulunamadı. Arama alanından kendi durağını ekleyebilirsin.','No suitable places found along this route. You can add your own stop from search.'));
 const value={places,road:{...road,encodedLegs:undefined},warning};
 if(!failed){if(suggestionsCache.size>=30)suggestionsCache.delete(suggestionsCache.keys().next().value!);suggestionsCache.set(key,{at:Date.now(),value});}
 return value;
}
export async function stopSuggestions(plan:RoutePlan){
 try{const result=await suggestStops(plan);if(!result.places.length&&result.warning.includes(L('alınamadı','could not be loaded')))throw new Error(result.warning);return result;}catch{
  const r=await fetch('/api/stop-suggestions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(routeRequest(plan)),signal:AbortSignal.timeout(35000)});
  const data:any=await r.json();if(!r.ok)throw new Error(data.error||L('Duraklar alınamadı.','Stops could not be loaded.'));return data;
 }
}
export async function calculateRoute(plan:RoutePlan):Promise<Road> {
 try{return await enrichRoad(await calculateRoad(plan));}catch(browserError){
  // The phone app has no /api server; keep the real routing error there.
  if(typeof document==='undefined')throw browserError;
  try{return await json('/api/weather-route',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(routeRequest(plan))});}
  catch(serverError){throw new Error((serverError as Error).message||(browserError as Error).message);}
 }
}

export async function calculateContinuation(plan:RoutePlan & {route:Road}, location:{lat:number;lng:number}, nextStop:number){
 const stops=plan.route.stops;
 const toPlace=(p:{place:string;lat:number;lng:number},i:number)=>({
  id:'remaining-'+i,name:p.place,label:p.place,kind:'Ara durak',lat:p.lat,lng:p.lng,
 });
 const remaining=stops.slice(1,-1).slice(nextStop).map(toPlace);
 const originPlace={id:'current-location',name:L('Mevcut konum','Current location'),label:L('Mevcut konum','Current location'),kind:'Konum',lat:location.lat,lng:location.lng};
 const destinationPlace=toPlace(stops.at(-1)!,stops.length);
 const next={...plan,continuousLoop:false,origin:originPlace.label,originPlace,destination:destinationPlace.label,destinationPlace,via:remaining.map(p=>p.name).join(', ').slice(0,900),viaPlaces:remaining,selectedStops:[],lodgingStops:[]};
 return {...next,route:await calculateRoute(next)};
}
