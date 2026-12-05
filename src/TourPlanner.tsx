import {useState} from 'react';
import {ActivityIndicator,View} from 'react-native';
import {LocateFixed,Route} from 'lucide-react-native';
import type {Place} from '../shared/lib/places';
import {findFastTour,findScenicTour,tourLegs,tourTiming,type TourOption,type TourSettings} from '../shared/lib/tour';
import {loadWeatherLocator} from '../shared/lib/weather-location';
import {istanbulInput} from '../shared/lib/weather-timing.mjs';
import {RouteMap,SpeedOptions} from './parts';
import {currentPosition} from './store';
import {L} from '../shared/lib/i18n.mjs';
import {Btn,c,Card,Check,Choice,Notice,Row,s,T} from './ui';

type Result=TourOption;
type Kind='short'|'medium'|'long'|'explore';
// A range, not an exact hour: a wide window finds loops even where roads are few.
const KINDS=():Record<Kind,{title:string;min:number;max:number;hint:string}>=>({
 short:{title:L('Kısa · 1–3 sa','Short · 1–3 h'),min:1,max:3,hint:L('Yakın çevrede kısa bir halka.','A short loop close by.')},
 medium:{title:L('Orta · 2–5 sa','Medium · 2–5 h'),min:2,max:5,hint:L('Yarım günlük bir halka.','A half-day loop.')},
 long:{title:L('Uzun · 4–6 sa','Long · 4–6 h'),min:4,max:6,hint:L('Günü dolduran uzun bir halka.','A long loop that fills the day.')},
 explore:{title:L('Keşif','Discovery'),min:0,max:6,hint:L('Yakındaki 1–2 tarihî veya manzaralı yerden geçen bir halka. Yerleri uygulama seçer.','A loop through 1–2 historic or scenic places nearby. The app picks them.')},
});
const time=(ms:number)=>{const m=Math.round(ms/60000);return m<60?m+L(' dk',' min'):Math.floor(m/60)+L(' sa ',' h ')+String(m%60).padStart(2,'0')+L(' dk',' min');};

export default function TourPlanner({defaults,disabled,onDraft}:{defaults:TourSettings;disabled:boolean;onDraft:(result:Result,settings:TourSettings,hours:number)=>void}){
 const [kind,setKind]=useState<Kind>('short');
 const [settings,setSettings]=useState(defaults),[home,setHome]=useState<Place|null>(null);
 const [options,setOptions]=useState<Result[]>([]),[result,setResult]=useState<Result|null>(null);
 const [resultSettings,setResultSettings]=useState<TourSettings|null>(null);
 const [busy,setBusy]=useState(''),[notice,setNotice]=useState('');
 const range=KINDS()[kind],explore=kind==='explore';
 const valid=settings.weatherSchedule.method!=='average'||Number(settings.weatherSchedule.averageKph)>=10&&Number(settings.weatherSchedule.averageKph)<=180;
 const off=disabled||!!busy;
 function clearResult(){setResult(null);setOptions([]);setNotice('');}
 const legsOf=(option:Result)=>resultSettings?tourLegs(option.route,tourTiming(option.route,resultSettings),resultSettings.departure):null;
 const stopsOf=(option:Result)=>(option.request.viaPlaces||[]).filter(p=>!p.id.startsWith('tour-')).map(p=>p.name).join(', ');
 async function locate(){
  setBusy(L('Konum alınıyor…','Getting location…'));clearResult();setHome(null);
  try{
   const p=await currentPosition();
   if(p.accuracy>150){setNotice(L('Konum doğruluğu düşük. Açık bir alanda yeniden dene.','Location accuracy is low. Try again in an open area.'));return;}
   if(p.lat<35||p.lat>43||p.lng<25||p.lng>45){setNotice(L('Tur planlama Türkiye içindeki konumları destekliyor.','Tour planning supports locations in Türkiye.'));return;}
   const name=(await loadWeatherLocator())(p);
   setHome({id:'tour-start',name,label:name,kind:L('Tur başlangıcı','Tour start'),lat:p.lat,lng:p.lng});
  }catch(e){setNotice(e instanceof Error?e.message:L('Konum alınamadı. Yeniden dene.','Location unavailable. Try again.'));}
  finally{setBusy('');}
 }
 async function generate(){
  if(!home||!valid)return;
  const config={...settings,departure:istanbulInput(Date.now()+10*60000),weatherSchedule:{...settings.weatherSchedule,lodgings:[]}};
  clearResult();setBusy(L('Tur rotası aranıyor…','Searching for a tour route…'));setResultSettings(config);
  // Each found tour shows at once; the first stays selected unless the rider picks another.
  const show=(list:Result[])=>{if(!list.length)return;setOptions(list);setResult(current=>current&&list.includes(current)?current:list[0]);};
  try{
   if(explore){
    const {tours,places,usableResponses}=await findScenicTour(home,config,setBusy,range.max,show);
    if(!tours.length){setNotice(!places?L('40 km içinde kayıtlı tarihî veya manzaralı yer bulunamadı. Kısa veya orta tur deneyebilirsin.','No historic or scenic place found within 40 km. Try a short or medium tour.'):usableResponses?L('Yakındaki yerlerden geçen uygun bir halka bulunamadı. Kısa veya orta tur deneyebilirsin.','No suitable loop through nearby places was found. Try a short or medium tour.'):L('Harita kaynağından yol verisi alınamadı. Bağlantını kontrol edip yeniden dene.','Road data could not be loaded. Check your connection and try again.'));return;}
    show(tours);return;
   }
   const {tours,shorter,closestOver,usableResponses}=await findFastTour(home,range.max,config,setBusy,range.min,found=>show(found.tours.length?found.tours:found.shorter));
   if(!tours.length&&!shorter.length){
    setNotice(Number.isFinite(closestOver)?L('Bulunan en kısa halka yaklaşık '+time(closestOver)+' sürüyor. Daha uzun bir tur türü seçebilirsin.','The shortest loop found takes about '+time(closestOver)+'. You can pick a longer tour type.'):usableResponses?L('Bu çevrede farklı yoldan dönen bir halka bulunamadı. Yeniden dene; her denemede farklı yönler aranır.','No loop returning by a different road was found here. Try again; each try searches other directions.'):L('Harita kaynağından yol verisi alınamadı. Bağlantını kontrol edip yeniden dene.','Road data could not be loaded. Check your connection and try again.'));
    return;
   }
   if(!tours.length)setNotice(L('Bu tür için yeterince uzun halka bulunamadı. Daha kısa halkalardan birini seçebilirsin.','No loop long enough for this type. You can pick one of the shorter loops.'));
   show(tours.length?tours:shorter);
  }catch(e){setNotice(e instanceof Error?e.message:L('Tur hesaplanamadı.','The tour could not be calculated.'));}
  finally{setBusy('');}
 }
 return <Card>
  <Choice label={L('Tur türü','Tour type')} disabled={off} value={kind} options={(Object.entries(KINDS()) as [Kind,{title:string}][]).map(([k,v])=>[k,v.title])} onChange={k=>{setKind(k);clearResult();}}/>
  <T v="muted">{range.hint}</T>
  <Choice label={L('Geçiş tercihi','Toll preference')} disabled={off} value={settings.tolls||'allow'} options={[['allow',L('Ücretli yollara izin ver','Allow toll roads')],['avoid',L('Ücretsiz yollar','Toll-free roads')]]} onChange={tolls=>{setSettings({...settings,tolls});clearResult();}}/>
  <SpeedOptions value={settings.weatherSchedule} onChange={weatherSchedule=>{setSettings({...settings,weatherSchedule});clearResult();}}/>
  <T v="muted">{L(`Süreye ${settings.hourlyMinutes} dk saatlik ve ${settings.longMinutes} dk dört saatlik mola eklenir. Ziyaret süresi ayrıca planlanmalıdır.`,`${settings.hourlyMinutes} min hourly and ${settings.longMinutes} min four-hour breaks are added. Plan visit time separately.`)}</T>
  <Btn title={home?L('Konumu yenile','Refresh location'):L('Konumumu kullan','Use my location')} disabled={off} icon={<LocateFixed size={18} color={c.ink}/>} onPress={()=>void locate()}/>
  {home&&<T style={s.bold}>{home.label}</T>}
  {home&&<Btn kind="primary" title={result?L('Başka tur öner','Suggest another tour'):explore?L('Keşif turu oluştur','Create a discovery tour'):L('Tur oluştur','Create tour')} disabled={off||!valid} icon={<Route size={18} color="#fff"/>} onPress={()=>void generate()}/>}
  {options.length>1&&<View style={{gap:8}}>
   <T v="h3">{L('Önerilen turlar','Suggested tours')}</T>
   {options.map((option,index)=><Check key={option.route.key} label={L('Tur ','Tour ')+(index+1)} checked={result===option} disabled={disabled} onChange={()=>setResult(option)}>
    <T style={s.bold}>{L('Tur','Tour')} {index+1} · {option.route.totalKm.toFixed(0)} km · {L('yaklaşık','about')} {time(option.total)}</T>
    {explore&&<T v="small">{stopsOf(option)}</T>}
    {option.clover&&<T v="small">{L('Yonca: başlangıçtan bir kez geçer','Clover: passes the start once')}</T>}
   </Check>)}
  </View>}
  {result&&resultSettings&&<View style={{gap:8}}>
   <RouteMap road={result.route}/>
   <T style={s.bold}>{result.route.totalKm.toFixed(0)} km · {L('molalarla yaklaşık','about, with breaks,')} {time(result.total)}</T>
   {explore&&<T>{L('Duraklar','Stops')}: {stopsOf(result)}</T>}
   {(()=>{const legs=legsOf(result);return legs&&<T v="small">{L('Gidiş','Out')} {legs.outboundKm.toFixed(0)} km · {time(legs.outbound)} · {L('Dönüş','Back')} {legs.returnKm.toFixed(0)} km · {time(legs.returning)}</T>;})()}
   <T v="muted">{result.clover?L('Yonca tur: yolun ortasında başlangıç noktasından bir kez geçer. Bu çevrede düz halka bulunamadı.','Clover tour: passes the start point once midway. No simple loop was found here.'):L('Tur başladığın noktaya farklı bir yoldan döner. Kısa ortak yol kesimleri olabilir.','The tour returns to your start by a different road. Short shared stretches are possible.')}</T>
   <Btn kind="primary" title={L('Yolculuk taslağına al','Move to trip draft')} disabled={disabled} onPress={()=>onDraft(result,resultSettings,range.max)}/>
  </View>}
  {!!busy&&<Row><ActivityIndicator color={c.orange}/><T v="small">{options.length?L('Daha fazla tur aranıyor… Bulunanları şimdiden seçebilirsin.','Searching for more tours… You can already pick one found.'):busy}</T></Row>}
  {!!notice&&<Notice>{notice}</Notice>}
 </Card>;
}
