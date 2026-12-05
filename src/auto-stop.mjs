// Standing still with no stop chosen counts as traffic, not riding; moving again ends it.
import {advance,resumeRide} from '../shared/lib/engine.mjs';

export const STILL_MS=60000;
const STILL=1.5,MOVING=3; // m/s: about 5 and 11 km/h, apart so GPS jitter cannot flip it back and forth

// Returns the same ride object when nothing changes, so the caller writes to storage only on a change.
export function autoTraffic(ride,fix,now){
 if(fix.speed==null||fix.speed<0)return ride;
 const auto=ride.mode==='traffic'&&ride.events.at(-1)?.auto;
 if(fix.speed>=MOVING){
  if(auto)return {...resumeRide(ride,now),stillSince:null};
  return ride.stillSince?{...ride,stillSince:null}:ride;
 }
 if(ride.mode!=='riding'||fix.speed>STILL)return ride;
 if(!ride.stillSince)return {...ride,stillSince:now};
 if(now-ride.stillSince<STILL_MS)return ride;
 // Back-date to when the bike stopped: that minute was traffic, not riding time.
 const r=advance(ride,now),at=ride.stillSince;
 r.drivingMs=Math.max(0,r.drivingMs-(now-at));
 r.mode='traffic';r.stillSince=null;
 r.events.push({id:crypto.randomUUID(),type:'traffic',auto:true,startedAt:at,endedAt:null,location:r.location?{...r.location}:null});
 return r;
}

// A stop chosen during automatic traffic replaces it from the moment the bike stopped.
export function claimStop(ride,now){
 const ev=ride.events.at(-1);
 if(ride.mode!=='traffic'||!ev?.auto||ev.endedAt)return {ride,at:now};
 return {ride:{...ride,mode:'riding',events:ride.events.slice(0,-1)},at:ev.startedAt};
}
