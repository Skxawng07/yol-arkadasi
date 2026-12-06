import {useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Image,Pressable,StyleSheet,TextInput,View} from 'react-native';
import Svg,{Circle,G,Polyline,Text as SvgText} from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import {MapPin,Search} from 'lucide-react-native';
import type {Road} from '../shared/lib/routing';
import type {WeatherSchedule} from '../shared/lib/weather-timing-types';
import {sectionProfile} from '../shared/lib/road-profile.mjs';
import {localMatches,searchPlaces,fold,type Place} from '../shared/lib/places';
import {userAgent} from './setup';
import {L,locale} from '../shared/lib/i18n.mjs';
import {c,Choice,Field,NumField,Notice,open,s,T} from './ui';
import {kindLabel} from '../shared/lib/places';

function mercator([lng,lat]:number[],world:number){
 const y=Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
 return [(lng+180)/360*world,(1-y/Math.PI)*world/2];
}
// Same OSM tile drawing as the web RouteMap, through react-native-svg.
export function RouteMap({road,caption}:{road:Road;caption?:string}){
 const [width,setWidth]=useState(0);
 const normalized=road.geometry.map(point=>mercator(point,1));
 const xs=normalized.map(p=>p[0]),ys=normalized.map(p=>p[1]);
 const cx=(Math.max(...xs)+Math.min(...xs))/2,cy=(Math.max(...ys)+Math.min(...ys))/2;
 const span=Math.max((Math.max(...xs)-Math.min(...xs))/700,(Math.max(...ys)-Math.min(...ys))/245,1/1048576);
 const zoom=Math.max(0,Math.min(12,Math.floor(Math.log2(1/(span*256)))));
 const world=256*2**zoom,left=cx*world-410,top=cy*world-175;
 const project=(p:number[])=>{const [x,y]=mercator(p,world);return [x-left,y-top];};
 const tiles=[];
 for(let x=Math.floor(left/256);x<=Math.floor((left+820)/256);x++){
  for(let y=Math.max(0,Math.floor(top/256));y<2**zoom&&y<=Math.floor((top+350)/256);y++){
   const col=(x+2**zoom)%2**zoom;
   // OSM blocks tiles without an app User-Agent; svg images cannot send headers, native ones can.
   tiles.push(<Image key={x+':'+y} style={{position:'absolute',left:x*256-left,top:y*256-top,width:256,height:256}} source={{uri:'https://tile.openstreetmap.org/'+zoom+'/'+col+'/'+y+'.png',headers:{'User-Agent':userAgent}}}/>);
  }
 }
 const line=road.geometry.map(p=>project(p).join(',')).join(' ');
 return <View accessible accessibilityLabel={L('OpenStreetMap üzerinde hesaplanan güzergâh ve duraklar','Route and stops calculated on OpenStreetMap')} style={{borderRadius:12,overflow:'hidden'}}>
  <View onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{aspectRatio:820/350,backgroundColor:'#edf0e7',overflow:'hidden'}}>
  <View style={{position:'absolute',width:820,height:350,transformOrigin:'top left',transform:[{scale:width/820}]}}>{tiles}</View>
  <Svg viewBox="0 0 820 350" style={StyleSheet.absoluteFill}>
   <Polyline points={line} fill="none" stroke="white" strokeWidth={8} strokeLinejoin="round"/>
   <Polyline points={line} fill="none" stroke="#d5552a" strokeWidth={4} strokeLinejoin="round"/>
   {road.stops.map((stop,i)=>{const [x,y]=project([stop.lng,stop.lat]);return <G key={i}>
    <Circle cx={x} cy={y} r={7} fill={i===0?'#283c38':'#d5552a'} stroke="white" strokeWidth={3}/>
    <SvgText x={x} y={y-13} textAnchor="middle" fontSize={13} fill="#243c37" stroke="#fff" strokeWidth={0.6}>{stop.place.slice(0,28)}</SvgText>
   </G>;})}
  </Svg>
  </View>
  <Pressable onPress={()=>open('https://www.openstreetmap.org/copyright')}><T v="muted" style={{padding:4}}>{caption??L('Hesaplanan yol izi','Calculated route')} · © OpenStreetMap</T></Pressable>
 </View>;
}

export function SpeedOptions({value,road,onChange}:{value:WeatherSchedule;road?:Road|null;onChange:(value:WeatherSchedule)=>void}){
 const method=value.method||'legacy';
 const coverage=road?sectionProfile(road):null;
 const average=value.averageKph??75;
 const possibleLimit=coverage?Math.min(coverage.lowestLimit,coverage.unknownKm>0?50:Infinity):50;
 const options:[NonNullable<WeatherSchedule['method']>,string][]=[['turkey',L('Türkiye hız sınırlarına göre','By Türkiye speed limits')],['average',L('Ortalama hızımı gireceğim','I will enter my average speed')]];
 if(method==='legacy')options.push(['legacy',L('Kayıtlı düz yol ve viraj hızları','Saved straight and curve speeds')]);
 return <View style={{gap:10}}>
  <Choice label={L('Geçiş süresi hesabı','Travel time calculation')} value={method} options={options} onChange={m=>onChange({...value,method:m})}/>
  {method==='average'&&<NumField label={L('Ortalama hız','Average speed')} unit={L('km/sa · 10–180','km/h · 10–180')} value={average} onChange={averageKph=>onChange({...value,averageKph})}/>}
  {method==='turkey'&&<T v="muted">{L('Yerleşim 50, iki yönlü 75 (70–80 aralığında), bölünmüş 90, otoyol 100 km/sa. Haritada daha düşük limit varsa hesapta kullanılır.','Town 50, two-way 75 (within 70–80), divided 90, motorway 100 km/h. A lower limit on the map is used if present.')} {coverage?.unknownKm?L(Math.round(coverage.unknownKm)+' km’de yol türü belirsiz. Hesapta en fazla 70 km/sa varsayıldı.','Road type unknown for '+Math.round(coverage.unknownKm)+' km. At most 70 km/h assumed.'):L('Yol türleri harita verisinden yaklaşık belirlenir.','Road types are estimated from map data.')}</T>}
  {method==='legacy'&&<><NumField label={L('Kayıtlı düz yol hızı','Saved straight-road speed')} unit={L('km/sa','km/h')} value={value.straightKph} onChange={straightKph=>onChange({...value,straightKph})}/><NumField label={L('Kayıtlı viraj hızı','Saved curve speed')} unit={L('km/sa','km/h')} value={value.curvedKph} onChange={curvedKph=>onChange({...value,curvedKph})}/></>}
  {method==='average'&&average>possibleLimit&&<Notice>{L('Girdiğin ortalama bazı kesimlerde yasal sınırı aşabilir. Sürüşte levhalara ve yasal hız sınırlarına uy.','Your average may exceed the legal limit on some stretches. Follow signs and legal speed limits when riding.')}</Notice>}
  <T v="muted">{L('Süreler tahminidir. Trafik, hava, yol çalışmaları ve sürüş koşulları süreyi değiştirebilir.','Times are estimates. Traffic, weather, roadworks and riding conditions can change them.')}</T>
 </View>;
}

const recentKey='yolarkadasi-recent-places';
export function PlaceInput({label,value,onText,onPick,disabled=false,placeholder=L('Yer, işletme veya adres ara','Search a place, business or address')}:{label:string;value:string;onText:(text:string)=>void;onPick:(place:Place)=>void;disabled?:boolean;placeholder?:string}){
 const [focused,setFocused]=useState(false),[remote,setRemote]=useState<Place[]>([]),[recent,setRecent]=useState<Place[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),sequence=useRef(0),near=useRef<{lat:number;lng:number}|null>(null);
 const openList=focused&&!disabled;
 // Last known fix only: no GPS wait and no permission prompt while typing.
 useEffect(()=>{if(openList&&!near.current)Location.getLastKnownPositionAsync().then(p=>{if(p)near.current={lat:p.coords.latitude,lng:p.coords.longitude};}).catch(()=>{});},[openList]);
 useEffect(()=>{if(openList)AsyncStorage.getItem(recentKey).then(v=>setRecent(JSON.parse(v||'[]').slice(0,6))).catch(()=>{});},[openList]);
 useEffect(()=>{
  const run=++sequence.current;setRemote([]);setError('');setBusy(false);
  if(!openList||fold(value).length<3)return;
  setBusy(true);
  const timer=setTimeout(()=>{searchPlaces(value.trim(),near.current).then(places=>{if(run===sequence.current)setRemote(places);}).catch(e=>{if(run===sequence.current)setError(e.message);}).finally(()=>{if(run===sequence.current)setBusy(false);});},650);
  return()=>{clearTimeout(timer);sequence.current++;};
 },[value,openList]);
 // Only search while the list is open: the screen re-renders every second during a ride.
 const options=useMemo(()=>{
  if(!openList)return [];
  const merged=value.trim()?[...localMatches(value,10),...remote]:recent.length?recent:localMatches('',8);
  const seen=new Set<string>();
  return merged.filter(p=>{const key=fold(p.name)+'|'+fold(p.province||'');if(seen.has(key))return false;seen.add(key);return true;}).slice(0,10);
 },[openList,value,remote,recent]);
 function pick(p:Place){
  AsyncStorage.getItem(recentKey).then(v=>{const old:Place[]=JSON.parse(v||'[]');return AsyncStorage.setItem(recentKey,JSON.stringify([p,...old.filter(o=>o.id!==p.id)].slice(0,6)));}).catch(()=>{});
  onPick(p);setFocused(false);
 }
 return <View style={s.field}>
  <T style={s.label}>{label}</T>
  <View style={[s.input,{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:0}]}>
   <Search size={16} color={c.muted}/>
   <TextInput accessibilityLabel={label} style={{flex:1,fontSize:15,color:c.ink,paddingVertical:11}} placeholder={placeholder} placeholderTextColor={c.muted} value={value} editable={!disabled} maxLength={300} autoCorrect={false}
    onFocus={()=>setFocused(true)} onBlur={()=>setTimeout(()=>setFocused(false),200)} onChangeText={t=>{onText(t);setFocused(true);}}/>
   {busy&&<ActivityIndicator size="small" color={c.orange}/>}
  </View>
  {openList&&<View style={{borderWidth:1,borderColor:c.line,borderRadius:10,backgroundColor:'#fff'}}>
   <T v="muted" style={{padding:8}}>{!value.trim()&&recent.length?L('Son seçilen yerler','Recently picked places'):L('Türkiye içinde ara','Search within Türkiye')}</T>
   {options.map(p=><Pressable key={p.id} accessibilityRole="button" onPress={()=>pick(p)} style={{flexDirection:'row',alignItems:'center',padding:10,borderTopWidth:1,borderColor:c.line}}>
    <View style={{flex:1}}><T style={s.bold}>{p.name}</T><T v="muted">{p.province||'Türkiye'} · {kindLabel(p.kind)}</T></View><MapPin size={15} color={c.muted}/></Pressable>)}
   <T v="muted" style={{padding:8}}>{busy?L('Tarihî ve önemli yerler aranıyor…','Searching historic and notable places…'):error||(!options.length?L('Eşleşme yok. Farklı bir ad veya il adıyla ara.','No match. Try another name or a province name.'):fold(value).length<3?L('İl ve ilçe listesi hazır. Önemli yerler için en az 3 harf yaz.','Province and district list ready. Type at least 3 letters for notable places.'):L('İlçe ve il adını birlikte yazarak daraltabilirsin.','Type district and province together to narrow it down.'))}</T>
  </View>}
 </View>;
}

const clock=(at:number)=>new Date(at).toLocaleTimeString(locale(),{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit'});
type Morning={sunrise:number;earliest:number;noon:number;lat:number;lng:number;advice?:{at:number;reason:string;checked:boolean}};
export function MorningSummary({morning,endAt,startAt,live=false,online=true}:{morning:Morning;endAt:number;startAt:number;live?:boolean;online?:boolean}){
 const minutes=Math.max(0,Math.round((endAt-startAt)/60000));
 const date=new Date(endAt).toLocaleDateString(locale(),{timeZone:'Europe/Istanbul',day:'numeric',month:'long'});
 return <View style={{gap:4}}>
  <T style={s.bold}>{live?L('Önerilen çıkış','Suggested departure'):L('Planlanan çıkış','Planned departure')} · {date} {clock(endAt)}</T>
  <T v="small">{L('Gün doğumu','Sunrise')} {clock(morning.sunrise)} · {Math.floor(minutes/60)} {L('sa','h')} {minutes%60} {L('dk konaklama','min stay')}</T>
  <T v="small" role="alert">{morning.advice?.reason??(online?L('Gün doğumundan 30 dakika sonrası. Sabahın yol tahmini alındığında öneri güncellenir.','30 minutes after sunrise. The suggestion updates once the morning road forecast arrives.'):L('Bağlantı yok. Saat gün doğumuna göre hesaplandı.','No connection. Time calculated from sunrise.'))}</T>
 </View>;
}
