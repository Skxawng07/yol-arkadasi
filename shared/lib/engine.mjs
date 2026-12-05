import {L} from './i18n.mjs';
export const HOUR = 3600000;
export function emptyState() { return { plan: null, active: null, trips: [] }; }
export function createRide(plan, now = Date.now(), demo = false) {
  return {id: crypto.randomUUID(), plan: structuredClone(plan), startedAt: now, endedAt: null, mode:'riding', drivingMs:0, lastTick:now, earnedHours:0, overnightDay:0, pending:[], events:[], track:[], location:null, breakCurrent:null, demo};
}
export function advance(input, now = Date.now()) {
  const r = structuredClone(input);
  if (r.mode === 'riding') r.drivingMs += Math.max(0, now - r.lastTick);
  r.lastTick = now;
  const hours = Math.floor(r.drivingMs/HOUR);
  for(let h=r.earnedHours+1; h<=hours; h++) {
    const long = h%4 === 0;
    r.pending.push({id:`h${h}`,type:long?'long':'hourly',minutes:long?r.plan.longMinutes:r.plan.hourlyMinutes,hour:h});
  }
  r.earnedHours=hours;
  const day=Math.floor(r.drivingMs/(r.plan.dailyHours*HOUR));
  if(day>r.overnightDay && !r.pending.some(p=>p.type==='overnight')) r.pending.push({id:`night${day}`,type:'overnight',minutes:r.plan.overnightHours*60,hour:hours});
  return r;
}
export function pauseRide(input, type, now=Date.now()) {
  const r=advance(input,now);
  if(r.mode!=='riding') throw new Error(L('Önce mevcut duruşu tamamla.','Finish the current stop first.'));
  r.mode=type;
  r.events.push({id:crypto.randomUUID(),type,startedAt:now,endedAt:null,location:r.location?{...r.location}:null});
  return r;
}
export function startBreak(input,type,now=Date.now()) {
  const r=advance(input,now);
  if(r.mode!=='riding') throw new Error(L('Önce mevcut duruşu tamamla.','Finish the current stop first.'));
  const claims=type==='overnight'?r.pending.filter(p=>p.type==='overnight'):r.pending.filter(p=>p.type!=='overnight');
  const minutes=claims.reduce((a,b)=>a+b.minutes,0)||(type==='overnight'?r.plan.overnightHours*60:r.plan.hourlyMinutes);
  r.mode='break';
  r.breakCurrent={type,minutes,claims:claims.map(p=>p.id),startedAt:now};
  r.events.push({id:crypto.randomUUID(),type:type==='overnight'?'overnight':'break',plannedMinutes:minutes,...(type==='overnight'?{overnightClaims:r.breakCurrent.claims}:{}),startedAt:now,endedAt:null,location:r.location?{...r.location}:null});
  return r;
}
export function resumeRide(input,now=Date.now()) {
  const r=advance(input,now);
  if(r.mode==='riding') return r;
  const ev=r.events.at(-1); if(ev && !ev.endedAt) ev.endedAt=now;
  if(r.breakCurrent) {
    let used=Math.max(0,(now-r.breakCurrent.startedAt)/60000);
    if(ev) {ev.actualMinutes=used;ev.completed=used>=r.breakCurrent.minutes;}
    if(r.breakCurrent.type==='overnight') {
      if(used>=r.breakCurrent.minutes) { r.pending=r.pending.filter(p=>p.type!=='overnight'); r.overnightDay=Math.floor(r.drivingMs/(r.plan.dailyHours*HOUR)); }
    } else {
      r.pending=r.pending.flatMap(p=>{
        if(!r.breakCurrent.claims.includes(p.id)) return [p];
        const taken=Math.min(used,p.minutes); used-=taken;
        return taken>=p.minutes?[]:[{...p,minutes:p.minutes-taken}];
      });
    }
    r.breakCurrent=null;
  }
  r.mode='riding';r.lastTick=now;return r;
}
export function finishRide(input,now=Date.now()) {
  let r=advance(input,now);if(r.mode!=='riding')r=resumeRide(r,now);
  r.endedAt=now;r.mode='finished';return r;
}
export function mapsUrl(plan,location=null) {
  const q=new URLSearchParams({api:'1',origin:location?`${location.lat},${location.lng}`:plan.origin,destination:plan.destination,travelmode:'driving'});
  if(!location && plan.via.trim())q.set('waypoints',plan.via.split(',').map(s=>s.trim()).filter(Boolean).slice(0,3).join('|'));
  return 'https://www.google.com/maps/dir/?'+q.toString();
}
