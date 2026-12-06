// A 9:16 ride story image (route drawing and numbers) to share to Instagram, WhatsApp status and the like.
import {useRef,useState} from 'react';
import {View} from 'react-native';
import {captureRef} from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import {avgKmh,longestStint,nightMs} from './ride-stats.mjs';
import {L,locale} from '../shared/lib/i18n.mjs';
import {rideTotal,stopMs} from './store';
import {Btn,c,T} from './ui';
import {RouteMap} from './parts';

const W=300,H=W*16/9;
const hm=(ms:number)=>{const m=Math.max(0,Math.floor(ms/60000));return `${Math.floor(m/60)} ${L('sa','h')} ${m%60} ${L('dk','min')}`;};

// Recorded GPS track as [lng,lat]; the planned route if nothing was recorded.
const points=(trip:any):number[][]=>trip.track?.length>=2?trip.track.map((p:any)=>[p.lng,p.lat]):trip.plan?.route?.geometry||[];

function Stat({label,value}:{label:string;value:string}){
 return <View style={{width:'33.3%',paddingVertical:4,paddingRight:4}}><T style={{color:'#ffffffaa',fontSize:8.5,letterSpacing:.5}}>{label}</T><T style={{color:'#fff',fontSize:14,fontWeight:'800'}}>{value}</T></View>;
}

export default function StoryCard({trip}:{trip:any}){
 const ref=useRef<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pts=points(trip),st=trip.stats||{},avg=avgKmh(trip);
 const ends=pts.length>=2?[pts[0],pts.at(-1)!].map(([lng,lat])=>({lng,lat,place:''})):[];
 const end=trip.endedAt??Date.now(),breaks=(trip.events||[]).filter((e:any)=>e.type==='break').length,breakMs=stopMs(trip,'break',end);
 const night=nightMs(trip,end),x=trip.extras||{};
 const clock=(v:number)=>new Date(v).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'});
 const stats:[string,string][]=[
  [L('SÜRÜŞ SÜRESİ','RIDING TIME'),hm(trip.drivingMs)],
  [L('TOPLAM SÜRE','TOTAL TIME'),hm(rideTotal(trip,end))],
  [L('EN UZUN KESİNTİSİZ','LONGEST STINT'),hm(longestStint(trip,end))],
  ...(st.km?[[L('MESAFE','DISTANCE'),st.km.toFixed(0)+' km'] as [string,string]]:[]),
  ...(avg!=null?[[L('ORTALAMA HIZ','AVERAGE SPEED'),Math.round(avg)+L(' km/sa',' km/h')] as [string,string]]:[]),
  ...(st.maxKmh?[[L('EN YÜKSEK HIZ','TOP SPEED'),Math.round(st.maxKmh)+L(' km/sa',' km/h')] as [string,string]]:[]),
  ...(st.maxLeanR?[[L('SAĞA EN FAZLA YATIŞ','MAX LEAN RIGHT'),st.maxLeanR+'°'] as [string,string]]:[]),
  ...(st.maxLeanL?[[L('SOLA EN FAZLA YATIŞ','MAX LEAN LEFT'),st.maxLeanL+'°'] as [string,string]]:[]),
  [L('MOLA','BREAKS'),breaks?breaks+L(' kez · ',' · ')+hm(breakMs):L('yok','none')],
  ...(night?[[L('GECE SÜRÜŞÜ','NIGHT RIDING'),hm(night)] as [string,string]]:[]),
  ...(x.maxAlt!=null?[[L('EN YÜKSEK RAKIM','HIGHEST POINT'),x.maxAlt+' m'] as [string,string]]:[]),
  ...(x.climb!=null?[[L('TIRMANIŞ','CLIMB'),x.climb+' m'] as [string,string]]:[]),
  ...(x.minTemp!=null?[[L('SICAKLIK','TEMPERATURE'),x.minTemp===x.maxTemp?x.minTemp+'°C':x.minTemp+'° – '+x.maxTemp+'°C'] as [string,string]]:[]),
 ];
 async function share(){
  setBusy(true);setError('');
  try{
   const uri=await captureRef(ref,{format:'png',quality:1,width:1080,height:1920,result:'tmpfile'});
   await Sharing.shareAsync(uri,{mimeType:'image/png',dialogTitle:L('Sürüş hikâyesi','Ride story')});
  }catch(e:any){setError(e?.message||L('Görsel oluşturulamadı.','Image could not be created.'));}
  finally{setBusy(false);}
 }
 return <View style={{gap:10,alignItems:'center'}}>
  <View ref={ref} collapsable={false} style={{width:W,height:H,backgroundColor:c.ink,borderRadius:18,padding:20,justifyContent:'space-between'}}>
   <View><T style={{color:c.orange,fontWeight:'800',letterSpacing:2,fontSize:12}}>YOL ARKADAŞI</T>
    <T numberOfLines={2} style={{color:'#fff',fontSize:20,fontWeight:'800'}}>{trip.plan.origin} → {trip.plan.destination}</T>
    <T style={{color:'#ffffffaa'}}>{new Date(trip.startedAt).toLocaleDateString(locale(),{day:'numeric',month:'long',year:'numeric'})} · {clock(trip.startedAt)} – {clock(end)}</T></View>
   {ends.length?<View style={{backgroundColor:'#fff',borderRadius:12}}><RouteMap road={{geometry:pts,stops:ends} as any} caption={trip.track?.length>=2?L('Kaydedilen GPS izi','Recorded GPS track'):undefined}/></View>:<View/>}
   <View style={{flexDirection:'row',flexWrap:'wrap'}}>{stats.map(([l,v])=><Stat key={l} label={l} value={v}/>)}</View>
  </View>
  <Btn kind="primary" title={busy?L('Hazırlanıyor…','Preparing…'):L('Hikâye kartını paylaş','Share story card')} disabled={busy} onPress={()=>void share()}/>
  {!!error&&<T role="alert">{error}</T>}
 </View>;
}
