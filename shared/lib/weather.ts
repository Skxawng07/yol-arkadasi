import {resolveNamedPlace} from './places';
import {L} from './i18n.mjs';

export type WeatherPoint = {place:string;lat:number;lng:number;distanceKm?:number;at?:string};
const forecasts = new Map<string,{at:number;value:any}>();
async function json(url:string,options:RequestInit={}) {
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(20000)});
 const data:any=await r.json();
 if(!r.ok)throw new Error(data.error||data.reason||L('Veri kaynağına ulaşılamadı.','Could not reach the data source.'));
 return data;
}
export async function resolvePlace(place:string):Promise<WeatherPoint> {
 const result=await resolveNamedPlace(place);return {place,lat:result.lat,lng:result.lng};
}
export function forecastFromData(point:WeatherPoint,data:any,target:number) {
 const h=data?.hourly;
 if(!Array.isArray(h?.time)||!h.time.length)throw new Error(L('Bu noktada tahmin verisi yok.','No forecast data for this point.'));
 let i=0;for(let j=1;j<h.time.length;j++)if(Math.abs(h.time[j]*1000-target)<Math.abs(h.time[i]*1000-target))i=j;
 if(Math.abs(h.time[i]*1000-target)>3600000)throw new Error(L('Geçiş saati tahmin aralığının dışında.','The pass time is outside the forecast range.'));
 const hours=h.time.slice(i,i+5).map((t:number,k:number)=>({time:t*1000,temp:h.temperature_2m?.[i+k],rain:h.precipitation?.[i+k],prob:h.precipitation_probability?.[i+k],wind:h.wind_speed_10m?.[i+k],gust:h.wind_gusts_10m?.[i+k],code:h.weather_code?.[i+k],snow:h.snowfall?.[i+k]}));
 if(hours[0].temp==null)throw new Error(L('Bu noktada sıcaklık tahmini bulunmuyor.','No temperature forecast for this point.'));
 return {...point,label:point.lat.toFixed(4)+', '+point.lng.toFixed(4),coords:[point.lat,point.lng],hours,fetchedAt:Date.now(),model:'ECMWF IFS · Open-Meteo'};
}
export async function forecastBatch(points:WeatherPoint[]) {
 const results:any[]=new Array(points.length),missing:{p:WeatherPoint;i:number;key:string;target:number}[]=[];
 points.forEach((p,i)=>{
  const target=new Date(p.at||Date.now()).getTime();
  if(!Number.isFinite(target)||target<Date.now()-3600000||target>Date.now()+14*86400000){results[i]={...p,error:L('Bu tarih canlı tahmin aralığı dışında. Yola çıkmadan yeniden kontrol et.','This date is outside the live forecast range. Check again before setting off.')};return;}
  const key=p.lat.toFixed(4)+','+p.lng.toFixed(4)+','+Math.round(target/3600000);
  const cached=forecasts.get(key);
  if(cached&&Date.now()-cached.at<300000)results[i]={...cached.value,...p};else missing.push({p,i,key,target});
 });
 if(!missing.length)return results;
 const earliest=Math.min(...missing.map(v=>v.target)),latest=Math.max(...missing.map(v=>v.target));
 const localDate=(v:number)=>new Date(v+3*3600000).toISOString().slice(0,10);
 // Each point keeps 5 hours, so an evening request needs the next day too.
 const params=new URLSearchParams({latitude:missing.map(v=>v.p.lat.toFixed(5)).join(','),longitude:missing.map(v=>v.p.lng.toFixed(5)).join(','),hourly:'temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,weather_code,snowfall',start_date:localDate(earliest),end_date:localDate(latest+5*3600000),timeformat:'unixtime',timezone:'Europe/Istanbul'});
 const response=await json('https://api.open-meteo.com/v1/ecmwf?'+params);
 const data=Array.isArray(response)?response:[response];
 missing.forEach((v,j)=>{try{const value=forecastFromData(v.p,data[j],v.target);results[v.i]=value;if(forecasts.size>=1000)forecasts.delete(forecasts.keys().next().value!);forecasts.set(v.key,{at:Date.now(),value});}catch(e:any){results[v.i]={...v.p,error:e.message};}});
 return results;
}
export async function browserForecast(place:string,at:string) {return (await forecastBatch([{...await resolvePlace(place),at}]))[0];}
export async function resilientForecastBatch(points:WeatherPoint[]) {
 try{return await forecastBatch(points);}catch{
  try{const result=await json('/api/weather',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({points})});return result.values;}
  catch{return points.map(p=>({...p,error:L('Hava verisi alınamadı. Bağlantını kontrol edip tekrar dene.','Weather data unavailable. Check your connection and try again.')}));}
 }
}

export function weatherDescription(code:number){
 if(!Number.isFinite(code))return L('Hava durumu tanımı yok','No weather description');
 if(code===0)return L('Açık','Clear');
 if(code<=3)return L('Parçalı bulutlu / bulutlu','Partly cloudy / cloudy');
 if(code<=48)return L('Sisli','Foggy');
 if([56,57,66,67].includes(code))return L('Donan yağış','Freezing rain');
 if((code>=71&&code<=77)||code===85||code===86)return L('Kar','Snow');
 if(code>=95)return L('Gök gürültülü sağanak','Thunderstorm');
 if(code<=82)return L('Yağışlı','Rainy');
 return L('Hava durumu tanımı yok','No weather description');
}

export function readWeatherSnapshot(key:string):any[]{
 try{return JSON.parse(localStorage.getItem('yolarkadasi-weather')||'{}')[key]||[];}catch{return [];}
}
export function saveWeatherSnapshot(key:string,rows:any[]){
 try{
  const old=JSON.parse(localStorage.getItem('yolarkadasi-weather')||'{}');
  delete old[key];
  const retained=Object.fromEntries(Object.entries(old).slice(-3));
  const usable=rows.filter(row=>row.hours?.[0]&&!row.stale&&!row.error);
  if(usable.length)localStorage.setItem('yolarkadasi-weather',JSON.stringify({...retained,[key]:usable.slice(0,350)}));
 }catch{}
}
