import {fold, localPlaces} from './places';
import {haversineKm} from './route-sampling.mjs';
import {L} from './i18n.mjs';

type Point = {lat:number; lng:number};
type RawBoundary = [name:string, polygons:number[][][]];
type Polygon = {rings:number[][]; bounds:[number,number,number,number]};
type Boundary = {name:string; polygons:Polygon[]};
const provinces = localPlaces.filter(p=>p.kind==='İl'&&p.lat!=null&&p.lng!=null);
const districtNames = new Map<string,string>();
for(const place of localPlaces){
 if(place.kind==='İlçe')districtNames.set(fold(place.province+'/'+place.name),place.name);
}

function prepare(features:RawBoundary[]):Boundary[]{
 return features.map(([name,polygons])=>({name,polygons:polygons.map(rings=>{
  let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
  const outer=rings[0];
  for(let i=0;i<outer.length;i+=2){
   west=Math.min(west,outer[i]);east=Math.max(east,outer[i]);
   south=Math.min(south,outer[i+1]);north=Math.max(north,outer[i+1]);
  }
  return {rings,bounds:[west,south,east,north]};
 })}));
}

function inRing(x:number,y:number,ring:number[]){
 let inside=false;
 for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
  const yi=ring[i+1],yj=ring[j+1];
  if((yi>y)!==(yj>y)&&x<(ring[j]-ring[i])*(y-yi)/(yj-yi)+ring[i])inside=!inside;
 }
 return inside;
}

function contains(x:number,y:number,{bounds:[west,south,east,north],rings}:Polygon){
 return x>=west&&x<=east&&y>=south&&y<=north&&inRing(x,y,rings[0])&&!rings.slice(1).some(ring=>inRing(x,y,ring));
}

function edgeDistanceSquared(x:number,y:number,ring:number[],scaleX:number){
 let closest=Infinity;
 for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
  const ax=(ring[j]-x)*scaleX,ay=ring[j+1]-y;
  const dx=(ring[i]-ring[j])*scaleX,dy=ring[i+1]-ring[j+1];
  const f=Math.min(1,Math.max(0,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));
  closest=Math.min(closest,(ax+f*dx)**2+(ay+f*dy)**2);
 }
 return closest;
}

function districtName(province:string,name:string){
 const normalized=fold(name);
 const alternatives:Record<string,string>={imbros:'Gökçeada','prince islands':'Adalar',karakeceli:'Karakeçili','giresun district':'Merkez',ardahan:'Merkez'};
 const center=normalized===fold(province)||normalized.startsWith(fold(province)+' merkez');
 const candidate=alternatives[normalized]||(center?'Merkez':name);
 return districtNames.get(fold(province+'/'+candidate))||
  (normalized.endsWith(' merkez')?districtNames.get(fold(province+'/'+name.slice(0,-7))):undefined);
}

export function nearbyProvinceLabel({lat,lng}:Point){
 let name='',distance=Infinity;
 for(const province of provinces){
  const km=haversineKm([lng,lat],[province.lng,province.lat]);
  if(km<distance){name=province.name;distance=km;}
 }
 return name?name+L(' civarı',' area'):L('Konum belirlenemedi','Location unknown');
}

export function createWeatherLocator([provinceData,districtData]:RawBoundary[][]){
 const provinceBounds=prepare(provinceData),districtBounds=prepare(districtData);
 return ({lat,lng}:Point)=>{
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return L('Konum belirlenemedi','Location unknown');
  const x=lng*100000,y=lat*100000,scaleX=Math.cos(lat*Math.PI/180);
  const distance=(polygons:Polygon[])=>Math.min(...polygons.flatMap(p=>p.rings.map(r=>edgeDistanceSquared(x,y,r,scaleX))));
  const matches=provinceBounds.map(p=>({name:p.name,polygons:p.polygons.filter(g=>contains(x,y,g))})).filter(p=>p.polygons.length);
  // Leave approximately 100 m of uncertainty at simplified boundaries.
  if(matches.length===1&&distance(matches[0].polygons)>90**2){
   const {name}=matches[0];
   const districts=districtBounds.map(d=>({name:d.name,polygons:d.polygons.filter(p=>contains(x,y,p))})).filter(d=>d.polygons.length);
   const district=districts.length===1&&distance(districts[0].polygons)>90**2?districtName(name,districts[0].name):null;
   return district?name+' / '+district:name+L(' yakınları',' vicinity');
  }
  let closest=Infinity,nearest='';
  for(const province of provinceBounds){
   const gap=distance(province.polygons);
   if(gap<closest){closest=gap;nearest=province.name;}
  }
  return nearest?nearest+L(' civarı',' area'):nearbyProvinceLabel({lat,lng});
 };
}

let lookup:Promise<ReturnType<typeof createWeatherLocator>>|undefined;
export function loadWeatherLocator(){
 lookup??=fetch('/turkey-admin-2021.json',{signal:AbortSignal.timeout(8000)})
  .then(response=>{if(!response.ok)throw new Error('Boundary data unavailable');return response.json();})
  .then(data=>createWeatherLocator(data as RawBoundary[][]))
  .catch(()=>{lookup=undefined;return nearbyProvinceLabel;});
 return lookup;
}
