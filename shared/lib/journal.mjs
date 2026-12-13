import {haversineKm} from './route-sampling.mjs';
import {L,locale} from './i18n.mjs';

function journalDetails(trip){
 const plan=trip.originalPlan||trip.plan;
 const track=trip.track||[];
 const total=track.length>1?track.slice(1).reduce((km,p,i)=>km+haversineKm([track[i].lng,track[i].lat],[p.lng,p.lat]),0):plan.route?.totalKm;
 const stops=(plan.route?.stops||[]).map(p=>p.place).filter(Boolean);
 const rest=(trip.events||[]).filter(e=>['break','overnight'].includes(e.type)&&e.endedAt).reduce((sum,e)=>sum+Math.max(0,e.endedAt-e.startedAt),0);
 const route=stops.length?stops.join(' → '):[plan.origin,plan.via,plan.destination].filter(Boolean).join(' → ');
 return {plan,track,total,route,rest};
}

const duration=ms=>{const minutes=Math.round((ms||0)/60000);return Math.floor(minutes/60)+L(' sa ',' h ')+minutes%60+L(' dk',' min');};

export function journalText(trip){
 const {plan,track,total,route,rest}=journalDetails(trip);
 const date=new Date(trip.startedAt).toLocaleDateString(locale(),{timeZone:'Europe/Istanbul'});
 
 return [
  plan.origin+' → '+plan.destination,
  date,
  L('Güzergâh · ','Route · ')+route,
  L('Mesafe · ','Distance · ')+(Number.isFinite(total)?total.toFixed(1)+' km ('+(track.length>1?L('GPS örneklerinden yaklaşık','approx. from GPS samples'):L('planlanan','planned'))+')':L('ölçülemedi','not measured')),
  L('Sürüş · ','Riding · ')+duration(trip.drivingMs),
  L('Mola ve konaklama · ','Breaks and overnight · ')+duration(rest),
  plan.note?L('Sürüş notu · ','Ride note · ')+plan.note:'',
  L('Yol Arkadaşı kayıt no · ','Yol Arkadaşı record no · ')+trip.id,
 ].filter(Boolean).join('\n');
}

export function mergeJournalBackup(backup,trip){
 if(backup?.version!==1||!Array.isArray(backup.maintenance)||!Array.isArray(backup.rides)||!Array.isArray(backup.workouts)||!backup.checks||!Object.hasOwn(backup,'odometer')){
  throw new Error('Yol Defteri yönetim ekranından alınmış güncel JSON yedeğini seç.');
 }
 const id='yolarkadasi-'+trip.id;
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))throw new Error('Sürüş kayıt numarası geçersiz.');
 if(backup.rides.some(ride=>ride.id===id))return null;
 if(backup.rides.length>=10000)throw new Error('Yol Defteri yedeğindeki kayıt sınırına ulaşıldı.');
 const {plan,track,total,route,rest}=journalDetails(trip);
 const km=Number.isFinite(total)&&total>=.1?Number(total.toFixed(1)):null;
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(trip.startedAt));
 const ride={id,date,from:plan.origin.slice(0,120),to:plan.destination.slice(0,120),status:'done',
  km,route:route.slice(0,2000),
  note:[km!==null?'Mesafe · '+(track.length>1?'GPS örneklerinden yaklaşık':'planlanan'):'', 'Sürüş · '+duration(trip.drivingMs),'Mola ve konaklama · '+duration(rest),plan.note,'Yol Arkadaşı kayıt no · '+trip.id].filter(Boolean).join('\n').slice(0,3000),photos:[]};
 return {...backup,rides:[...backup.rides,ride]};
}
