// Speed cameras and roadside stops (fuel, toilets, motorcycle shops) along the navigation route, from OpenStreetMap.
import {L} from '../shared/lib/i18n.mjs';
import {formatDistance,navProgress} from './navigation.mjs';

export const KINDS={get camera(){return L('Hız kamerası','Speed camera');},get fuel(){return L('Benzinlik','Fuel station');},get toilet(){return L('WC','Toilet');},get moto(){return L('Motosiklet servisi','Motorcycle service');}};
// How far off the road each kind may be; cameras must sit on the road itself.
const REACH={camera:40,fuel:400,toilet:300,moto:600};
export const COVER_M=300000;// one query covers the next 300 km; the rest is fetched as the rider gets there

// The route from fromM onward as a polyline of points every ~250 m (Overpass 'around' accepts a line).
export function routeLine(nav,fromM=0,lengthM=COVER_M){
 const pts=[];let next=fromM;
 for(let i=0;i<nav.shape.length;i++){
  const d=nav.cum[i];
  if(d<fromM)continue;
  if(d>fromM+lengthM)break;
  if(d>=next||i===nav.shape.length-1){pts.push(nav.shape[i]);next=d+250;}
 }
 return pts.map(([lng,lat])=>`${lat.toFixed(5)},${lng.toFixed(5)}`).join(',');
}

export function overpassQuery(line){
 return `[out:json][timeout:40];(
node["highway"="speed_camera"](around:80,${line});
nwr["amenity"="fuel"](around:${REACH.fuel},${line});
nwr["amenity"="toilets"](around:${REACH.toilet},${line});
nwr["shop"~"^motorcycle(_repair)?$"](around:${REACH.moto},${line});
);out center tags;`;
}

const kindOf=t=>t.highway==='speed_camera'?'camera':t.amenity==='fuel'?'fuel':t.amenity==='toilets'?'toilet':/^motorcycle/.test(t.shop||'')?'moto':null;

// Overpass elements → items placed on the route (alongM), dropping what is too far from the road.
export function placeRoadside(nav,data){
 const out=[];
 for(const e of data?.elements||[]){
  const t=e.tags||{},kind=kindOf(t),lat=e.lat??e.center?.lat,lng=e.lon??e.center?.lon;
  if(!kind||!Number.isFinite(lat)||!Number.isFinite(lng))continue;
  const p=navProgress(nav,{lat,lng},0);
  if(p.offRouteM>REACH[kind])continue;
  const maxspeed=parseInt(t.maxspeed,10);
  out.push({id:e.type+e.id,kind,lat,lng,alongM:nav.totalM-p.remainingM,name:t.name||t.brand||KINDS[kind],maxspeed:Number.isFinite(maxspeed)?maxspeed:null});
 }
 return out.sort((a,b)=>a.alongM-b.alongM);
}

// The next item of each kind ahead of the rider.
export function upcoming(items,alongM){
 const next={};
 for(const it of items)if(it.alongM>alongM&&!next[it.kind])next[it.kind]={...it,aheadM:it.alongM-alongM};
 return next;
}

// Spoken once per camera, about 500 m before it (sooner at highway speed).
export function cameraWarning(items,alongM,speedMs,spoken){
 const reach=(speedMs||0)>22?800:500;
 for(const it of items){
  if(it.kind!=='camera'||it.alongM<=alongM||spoken[it.id])continue;
  const d=it.alongM-alongM;
  if(d>reach)return null;// sorted by distance: nothing nearer
  // Cameras a few metres apart (one per lane or direction) get one warning.
  for(const o of items)if(o.kind==='camera'&&Math.abs(o.alongM-it.alongM)<150)spoken[o.id]=true;
  return L(`${formatDistance(d)} ileride hız kamerası.${it.maxspeed?` Hız sınırı ${it.maxspeed}.`:''}`,`Speed camera in ${formatDistance(d)}.${it.maxspeed?` Speed limit ${it.maxspeed}.`:''}`);
 }
 return null;
}
