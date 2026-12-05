// Altitude and temperature for a finished trip, looked up afterwards from its GPS track:
// terrain heights from Valhalla, past hourly temperatures from Open-Meteo. Costs no battery while riding.
import {climbOf} from './ride-stats.mjs';

export type Extras={maxAlt?:number;climb?:number;minTemp?:number;maxTemp?:number};
const DAY=86400000;

async function heights(track:any[]){
 // Heights at the recorded points only: resampling the straight lines between them would cross ridges and valleys the road goes around.
 const body={range:true,shape:track.map(p=>({lat:p.lat,lon:p.lng}))};
 const r=await fetch('https://valhalla1.openstreetmap.de/height',{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':'yol-arkadasi'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new Error('height '+r.status);
 const h:number[]=((await r.json()).range_height||[]).map((x:number[])=>x[1]).filter((v:number)=>Number.isFinite(v)&&v>-500);
 if(!h.length)throw new Error('no heights');
 return {maxAlt:Math.round(Math.max(...h)),climb:climbOf(h)};
}

async function temps(track:any[],startedAt:number){
 const days=Math.ceil((Date.now()-startedAt)/DAY)+1;
 if(days>92)throw new Error('too old');// Open-Meteo keeps 92 past days on this endpoint
 const n=Math.min(8,track.length),pick=Array.from({length:n},(_,i)=>track[Math.round(i*(track.length-1)/Math.max(1,n-1))]);
 const q=new URLSearchParams({latitude:pick.map(p=>p.lat.toFixed(3)).join(','),longitude:pick.map(p=>p.lng.toFixed(3)).join(','),hourly:'temperature_2m',past_days:String(days),forecast_days:'1',timeformat:'unixtime'});
 const r=await fetch('https://api.open-meteo.com/v1/forecast?'+q,{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new Error('weather '+r.status);
 const data=await r.json(),list=Array.isArray(data)?data:[data];
 const t=pick.map((p,i)=>{const h=list[i]?.hourly;if(!h?.time?.length)return NaN;
  let k=0;for(let j=1;j<h.time.length;j++)if(Math.abs(h.time[j]*1000-p.at)<Math.abs(h.time[k]*1000-p.at))k=j;
  return h.temperature_2m[k];}).filter(Number.isFinite);
 if(!t.length)throw new Error('no temps');
 return {minTemp:Math.round(Math.min(...t)),maxTemp:Math.round(Math.max(...t))};
}

/** Whatever could be found; null when nothing could (offline), so the caller tries again later. */
export async function tripExtras(trip:any):Promise<Extras|null>{
 const track=(trip.track||[]).filter((p:any)=>Number.isFinite(p.lat)&&Number.isFinite(p.lng));
 if(track.length<2||trip.demo)return {};
 const [a,b]=await Promise.allSettled([heights(track),temps(track,trip.startedAt)]);
 if(a.status==='rejected'&&b.status==='rejected')return null;
 return {...(a.status==='fulfilled'?a.value:{}),...(b.status==='fulfilled'?b.value:{})};
}
