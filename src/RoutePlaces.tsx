import {useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,View} from 'react-native';
import {ArrowDownUp,X} from 'lucide-react-native';
import {exactLocal,placeCoverage,type Place} from '../shared/lib/places';
import {stopSuggestions,type RoutePlan} from '../shared/lib/routing';
import {routeKey} from '../shared/lib/routing-utils.mjs';
import {estimateStop,type StopEstimate} from '../shared/lib/stop-estimate';
import {extraKm,extraTime} from '../shared/lib/detour-format.mjs';
import {PlaceInput} from './parts';
import {L} from '../shared/lib/i18n.mjs';
import {Btn,c,Card,Check,Choice,Notice,open,Row,s,T} from './ui';
import {kindLabel} from '../shared/lib/places';

type EstimateEntry={value?:StopEstimate;error?:string};
const Chip=({label,onRemove,disabled}:{label:string;onRemove:()=>void;disabled?:boolean})=>
 <Row style={{backgroundColor:c.sage,borderRadius:20,paddingLeft:12,paddingRight:6,paddingVertical:4}}><T v="small">{label}</T>
  <Pressable accessibilityRole="button" accessibilityLabel={L(label+' kaldır','Remove '+label)} disabled={disabled} onPress={onRemove} hitSlop={10}><X size={14} color={c.ink}/></Pressable></Row>;

export default function RoutePlaces({plan,onChange,disabled}:{plan:RoutePlan;onChange:(patch:Partial<RoutePlan>)=>void;disabled:boolean}){
 const [viaQuery,setViaQuery]=useState(''),[suggestions,setSuggestions]=useState<Place[]>([]),[busy,setBusy]=useState(false),[warning,setWarning]=useState(''),[retry,setRetry]=useState(0),[filter,setFilter]=useState('all'),[notice,setNotice]=useState('');
 const [estimateState,setEstimateState]=useState<{key:string;values:Record<string,EstimateEntry>}>({key:'',values:{}}),[estimateRetry,setEstimateRetry]=useState(0);
 const manual:Place[]=plan.viaPlaces||plan.via.split(',').map(v=>v.trim()).filter(Boolean).map((name,i)=>({id:'legacy-'+i,name,label:name,kind:'Ara durak'}));
 const selected=plan.selectedStops||[],key=routeKey({...plan,selectedStops:[]}),scenic=plan.routeStyle==='scenic';
 useEffect(()=>{
  let gone=false;setSuggestions([]);setWarning('');setBusy(false);
  if(!scenic||disabled)return;
  if((!plan.originPlace&&!exactLocal(plan.origin))||(!plan.destinationPlace&&!exactLocal(plan.destination))){setWarning(L('Otomatik öneriler için başlangıç ve varışı arama listesinden seç.','Pick start and destination from the search list for automatic suggestions.'));return;}
  if(plan.origin.trim()===plan.destination.trim()){setWarning(L('Başlangıç ve varış farklı olmalı.','Start and destination must differ.'));return;}
  const timer=setTimeout(()=>{setBusy(true);stopSuggestions(plan).then(r=>{if(!gone){setSuggestions(r.places);setWarning(r.warning||'');}}).catch(e=>{if(!gone)setWarning(e.message||L('Duraklar alınamadı.','Stops could not be loaded.'));}).finally(()=>{if(!gone)setBusy(false);});},800);
  return()=>{gone=true;clearTimeout(timer);};
 },[key,scenic,disabled,retry]);
 function setManual(next:Place[]){onChange({viaPlaces:next,via:next.map(p=>p.name).join(', '),selectedStops:[]});}
 function toggle(p:Place){if(selected.some(v=>v.id===p.id)){onChange({selectedStops:selected.filter(v=>v.id!==p.id)});setNotice('');}else if(selected.length<3){onChange({selectedStops:[...selected,p]});setNotice('');}else setNotice(L('En fazla 3 öneri seçebilirsin. Yeni bir yer için bir seçimi kaldır.','You can pick at most 3 suggestions. Remove one to add a new place.'));}
 const visible=suggestions.filter(p=>filter==='all'||(filter==='history'?p.kind==='Tarihî yer'||p.kind==='Müze':p.kind==='Manzara noktası'||p.kind==='Önemli yer'));
 const comparisonKey=routeKey(plan),estimates=estimateState.key===comparisonKey?estimateState.values:{};
 const eligible=visible.filter(p=>selected.length<3||selected.some(v=>v.id===p.id));
 const eligibleKey=eligible.map(p=>p.id).join('|');
 useEffect(()=>{
  if(!scenic||disabled||!eligible.length)return;
  const controller=new AbortController(),{signal}=controller;
  setEstimateState(previous=>previous.key===comparisonKey?previous:{key:comparisonKey,values:{}});
  function update(id:string,value:EstimateEntry){if(!signal.aborted)setEstimateState(previous=>previous.key===comparisonKey?{key:comparisonKey,values:{...previous.values,[id]:value}}:previous);}
  (async()=>{for(const place of eligible){
   if(signal.aborted)break;
   try{const value=await estimateStop(plan,place,signal);if(value.contextKey===comparisonKey&&value.candidateId===place.id)update(place.id,{value});else update(place.id,{error:L('Güzergâh değişti. Tekrar hesapla.','The route changed. Calculate again.')});}
   catch(e){if(!signal.aborted)update(place.id,{error:e instanceof Error?e.message:L('Ek yol ve süre hesaplanamadı.','Extra distance and time could not be calculated.')});}
  }})();
  return()=>controller.abort();
 },[comparisonKey,eligibleKey,scenic,disabled,estimateRetry]);

 return <View style={{gap:12}}>
  <PlaceInput label={L('Başlangıç','Start')} value={plan.origin} disabled={disabled} onText={origin=>onChange({origin,originPlace:null,selectedStops:[]})} onPick={p=>onChange({origin:p.label,originPlace:p,selectedStops:[]})}/>
  <Btn kind="text" title={L('Başlangıç ve varışı değiştir','Swap start and destination')} disabled={disabled} icon={<ArrowDownUp size={16} color={c.orange}/>} onPress={()=>onChange({origin:plan.destination,destination:plan.origin,originPlace:plan.destinationPlace,destinationPlace:plan.originPlace,viaPlaces:manual.length?[...manual].reverse():undefined,via:manual.map(p=>p.name).reverse().join(', '),selectedStops:[]})}/>
  <PlaceInput label={L('Varış','Destination')} value={plan.destination} disabled={disabled} onText={destination=>onChange({destination,destinationPlace:null,selectedStops:[]})} onPick={p=>onChange({destination:p.label,destinationPlace:p,selectedStops:[]})}/>
  <T v="muted">{placeCoverage.provinces} {L('il','provinces')} · {placeCoverage.districts} {L('ilçe · Haritada kayıtlı tarihî ve önemli yerler.','districts · Historic and notable places on the map.')}</T>
  <PlaceInput label={L('Kendi durağını ekle','Add your own stop')} value={viaQuery} disabled={disabled||manual.length>=3} placeholder={manual.length>=3?L('3 durak eklendi','3 stops added'):L('İl, ilçe veya ziyaret noktası ara','Search a province, district or place to visit')} onText={setViaQuery} onPick={p=>{if(!manual.some(v=>v.id===p.id))setManual([...manual,p]);setViaQuery('');}}/>
  {manual.length>0&&<Row>{manual.map((p,i)=><Chip key={p.id} label={(i+1)+'. '+p.label} disabled={disabled} onRemove={()=>setManual(manual.filter((_,j)=>i!==j))}/>)}</Row>}
  <Choice label={L('Geçiş tercihi','Toll preference')} disabled={disabled} value={plan.tolls||'allow'} options={[['allow',L('Ücretli geçiş kullanılabilir','Tolls allowed')],['avoid',L('Ücretsiz geçiş','Toll-free')]]} onChange={tolls=>onChange({tolls,selectedStops:[]})}/>
  <Choice label={L('Yol tercihi','Road preference')} disabled={disabled} value={plan.routeStyle||'shortest'} options={[['shortest',L('En kısa','Shortest')],['fastest',L('En hızlı','Fastest')],['scenic',L('Manzaralı','Scenic')]]} onChange={routeStyle=>onChange({routeStyle,selectedStops:[]})}/>
  <T v="muted">{L('Bir geçiş ve bir yol tercihi birlikte uygulanır.','One toll and one road preference apply together.')}</T>
  {scenic&&<Card style={{backgroundColor:c.bg}}>
   <Row style={{justifyContent:'space-between'}}><View style={{flex:1}}><T v="h3">{L('Yol üstünde keşfet.','Discover along the way.')}</T><T v="muted">{plan.tolls==='avoid'?L('Ücretsiz geçiş','Toll-free'):L('Ücretli geçişe izin verilen','Tolls allowed')} {L('güzergâh çevresindeki öneriler','route · nearby suggestions')} · {selected.length}/3 {L('seçildi','picked')}</T></View>
    <Btn kind="text" title={L('Yenile','Refresh')} disabled={disabled||busy} onPress={()=>setRetry(v=>v+1)}/></Row>
   {selected.length>0&&<Row>{selected.map(p=><Chip key={p.id} label={p.name} disabled={disabled} onRemove={()=>toggle(p)}/>)}</Row>}
   {busy&&<Row><ActivityIndicator color={c.orange}/><T v="small">{L('Güzergâha uygun tarihî ve manzaralı yerler aranıyor…','Searching historic and scenic places along the route…')}</T></Row>}
   {!!warning&&<T v="small" role="alert">{warning}</T>}
   {!!suggestions.length&&<>
    <Choice value={filter} options={[['all',L('Tümü','All')],['history',L('Tarihî yerler','Historic places')],['scenic',L('Manzara / önemli yerler','Views / notable places')]]} onChange={setFilter}/>
    {visible.map(p=>{
     const checked=selected.some(v=>v.id===p.id),entry=estimates[p.id],estimate=entry?.value,limit=!checked&&selected.length>=3;
     return <Card key={p.id} style={checked?{borderColor:c.orange}:undefined}>
      <Check label={p.name} checked={checked} disabled={disabled||(!checked&&(limit||!estimate))} onChange={()=>toggle(p)}>
       <T v="muted">{kindLabel(p.kind)}</T><T style={s.bold}>{p.name}</T><T v="small">{p.province||'Türkiye'}</T></Check>
      {estimate?<T v="small">{L('Yol farkı','Extra distance')} <T style={s.bold}>{extraKm(estimate.extraKm)}</T> · {L('Sürüş farkı','Extra riding')} <T style={s.bold}>{extraTime(estimate.extraSeconds)}</T></T>
       :limit?<T v="small">{L('3 öneri seçildi.','3 suggestions picked.')}</T>
       :entry?.error?<Row><T v="small">{L('Ek yol ve süre hesaplanamadı.','Extra distance and time could not be calculated.')}</T><Btn kind="text" title={L('Tekrar hesapla','Calculate again')} onPress={()=>{setEstimateState(previous=>({...previous,values:{...previous.values,[p.id]:{}}}));setEstimateRetry(v=>v+1);}}/></Row>
       :<T v="muted">{L('Ek yol ve süre hesaplanıyor…','Calculating extra distance and time…')}</T>}
      <T v="muted">{L(`${Math.round(p.distanceKm||0)}. km yakınında · yola kuş uçuşu ${(p.gapKm||0).toFixed(1)} km`,`near km ${Math.round(p.distanceKm||0)} · ${(p.gapKm||0).toFixed(1)} km from the road as the crow flies`)}</T>
      {p.osmUrl&&<Btn kind="text" title={L('Haritada incele ↗','View on the map ↗')} onPress={()=>open(p.osmUrl!)}/>}
     </Card>;
    })}
    {!visible.length&&<T v="small">{L('Bu türde öneri bulunmadı. Tümü seçeneğini kullanabilirsin.','No suggestions of this type. Try All.')}</T>}
   </>}
   {!!notice&&<Notice>{notice}</Notice>}
   <T v="muted">{L('Yol ve sürüş farkı, duraklı ve duraksız güzergâhın karşılaştırmasıdır. Ziyaret süresi dahil değildir. Kilometre ve süre tahminidir.','Extra distance and riding compare the route with and without the stop. Visit time is not included. Distances and times are estimates.')}</T>
  </Card>}
  <T v="muted">{L('İl/ilçe: TurkiyeAPI · Yerler: © OpenStreetMap / Photon','Provinces/districts: TurkiyeAPI · Places: © OpenStreetMap / Photon')}</T>
 </View>;
}
