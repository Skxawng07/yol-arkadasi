// Motorcycle speed limit where the rider is, from a Valhalla /locate edge.
// Turkish limits for motorcycles: in town 50, two-way rural 80, divided road 90, motorway 100. A lower posted sign wins.
export const MOTO={urban:50,twoWay:80,divided:90,motorway:100};
const URBAN=new Set(['residential','service_other','living_street']);

/** @returns {{limit:number,posted:boolean}|null} */
export function motoLimit(edge){
 const c=edge?.edge?.classification;
 if(!c||c.use&&c.use!=='road'&&c.use!=='ramp')return null;
 const s=edge.edge_info?.speed_limit,posted=s>=10&&s<=130?s:0;
 // Valhalla gives low default speeds in built-up areas: shortcut: density guess, upgrade if /locate ever returns density.
 const urban=URBAN.has(c.classification)||(edge.edge.speeds?.default??99)<=50;
 const base=c.classification==='motorway'?MOTO.motorway
  :urban?MOTO.urban
  :c.classification==='trunk'&&(edge.edge.lane_count??1)>=2?MOTO.divided
  :MOTO.twoWay;
 return {limit:posted?Math.min(base,posted):base,posted:!!posted&&posted<=base};
}

/** The edge the rider is on: nearest, and among equals the one facing the travel heading. */
export function pickEdge(edges,heading){
 if(!edges?.length)return null;
 const turn=e=>heading==null||e.heading==null?0:Math.abs(((e.heading-heading+540)%360)-180);
 return [...edges].sort((a,b)=>(a.distance-b.distance)/10+(turn(a)-turn(b))/30)[0];
}
