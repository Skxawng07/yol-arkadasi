import {useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,View} from 'react-native';
import {AlertTriangle,Check as CheckIcon,CloudSun,LocateFixed,MapPin,Moon,X} from 'lucide-react-native';
import type {Road} from '../shared/lib/routing';
import {resolveSelection,type Place} from '../shared/lib/places';
import {readWeatherSnapshot,resilientForecastBatch,saveWeatherSnapshot,weatherDescription} from '../shared/lib/weather';
import {sampleRoad} from '../shared/lib/route-sampling.mjs';
import {buildWeatherTiming,istanbulInput,istanbulTime,mergeLodgings,PLAN_SPEEDS,projectLodging,weatherWarnings} from '../shared/lib/weather-timing.mjs';
import {futureLodgings,liveTimingAnchor,upcomingPoint} from '../shared/lib/live-route.mjs';
import {kmMark} from '../shared/lib/detour-format.mjs';
import {loadWeatherLocator,nearbyProvinceLabel} from '../shared/lib/weather-location';
import type {Lodging,WeatherSchedule} from '../shared/lib/weather-timing-types';
import {morningAdviceKey,useMorningAdvice} from '../shared/app/morning-advice';
import {MorningSummary,PlaceInput,SpeedOptions} from './parts';
import {currentPosition} from './store';
import {L,locale} from '../shared/lib/i18n.mjs';
import {Btn,c,Card,Choice,DateField,Field,Fold,Notice,open,Row,s,Sheet,T} from './ui';

export type RouteStay={id:string;label:string;lat:number;lng:number;distanceKm:number;startAt:number;minutes:number};
type Timing=ReturnType<typeof buildWeatherTiming>;
type Event=Timing['events'][number];
type LodgingSeed={label:string;lat:number;lng:number;distanceKm?:number;startAt?:number;routeKey?:string};
const date=(v:number)=>new Date(v).toLocaleString(locale(),{timeZone:'Europe/Istanbul',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
const num=(v:any)=>v==null?'—':Math.round(v);
const Risk=({kind,severity,label}:{kind:string;severity:number;label:string})=>
 <Row style={{backgroundColor:severity===2?'#f8d9cf':c.orangeSoft,borderRadius:12,paddingHorizontal:8,paddingVertical:3}} key={kind}><AlertTriangle size={12} color={c.danger}/><T v="small">{severity===2?L('Yüksek','High'):L('Dikkat','Caution')} · {label}</T></Row>;

export function LodgingRoute({road,timing,onChoose,disabled=false,online=true}:{road:Road;timing:Timing|null;onChoose:(stay:RouteStay)=>Promise<void>;disabled?:boolean;online?:boolean}){
 const [locate,setLocate]=useState<Awaited<ReturnType<typeof loadWeatherLocator>>>();
 const [editing,setEditing]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let gone=false;void loadWeatherLocator().then(name=>{if(!gone)setLocate(()=>name);});return()=>{gone=true;};},[]);
 const nights=(timing?.events||[]).filter(e=>e.kind==='auto-night'||e.kind==='overnight'&&!e.actualEndAt);
 const selected=nights.find(e=>e.id===editing);
 const points=useMemo(()=>{
  if(!locate||!selected)return [];
  const around=sampleRoad(road.geometry,5,road.totalKm).points.filter(p=>p.distanceKm>0&&p.distanceKm<road.totalKm&&Math.abs(p.distanceKm-selected.distanceKm)>.1);
  const seen=new Set<string>();
  const anchor=sampleRoad(road.geometry,35,road.totalKm,[{distanceKm:selected.distanceKm}]).points.find(p=>Math.abs(p.distanceKm-selected.distanceKm)<.001);
  const currentLabel=anchor&&locate(anchor);
  return around.sort((a,b)=>Math.abs(a.distanceKm-selected.distanceKm)-Math.abs(b.distanceKm-selected.distanceKm))
   .flatMap(p=>{
    const label=locate(p),side=p.distanceKm<selected.distanceKm?L('Önce','Before'):L('Sonra','After'),key=side+label;
    if(label===currentLabel||label.endsWith(L(' civarı',' area'))||label===L('Konum belirlenemedi','Location unknown')||seen.has(key))return [];
    seen.add(key);return [{...p,label,side}];
   }).filter((p,_,all)=>all.filter(q=>q.side===p.side).indexOf(p)<4)
   .sort((a,b)=>a.distanceKm-b.distanceKm);
 },[road,locate,selected?.id,selected?.distanceKm]);
 function suggestion(event:Event){
  const point=sampleRoad(road.geometry,35,road.totalKm,[{distanceKm:event.distanceKm}]).points.find(p=>Math.abs(p.distanceKm-event.distanceKm)<.001);
  const coords=Number.isFinite(event.lat)&&Number.isFinite(event.lng)?{lat:event.lat,lng:event.lng}:point;
  return coords?{lat:coords.lat,lng:coords.lng,id:event.id,label:locate?.(coords)||L('Konum belirleniyor','Finding location'),distanceKm:event.distanceKm,startAt:event.startAt,minutes:event.minutes}:null;
 }
 async function choose(stay:RouteStay){
  setBusy(true);setError('');
  try{await onChoose(stay);setEditing(null);}
  catch(e){setError(e instanceof Error?e.message:L('Konaklama rotası güncellenemedi.','The overnight route could not be updated.'));}
  finally{setBusy(false);}
 }
 if(!nights.length)return null;
 return <Card>
  <T v="h3">{L('Güzergâhta konaklama','Overnight stays on the route')}</T>
  <T v="muted">{L('Çıkış saati ertesi günün gün doğumu ve güzergâhın ilk 70 km’sindeki tahmine göre planlanır.','Departure is planned from the next day’s sunrise and the forecast for the first 70 km of the route.')}</T>
  {nights.map((event,i)=>{
   const place=suggestion(event);
   if(!place)return null;
   return <View key={event.id} style={{gap:6,borderTopWidth:1,borderColor:c.line,paddingTop:10}}>
    <T style={s.bold}>{L(`${i+1}. gece`,`Night ${i+1}`)} · {place.label}</T>
    <T v="small">{kmMark(place.distanceKm)} · {date(place.startAt)} {L('giriş','check-in')}</T>
    {event.morning&&<MorningSummary morning={event.morning} startAt={event.startAt} endAt={event.endAt} online={online}/>}
    {!disabled&&event.status!=='started'&&<Row>
     {event.kind==='auto-night'&&<Btn title={L('Öneriyi kabul et','Accept suggestion')} disabled={busy||!locate} onPress={()=>void choose(place)}/>}
     <Btn title={L('Konaklama yerini değiştir','Change overnight place')} disabled={busy||!locate} onPress={()=>{setEditing(editing===event.id?null:event.id);setError('');}}/>
    </Row>}
    {!disabled&&editing===event.id&&<View style={{gap:6}}>
     <T v="small">{L('Güzergâhta önceki ve sonraki yerler','Earlier and later places on the route')}</T>
     {points.map(p=><Btn key={p.distanceKm} title={p.side+' · '+p.label+' · '+kmMark(p.distanceKm)} disabled={busy} onPress={()=>void choose({...place,lat:p.lat,lng:p.lng,label:p.label,distanceKm:p.distanceKm})}/>)}
     {!points.length&&<T v="small">{L('Bu güzergâhta doğrulanabilen başka il veya ilçe bulunamadı.','No other verifiable province or district found on this route.')}</T>}
    </View>}
   </View>;
  })}
  {busy&&<T v="small">{L('Güzergâh ve geçiş saatleri hesaplanıyor…','Calculating route and pass times…')}</T>}
  {!!error&&<Notice>{error}</Notice>}
 </Card>;
}

const elapsed=(sec:number)=>{const m=Math.round(sec/60);return (m>=60?Math.floor(m/60)+L(' sa ',' h '):'')+m%60+L(' dk',' min');};
function WeatherTimingEditor({plan,schedule,timing,planning,seed,onApply}:{plan:any;schedule:WeatherSchedule;timing:Timing|null;planning:boolean;seed:LodgingSeed|null;onApply:(schedule:WeatherSchedule,focus?:string)=>void}){
 const [speed,setSpeed]=useState(schedule);
 const [query,setQuery]=useState(''),[lat,setLat]=useState(''),[lng,setLng]=useState(''),[start,setStart]=useState(()=>istanbulInput()),[status,setStatus]=useState<'planned'|'started'>('planned'),[anchor,setAnchor]=useState<LodgingSeed|null>(null),[notice,setNotice]=useState(''),[locating,setLocating]=useState(false);
 const [editingId,setEditingId]=useState<string|null>(null);
 const locationRun=useRef(0),road=plan.route;
 useEffect(()=>{setSpeed(schedule);},[schedule.method,schedule.averageKph,schedule.straightKph,schedule.curvedKph]);
 useEffect(()=>{if(seed){setEditingId(null);choose(seed);if(seed.startAt&&Number.isFinite(seed.startAt))setStart(istanbulInput(seed.startAt));}},[seed]);
 useEffect(()=>()=>{locationRun.current++;},[]);
 function choose(p:LodgingSeed){setAnchor(p);setQuery(p.label);setLat(String(p.lat));setLng(String(p.lng));setNotice('');}
 async function pick(p:Place){const id=++locationRun.current;setQuery(p.label);setLat('');setLng('');setAnchor(null);setLocating(true);setNotice('');try{const v=await resolveSelection(p);if(id===locationRun.current)choose({label:v.label,lat:v.lat,lng:v.lng});}catch(e){if(id===locationRun.current)setNotice(e instanceof Error?e.message:L('Konum doğrulanamadı.','Location could not be verified.'));}finally{if(id===locationRun.current)setLocating(false);}}
 async function gps(){
  const id=++locationRun.current;setLocating(true);setNotice('');
  try{const p=await currentPosition();if(id===locationRun.current)choose({label:L('Bulunduğum konum','My current location'),lat:p.lat,lng:p.lng});}
  catch{if(id===locationRun.current)setNotice(L('Konum alınamadı. Bir yer seç veya koordinatları yaz.','Location unavailable. Pick a place or type coordinates.'));}
  finally{if(id===locationRun.current)setLocating(false);}
 }
 function applySpeeds(){
  if(speed.method==='average'&&!(Number(speed.averageKph)>=10&&Number(speed.averageKph)<=180)){setNotice(L('Ortalama hızı 10–180 km/sa arasında gir.','Enter an average speed between 10 and 180 km/h.'));return;}
  setNotice('');onApply({...speed,lodgings:schedule.lodgings});
 }
 function saveStay(startNow=false){
  const la=Number(lat.trim().replace(',','.')),ln=Number(lng.trim().replace(',','.')),at=startNow?Date.now():istanbulTime(start),minutes=Math.max(15,Math.round((Number(plan.overnightHours)||10)*60)),stayStatus=startNow?'started':status;
  if(!lat.trim()||!lng.trim()||!Number.isFinite(la)||!Number.isFinite(ln)||la<35||la>43||ln<25||ln>45){setNotice(L('Türkiye içinde geçerli bir konum seç veya enlem/boylam gir.','Pick a valid location in Türkiye or enter latitude/longitude.'));return;}
  if(!Number.isFinite(at)){setNotice(L('Konaklama başlangıcını gir.','Enter when the overnight stay starts.'));return;}
  if(stayStatus==='started'&&at>Date.now()+60000){setNotice(L('Başlamış konaklama için geçmiş veya şimdiki saati seç.','For a stay already started, pick a past or current time.'));return;}
  const existing=schedule.lodgings.find(p=>p.id===editingId)||schedule.lodgings.find(p=>Math.abs(p.lat-la)<.00015&&Math.abs(p.lng-ln)<.00015);
  if(!existing&&schedule.lodgings.length>=5){setNotice(L('En fazla 5 konaklama ekleyebilirsin.','You can add at most 5 overnight stays.'));return;}
  const p:Lodging={id:existing?.id||crypto.randomUUID(),label:query.trim()||L('Konaklama noktası','Overnight place'),lat:la,lng:ln,startAt:at,minutes,status:stayStatus,...(anchor&&anchor.lat===la&&anchor.lng===ln?{distanceKm:anchor.distanceKm,routeKey:anchor.routeKey}:{})};
  setNotice('');setEditingId(null);onApply({...schedule,lodgings:[...schedule.lodgings.filter(v=>v.id!==p.id),p]},p.id);
 }
 function updateStay(p:Lodging,finish=false){
  const changed:Lodging=finish?{...p,actualEndAt:Date.now()}:{...p,status:'started',startAt:Date.now(),actualEndAt:undefined};
  onApply({...schedule,lodgings:schedule.lodgings.map(v=>v.id===p.id?changed:v)},p.id);
 }
 const num=(v:string)=>Number(v.replace(',','.'));
 const preview=road&&lat.trim()&&lng.trim()&&Number.isFinite(num(lat))&&Number.isFinite(num(lng))?projectLodging(road,{lat:num(lat),lng:num(lng),...(anchor?{routeKey:anchor.routeKey,distanceKm:anchor.distanceKm}:{})}):null;
 return <Card><Fold title={L('Geçiş ve konaklama planı · ','Pass and overnight plan · ')+(schedule.method==='turkey'?L('Türkiye hız sınırı planı','Türkiye speed limit plan'):schedule.method==='average'?schedule.averageKph+L(' km/sa ortalama',' km/h average'):L('Kayıtlı hızlar','Saved speeds'))} initial={planning||!!seed}><View style={{gap:10}}>
  <SpeedOptions value={speed} road={road} onChange={setSpeed}/><Btn title={L('Hız yöntemini uygula','Apply speed method')} icon={<CheckIcon size={16} color={c.ink}/>} onPress={applySpeeds}/>
  <T v="muted">{L(`Her sürüş saatinde ${plan.hourlyMinutes} dk, 4. saatte onun yerine ${plan.longMinutes} dk mola eklenir.`,`A ${plan.hourlyMinutes} min break is added every riding hour, ${plan.longMinutes} min instead in the 4th hour.`)}</T>
  {timing&&<><T v="small"><T style={s.bold}>{elapsed(timing.profile.totalSeconds)}</T> {L('tahmini sürüş','estimated riding')} · <T style={s.bold}>{timing.breakMinutes} {L('dk','min')}</T> {L('mola','breaks')}</T><T v="small">{L('Tahmini varış','Estimated arrival')} <T style={s.bold}>{date(timing.arrival)}</T></T></>}
  <T v="h3">{L('Konaklama ekle','Add overnight stay')}</T><T v="muted">{L('Yeri ve başlangıç saatini seç. Çıkış ertesi sabaha planlanır.','Pick the place and start time. Departure is planned for the next morning.')}</T>
  <PlaceInput label={L('Konaklama yeri','Overnight place')} value={query} onText={t=>{locationRun.current++;setLocating(false);setQuery(t);setAnchor(null);setLat('');setLng('');}} onPick={p=>void pick(p)}/>
  <Fold title={L('Güzergâhtaki bir durağı seç','Pick a stop on the route')}>{road.stops.map((p:any,i:number)=><Btn key={i} title={p.place+' · '+Math.round(p.distanceKm)+' km'} onPress={()=>{locationRun.current++;setLocating(false);choose({label:p.place,lat:p.lat,lng:p.lng,distanceKm:p.distanceKm,routeKey:road.key});}}/>)}</Fold>
  <Row><View style={{flex:1}}><Field label={L('Enlem','Latitude')} keyboardType="decimal-pad" value={lat} placeholder="38.4200" onChangeText={t=>{setAnchor(null);setLat(t);}}/></View><View style={{flex:1}}><Field label={L('Boylam','Longitude')} keyboardType="decimal-pad" value={lng} placeholder="27.1400" onChangeText={t=>{setAnchor(null);setLng(t);}}/></View></Row>
  <Btn title={locating?L('Konum alınıyor…','Getting location…'):L('Konumumu kullan','Use my location')} disabled={locating} icon={<LocateFixed size={16} color={c.ink}/>} onPress={()=>void gps()}/>
  {preview&&<T v="small">{L('Yaklaşık','About')} {kmMark(preview.distanceKm)}{preview.gapKm>.5?L(' · rotaya '+preview.gapKm.toFixed(1)+' km uzakta. Geçiş hesabı en yakın yol noktasından devam eder.',' · '+preview.gapKm.toFixed(1)+' km off the route. Pass times continue from the nearest road point.'):''}</T>}
  <DateField label={L('Konaklama başlangıcı','Overnight start')} value={start} onChange={setStart}/>
  <Choice label={L('Durum','Status')} value={status} options={[['planned',L('Planlandı','Planned')],['started',L('Başladı','Started')]]} onChange={setStatus}/>
  <Row><Btn title={L('Şimdi başladı','Started now')} disabled={locating} onPress={()=>saveStay(true)}/><Btn kind="primary" title={editingId?L('Konaklamayı güncelle','Update overnight stay'):L('Konaklamayı ekle','Add overnight stay')} disabled={locating} onPress={()=>saveStay()}/></Row>
  {!!notice&&<Notice>{notice}</Notice>}
  {timing&&timing.events.length>0&&<Fold title={L('Mola ve konaklama saatleri · ','Break and overnight times · ')+timing.events.length}>{timing.events.map(e=><View key={e.id} style={{borderTopWidth:1,borderColor:c.line,paddingVertical:6}}>
   <T style={s.bold}>{e.label}</T><T v="muted">{kmMark(e.distanceKm)} · {e.kind==='overnight'?(e.actualEndAt?L('Tamamlandı','Completed'):e.status==='started'?L('Başladı','Started'):L('Planlandı','Planned')):e.kind==='auto-night'?L('Tahmini konaklama','Estimated overnight stay'):L('Planlı mola','Planned break')}</T>
   <T v="small">{date(e.startAt)} → {date(e.endAt)}</T>{e.kind==='overnight'&&e.requestedStartAt<e.startAt-60000&&<T v="muted">{L('Tahmini varışa göre başlangıç güncellendi.','Start updated from the estimated arrival.')}</T>}</View>)}</Fold>}
  {schedule.lodgings.map(p=><View key={p.id} style={{borderTopWidth:1,borderColor:c.line,paddingTop:8,gap:4}}>
   <T style={s.bold}>{p.label}</T><T v="muted">{date(p.startAt)} · {p.actualEndAt?L('Tamamlandı','Completed'):p.status==='started'?L('Başladı','Started'):L('Planlandı','Planned')}</T>
   <Row>{!p.actualEndAt&&<Btn kind="text" title={L('Düzenle','Edit')} onPress={()=>{setEditingId(p.id);choose(p);setStart(istanbulInput(p.startAt));setStatus(p.status);}}/>}
    {!p.actualEndAt&&<Btn kind="text" title={p.status==='started'?L('Konaklamayı bitir','End overnight stay'):L('Şimdi başladı','Started now')} onPress={()=>updateStay(p,p.status==='started')}/>}
    <Btn kind="text" title={L('Kaldır','Remove')} icon={<X size={14} color={c.orange}/>} onPress={()=>onApply({...schedule,lodgings:schedule.lodgings.filter(v=>v.id!==p.id)})}/></Row>
  </View>)}
 </View></Fold></Card>;
}

export function WeatherPanel({plan,active,online,fresh,tick,onPlan,onSchedule,onStay,overnightEnd,onScrollTo}:{onScrollTo:(y:number)=>void;overnightEnd:number|null;plan:any;active:any;online:boolean;fresh:boolean;tick:number;onPlan:()=>void;onSchedule:(schedule:WeatherSchedule)=>void;onStay?:(stay:RouteStay)=>Promise<void>}){
 const [spacing,setSpacing]=useState(35),[now,setNow]=useState(false),[values,setValues]=useState<any[]>([]),[busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [scope,setScope]=useState('all'),[seed,setSeed]=useState<LodgingSeed|null>(null);
 // Card positions inside the panel, so a route warning can scroll to its weather card.
 const panelY=useRef(0),cardY=useRef<Record<string,number>>({});
 const request=useRef(0),road=plan.route,schedule:WeatherSchedule=plan.weatherSchedule||{...PLAN_SPEEDS} as WeatherSchedule;
 const actual:Lodging[]=road&&active&&!active.demo&&active.plan.route?.key===road.key?active.events.filter((e:any)=>e.type==='overnight'&&Number.isFinite(e.location?.lat)&&Number.isFinite(e.location?.lng)).slice(-5).map((e:any)=>({id:'ride-'+e.id,label:L('Sürüşte kaydedilen konaklama','Overnight stay recorded on the ride'),lat:e.location.lat,lng:e.location.lng,startAt:e.startedAt,minutes:e.plannedMinutes||plan.overnightHours*60,status:'started',actualEndAt:e.endedAt||undefined,fromRide:true})):[];
 const live=!!active&&!active.demo;
 const current=live&&active.routeProgress?.key===road?.key?active.routeProgress:null;
 const liveKm:number|null=current?.distanceKm??null;
 const currentMatch=live&&fresh&&current&&!current.uncertain;
 const activeStay=live&&active.mode==='break'&&active.breakCurrent?.type==='overnight';
 const liveSlot=liveKm===null?null:Math.floor(liveKm/5),timeSlot=live?Math.floor(tick/300000):0;
 const timingKey=JSON.stringify([schedule,actual,plan.departure,plan.hourlyMinutes,plan.longMinutes,plan.dailyHours,plan.overnightHours]);
 const dueKey=live?active.pending.map((p:any)=>p.id+':'+p.minutes).join(','):'';
 const baseTiming=useMemo(()=>{
  if(!road)return null;
  if(live&&!currentMatch)return null;
  try{return buildWeatherTiming(road,{...plan,morningDeparture:true},live?futureLodgings(active):mergeLodgings(schedule.lodgings,actual),live?liveTimingAnchor(active,liveKm,tick,overnightEnd):null);}catch{return null;}
 },[road?.key,road?.fetchedAt,timingKey,live,currentMatch,liveSlot,timeSlot,active?.mode,active?.breakCurrent?.startedAt,dueKey,overnightEnd]);
 const advice=useMorningAdvice(road,baseTiming,online&&!live,timeSlot+retry+Math.floor(tick/900000));
 const timing=useMemo(()=>{
  if(!baseTiming||!advice||live)return baseTiming;
  return buildWeatherTiming(road,{...plan,morningDeparture:true,morningAdvice:advice},mergeLodgings(schedule.lodgings,actual));
 },[baseTiming,advice]);
 const latest=timing?.lodgings.filter(p=>p.status==='started').slice().sort((a,b)=>a.startAt-b.startAt).at(-1);
 useEffect(()=>{if(latest&&!live){setNow(false);setScope(latest.id);}},[latest?.id,latest?.endAt,live]);
 const currentScope=scope==='all'?null:timing?.lodgings.find(p=>p.id===scope);
 const showNow=now&&!live;
 const afterStay=showNow?null:currentScope;
 const lower=Math.max(liveKm||0,afterStay?.distanceKm||0);
 useEffect(()=>{
  const id=++request.current;setError('');
  if(!road){setBusy(false);setValues([]);return;}
  const key=(live?'live:':'plan:')+road.key;
  const stored=readWeatherSnapshot(key);
  const locate=loadWeatherLocator();
  const restore=(name:Awaited<typeof locate>)=>stored.filter(p=>p.distanceKm>=lower-.001).map((p,i)=>({...p,id:'forecast-point-'+i,place:name(p),stale:true}));
  if(!online||(live&&!currentMatch)){
   setValues([]);setBusy(false);
   void locate.then(name=>{if(id===request.current)setValues(restore(name));});
   setError(!online?L('Bağlantı yok. Önceki tahminler varsa tarihleriyle gösteriliyor.','No connection. Earlier forecasts are shown with their dates, if any.'):L('Güncel GPS eşleşmesi yok. Yeni geçiş tahmini hesaplanamıyor.','No current GPS match. A new pass forecast cannot be calculated.'));
   return()=>{request.current++;};
  }
  (async()=>{setBusy(true);
   const name=await locate;
   if(id!==request.current)return;
   const saved=restore(name);
   try{
    if(!showNow&&!timing)throw new Error(L('Geçiş saatini hesaplamak için hareket tarihini ve saatini kontrol et.','Check the departure date and time to calculate pass times.'));
    const stays=(timing?.events||[]).filter(e=>e.kind==='overnight'||e.kind==='auto-night'),extraStops=stays.map(p=>({place:p.label,distanceKm:p.distanceKm,lodgingId:p.id}));
    const upcoming:{distanceKm:number}[]=[];
    if(live){for(let km=lower;km<road.totalKm;km+=spacing)upcoming.push({distanceKm:km});}
    const sampled=sampleRoad(road.geometry,spacing,road.totalKm,[...road.stops,...extraStops,...upcoming]).points;
    const points=sampled.filter((p:any)=>p.distanceKm>=lower-.001&&(!live||p.place||upcoming.some(q=>Math.abs(q.distanceKm-p.distanceKm)<.001)||p.distanceKm>=road.totalKm-.001)).map((p:any,i:number)=>{
     const stay=stays.find(v=>v.id===p.lodgingId),at=showNow?Date.now():timing!.timeAt(p.distanceKm);
     const location={lat:stay?.lat??p.lat,lng:stay?.lng??p.lng};
     return {...p,...location,id:'forecast-point-'+i,place:name(location),at:new Date(at).toISOString()};
    });
    let all:any[]=points.map(p=>({...p,pending:true}));if(id!==request.current)return;setValues(all);setProgress('0 / '+points.length+L(' nokta',' points'));
    for(let start=0;start<points.length;start+=20){
     if(id!==request.current)return;
     const query=points.slice(start,start+20).map(p=>({place:p.place.slice(0,150),lat:p.lat,lng:p.lng,distanceKm:p.distanceKm,at:p.at}));
     const batch=await resilientForecastBatch(query);
     if(id!==request.current)return;
     all=all.map((v,i)=>{
      if(i<start||i>=start+batch.length)return v;
      const row=batch[i-start];
      if(row.hours?.[0])return {...v,...row,place:v.place,pending:false};
      const last=stored.find(s=>Math.abs(s.distanceKm-v.distanceKm)<.01);
      return last?{...v,hours:last.hours,fetchedAt:last.fetchedAt,previousAt:last.at,stale:true,error:row.error,pending:false}:{...v,error:row.error,pending:false};
     });
     setValues(all);setProgress(Math.min(start+20,points.length)+' / '+points.length+L(' nokta',' points'));
    }
    saveWeatherSnapshot(key,all);
   }catch(e){if(id===request.current){setValues(saved);setError(e instanceof Error?e.message:L('Güzergâh tahmini hazırlanamadı.','The route forecast could not be prepared.'));}}
   finally{if(id===request.current)setBusy(false);}
  })();
  return()=>{request.current++;};
 },[road?.key,road?.fetchedAt,timing,spacing,showNow,afterStay?.id,retry,online,live,currentMatch,liveSlot]);
 const alerts=values.flatMap(w=>{const warnings=weatherWarnings(w.hours?.[0]);return warnings.length?[{point:w,warnings}]:[];})
  .sort((a,b)=>Number(!!a.point.stale)-Number(!!b.point.stale)||Math.max(...b.warnings.map(w=>w.severity))-Math.max(...a.warnings.map(w=>w.severity))||a.point.distanceKm-b.point.distanceKm);
 function applySchedule(next:WeatherSchedule,focus?:string){onSchedule(next);setNow(false);if(focus)setScope(focus);else if(!next.lodgings.some(p=>p.id===scope)&&!actual.some(p=>p.id===scope))setScope('all');}
 return <View style={{gap:14}} onLayout={e=>{panelY.current=e.nativeEvent.layout.y;}}>
  <Card><T v="h2">{L('Güzergâh tahmini','Route forecast')}</T><T v="muted">{live?L('Mevcut konumdan varışa · tahmini geçiş saatleri','From here to the destination · estimated pass times'):L('ECMWF IFS · Yol boyunca sıcaklık, yağış ve rüzgâr.','ECMWF IFS · Temperature, rain and wind along the road.')}{activeStay?L(' · Konaklama bitişi hesaba katıldı.',' · The end of the overnight stay is included.'):''}</T>
   <Choice label={L('Nokta sıklığı','Point spacing')} value={spacing} options={[[10,L('Ayrıntılı · 10 km','Detailed · 10 km')],[35,L('Her 35 km','Every 35 km')]]} onChange={setSpacing}/>
   {!live&&<Choice label={L('Tahmin zamanı','Forecast time')} value={showNow?'now':'plan'} options={[['now',L('Şimdiki koşullar','Current conditions')],['plan',L('Planlanan geçiş saati','Planned pass time')]]} onChange={v=>setNow(v==='now')}/>}
   <Btn title={L('Yenile','Refresh')} disabled={busy||!road} onPress={()=>setRetry(v=>v+1)}/></Card>
  {!road?<Card><T v="h2">{L('Önce güzergâhını hesapla.','Calculate your route first.')}</T><T>{L('Hava noktaları, seçtiğin güzergâh üzerinden alınır.','Weather points are taken along your chosen route.')}</T><Btn kind="primary" title={L('Yolculuk planına git','Go to trip plan')} onPress={onPlan}/></Card>:<>
   {alerts.length>0&&<Card style={{borderColor:c.orange}}><Row><AlertTriangle size={20} color={c.danger}/><T v="h3">{L('Güzergâh uyarıları','Route warnings')} · {alerts.length} {L('nokta','points')}</T></Row>
    {alerts.map(({point,warnings})=><Pressable key={point.id} accessibilityRole="button" accessibilityHint={L('Bu noktanın hava kartına gider','Goes to this point’s weather card')} onPress={()=>{const y=cardY.current[point.id];if(y!=null)onScrollTo(panelY.current+y-8);}} style={{gap:4,borderTopWidth:1,borderColor:c.line,paddingTop:8}}>
     <T style={s.bold}>{kmMark(point.distanceKm)} · {point.place}{point.stale?L(' · Önceki tahmin',' · Earlier forecast'):''}</T><T v="muted">{date(new Date(point.at).getTime())}</T>
     <Row>{warnings.map(w=><Risk key={w.kind} {...w}/>)}</Row></Pressable>)}</Card>}
   {onStay&&<LodgingRoute road={road} timing={timing} onChoose={onStay} online={online}/>}
   <WeatherTimingEditor plan={plan} schedule={schedule} timing={timing} planning={!showNow&&!live} seed={null} onApply={applySchedule}/>
   {/* The inline editor sits far above the weather cards on a phone, so a chosen point opens it in a sheet. */}
   <Sheet visible={!!seed} title={L('Bu noktada konakla','Stay overnight here')} icon={<Moon size={18} color={c.orange}/>} onClose={()=>setSeed(null)}>
    {seed&&<WeatherTimingEditor plan={plan} schedule={schedule} timing={timing} planning seed={seed} onApply={(next,focus)=>{applySchedule(next,focus);setSeed(null);}}/>}
   </Sheet>
   {!showNow&&!!timing?.lodgings.length&&<Card><Choice label={L('Gösterilen güzergâh','Route shown')} value={currentScope?.id||'all'} options={[['all',live?L('Kalan güzergâh','Remaining route'):L('Tüm güzergâh','Whole route')],...timing.lodgings.map(p=>[p.id,p.label+L(' sonrası · ',' onward · ')+kmMark(p.distanceKm)] as [string,string])]} onChange={setScope}/>
    {afterStay&&<Row><Moon size={16} color={c.ink}/><T v="small"><T style={s.bold}>{afterStay.label}</T> · {kmMark(afterStay.distanceKm)} · {L('Yeniden çıkış','Departs again')}: <T style={s.bold}>{date(afterStay.endAt)}</T></T></Row>}</Card>}
   <T v="small"><T style={s.bold}>{Math.round(road.totalKm-lower)} km{live||afterStay?L(' kalan yol',' remaining'):''} · {values.length} {L('nokta · yaklaşık her','points · about every')} {spacing} km.</T> {showNow?L('Şimdiki saate en yakın tahmin gösterilir.','The forecast nearest to now is shown.'):L('Geçiş saatleri seçilen hızlar, planlı molalar ve konaklamanın bitişiyle hesaplanır.','Pass times use the chosen speeds, planned breaks and the end of overnight stays.')} {L('Uyarılar tahmine dayanır; yol yüzeyi ölçümü değildir.','Warnings are forecasts, not road surface measurements.')}</T>
   <T v="muted">{busy?L('Tahminler alınıyor · ','Getting forecasts · ')+progress:values.length?values.filter(v=>!v.error&&!v.pending).length+' / '+values.length+L(' noktada tahmin alındı.',' points forecast.'):''}</T>
   {!!error&&<Notice>{error}</Notice>}
   {values.map(w=>{const h=w.hours?.[0],warnings=weatherWarnings(h);return <View key={w.id} onLayout={e=>{cardY.current[w.id]=e.nativeEvent.layout.y;}}><Card>
    <T v="eyebrow">{w.lodgingId?L('KONAKLAMA','OVERNIGHT'):w.distanceKm<.001?L('BAŞLANGIÇ','START'):w.distanceKm>=road.totalKm-.001?L('VARIŞ','DESTINATION'):L('YOL ÜZERİNDE','ON THE ROAD')} · {Math.round(w.distanceKm)} KM</T>
    <T v="h3">{w.place}</T>
    <Btn kind="text" title={w.lat.toFixed(4)+', '+w.lng.toFixed(4)+' ↗'} onPress={()=>open('https://www.openstreetmap.org/?mlat='+w.lat+'&mlon='+w.lng+'#map=13/'+w.lat+'/'+w.lng)}/>
    {!showNow&&<T style={s.bold}>{w.lodgingId?L('Yeniden çıkış','Departs again'):L('Geçiş','Passing')}: {date(new Date(w.at).getTime())}</T>}
    {w.pending?<Row><ActivityIndicator color={c.orange}/><T v="small">{L('Tahmin bekleniyor…','Waiting for forecast…')}</T></Row>:!h?<><T v="small">{w.error||L('Bu noktada tahmin yok.','No forecast for this point.')}</T><Btn kind="text" title={L('Tekrar dene','Try again')} disabled={busy} onPress={()=>setRetry(v=>v+1)}/></>:<>
     <T v="small">{w.stale?L('Önceki tahmin · ','Earlier forecast · '):''}{weatherDescription(h.code)} · {date(h.time)}</T>
     {w.stale&&!!w.error&&<T v="muted">{w.error}</T>}
     <Row><T style={{fontSize:36,fontWeight:'700'}}>{num(h.temp)}°</T><CloudSun size={36} color={c.ink}/></Row>
     <T v="small">{L('Rüzgâr','Wind')} {num(h.wind)} {L('km/sa','km/h')} · {L('Hamle','Gusts')} {num(h.gust)} {L('km/sa','km/h')}</T>
     <T v="small">{L('Yağış','Rain')} {h.rain??'—'} mm · {L(`%${h.prob??'—'}`,`${h.prob??'—'}%`)} · {L('Kar','Snow')} {h.snow??'—'} cm</T>
     {warnings.length>0&&<Row>{warnings.map(v=><Risk key={v.kind} {...v}/>)}</Row>}
     <T v="muted">{L('Alındı','Fetched')}: {date(w.fetchedAt)}</T></>}
    {!w.lodgingId&&<Btn kind="text" title={L('Bu noktada konakla','Stay overnight here')} icon={<Moon size={14} color={c.orange}/>} onPress={()=>{setSeed({label:w.place,lat:w.lat,lng:w.lng,distanceKm:w.distanceKm,routeKey:road.key,startAt:showNow?undefined:new Date(w.at).getTime()});setNow(false);}}/>}
   </Card></View>;})}
  </>}
  <T v="muted">{L('Veri: Open-Meteo / ECMWF IFS · CC BY 4.0 · Sınırlar: geoBoundaries / © OpenStreetMap','Data: Open-Meteo / ECMWF IFS · CC BY 4.0 · Boundaries: geoBoundaries / © OpenStreetMap')}</T>
  <Btn title={L('Resmî MGM uyarıları ↗','Official MGM warnings ↗')} onPress={()=>open('https://www.mgm.gov.tr/uyarilar/uyarilar.aspx')}/>
 </View>;
}

const clock=(at:number)=>new Date(at).toLocaleString(locale(),{timeZone:'Europe/Istanbul',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
export function RideWeather({ride,online,tick,fresh,showDetails,onRisk,overnightEnd}:{overnightEnd:number|null;ride:any;online:boolean;tick:number;fresh:boolean;showDetails:()=>void;onRisk:(key:string,body:string,severity:number)=>void}){
 const [result,setResult]=useState<any>(null),[busy,setBusy]=useState(false),[ahead,setAhead]=useState<any[]>([]);
 const road=ride.plan.route,progress=ride.routeProgress;
 const [locate,setLocate]=useState(()=>nearbyProvinceLabel);
 useEffect(()=>{let gone=false;if(road)loadWeatherLocator().then(name=>{if(!gone)setLocate(()=>name);});return()=>{gone=true;};},[road?.key,online]);
 const km=progress?.key===road?.key&&progress?.distanceKm!=null?progress.distanceKm:null;
 const usable=fresh&&km!==null&&!progress?.uncertain;
 const slot=usable?Math.floor(km/5):null;
 const timeSlot=Math.floor(tick/300000);
 const dueKey=ride.pending.map((p:any)=>p.id+':'+p.minutes).join(',');
 const scheduleKey=JSON.stringify(ride.plan.weatherSchedule);
 const timing=useMemo(()=>{
  if(!road||!usable)return null;
  try{return buildWeatherTiming(road,{...ride.plan,morningDeparture:true},futureLodgings(ride),liveTimingAnchor(ride,km,tick,overnightEnd));}catch{return null;}
 },[road?.key,road?.fetchedAt,slot,usable,timeSlot,ride.mode,ride.breakCurrent?.startedAt,dueKey,scheduleKey,overnightEnd]);
 const upcomingStay=ride.mode==='riding'?timing?.events.find(event=>event.morning&&event.startAt>=tick&&event.startAt<=tick+90*60000):null;
 const morningAdvice=useMorningAdvice(road,timing,online,Math.floor(tick/900000),upcomingStay,true);
 const upcomingAdvice=upcomingStay?morningAdvice?.[morningAdviceKey(upcomingStay)]:undefined;
 useEffect(()=>{
  if(upcomingAdvice?.checked&&upcomingStay)onRisk('overnight-preview-'+upcomingStay.id,L('Yaklaşan konaklama sonrası önerilen çıkış ','Suggested departure after the coming overnight stay: ')+clock(upcomingAdvice.at)+'. '+upcomingAdvice.reason,1);
 },[upcomingAdvice,upcomingStay?.id,onRisk]);
 useEffect(()=>{
  let gone=false;
  if(!road||!timing||km===null||!online){setBusy(false);return;}
  const points=[35,70,105].map(distance=>upcomingPoint(road,km,distance))
   .filter((p,i,all)=>p&&all.findIndex(other=>other?.distanceKm===p.distanceKm)===i)
   .map(point=>({...point!,place:locate(point!),at:new Date(timing.timeAt(point!.distanceKm)).toISOString()}));
  if(!points.length)return;
  setBusy(true);
  resilientForecastBatch(points).then(values=>{
   if(gone)return;
   const [value]=values;
   setAhead(values.filter((v:any)=>v.hours?.[0]));
   if(value?.hours?.[0]){setResult({...value,key:road.key});saveWeatherSnapshot('ahead:'+road.key,[value]);}
   else setResult({...readWeatherSnapshot('ahead:'+road.key)[0],key:road.key,error:value?.error||L('Hava verisi alınamadı.','Weather data unavailable.')});
  }).catch(()=>{if(!gone){setAhead([]);setResult({...readWeatherSnapshot('ahead:'+road.key)[0],key:road.key,error:L('Hava verisi alınamadı.','Weather data unavailable.')});}}).finally(()=>{if(!gone)setBusy(false);});
  return()=>{gone=true;};
 },[road?.key,road?.fetchedAt,timing,online,locate]);
 const current=result?.key===road?.key?result:null;
 const [cached,setCached]=useState<any>(null);
 useEffect(()=>{setCached(road?readWeatherSnapshot('ahead:'+road.key)[0]:null);},[road?.key]);
 const forecast=current||cached;
 const forecastPlace=forecast?.hours?.[0]?locate(forecast):'';
 const stale=!current||!usable||!online||busy||!!current.error||tick-(current.fetchedAt||0)>900000;
 const h=forecast?.hours?.[0],risks=weatherWarnings(h).sort((a,b)=>b.severity-a.severity);
 const upcomingRisks=(!stale?ahead:[]).flatMap(point=>weatherWarnings(point.hours[0]).map(risk=>({point,risk})))
  .sort((a,b)=>b.risk.severity-a.risk.severity||a.point.distanceKm-b.point.distanceKm);
 const top=upcomingRisks[0];
 useEffect(()=>{
  if(!top)return;
  onRisk('weather-'+top.risk.kind,top.risk.label+L('. Yaklaşık '+Math.round(top.point.distanceKm)+'. kilometre, ','. Around kilometre '+Math.round(top.point.distanceKm)+', ')+top.point.place+'.',top.risk.severity);
 },[top?.point.distanceKm,top?.risk.kind,top?.risk.severity,onRisk]);
 if(!road||ride.demo)return null;
 const where=km!=null&&ride.location?locate(ride.location):null;
 return <Card>
  <Row><MapPin size={18} color={c.ink}/><T v="h3">{progress?.deviated?L('Rota dışında','Off route'):where||L('Rota konumu bekleniyor','Waiting for route position')}</T></Row>
  <T v="small">{km!=null?(!usable?L('Son eşleşme · ','Last match · '):'')+Math.round(km)+' / '+Math.round(road.totalKm)+' km':L('Güncel GPS konumu gerekli.','A current GPS position is needed.')}{ride.location?.at?L(' · Konum: ',' · Location: ')+clock(ride.location.at):''}</T>
  {timing&&<T v="small">{L('Tahmini kalan süre','Estimated time left')} <T style={s.bold}>{Math.max(0,Math.ceil((timing.arrival-tick)/60000))} {L('dk','min')}</T> · {L('Varış','Arrival')} {clock(timing.arrival)}</T>}
  <Row><CloudSun size={18} color={c.ink}/><T v="h3">{L('Yaklaşık 35 km ilerisi','About 35 km ahead')}</T></Row>
  {busy&&<T v="muted">{L('Güncel tahmin alınıyor…','Getting current forecast…')}</T>}
  {!usable&&<T v="muted">{L('Güncel rota konumu doğrulanamadı.','Current route position could not be verified.')}</T>}
  {!!current?.error&&<T v="muted">{current.error}</T>}
  {h?<><T v="small"><T style={s.bold}>{forecastPlace}</T> · {kmMark(forecast.distanceKm)} · {Math.round(h.temp)}°C · {weatherDescription(h.code)}</T>
   <T v="muted">{stale?L('Önbellekteki tahmin · ','Cached forecast · '):''}{L('Geçiş','Passing')} {clock(new Date(forecast.at).getTime())} · {L('Alındı','Fetched')} {clock(forecast.fetchedAt)}</T>
   {!!risks.length&&<Row>{risks.map(r=><Risk key={r.kind} {...r}/>)}</Row>}</>:!busy&&<T v="small">{L('Bu kesim için hava tahmini henüz yok.','No forecast for this stretch yet.')}</T>}
  {top&&top.point!==forecast&&Math.abs(top.point.distanceKm-(forecast?.distanceKm??0))>.001&&<T v="small"><T style={s.bold}>{top.point.place}</T> · {kmMark(top.point.distanceKm)} · {top.risk.severity===2?L('Yüksek risk','High risk'):L('Dikkat','Caution')} · {top.risk.label}</T>}
  <Btn kind="text" title={L('Kalan güzergâhın havası','Weather on the rest of the route')} onPress={showDetails}/>
 </Card>;
}

// Weather where the rider is, for rides without a route: refreshed every 15 min or after ~10 km.
export function HereWeather({ride,online,tick,onRisk}:{ride:any;online:boolean;tick:number;onRisk:(key:string,body:string,severity:number)=>void}){
 const at=ride.location;
 const [value,setValue]=useState<any>(null),[busy,setBusy]=useState(false);
 const [locate,setLocate]=useState(()=>nearbyProvinceLabel);
 useEffect(()=>{let gone=false;loadWeatherLocator().then(name=>{if(!gone)setLocate(()=>name);});return()=>{gone=true;};},[]);
 const cell=at?Math.round(at.lat*10)+':'+Math.round(at.lng*10):'';
 const slot=Math.floor(tick/900000);
 useEffect(()=>{
  if(!at||!online)return;
  let gone=false;setBusy(true);
  resilientForecastBatch([{place:'',lat:at.lat,lng:at.lng,at:new Date().toISOString()}])
   .then(([v])=>{if(!gone)setValue((old:any)=>v.error&&old?.hours?old:{...v,place:locate(at)});})
   .catch(()=>{if(!gone)setValue({error:L('Hava verisi alınamadı.','Weather data unavailable.')});})
   .finally(()=>{if(!gone)setBusy(false);});
  return()=>{gone=true;};
 },[cell,slot,online,locate]);
 // A kept forecast can be hours old: start at the hour nearest to now.
 const hours:any[]=(value?.hours||[]).filter((h:any)=>h.time+1800000>tick);
 const risks=hours.slice(0,4).flatMap((h:any)=>weatherWarnings(h).map(risk=>({h,risk}))).sort((a,b)=>b.risk.severity-a.risk.severity);
 const top=risks[0];
 useEffect(()=>{if(top)onRisk('here-'+top.risk.kind,top.risk.label+L(' · saat ',' · at ')+clock(top.h.time)+'.',top.risk.severity);},[top?.risk.kind,top?.risk.severity,onRisk]);
 if(ride.demo)return null;
 return <Card>
  <Row><CloudSun size={18} color={c.ink}/><T v="h3">{L('Bulunduğun yerin havası','Weather where you are')}</T></Row>
  {!at&&<T v="muted">{L('Konum bekleniyor…','Waiting for location…')}</T>}
  {!online&&<T v="muted">{L('Bağlantı yok. Son tahmin gösteriliyor.','No connection. Showing the last forecast.')}</T>}
  {busy&&!hours.length&&<T v="muted">{L('Tahmin alınıyor…','Getting forecast…')}</T>}
  {!!value?.error&&<T v="muted">{value.error}</T>}
  {!busy&&!!value?.hours&&!hours.length&&<T v="muted">{L('Bu saat için güncel tahmin yok.','No current forecast for this hour.')}</T>}
  {hours[0]&&<><T v="small"><T style={s.bold}>{value.place}</T> · {Math.round(hours[0].temp)}°C · {weatherDescription(hours[0].code)}</T>
   <T v="small">{L('Rüzgâr','Wind')} {num(hours[0].wind)} {L('km/sa','km/h')} · {L('Hamle','Gusts')} {num(hours[0].gust)} {L('km/sa','km/h')} · {L('Yağış','Rain')} {L(`%${hours[0].prob??'—'}`,`${hours[0].prob??'—'}%`)}</T>
   {hours.slice(1,4).map((h:any)=><T key={h.time} v="muted">{clock(h.time)} · {Math.round(h.temp)}°C · {weatherDescription(h.code)} · {L(`%${h.prob??'—'}`,`${h.prob??'—'}%`)}</T>)}
   {!!risks.length&&<Row>{risks.filter((r,i)=>risks.findIndex(o=>o.risk.kind===r.risk.kind)===i).map(r=><Risk key={r.risk.kind} {...r.risk}/>)}</Row>}
   <T v="muted">{L('Alındı','Fetched')} {clock(value.fetchedAt)} · ECMWF · Open-Meteo</T></>}
 </Card>;
}
