import {calculateRoad,type RoutePlan} from './routing';
import {routeKey,routeRequest} from './routing-utils.mjs';
import type {Place} from './places';
import {L} from './i18n.mjs';
export type StopEstimate={contextKey:string;candidateId:string;included:boolean;extraKm:number;extraSeconds:number;baselineKm:number;baselineSeconds:number;totalKm:number;totalSeconds:number};
export async function estimateStopRoad(plan:RoutePlan,candidate:Place,signal?:AbortSignal):Promise<StopEstimate>{
 if(plan.routeStyle!=='scenic')throw new Error(L('Durak karşılaştırması için tarihî / manzaralı yol seç.','Choose the historic / scenic road to compare stops.'));
 const selected=plan.selectedStops||[],existing=selected.find(p=>p.id===candidate.id),point=existing||candidate;
 if(!existing&&selected.length>=3)throw new Error(L('En fazla 3 öneri seçebilirsin.','You can pick at most 3 suggestions.'));
 const without=selected.filter(p=>p.id!==candidate.id);
 const baseline=await calculateRoad({...plan,selectedStops:without},signal);
 const withStop=await calculateRoad({...plan,selectedStops:existing?selected:[...without,point]},signal);
 return {contextKey:routeKey(plan),candidateId:candidate.id,included:!!existing,extraKm:Math.round((withStop.totalKm-baseline.totalKm)*1000)/1000,extraSeconds:Math.round(withStop.durationSeconds-baseline.durationSeconds),baselineKm:baseline.totalKm,baselineSeconds:baseline.durationSeconds,totalKm:withStop.totalKm,totalSeconds:withStop.durationSeconds};
}
export async function estimateStop(plan:RoutePlan,candidate:Place,signal?:AbortSignal):Promise<StopEstimate>{
 try{return await estimateStopRoad(plan,candidate,signal);}catch(error){
  if(signal?.aborted)throw error;
  const timeout=AbortSignal.timeout(60000),requestSignal=signal&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,timeout]):signal||timeout;
  const r=await fetch('/api/stop-estimate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan:routeRequest(plan),candidate}),signal:requestSignal});
  const data:any=await r.json();if(!r.ok)throw new Error(data.error||L('Ek yol ve süre hesaplanamadı.','Extra distance and time could not be calculated.'));return data;
 }
}
