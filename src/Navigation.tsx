// The ride screen while navigating: maneuver banner, full-height map, ride buttons and live figures.
// Guidance itself runs in navEngine, so this screen can unmount without stopping it.
import {useState} from 'react';
import {Pressable,View} from 'react-native';
import {Camera,GeoJSONSource,Layer,Map,UserLocation} from '@maplibre/maplibre-react-native';
import {ArrowUp,Coffee,CornerUpLeft,CornerUpRight,Flag,List,LocateFixed,Play,RotateCw,Undo2,Volume2,VolumeX,X} from 'lucide-react-native';
import {retryNav,short,useNav} from './navEngine';
import {liveKmh,liveLimit,useLive,type Limit} from './live';
import {setVoice} from './store';
import {useMotion} from './motionSensors';
import {KINDS,upcoming} from './roadside.mjs';
import {morningWindow} from '../shared/lib/morning-departure.mjs';
import {L,locale} from '../shared/lib/i18n.mjs';
import {Btn,c,Row,T} from './ui';

const MAP_STYLE='https://tiles.openfreemap.org/styles/liberty',NIGHT_STYLE='https://tiles.openfreemap.org/styles/dark';
// Today's sunrise and sunset at the rider's position (morningWindow returns the day after the one it is given).
const isNight=(now:number,lat:number,lng:number)=>{const w=morningWindow(now-86400000,lat,lng);return now<w.sunrise||now>w.sunset;};
const clock=(ms:number)=>new Date(ms).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'});
const KIND_LABEL=():Record<string,string>=>({camera:L('Hız kamerası','Speed camera'),fuel:L('Akaryakıt','Fuel'),toilet:L('Tuvalet','Toilet'),moto:L('Motosiklet servisi','Motorcycle service')});

// Valhalla maneuver types: 9–11 and right ramps/exits turn right, 14–16 and left ramps turn left.
function TurnIcon({type}:{type:number}){
 const p={color:c.orange,size:36,strokeWidth:2.6};
 if([4,5,6].includes(type))return <Flag {...p}/>;
 if([12,13].includes(type))return <Undo2 {...p}/>;
 if([26,27].includes(type))return <RotateCw {...p}/>;
 if([9,10,11,18,20,23].includes(type))return <CornerUpRight {...p}/>;
 if([14,15,16,19,21,24].includes(type))return <CornerUpLeft {...p}/>;
 return <ArrowUp {...p}/>;
}
function RoundBtn({label,onPress,children}:{label:string;onPress:()=>void;children:React.ReactNode}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={{backgroundColor:'#fff',borderRadius:32,padding:16,elevation:4}}>{children}</Pressable>;
}
function Pill({label,icon,onPress,dark=false}:{label:string;icon:React.ReactNode;onPress:()=>void;dark?:boolean}){
 return <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:dark?c.ink:'#fff',borderRadius:30,paddingHorizontal:18,minHeight:60,elevation:4}}>{icon}<T style={{fontWeight:'800',fontSize:17,color:dark?'#fff':c.ink}}>{label}</T></Pressable>;
}
const Stat=({value,label,night,alert=false}:{value:string;label:string;night:boolean;alert?:boolean})=><View style={{flex:1,alignItems:'center'}}><T style={{fontSize:26,fontWeight:'800',fontVariant:['tabular-nums'],color:alert?'#d32f2f':night?'#fff':c.ink}}>{value}</T><T v="muted" style={night?{color:'#a3b0a8'}:undefined}>{label}</T></View>;

// A speed-limit sign: white inside the limit, yellow within 10% of it, red above it.
export function SpeedSign({limit,kmh,size=64}:{limit:Limit;kmh:number|null;size?:number}){
 const over=kmh!=null&&kmh>limit.limit,near=!over&&kmh!=null&&kmh>=limit.limit*.9;
 return <View accessible accessibilityLabel={L(`Hız sınırı ${limit.limit}`,`Speed limit ${limit.limit}`)+(over?L(', aşıldı',', exceeded'):'')} style={{width:size,height:size,borderRadius:size/2,borderWidth:Math.round(size*.12),borderColor:'#c62828',backgroundColor:over?'#e53935':near?'#fdd835':'#fff',alignItems:'center',justifyContent:'center'}}>
  <T style={{fontSize:Math.round(size*.38),fontWeight:'900',color:over?'#fff':'#111',fontVariant:['tabular-nums']}}>{limit.limit}</T></View>;
}

// Speed, limit sign and lean for a ride without a route (no navigation map).
export function RideGauges({now}:{now:number}){
 const lv=useLive(),{lean}=useMotion(),kmh=liveKmh(lv,now),limit=liveLimit(lv,now);
 return <Row style={{justifyContent:'space-around',alignItems:'center'}}>
  <View style={{alignItems:'center'}}><T style={{fontSize:44,fontWeight:'800',fontVariant:['tabular-nums'],color:limit&&kmh!=null&&kmh>limit.limit?c.danger:c.ink}}>{kmh!=null?Math.round(kmh):'—'}</T><T v="muted">{L('km/sa','km/h')}</T></View>
  <View style={{alignItems:'center',gap:2}}>{limit?<SpeedSign limit={limit} kmh={kmh} size={72}/>:<View style={{width:72,height:72,borderRadius:36,borderWidth:8,borderColor:c.line,alignItems:'center',justifyContent:'center'}}><T v="muted">—</T></View>}
   <T v="muted">{limit?(limit.posted?L('tabela','posted'):L('motor · tahmini','moto · est.')):L('hız sınırı','speed limit')}</T></View>
  <View style={{alignItems:'center'}}><T style={{fontSize:44,fontWeight:'800',fontVariant:['tabular-nums']}}>{lean!=null?Math.abs(Math.round(lean))+'°':'—'}</T><T v="muted">{L('yatış','lean')}</T></View>
 </Row>;
}

export default function NavPanel({ride,now,onBreak,onResume,onStop,onDetails}:{ride:any;now:number;onBreak:()=>void;onResume:()=>void;onStop:()=>void;onDetails:()=>void}){
 const st=useNav(),{lean}=useMotion(),lv=useLive();
 const [follow,setFollow]=useState(true),[camKey,setCamKey]=useState(0);
 if(!st)return null;
 const {nav,progress,error,status,muted,targets,roadside}=st;
 const m=nav&&progress&&progress.next>=0?nav.maneuvers[progress.next]:null;
 const line=nav&&{type:'Feature' as const,properties:{},geometry:{type:'LineString' as const,coordinates:nav.shape.slice(progress?.seg??0)}};
 const pois={type:'FeatureCollection' as const,features:roadside.map((i:any)=>({type:'Feature' as const,properties:{kind:i.kind},geometry:{type:'Point' as const,coordinates:[i.lng,i.lat]}}))};
 const next:Record<string,any>=nav&&progress?upcoming(roadside,nav.totalM-progress.remainingM):{};
 const ends={type:'FeatureCollection' as const,features:targets.map(t=>({type:'Feature' as const,properties:{},geometry:{type:'Point' as const,coordinates:[t.lng,t.lat]}}))};
 const loc=ride.location,kmh=liveKmh(lv,now),limit=liveLimit(lv,now);
 const riding=ride.mode==='riding',autoTraffic=ride.mode==='traffic'&&!!ride.events.at(-1)?.auto;
 const night=!!loc&&isNight(now,loc.lat,loc.lng);

 return <View style={{flex:1,padding:8,gap:8,backgroundColor:night?'#121a17':c.bg}}>
  <View style={{backgroundColor:c.ink,borderRadius:16,padding:14,flexDirection:'row',alignItems:'center',gap:12}} accessibilityLiveRegion="polite">
   {progress?.arrived?<T v="h2" style={{color:'#fff'}}>{L('Hedefe ulaştın.','You have arrived.')}</T>
    :m?<><TurnIcon type={m.type}/><View style={{flex:1}}><T style={{color:'#fff',fontSize:32,fontWeight:'800',lineHeight:38}}>{short(progress.toNextM)}</T><T style={{color:'#d8e4dc',fontSize:16}}>{m.text}</T></View></>
    :<T style={{color:'#fff',fontSize:17,flex:1}}>{error||status||L('Rotaya bağlanılıyor…','Connecting to the route…')}</T>}
  </View>
  {!!error&&!nav&&<Btn kind="primary" title={L('Yeniden dene','Try again')} onPress={retryNav}/>}
  {!riding&&<View style={{backgroundColor:c.orangeSoft,borderRadius:12,padding:10}}><T style={{fontWeight:'700'}}>{ride.mode==='break'?L('Moladasın. Sürüş sayacı durdu.','You are on a break. The ride timer stopped.'):autoTraffic?L('Duruyorsun: süre trafik olarak sayılıyor. Mola veriyorsan Mola’ya bas.','You are stopped: the time counts as traffic. If you are taking a break, press Break.'):L('Duruştasın. Sürüş sayacı durdu.','You are stopped. The ride timer stopped.')}</T></View>}

  <View style={{flex:1,borderRadius:16,overflow:'hidden',backgroundColor:c.sage}}>
   <Map style={{flex:1}} mapStyle={night?NIGHT_STYLE:MAP_STYLE} logo={false} compass={false} attribution>
    {/* Panning the map stops tracking; a fresh Camera (new key) starts it again. */}
    <Camera key={camKey} trackUserLocation="course" zoom={16.5} pitch={50} onTrackUserLocationChange={e=>setFollow(!!e.nativeEvent.trackUserLocation)}/>
    <UserLocation heading/>
    {line&&<GeoJSONSource id="nav-route" data={line}><Layer id="nav-route-line" type="line" layout={{'line-cap':'round','line-join':'round'}} paint={{'line-color':c.orange,'line-width':7}}/></GeoJSONSource>}
    <GeoJSONSource id="nav-pois" data={pois}><Layer id="nav-pois-dot" type="circle" paint={{'circle-radius':6,'circle-color':['match',['get','kind'],'camera',c.danger,'fuel','#2f6f5e','toilet','#4a6fa5','moto',c.orange,c.muted],'circle-stroke-color':'#fff','circle-stroke-width':2}}/></GeoJSONSource>
    <GeoJSONSource id="nav-targets" data={ends}><Layer id="nav-targets-dot" type="circle" paint={{'circle-radius':8,'circle-color':c.ink,'circle-stroke-color':'#fff','circle-stroke-width':3}}/></GeoJSONSource>
   </Map>
   <View style={{position:'absolute',left:10,top:10,gap:6}}>
    {(['camera','fuel'] as const).filter(k=>next[k]).map(k=><View key={k} style={{backgroundColor:'#fff',borderLeftWidth:4,borderLeftColor:k==='camera'?c.orange:'#2f6f5e',borderRadius:8,paddingVertical:4,paddingHorizontal:8,elevation:3}}>
     <T style={{fontWeight:'700'}}>{KIND_LABEL()[k]} · {short(next[k].aheadM)}</T></View>)}
   </View>
   <View style={{position:'absolute',right:10,top:10,gap:10}}>
    <RoundBtn label={muted?L('Sesli uyarıları aç','Turn voice alerts on'):L('Sesli uyarıları kapat','Turn voice alerts off')} onPress={()=>setVoice(muted)}>{muted?<VolumeX color={c.ink} size={28}/>:<Volume2 color={c.ink} size={28}/>}</RoundBtn>
    <RoundBtn label={L('Konumuma ortala','Center on me')} onPress={()=>{setFollow(true);setCamKey(k=>k+1);}}><LocateFixed color={follow?c.orange:c.ink} size={28}/></RoundBtn>
   </View>
   <View style={{position:'absolute',left:10,right:10,bottom:10,flexDirection:'row',justifyContent:'space-between',gap:8}}>
    {riding||autoTraffic?<Pill label={L('Mola','Break')} icon={<Coffee color={c.ink} size={24}/>} onPress={onBreak}/>:<Pill dark label={L('Devam et','Resume')} icon={<Play color="#fff" size={24}/>} onPress={onResume}/>}
    <Pill label={L('Ayrıntılar','Details')} icon={<List color={c.ink} size={24}/>} onPress={onDetails}/>
    <Pill label={L('İptal','Cancel')} icon={<X color={c.danger} size={24}/>} onPress={onStop}/>
   </View>
  </View>

  <Row style={{paddingVertical:4}}>
   {!!limit&&<View style={{alignItems:'center',paddingHorizontal:6}}><SpeedSign limit={limit} kmh={kmh} size={56}/><T v="muted" style={night?{color:'#a3b0a8'}:undefined}>{limit.posted?L('tabela','posted'):L('tahmini','estimated')}</T></View>}
   <Stat value={kmh!=null?String(Math.round(kmh)):'—'} label={L('km/sa','km/h')} night={night} alert={!!limit&&kmh!=null&&kmh>limit.limit}/>
   <Stat value={lean!=null?Math.abs(Math.round(lean))+'°':'—'} label={L('yatış','lean')} night={night}/>
   <Stat value={progress&&!progress.arrived?String(Math.round(progress.remainingM/1000)):'—'} label={progress&&!progress.arrived?L('km · varış ','km · arrive ')+clock(now+progress.remainingS*1000):L('km kaldı','km left')} night={night}/>
  </Row>
 </View>;
}

const hm=(ms:number)=>{const m=Math.floor(Math.max(0,ms)/60000);return `${Math.floor(m/60)}:${String(m%60).padStart(2,'0')}`;};

// The ride screen without a route: ride figures on top, the road ridden so far on the map, speed and lean below.
export function FreeRidePanel({ride,now,onBreak,onResume,onStop,onDetails}:{ride:any;now:number;onBreak:()=>void;onResume:()=>void;onStop:()=>void;onDetails:()=>void}){
 const {lean}=useMotion(),lv=useLive();
 const [follow,setFollow]=useState(true),[camKey,setCamKey]=useState(0);
 const loc=ride.location,kmh=liveKmh(lv,now),limit=liveLimit(lv,now);
 const riding=ride.mode==='riding',autoTraffic=ride.mode==='traffic'&&!!ride.events.at(-1)?.auto;
 const night=!!loc&&isNight(now,loc.lat,loc.lng);
 // The stored track (one point a minute) up to where this session's live trail starts, then the trail.
 const trail=lv.rideId===ride.id?lv.trail:[],from=trail[0]?.[2]??Infinity;
 const coords=[...(ride.track||[]).filter((p:any)=>p.at<from).map((p:any)=>[p.lng,p.lat]),...trail.map(t=>[t[0],t[1]])];
 const line=coords.length>1&&{type:'Feature' as const,properties:{},geometry:{type:'LineString' as const,coordinates:coords}};
 const start=coords[0]&&{type:'Feature' as const,properties:{},geometry:{type:'Point' as const,coordinates:coords[0]}};
 const breaks=ride.events.filter((e:any)=>e.type==='break').length;
 const top=(value:string,label:string)=><View style={{flex:1,alignItems:'center'}}><T style={{color:'#fff',fontSize:28,fontWeight:'800',fontVariant:['tabular-nums']}}>{value}</T><T style={{color:'#cfdcd4',fontSize:14}}>{label}</T></View>;

 return <View style={{flex:1,padding:8,gap:8,backgroundColor:night?'#121a17':c.bg}}>
  <View style={{backgroundColor:c.ink,borderRadius:16,padding:12,gap:6}}>
   <T style={{color:c.orange,fontWeight:'800',letterSpacing:1.5,fontSize:13}}>{(ride.plan.origin?ride.plan.origin+' · ':'')+L('ROTASIZ SÜRÜŞ','FREE RIDE')}</T>
   <Row>{top(hm(ride.drivingMs),L('sürüş','riding'))}{top((ride.stats?.km??0).toFixed(1),'km')}{top(clock(now),L('saat','time'))}</Row>
  </View>
  {!riding&&<View style={{backgroundColor:c.orangeSoft,borderRadius:12,padding:10}}><T style={{fontWeight:'700'}}>{ride.mode==='break'?L('Moladasın. Sürüş sayacı durdu.','You are on a break. The ride timer stopped.'):autoTraffic?L('Duruyorsun: süre trafik olarak sayılıyor. Mola veriyorsan Mola’ya bas.','You are stopped: the time counts as traffic. If you are taking a break, press Break.'):L('Duruştasın. Sürüş sayacı durdu.','You are stopped. The ride timer stopped.')}</T></View>}

  <View style={{flex:1,borderRadius:16,overflow:'hidden',backgroundColor:c.sage}}>
   <Map style={{flex:1}} mapStyle={night?NIGHT_STYLE:MAP_STYLE} logo={false} compass={false} attribution>
    <Camera key={camKey} trackUserLocation="course" zoom={16} pitch={45} onTrackUserLocationChange={e=>setFollow(!!e.nativeEvent.trackUserLocation)}/>
    <UserLocation heading/>
    {line&&<GeoJSONSource id="free-track" data={line}><Layer id="free-track-line" type="line" layout={{'line-cap':'round','line-join':'round'}} paint={{'line-color':c.orange,'line-width':7}}/></GeoJSONSource>}
    {start&&<GeoJSONSource id="free-start" data={start}><Layer id="free-start-dot" type="circle" paint={{'circle-radius':8,'circle-color':c.ink,'circle-stroke-color':'#fff','circle-stroke-width':3}}/></GeoJSONSource>}
   </Map>
   <View style={{position:'absolute',right:10,top:10}}>
    <RoundBtn label={L('Konumuma ortala','Center on me')} onPress={()=>{setFollow(true);setCamKey(k=>k+1);}}><LocateFixed color={follow?c.orange:c.ink} size={28}/></RoundBtn>
   </View>
   <View style={{position:'absolute',left:10,right:10,bottom:10,flexDirection:'row',justifyContent:'space-between',gap:8}}>
    {riding||autoTraffic?<Pill label={L('Mola','Break')} icon={<Coffee color={c.ink} size={24}/>} onPress={onBreak}/>:<Pill dark label={L('Devam et','Resume')} icon={<Play color="#fff" size={24}/>} onPress={onResume}/>}
    <Pill label={L('Ayrıntılar','Details')} icon={<List color={c.ink} size={24}/>} onPress={onDetails}/>
    <Pill label={L('Bitir','Finish')} icon={<Flag color={c.danger} size={24}/>} onPress={onStop}/>
   </View>
  </View>

  <Row style={{paddingVertical:4,alignItems:'center'}}>
   <View style={{alignItems:'center',paddingHorizontal:6}}>{limit?<SpeedSign limit={limit} kmh={kmh} size={60}/>:<View style={{width:60,height:60,borderRadius:30,borderWidth:7,borderColor:c.line,alignItems:'center',justifyContent:'center'}}><T v="muted">—</T></View>}
    <T v="muted" style={night?{color:'#a3b0a8'}:undefined}>{limit?(limit.posted?L('tabela','posted'):L('tahmini','estimated')):L('hız sınırı','limit')}</T></View>
   <Stat value={kmh!=null?String(Math.round(kmh)):'—'} label={L('km/sa','km/h')} night={night} alert={!!limit&&kmh!=null&&kmh>limit.limit}/>
   <Stat value={lean!=null?Math.abs(Math.round(lean))+'°':'—'} label={lean!=null&&Math.round(lean)!==0?(lean>0?L('yatış · sağ','lean · right'):L('yatış · sol','lean · left')):L('yatış','lean')} night={night}/>
   <Stat value={String(breaks)} label={L('mola','breaks')} night={night}/>
  </Row>
 </View>;
}

// Next fuel, toilet and service along the route, for the ride details view.
export function RoadsideList(){
 const st=useNav();
 if(!st?.nav||!st.progress)return null;
 const next:Record<string,any>=upcoming(st.roadside,st.nav.totalM-st.progress.remainingM);
 const keys=Object.keys(KINDS).filter(k=>next[k]);
 return <View style={{gap:6}}>
  <T v="h3">{L('Rotanın önünde','Ahead on the route')}</T>
  {keys.map(k=><Row key={k} style={{justifyContent:'space-between'}}><T v="small" style={{flexGrow:1}}>{KIND_LABEL()[k]}{next[k].name===KINDS[k as keyof typeof KINDS]?'':' · '+next[k].name}</T><T v="small" style={{flexGrow:1,textAlign:'right',fontWeight:'700'}}>{short(next[k].aheadM)}</T></Row>)}
  {!keys.length&&<T v="muted">{st.roadsideNote||L('Yakında kamera, akaryakıt, tuvalet veya servis bulunamadı.','No camera, fuel, toilet or service found nearby.')}</T>}
  <T v="muted">{L('Harita © OpenStreetMap katkıcıları · OpenFreeMap · Rota: Valhalla','Map © OpenStreetMap contributors · OpenFreeMap · Route: Valhalla')}</T>
 </View>;
}
