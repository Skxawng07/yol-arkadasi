import {haversineKm} from '../shared/lib/route-sampling.mjs';
import {calendarDay,morningWindow} from '../shared/lib/morning-departure.mjs';

// Faster than this between two fixes is a GPS jump (tunnel exit, multipath), not riding.
const MAX_KMH=250;

// Top speed only counts a speed the device reported 3 fixes in a row (about 3 s): the lowest of the last 3.
// One wrong reading (a GPS jump, a tunnel exit, a location filter overshooting in a bend) is then ignored.
export function heldSpeed(recent,speed){
 const next=[...recent,speed].slice(-3);
 return {recent:next,held:next.length===3&&next.every(v=>v!=null&&v>=0)?Math.min(...next):null};
}

// Adds one GPS fix to the ride's distance and top speed. fix.speed is the held speed in m/s (see heldSpeed), or null.
export function addFix(stats,prev,fix){
 let km=stats?.km||0,maxKmh=stats?.maxKmh||0;
 if(prev&&fix.at>prev.at){
  const d=haversineKm([prev.lng,prev.lat],[fix.lng,fix.lat]);
  const kmh=d/((fix.at-prev.at)/3600000);
  // A move smaller than the GPS error is standing still (jitter at a stop).
  const still=d*1000<Math.max(prev.accuracy||0,fix.accuracy||0);
  if(kmh<=MAX_KMH&&!still)km+=d;
 }
 if(fix.speed!=null&&fix.speed>=0&&fix.speed*3.6<=MAX_KMH)maxKmh=Math.max(maxKmh,fix.speed*3.6);
 return {...stats,km,maxKmh};// keeps the lean extremes recorded by the motion sensor
}

// Average over riding time only, so breaks and fuel stops do not pull it down.
export const avgKmh=ride=>ride.drivingMs>=60000&&ride.stats?.km?ride.stats.km/(ride.drivingMs/3600000):null;

// Riding stretches: start to end, minus every stop (break, fuel, traffic, overnight, other).
export function ridingIntervals(ride,now=Date.now()){
 const end=ride.endedAt??now,out=[];
 let from=ride.startedAt;
 for(const e of [...(ride.events||[])].sort((a,b)=>a.startedAt-b.startedAt)){
  if(e.startedAt>from)out.push([from,Math.min(e.startedAt,end)]);
  from=Math.max(from,e.endedAt??end);
 }
 if(end>from)out.push([from,end]);
 return out;
}
export const longestStint=(ride,now)=>Math.max(0,...ridingIntervals(ride,now).map(([a,b])=>b-a));

// Riding time between sunset and sunrise, at the ride's first position. null without any position.
export function nightMs(ride,now){
 const at=ride.track?.[0]||ride.location;
 if(!at)return null;
 const days=new Map();
 let ms=0;
 for(const [a,b] of ridingIntervals(ride,now))for(let t=a;t<b;t+=60000){
  const day=calendarDay(t);
  if(!days.has(day))days.set(day,morningWindow(day-86400000,at.lat,at.lng));// morningWindow gives the day after the one passed
  const w=days.get(day);
  if(t<w.sunrise||t>=w.sunset)ms+=Math.min(60000,b-t);
 }
 return ms;
}

// Total climb from elevation samples; changes under 5 m are terrain-model noise.
export function climbOf(heights){
 let climb=0,anchor=null;
 for(const h of heights){
  if(!Number.isFinite(h))continue;
  if(anchor==null||anchor-h>=5)anchor=h;
  else if(h-anchor>=5){climb+=h-anchor;anchor=h;}
 }
 return Math.round(climb);
}
