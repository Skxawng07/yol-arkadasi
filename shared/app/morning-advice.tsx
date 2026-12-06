'use client';

import {useEffect,useState} from 'react';
import type {Road} from '../lib/routing';
import {resilientForecastBatch,type forecastFromData} from '../lib/weather';
import {weatherWarnings,buildWeatherTiming,projectLodging} from '../lib/weather-timing.mjs';
import {departureMorning,morningKey} from '../lib/morning-departure.mjs';
import {sampleRoad} from '../lib/route-sampling.mjs';
import {L} from '../lib/i18n.mjs';

const hour=3600000;
const minute=60000;
const clock=(at:number)=>new Date(at).toLocaleTimeString('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit'});
type Timing=Pick<ReturnType<typeof buildWeatherTiming>,'events'|'profile'>;
type ForecastHour=ReturnType<typeof forecastFromData>['hours'][number];
type Advice={at:number;reason:string;checked:boolean};
type Morning={sunrise:number;earliest:number;noon:number;lat:number;lng:number;advice?:Advice};
export type MorningStop={id:string;startAt:number;distanceKm:number;morning:Morning};

export function activeMorningStop(ride:any,road:Road|undefined):MorningStop|null{
 if(!road||ride?.demo||ride?.breakCurrent?.type!=='overnight')return null;
 const event=ride.events.findLast((item:any)=>item.type==='overnight'&&!item.endedAt);
 const location=event?.location??ride.location;
 if(!location||![location.lat,location.lng].every(Number.isFinite))return null;
 const match=projectLodging(road,location,ride.routeProgress?.distanceKm??null,8);
 return makeActiveStop(ride.breakCurrent.startedAt,location,match.distanceKm);
}

function makeActiveStop(startAt:number,location:{lat:number;lng:number},distanceKm:number){
 return {id:'active-'+startAt,startAt,distanceKm,morning:{...departureMorning(startAt,location.lat,location.lng),lat:location.lat,lng:location.lng}};
}

export function morningAdviceKey(stay:MorningStop){
 return morningKey({...stay,...stay.morning});
}

export function useMorningAdvice(road:Road|undefined,timing:Timing|null,online:boolean,refresh:number,active:MorningStop|null=null,onlyStop=false){
 const stops:MorningStop[]=(onlyStop?[]:timing?.events||[]).filter(event=>event.morning);
 if(active)stops.unshift(active);
 const profile=timing?.profile;
 const key=JSON.stringify(stops.map(stay=>[morningAdviceKey(stay),[35,70].map(delta=>Math.round((profile?.secondsAt(Math.min(road!.totalKm,stay.distanceKm+delta))??0)-(profile?.secondsAt(stay.distanceKm)??0)))]));
 const [result,setResult]=useState<{key:string;advice:Record<string,Advice>}>({key:'',advice:{}});
 const requestKey=JSON.stringify([road?.key,key]);
 useEffect(()=>{
  if(!road||!online||!stops.length)return;
  let cancelled=false;
  void (async()=>{
   const advice:Record<string,Advice>={};
   for(const stay of stops){
    if(cancelled)return;
    const {earliest,noon,lat,lng}=stay.morning;
    const fallback:Advice={at:earliest,reason:L('Güzergâhın sabah tahmini eksik. Saat gün doğumuna göre hesaplandı.','The morning forecast for the route is missing. Time calculated from sunrise.'),checked:false};
    const targets=[35,70].map(delta=>Math.min(road.totalKm,stay.distanceKm+delta))
     .filter((km,i,all)=>km>stay.distanceKm+.01&&all.indexOf(km)===i);
    const sampled=sampleRoad(road.geometry,35,road.totalKm,targets.map(distanceKm=>({distanceKm}))).points;
    const points=[{lat,lng,distanceKm:stay.distanceKm},...targets.map(km=>sampled.find(p=>Math.abs(p.distanceKm-km)<.001)!)];
    const offsets=points.map(point=>profile?(profile.secondsAt(point.distanceKm)-profile.secondsAt(stay.distanceKm))*1000:(point.distanceKm-stay.distanceKm)/70*hour);
    const first=Math.max(earliest,Math.ceil(Date.now()/(30*minute))*30*minute);
    if(!Number.isFinite(first)||first>noon||earliest>Date.now()+13*24*hour){advice[morningAdviceKey(stay)]=fallback;continue;}
    const query=points.flatMap((point,index)=>[Math.max(Date.now(),first-hour),first+3*hour,first+6*hour].map(at=>({...point,place:'Konaklama sonrası',at:new Date(at+offsets[index]).toISOString()})));
    const values:{hours?:ForecastHour[]}[]=await resilientForecastBatch(query);
    const candidates=[];
    for(let at=first;at<=noon;at+=30*minute){
     const risks=points.map((_,index)=>{
      const hours=values.slice(index*3,index*3+3).flatMap(value=>value?.hours||[]);
      const pass=at+offsets[index];
      const forecast=hours.sort((a,b)=>Math.abs(a.time-pass)-Math.abs(b.time-pass))[0];
      if(!forecast||Math.abs(forecast.time-pass)>30*minute||![forecast.temp,forecast.wind,forecast.gust,forecast.rain].every(Number.isFinite))return null;
      const warnings=weatherWarnings(forecast);
      const recentFreeze=hours.some(h=>h.time<forecast.time&&h.time>=forecast.time-2*hour&&weatherWarnings(h).some(w=>w.kind==='ice'));
      if(recentFreeze&&forecast.temp<=3&&!warnings.some(w=>w.kind==='ice'))warnings.push({kind:'ice',severity:2,label:L('Soğuk devam ediyor','Still cold')});
      return warnings;
     });
     if(risks.some(risk=>risk===null))continue;
     const warnings=risks.flatMap(risk=>risk||[]);
     candidates.push({at,warnings,score:Math.max(0,...warnings.map(r=>r.severity))*100+warnings.reduce((total,r)=>total+r.severity,0)});
    }
    const baseline=candidates[0];
    const best=[...candidates].sort((a,b)=>a.score-b.score||a.at-b.at)[0];
    advice[morningAdviceKey(stay)]=!best||baseline.at!==first?fallback:{
     at:best.at,checked:true,
     reason:best.at>baseline.at
      ? (baseline.warnings.some(w=>w.kind==='ice')&&!best.warnings.some(w=>w.kind==='ice')
         ?L('Havanın ısınmasıyla buzlanma ihtimalinin azalması bekleniyor.','Ice risk is expected to drop as it warms up.'):L('İlk yol kesiminde daha az hava riski öngörülüyor.','Less weather risk is expected on the first stretch.'))+
        (best.score?L(' Bazı hava uyarıları devam ediyor.',' Some weather warnings remain.'):'')
      : best.score?L('Sabah tahminlerinde belirgin iyileşme görünmüyor. Çıkmadan önce tahmini yeniden kontrol et.','The morning forecasts show no clear improvement. Check the forecast again before leaving.'):L('İlk yol kesiminde yağış, kuvvetli rüzgâr veya buzlanma uyarısı görünmüyor.','No rain, strong wind or ice warning on the first stretch.')
    };
   }
   if(!cancelled)setResult({key:requestKey,advice});
  })().catch(()=>{if(!cancelled)setResult({key:requestKey,advice:{}});});
  return()=>{cancelled=true;};
 },[requestKey,online,refresh]);
 return online&&result.key===requestKey?result.advice:undefined;
}

export function MorningSummary({morning,endAt,startAt,live=false,online=true}:{morning:Morning;endAt:number;startAt:number;live?:boolean;online?:boolean}){
 const minutes=Math.max(0,Math.round((endAt-startAt)/minute));
 const date=new Date(endAt).toLocaleDateString('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long'});
 return <div className="small">
  <strong>{live?'Önerilen çıkış':'Planlanan çıkış'} · {date} {clock(endAt)}</strong>
  <p>Gün doğumu {clock(morning.sunrise)} · {Math.floor(minutes/60)} sa {minutes%60} dk konaklama</p>
  <p role="status">{morning.advice?.reason??(online?'Gün doğumundan 30 dakika sonrası. Sabahın yol tahmini alındığında öneri güncellenir.':'Bağlantı yok. Saat gün doğumuna göre hesaplandı.')}</p>
 </div>;
}
