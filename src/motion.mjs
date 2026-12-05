// Lean angle and crash detection from the phone's gravity vector (device axes: x right, y up, z out of the screen).
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const deg=r=>r*180/Math.PI;
export const angleDeg=(a,b)=>deg(Math.acos(Math.max(-1,Math.min(1,dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b))))));

// The bike's forward axis in phone coordinates for each mount.
// bar: upright on the handlebar, screen facing the rider. tank: flat on the tank, top edge pointing forward.
export const FORWARD={bar:[0,0,-1],tank:[0,1,0]};

// Roll around the forward axis since calibration (g0 = gravity with the bike upright). Right lean is positive.
// Pitch (hills, braking) is projected out, so only side-to-side tilt counts.
export function leanAngle(g0,g,mount){
 const f=FORWARD[mount]||FORWARD.bar;
 const flat=v=>{const k=dot(v,f);return [v[0]-f[0]*k,v[1]-f[1]*k,v[2]-f[2]*k];};
 const p0=flat(g0),p=flat(g);
 return -deg(Math.atan2(dot(f,cross(p0,p)),dot(p0,p)));
}

// Crash: a sudden stop (≥25 km/h to ≤5 km/h within 6 s) and a sudden tilt (≥45° within ~1.5 s), at most 8 s apart.
export const crashMonitor=()=>({speeds:[],grav:[],stopAt:0,tiltAt:0});
const detected=(m,at)=>{
 if(!m.stopAt||!m.tiltAt||Math.abs(m.stopAt-m.tiltAt)>8000)return false;
 m.stopAt=m.tiltAt=0;// one alarm per event
 return true;
};
export function crashSpeed(m,at,kmh){
 m.speeds=m.speeds.filter(s=>at-s.at<=6000);
 if(kmh<=5&&m.speeds.some(s=>s.kmh>=25))m.stopAt=at;
 m.speeds.push({at,kmh});
 if(m.stopAt&&at-m.stopAt>8000)m.stopAt=0;
 return detected(m,at);
}
export function crashGravity(m,at,g){
 m.grav=m.grav.filter(s=>at-s.at<=2500);
 const old=m.grav.find(s=>at-s.at>=1000);
 if(old&&angleDeg(old.g,g)>=45)m.tiltAt=at;
 m.grav.push({at,g});
 if(m.tiltAt&&at-m.tiltAt>8000)m.tiltAt=0;
 return detected(m,at);
}

// After an alarm: how long the phone has stayed still (not moving, tilt within 15°). Any movement restarts the clock.
export function stillFor(s,at,kmh,g){
 if(!s.ref){s.ref=g;s.since=at;}
 if(kmh>3||angleDeg(s.ref,g)>15){s.ref=g;s.since=at;}
 return at-s.since;
}
