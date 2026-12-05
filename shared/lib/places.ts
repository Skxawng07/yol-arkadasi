import dataset from './data/turkey-places.json';
import {L} from './i18n.mjs';
export type Place={id:string;name:string;label:string;province?:string;kind:string;lat?:number;lng?:number;osmUrl?:string;distanceKm?:number;gapKm?:number;minRoadClass?:string};
export const placeCoverage={provinces:dataset.provinceCount,districts:dataset.districtCount};
export const localPlaces:Place[]=dataset.places;
const foldRaw=(s:string)=>s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/[^a-z0-9]+/g,' ').trim();
// Cached: place search folds ~1000 place labels per keystroke, which freezes slow phones.
const folded=new Map<string,string>();
export const fold=(s:string)=>{let v=folded.get(s);if(v===undefined){v=foldRaw(s);if(folded.size>20000)folded.clear();folded.set(s,v);}return v;};
const searches=new Map<string,{at:number;places:Place[]}>();
export function localMatches(query:string,limit=12){
 const q=fold(query),tokens=q.split(' ').filter(Boolean);
 return localPlaces.filter(p=>tokens.every(t=>fold(p.label).includes(t))).sort((a,b)=>{
  const score=(p:Place)=>fold(p.name)===q?0:fold(p.name).startsWith(q)?1:fold(p.label).startsWith(q)?2:3;
  return score(a)-score(b)||(a.kind==='İl'?-1:0)-(b.kind==='İl'?-1:0)||a.label.localeCompare(b.label,'tr');
 }).slice(0,limit);
}
export function exactLocal(query:string):Place|undefined {
 const q=fold(query);
 const label=localPlaces.find(p=>fold(p.label)===q);if(label)return label;
 const matches=localPlaces.filter(p=>fold(p.name)===q);return matches.length===1?matches[0]:undefined;
}
const KINDS:Record<string,string>={viewpoint:'Manzara noktası',museum:'Müze',fuel:'Akaryakıt',restaurant:'Restoran',fast_food:'Restoran',cafe:'Kafe',hotel:'Otel',motel:'Otel',guest_house:'Pansiyon',hostel:'Pansiyon',camp_site:'Kamp alanı',hospital:'Hastane',clinic:'Sağlık',pharmacy:'Eczane',police:'Polis',parking:'Otopark',supermarket:'Market',mall:'AVM',motorcycle:'Motosiklet',car_repair:'Oto servis',bank:'Banka',university:'Üniversite',school:'Okul',place_of_worship:'İbadet yeri',attraction:'Gezilecek yer',beach:'Plaj',park:'Park',aerodrome:'Havalimanı',bus_station:'Otogar',station:'İstasyon',ferry_terminal:'İskele'};
// Kinds stay Turkish in the data (code compares them); this is only for display.
const KIND_EN:Record<string,string>={'Manzara noktası':'Viewpoint','Müze':'Museum','Akaryakıt':'Fuel','Restoran':'Restaurant','Kafe':'Cafe','Otel':'Hotel','Pansiyon':'Guest house','Kamp alanı':'Campsite','Hastane':'Hospital','Sağlık':'Health','Eczane':'Pharmacy','Polis':'Police','Otopark':'Parking','Market':'Supermarket','AVM':'Mall','Motosiklet':'Motorcycle','Oto servis':'Car repair','Banka':'Bank','Üniversite':'University','Okul':'School','İbadet yeri':'Place of worship','Gezilecek yer':'Attraction','Plaj':'Beach','Park':'Park','Havalimanı':'Airport','Otogar':'Bus station','İstasyon':'Station','İskele':'Ferry pier','Adres':'Address','Tarihî yer':'Historic place','Yerleşim':'Settlement','Yol':'Road','Mağaza':'Shop','İşletme':'Business','Önemli yer':'Notable place','İl':'Province','İlçe':'District','Konaklama':'Overnight stay','Ara durak':'Stop','Konum':'Location','Tur başlangıcı':'Tour start'};
export const kindLabel=(kind:string)=>L(kind,KIND_EN[kind]||kind);
export function photonPlaces(data:any):Place[]{
 return (data.features||[]).flatMap((f:any)=>{
  const p=f.properties||{},coords=f.geometry?.coordinates;
  // A bare address (street and house number) has no name of its own.
  const name=p.name||(p.housenumber&&p.street?p.street+' No:'+p.housenumber:'');
  if(String(p.countrycode).toUpperCase()!=='TR'||!name||!Array.isArray(coords)||!Number.isFinite(coords[0])||!Number.isFinite(coords[1]))return [];
  const kind=!p.name?'Adres':p.osm_key==='historic'?'Tarihî yer':KINDS[p.osm_value]||(p.osm_key==='place'?'Yerleşim':p.osm_key==='highway'?'Yol':p.osm_key==='shop'?'Mağaza':p.osm_key==='amenity'||p.osm_key==='tourism'?'İşletme':'Önemli yer');
  const province=p.state||p.county||p.city||'',town=p.district||p.city;
  const location=[p.name&&p.street&&p.street!==name?p.street:'',town&&town!==name&&town!==province?town:'',province].filter(Boolean).join(' / ');
  return [{id:'osm-'+p.osm_type+'-'+p.osm_id,name,label:name+(location?' · '+location:''),province,kind,lat:coords[1],lng:coords[0],osmUrl:'https://www.openstreetmap.org/'+({N:'node',W:'way',R:'relation'} as any)[p.osm_type]+'/'+p.osm_id}];
 });
}
async function provider(url:string){const r=await fetch(url,{headers:{'Accept-Language':'tr-TR,tr;q=0.9'},signal:AbortSignal.timeout(14000)});if(!r.ok)throw new Error(L('Harita araması şu anda alınamıyor.','Map search is unavailable right now.'));return r.json();}
// near: the user's position, so nearby shops and streets rank first, as in map apps.
export async function searchRemotePlaces(query:string,near?:{lat:number;lng:number}|null):Promise<Place[]>{
 const bias=near?{lat:near.lat.toFixed(2),lon:near.lng.toFixed(2)}:null;
 const key=fold(query)+(bias?'@'+bias.lat+','+bias.lon:''),cached=searches.get(key);if(cached&&Date.now()-cached.at<1200000)return cached.places;
 if(fold(query).length<3)return [];
 const data=await provider('https://photon.komoot.io/api/?'+new URLSearchParams({q:query,countrycode:'TR',limit:'15',...bias}));
 const places=photonPlaces(data);if(searches.size>=150)searches.delete(searches.keys().next().value!);searches.set(key,{at:Date.now(),places});return places;
}
export async function searchPlaces(query:string,near?:{lat:number;lng:number}|null){
 try{return await searchRemotePlaces(query,near);}catch{const r=await fetch('/api/places?'+new URLSearchParams({q:query}),{signal:AbortSignal.timeout(16000)});if(!r.ok)throw new Error(L('Önemli yerler alınamadı. İl ve ilçe listesini kullanabilir veya yeniden deneyebilirsin.','Notable places could not be loaded. Use the province and district list or try again.'));return (await r.json() as any).places as Place[];}
}
const resolved=new Map<string,Place>();
export async function resolveSelection(place:Place):Promise<Place&{lat:number;lng:number}>{
 if(Number.isFinite(place.lat)&&Number.isFinite(place.lng))return place as Place&{lat:number;lng:number};
 const local=exactLocal(place.label);if(local&&Number.isFinite(local.lat)&&Number.isFinite(local.lng))return {...place,lat:local.lat!,lng:local.lng!};
 const cached=resolved.get(place.id);if(cached)return cached as Place&{lat:number;lng:number};
 const query=place.name==='Merkez'?place.province||place.name:place.name+' '+(place.province||'');
 let found:Place|undefined;
 try{const matches=await searchRemotePlaces(query);found=matches.find(p=>fold(p.name)===fold(place.name)&&(place.province?fold(p.province||'').includes(fold(place.province)):true));if(!found&&place.name==='Merkez')found=matches.find(p=>fold(p.name)===fold(place.province||''));}catch{}
 if(!found){
  const data:any=await provider('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:place.name==='Merkez'?place.province||place.name:place.name,count:'10',language:'tr',format:'json',countryCode:'TR'}));
  const v=data.results?.find((p:any)=>p.country_code==='TR'&&(!place.province||fold(p.admin1||'').includes(fold(place.province)))&&fold(p.name)===fold(place.name==='Merkez'?place.province||place.name:place.name));
  if(v)found={...place,lat:v.latitude,lng:v.longitude};
 }
 if(!found)throw new Error(place.label+L(': Konum doğrulanamadı. Harita aramasından bir sonuç seç.',': Location could not be verified. Pick a result from the map search.'));
 const result={...place,lat:found.lat!,lng:found.lng!};resolved.set(place.id,result);return result;
}
export async function resolveNamedPlace(query:string){
 const local=exactLocal(query);if(local)return resolveSelection(local);
 const same=localPlaces.filter(p=>fold(p.name)===fold(query));
 if(same.length>1)throw new Error(L('Bu isim birden fazla ilde var. Arama listesinden iliyle birlikte seç.','This name exists in more than one province. Pick it with its province from the search list.'));
 const matches=await searchRemotePlaces(query);
 if(!matches.length)throw new Error(query+L(': Türkiye içinde yer bulunamadı.',': No place found in Türkiye.'));
 const best=matches.find(p=>fold(p.label)===fold(query))||matches.find(p=>fold(p.name)===fold(query))||matches[0];
 return resolveSelection(best);
}
export async function nearbyPlaces(lat:number,lng:number):Promise<Place[]>{
 const key='near:'+lat.toFixed(2)+','+lng.toFixed(2),cached=searches.get(key);if(cached&&Date.now()-cached.at<1800000)return cached.places;
 const p=new URLSearchParams({lat:String(lat),lon:String(lng),radius:'50',limit:'12'});
 p.append('osm_tag','historic');p.append('osm_tag','tourism:viewpoint');p.append('osm_tag','tourism:attraction');
 const places=photonPlaces(await provider('https://photon.komoot.io/reverse?'+p));
 if(searches.size>=150)searches.delete(searches.keys().next().value!);
 searches.set(key,{at:Date.now(),places});return places;
}
