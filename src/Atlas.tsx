import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AppState,KeyboardAvoidingView,Linking,Platform,Pressable,ScrollView,Share,View,type ScrollViewInstance} from 'react-native';
import * as Location from 'expo-location';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import * as Notifications from 'expo-notifications';
import {useNetworkState} from 'expo-network';
import {File,Paths} from 'expo-file-system';
import {AlertTriangle,Ban,Check,CheckCircle2,Clock,CloudSun,Coffee,Compass,Copy,Download,Flag,Fuel,History,LocateFixed,MapPin,Moon,Navigation,Pause,Play,Plus,Route,Share2,ShieldCheck,TrafficCone,Trash2,Volume2,Wind,X} from 'lucide-react-native';
import {advance,createRide,finishRide,pauseRide,resumeRide,startBreak} from '../shared/lib/engine.mjs';
import {buildWeatherTiming,istanbulTime,PLAN_SPEEDS,projectLodging,travelProfile} from '../shared/lib/weather-timing.mjs';
import {matchRideLocation,reliableLocation} from '../shared/lib/live-route.mjs';
import {exactLocal,resolveSelection,type Place} from '../shared/lib/places';
import {hasWaypointReversal,repeatsTourRoad,returnsToStartEarly} from '../shared/lib/tour-geometry.mjs';
import {tourLegs} from '../shared/lib/tour';
import {calendarDay} from '../shared/lib/morning-departure.mjs';
import {calculateContinuation,calculateRoute,type Road} from '../shared/lib/routing';
import {routeKey} from '../shared/lib/routing-utils.mjs';
import {gpxFile,mapLinks,shareText} from '../shared/lib/sharing.mjs';
import {googleNavigationUrl,navigationStops,resumeMapUrl,suggestedNextStop} from '../shared/lib/google-navigation.mjs';
import {kindLabel} from '../shared/lib/places';
import {kmMark} from '../shared/lib/detour-format.mjs';
import {journalText} from '../shared/lib/journal.mjs';
import {avgKmh,longestStint,nightMs} from './ride-stats.mjs';
import {haversineKm} from '../shared/lib/route-sampling.mjs';
import {MAX_KM,MIN_KM,seasonRoutes} from './season-routes.mjs';
import {tripExtras} from './tripExtras';
import {claimStop} from './auto-stop.mjs';
import {browserForecast,resilientForecastBatch} from '../shared/lib/weather';
import {loadWeatherLocator} from '../shared/lib/weather-location';
import type {WeatherSchedule} from '../shared/lib/weather-timing-types';
import {activeMorningStop,morningAdviceKey,useMorningAdvice} from '../shared/app/morning-advice';
import {MorningSummary,PlaceInput,RouteMap,SpeedOptions} from './parts';
import RoutePlaces from './RoutePlaces';
import TourPlanner from './TourPlanner';
import NavPanel,{FreeRidePanel,RideGauges,RoadsideList} from './Navigation';
import {startNav,stopNav} from './navEngine';
import {startMotion,stopMotion} from './motionSensors';
import {CrashAlert,SafetyCard} from './Safety';
import StoryCard from './StoryCard';
import Onboarding from './Onboarding';
import {activateKeepAwakeAsync,deactivateKeepAwake} from 'expo-keep-awake';
import {navTargets} from './navigation.mjs';
import {HereWeather,LodgingRoute,RideWeather,WeatherPanel,type RouteStay} from './Weather';
import {setLanguage,setVoice,alert,alertChannel,currentPosition,roughPosition,rideTotal,stopMs,load,rideAlerts,rideNotice,save,startTracking,stopTracking,useGps,useStore,type Store} from './store';
import {L,getLang,locale} from '../shared/lib/i18n.mjs';
import {Btn,c,Card,Check as CheckBox,Choice,DateField,Field,Fold,Line,Notice,NumField,open,Row,s,Sheet,T} from './ui';

type Plan={free?:boolean;overnightMode?:'morning'|'hours';continuousLoop?:boolean;origin:string;destination:string;via:string;departure:string;estimatedHours:number;hourlyMinutes:number;longMinutes:number;overnightHours:number;dailyHours:number;note:string;tolls?:'allow'|'avoid';routeStyle?:'shortest'|'fastest'|'scenic';route?:Road;originPlace?:Place|null;destinationPlace?:Place|null;viaPlaces?:Place[];selectedStops?:Place[];lodgingStops?:Place[];tourHours?:number;weatherSchedule?:WeatherSchedule};
const dateInput=(later=3600000)=>new Date(Date.now()+3*3600000+later).toISOString().slice(0,16);
const initialPlan=():Plan=>({origin:'',destination:'',via:'',departure:dateInput(),estimatedHours:0,hourlyMinutes:15,longMinutes:40,overnightHours:10,dailyHours:7,note:'',tolls:'allow',routeStyle:'shortest',selectedStops:[],weatherSchedule:PLAN_SPEEDS as WeatherSchedule});
const dt=(v:number,full=false)=>new Date(v).toLocaleString(locale(),{timeZone:'Europe/Istanbul',day:'2-digit',month:'short',...(full?{hour:'2-digit',minute:'2-digit'}:{})});
const time=(v:number)=>new Date(v).toLocaleTimeString(locale(),{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit'});
const duration=(ms:number)=>{const m=Math.max(0,Math.floor(ms/60000));return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;};
const eventName=():Record<string,string>=>({break:L('Dinlenme molası','Rest break'),overnight:L('Konaklama','Overnight stay'),fuel:L('Yakıt alımı','Refuelling'),traffic:L('Trafik beklemesi','Traffic wait'),pause:L('Diğer duruş','Other stop')});
// Time per stop type; riding time plus every stop adds up to the wall-clock total.
// Distance and speeds from GPS; hidden for rides without GPS (demo, no-GPS mode, rides recorded before this).
function RideStats({ride}:{ride:any}){
 const st=ride.stats;
 if(!st)return null;
 const avg=avgKmh(ride);
 // Lean comes from the motion sensor, distance and speed from GPS: either can be missing.
 return <>{!!st.km&&<><Line label={L('Mesafe','Distance')} value={st.km.toFixed(1)+' km'}/>{avg!=null&&<Line label={L('Ortalama hız','Average speed')} value={Math.round(avg)+L(' km/sa',' km/h')}/>}<Line label={L('En yüksek hız','Top speed')} value={Math.round(st.maxKmh)+L(' km/sa',' km/h')}/></>}{!!ride.stats.maxLeanR&&<Line label={L('Sağa en fazla yatış','Max lean right')} value={ride.stats.maxLeanR+'°'}/>}{!!ride.stats.maxLeanL&&<Line label={L('Sola en fazla yatış','Max lean left')} value={ride.stats.maxLeanL+'°'}/>}</>;
}
// Longest stretch without a stop, night riding, and (finished trips) altitude and temperature.
function MoreStats({ride,now}:{ride:any;now:number}){
 const night=nightMs(ride,now),x=ride.extras||{};
 return <><Line label={L('En uzun kesintisiz sürüş','Longest ride without a stop')} value={duration(longestStint(ride,now))}/>
  {night!=null&&<Line label={L('Gece sürüşü','Night riding')} value={duration(night)}/>}
  {x.maxAlt!=null&&<Line label={L('En yüksek rakım','Highest altitude')} value={x.maxAlt.toLocaleString(locale())+' m'}/>}
  {x.climb!=null&&<Line label={L('Toplam tırmanış','Total climb')} value={x.climb.toLocaleString(locale())+' m'}/>}
  {x.minTemp!=null&&<Line label={L('Sıcaklık','Temperature')} value={x.minTemp===x.maxTemp?x.minTemp+'°C':x.minTemp+'°C – '+x.maxTemp+'°C'}/>}</>;
}
function TimeTotals({ride,now}:{ride:any;now:number}){
 return <><Line label={L('Sürüş','Riding')} value={duration(ride.drivingMs)}/>
  {['break','fuel','traffic','overnight','pause'].map(type=>{const ms=stopMs(ride,type,now);return ms>0?<Line key={type} label={eventName()[type]} value={duration(ms)}/>:null;})}
  <Line label={L('Toplam süre','Total time')} value={duration(rideTotal(ride,now))}/></>;
}
const tabs=()=>[{id:'overview',short:L('Ana sayfa','Home'),title:L('Genel bakış','Overview'),icon:Compass},{id:'plan',short:L('Planla','Plan'),title:L('Yolculuk planı','Trip plan'),icon:Route},{id:'tour',short:L('Tur','Tour'),title:L('Tur Planla','Plan a tour'),icon:Compass},{id:'ride',short:L('Sürüş','Ride'),title:L('Sürüş asistanı','Ride assistant'),icon:Navigation},{id:'history',short:L('Geçmiş','History'),title:L('Yolculuk geçmişi','Trip history'),icon:History},{id:'weather',short:L('Hava','Weather'),title:L('Hava durumu','Weather'),icon:CloudSun}];
const heading=():Record<string,[string,string]>=>getLang()==='en'?{overview:['The road is waiting.','Prepare your route, plan your breaks. The rest is the road’s story.'],plan:['Your next trip.','Decide before you set off. On the ride, focus only on the road.'],tour:['Plan a tour','Create a loop that starts and ends where you are.'],ride:['With you all the way.','Use the phone only when you have stopped somewhere safe.'],history:['Every road has a story.','Your routes, stops and little road memories.'],weather:['Know the road’s weather.','Check points along the route at the time you pass them.']}:{overview:['Yol seni bekliyor.','Rotanı hazırla, molalarını planla. Gerisi yolun hikâyesi.'],plan:['Bir sonraki yolculuğun.','Yola çıkmadan karar ver. Sürüşte yalnızca yola odaklan.'],tour:['Tur Planla','Bulunduğun konumdan çıkıp aynı noktaya dönen bir tur oluştur.'],ride:['Yol boyunca yanındayız.','Telefonla yalnızca güvenli bir yerde durduğunda etkileş.'],history:['Her yolun bir hikâyesi var.','Güzergâhların, duruşların ve küçük yol hatıraların.'],weather:['Yolun havasını bil.','Güzergâh üzerindeki noktaları, geçiş saatinde kontrol et.']};
const modalTitle=():Record<string,string>=>getLang()==='en'?{demo:'Try it before you ride.',break:'Take a rest now.',stopKind:'Why did you stop?',perms:'Confirm permissions.',overnight:'End today’s ride with a rest.',finish:'Finish the trip.','discard-draft':'Delete the draft?',delete:'Delete this trip?',cancel:'Cancel the ride?',stop:'End the ride?',share:'Take your route with you.',maps:'Open in an external map.',story:'Your ride story.'}:{demo:'Yola çıkmadan deneyimle.',break:'Şimdi biraz dinlen.',stopKind:'Ne için durdun?',perms:'İzinleri onayla.',overnight:'Bugünün yolunu dinlenerek bitir.',finish:'Yolculuğu tamamla.','discard-draft':'Taslak silinsin mi?',delete:'Bu yolculuk silinsin mi?',cancel:'Sürüş iptal edilsin mi?',stop:'Sürüş bitsin mi?',share:'Rotanı yanında götür.',maps:'Harici haritada aç.',story:'Sürüş hikâyen.'};
const LONG_KM=300;
const stayModes=():['morning'|'hours',string][]=>[['morning',L('Sabah çıkış · gün doğumundan sonra','Morning departure · after sunrise')],['hours',L('Belirli süre','Fixed hours')]];
const providers=():[ 'google'|'apple'|'yandex',string][]=>[['google','Google Maps'],['yandex',L('Yandex Haritalar','Yandex Maps')],['apple',L('Apple Haritalar','Apple Maps')]];

const RouteArt=({plan}:{plan:Plan})=>{
 const road=plan.route?.key===routeKey(plan)?plan.route:null;
 return road&&road.geometry.length>=2?<RouteMap road={road}/>:<View style={{backgroundColor:c.sage,borderRadius:12,padding:16}}><T v="muted">{L('Güzergâh henüz hesaplanmadı. Harita, güzergâh hesaplanınca gösterilir.','Route not calculated yet. The map appears once it is.')}</T></View>;
};
async function shareFile(name:string,text:string,mimeType:string){
 const file=new File(Paths.cache,name);
 if(file.exists)file.delete();
 file.create();file.write(text);
 await Sharing.shareAsync(file.uri,{mimeType,dialogTitle:name});
}

export default function App(){return <SafeAreaProvider><Atlas/></SafeAreaProvider>;}

function Atlas(){
 const state=useStore(),gps=useGps();
 const net=useNetworkState(),online=net.isInternetReachable!==false&&net.isConnected!==false;
 const [tab,setTab]=useState(state.active?'ride':'overview'),[form,setForm]=useState<Plan>(()=>state.plan||initialPlan()),[message,setMessage]=useState(''),[modal,setModal]=useState<string|null>(null),[parked,setParked]=useState(false),[noGps,setNoGps]=useState(false),[busy,setBusy]=useState(false),[tick,setTick]=useState(Date.now()),[selected,setSelected]=useState<string|null>(null),[weather,setWeather]=useState<any[]>([]),[weatherBusy,setWeatherBusy]=useState(false);
 const [routeBusy,setRouteBusy]=useState(false),[routeError,setRouteError]=useState(''),[deleteTarget,setDeleteTarget]=useState<any>(null),[shareTarget,setShareTarget]=useState<any>(null);
 const [mapsNextStop,setMapsNextStop]=useState(0),[mapsDistanceKm,setMapsDistanceKm]=useState<number|null>(null);
 const [provider,setProvider]=useState<'google'|'apple'|'yandex'>('google'),[storyTrip,setStoryTrip]=useState<any>(null);
 const [continuation,setContinuation]=useState<{plan:Plan;rideId:string;location:{lat:number;lng:number};extraKm:number;extraMinutes:number}|null>(null);
 const [rerouteError,setRerouteError]=useState(''),[deviceStatus,setDeviceStatus]=useState('');
 const [idea,setIdea]=useState<{plan:Plan;tr:string;en:string}|null>(null),[ideaBusy,setIdeaBusy]=useState(false),[ideaError,setIdeaError]=useState(''),ideaTried=useRef<string[]>([]),[here,setHere]=useState<{lat:number;lng:number}|null>(null);
 // Goes up each time the home tab is tapped or the app comes back; the home weather and route idea check again.
 const [homeVisit,setHomeVisit]=useState(0),weatherRun=useRef(0),ideaRun=useRef(0);
 const [weatherDraft,setWeatherDraft]=useState(false),[tourOpened,setTourOpened]=useState(false);
 const [rideView,setRideView]=useState<'map'|'details'>('map');
 const [perms,setPerms]=useState<{gps:boolean;background:boolean;notify:boolean}|null>(null);
 const permsMissing=!!perms&&!(perms.gps&&perms.background&&perms.notify);
 async function readPerms(){
  const [fg,bg,n]=await Promise.all([Location.getForegroundPermissionsAsync(),Location.getBackgroundPermissionsAsync(),Notifications.getPermissionsAsync()]);
  const next={gps:fg.granted,background:bg.granted,notify:n.granted};
  setPerms(next);return next;
 }
 async function askPerms(){
  const fg=await Location.requestForegroundPermissionsAsync();
  // Background ("always") can only be asked after foreground; Android opens its settings page for it.
  const bg=fg.granted?await Location.requestBackgroundPermissionsAsync():null;
  const n=await Notifications.requestPermissionsAsync();
  const next=await readPerms();
  if(next.gps&&next.background&&next.notify){setModal(null);toast(L('İzinler tamam. Sürüşte ekran kilitliyken de çalışır.','Permissions OK. It works with the screen locked during a ride.'));return;}
  // Once refused for good, Android no longer shows the prompt; only the app's settings page can change it.
  if(!fg.canAskAgain||bg&&!bg.granted&&!bg.canAskAgain||!n.granted&&!n.canAskAgain)void Linking.openSettings();
 }
 // First launch asks; later launches ask again while something is missing. Returning from settings re-reads them.
 useEffect(()=>{
  void readPerms().then(p=>{if(!(p.gps&&p.background&&p.notify))setModal(m=>m??'perms');}).catch(()=>{});
  const sub=AppState.addEventListener('change',st=>{if(st==='active'){setHomeVisit(n=>n+1);void readPerms().catch(()=>{});}});
  return()=>sub.remove();
 },[]);
 const [touring,setTouring]=useState(()=>!state.toured&&!state.active);
 // Destination typed on the ride tab without a saved plan: a one-off plan from the current position.
 const [quick,setQuick]=useState<Plan|null>(null),[quickText,setQuickText]=useState(''),[quickBusy,setQuickBusy]=useState(false),[quickError,setQuickError]=useState(''),[quickPlanned,setQuickPlanned]=useState(false);
 const routeRun=useRef(0),blankDraft=useRef(form),draftRef=useRef(form);
 const scroller=useRef<ScrollViewInstance>(null);
 draftRef.current=form;
 const live={get current():Store{return load();}};
 const persist=save;
 const toast=setMessage;
 const hasDraft=form!==(state.plan||blankDraft.current);
 const formRoad=form.route?.key===routeKey(form)?form.route:null;
 const plan:Plan=state.plan||form;
 const active=state.active;
 // Navigation starts with the ride, from the next planned stop; a new route (accepted continuation) restarts it.
 const navPlan=active&&!active.demo&&active.gpsEnabled!==false&&active.plan.route?active.plan:null;
 const navKey=navPlan?active.id+':'+(navPlan.route?.fetchedAt??''):'';
 useEffect(()=>{
  const targets=navPlan?navTargets(navPlan,suggestedNextStop(navPlan,active.location).index):[];
  if(targets.length)startNav(navKey,navPlan,targets,load().voice===false);else stopNav();
 },[navKey]);
 // Lean and crash sensing run for real rides only.
 const sensing=!!active&&!active.demo;
 useEffect(()=>{if(!sensing)return;startMotion();return()=>stopMotion();},[sensing]);
 // The screen stays on for the whole ride while the app is in front; locking it by hand still works.
 const riding=!!active;
 useEffect(()=>{if(!riding)return;void activateKeepAwakeAsync('ride').catch(()=>{});return()=>{void deactivateKeepAwake('ride').catch(()=>{});};},[riding]);
 const ride:any=useMemo(()=>active?{...advance(active,tick),plan:active.plan.weatherSchedule?active.plan:{...active.plan,weatherSchedule:PLAN_SPEEDS}}:null,[active,tick]);
 const positionError=!gps.ok;
 const gpsFresh=!!active&&!positionError&&reliableLocation(active.location,tick);
 const formSchedule=form.weatherSchedule||({...PLAN_SPEEDS} as WeatherSchedule);
 const scheduleValid=formSchedule.method!=='average'||Number(formSchedule.averageKph)>=10&&Number(formSchedule.averageKph)<=180;
 const basePlanTiming=useMemo(()=>{
  if(!formRoad||!scheduleValid)return null;
  try{return buildWeatherTiming(formRoad,{...form,weatherSchedule:formSchedule,morningDeparture:true},formSchedule.lodgings);}catch{return null;}
 },[form,formRoad,scheduleValid]);
 const planningAdvice=useMorningAdvice(formRoad||undefined,basePlanTiming,online&&!active&&tab==='plan',Math.floor(tick/900000));
 const planTiming=useMemo(()=>{
  if(!basePlanTiming||!planningAdvice)return basePlanTiming;
  return buildWeatherTiming(formRoad,{...form,morningDeparture:true,morningAdvice:planningAdvice},formSchedule.lodgings);
 },[basePlanTiming,planningAdvice]);
 const quickTiming=useMemo(()=>{
  if(!quick?.route||!quickPlanned&&quick.route.totalKm<=LONG_KM)return null;
  try{return buildWeatherTiming(quick.route,{...quick,morningDeparture:true});}catch{return null;}
 },[quick,quickPlanned]);
 const activeStop=ride?.plan.overnightMode==='hours'?null:activeMorningStop(ride,ride?.plan.route);
 const activeProfile=useMemo(()=>{
  if(!ride?.plan.route||ride.breakCurrent?.type!=='overnight')return null;
  try{return {profile:travelProfile(ride.plan.route,ride.plan.weatherSchedule),events:[]};}catch{return null;}
 },[ride?.plan.route,ride?.plan.weatherSchedule,ride?.breakCurrent?.type]);
 const activeAdvice=useMorningAdvice(ride?.plan.route,activeProfile,online,Math.floor(tick/900000),activeStop);
 const stayAdvice=activeStop?activeAdvice?.[morningAdviceKey(activeStop)]:undefined;
 const overnightEnd=activeStop?(stayAdvice?.at??activeStop.morning.earliest):null;
 const onRisk=useCallback((key:string,body:string,severity:number)=>alert(key,body,severity),[]);
 useEffect(()=>{
  if(!activeStop||!stayAdvice?.checked||!overnightEnd||tick>activeStop.morning.noon)return;
  const isMorning=calendarDay(tick)===calendarDay(activeStop.morning.earliest);
  const localTime=new Date(overnightEnd+3*3600000).toISOString().slice(11,16);
  alert('overnight-morning-'+activeStop.id+(isMorning?'-today':'-preview'),(isMorning?L('Bu sabah','This morning'):L('Yarın sabah','Tomorrow morning'))+L(' önerilen çıkış ',' suggested departure ')+localTime+'. '+stayAdvice.reason);
 },[activeStop?.id,stayAdvice,overnightEnd,calendarDay(tick)]);

 async function proposeContinuation(){
  const current=live.current.active;
  if(!current?.plan.route||positionError||!reliableLocation(current.location)){setRerouteError(L('Yeniden hesaplamak için güncel GPS konumu gerekli.','A current GPS position is needed to recalculate.'));return;}
  setBusy(true);setRerouteError('');setContinuation(null);
  try{
   const updated=await calculateContinuation(current.plan as Plan&{route:Road},current.location,mapsNextStop);
   const oldRoad=current.plan.route,progress=current.routeProgress?.distanceKm??0;
   const oldProfile=travelProfile(oldRoad,current.plan.weatherSchedule||PLAN_SPEEDS);
   const newProfile=travelProfile(updated.route,current.plan.weatherSchedule||PLAN_SPEEDS);
   setContinuation({plan:{...current.plan,...updated},rideId:current.id,location:current.location,extraKm:updated.route.totalKm-(oldRoad.totalKm-progress),extraMinutes:(newProfile.totalSeconds-(oldProfile.totalSeconds-oldProfile.secondsAt(progress)))/60});
  }catch(error){setRerouteError(error instanceof Error?error.message:L('Kalan güzergâh hesaplanamadı.','The remaining route could not be calculated.'));}
  finally{setBusy(false);}
 }
 function acceptContinuation(){
  const current=live.current.active;
  if(!continuation||current?.id!==continuation.rideId)return;
  if(!reliableLocation(current.location)||Math.hypot(current.location.lat-continuation.location.lat,current.location.lng-continuation.location.lng)>.004){
   setContinuation(null);setRerouteError(L('Konum değişti. Güvenli bir yerde durup kalan rotayı yeniden karşılaştır.','Location changed. Stop somewhere safe and compare the remaining route again.'));return;
  }
  const newPlan=continuation.plan;
  const routeProgress=matchRideLocation(newPlan.route,current.location);
  persist({...live.current,active:{...advance(current),plan:newPlan,originalPlan:current.originalPlan||current.plan,routeProgress,previousRoutes:[...(current.previousRoutes||[]),{origin:current.plan.origin,destination:current.plan.destination,totalKm:current.plan.route.totalKm,changedAt:Date.now()}]}});
  setMapsNextStop(0);setMapsDistanceKm(routeProgress?.distanceKm??null);setContinuation(null);
  toast(L('Yeni kalan güzergâh onaylandı. İlk plan ve sürüş kaydı korundu.','New remaining route accepted. The original plan and ride record are kept.'));
 }
 function reopenMaps(){
  const current=live.current.active;
  if(!current)return;
  const progress=suggestedNextStop(current.plan,gpsFresh?current.location:null);
  const saved=current.routeProgress;
  const distance=saved&&saved.key===current.plan.route?.key?saved.distanceKm:null;
  if(distance!=null){const stops=navigationStops(current.plan),index=stops.findIndex((p:any)=>p.distanceKm>=distance-.5);progress.index=index<0?stops.length:index;progress.distanceKm=distance;}
  setContinuation(null);setRerouteError('');setMapsNextStop(progress.index);setMapsDistanceKm(progress.distanceKm);setModal('maps');
 }
 const draftTourLegs=form.tourHours&&formRoad&&planTiming?tourLegs(formRoad,planTiming,form.departure):null;
 function discardDraft(){
  routeRun.current++;
  const saved=live.current.plan;
  const next=saved||initialPlan();
  if(!saved)blankDraft.current=next;
  draftRef.current=next;
  setForm(next);setWeatherDraft(false);setRouteBusy(false);setRouteError('');setModal(null);
  toast(L('Taslak silindi.','Draft deleted.'));
 }
 // A clover tour passes the start once mid-way; allowed, only pointed out.
 const tourClover=!!(form.tourHours&&formRoad&&returnsToStartEarly(formRoad));
 const tourRepeatsRoad=!!(form.tourHours&&form.routeStyle==='fastest'&&formRoad&&(formRoad.hasUTurn||hasWaypointReversal(formRoad)||repeatsTourRoad(formRoad)));
 const tourTooLong=!!(form.tourHours&&planTiming&&planTiming.arrival-istanbulTime(form.departure)>form.tourHours*3600000);
 function updateWeatherSchedule(weatherSchedule:WeatherSchedule){
  const current=live.current.plan,riding=live.current.active;
  if(riding&&!riding.demo)persist({...live.current,active:{...riding,plan:{...riding.plan,weatherSchedule}}});
  else if(current&&current.route?.key===plan.route?.key)persist({...live.current,plan:{...current,weatherSchedule}});
  setForm(draft=>!riding&&draft.route?.key===plan.route?.key?{...draft,weatherSchedule}:draft);
 }
 async function changeRouteStay(base:Plan,stay:RouteStay){
  if(live.current.active)throw new Error(L('Konaklamayı düzenlemek için aktif sürüşü tamamla.','Finish the active ride to edit the overnight stay.'));
  const startingDraft=draftRef.current;
  const schedule=base.weatherSchedule||PLAN_SPEEDS as WeatherSchedule;
  const known=schedule.lodgings.find(item=>item.id===stay.id);
  if(!known&&schedule.lodgings.length>=5)throw new Error(L('En fazla beş konaklama kaydedebilirsin.','You can save at most five overnight stays.'));
  const id=known?.id||'lodging-'+stay.id;
  const waypoint={id,name:stay.label,label:stay.label,lat:stay.lat,lng:stay.lng,kind:L('Konaklama','Overnight stay'),distanceKm:stay.distanceKm};
  const next={...base,lodgingStops:[...(base.lodgingStops||[]).filter(item=>item.id!==id),waypoint]};
  const route=await calculateRoute(next);
  if(live.current.active||draftRef.current!==startingDraft)throw new Error(L('Plan değişti. Konaklamayı güncel taslak üzerinden yeniden seç.','The plan changed. Pick the overnight stay again on the current draft.'));
  const stop=route.stops.find(item=>(item as typeof item&{id?:string}).id===id);
  const distanceKm=stop?.distanceKm??projectLodging(route,stay).distanceKm;
  const lodging={id,label:stay.label,lat:stay.lat,lng:stay.lng,minutes:stay.minutes,startAt:istanbulTime(base.departure),status:'planned' as const,distanceKm,routeKey:route.key};
  const otherStays=schedule.lodgings.filter(item=>item.id!==id).map(item=>{
   const matched=route.stops.find(point=>(point as typeof point&{id?:string}).id===item.id);
   return matched?{...item,distanceKm:matched.distanceKm,routeKey:route.key}:item;
  });
  const weatherSchedule={...schedule,lodgings:[...otherStays,lodging]};
  const timing=buildWeatherTiming(route,{...base,weatherSchedule,morningDeparture:true},weatherSchedule.lodgings);
  lodging.startAt=timing.lodgings.find(event=>event.id===id)?.startAt??lodging.startAt;
  setForm({...next,route,weatherSchedule,estimatedHours:route.durationSeconds/3600});
  setWeatherDraft(true);
  toast(L('Konaklama, rota ve geçiş saatleri taslakta güncellendi.','Overnight stay, route and pass times updated in the draft.'));
 }
 // Clock, periodic save of the running ride, and the message timeout.
 useEffect(()=>{const h=setInterval(()=>{setTick(Date.now());rideNotice();},1000);return()=>clearInterval(h);},[]);
 useEffect(()=>{const h=setInterval(()=>{const a=live.current.active;if(a)persist({...live.current,active:advance(a)});},30000);return()=>clearInterval(h);},[]);
 useEffect(()=>{if(!message)return;const t=setTimeout(()=>setMessage(''),8000);return()=>clearTimeout(t);},[message]);
 // A locked screen keeps the ride's GPS running; swiping the app away stops it until the app is opened again.
 // With no ride, clear GPS and sensing a closed app may have left registered.
 useEffect(()=>{if(active&&!active.demo&&active.gpsEnabled!==false)void startTracking();else if(!active){void stopTracking();stopMotion();}},[active?.id]);
 const pendingKey=ride?.pending.map((p:any)=>p.id).join(',');
 useEffect(()=>{rideAlerts();},[pendingKey,gpsFresh,ride?.routeProgress?.deviated]);
 const changeRide=(fn:(a:any)=>any)=>{const a=live.current.active;if(a)persist({...live.current,active:fn(a)});setTick(Date.now());};
 const getPosition=async()=>noGps?null:currentPosition();
 async function doStart(demo=false,chosen?:Plan){
  if(!(chosen||state.plan)?.route&&!demo&&!chosen?.free){setTab('plan');toast(L('Önce güzergâhını hesapla ve yolculuk planını kaydet.','First calculate your route and save the trip plan.'));return;}
  setBusy(true);
  try{
   // The demo rides the saved plan, else the suggested route from here (an unsaved draft is not used); a sample when there is neither.
   const ridden=chosen||state.plan||idea?.plan||{...initialPlan(),origin:'İzmir',destination:'Çeşme'},start=ridden.route?.stops[0]||{lat:38.4237,lng:27.1428};
   const loc=demo?{lat:start.lat,lng:start.lng,accuracy:0,at:Date.now(),demo:true}:await getPosition();
   const r:any=createRide(ridden,Date.now(),demo);
   r.location=loc;r.routeProgress=matchRideLocation(r.plan.route,loc);r.gpsEnabled=!noGps&&!demo;if(loc)r.track=[loc];
   persist({...live.current,active:r});setModal(null);setTab('ride');setRideView('map');setParked(demo);setQuick(null);setQuickText('');
   toast(demo?L('Demo başladı. Zamanı ilerleterek mola akışını deneyebilirsin.','Demo started. Move time forward to try the break flow.'):L('Sürüş başladı. Telefonla yalnızca güvenli bir yerde durunca etkileş.','Ride started. Use the phone only when stopped somewhere safe.'));
  }catch(e:any){toast(e.message);}
  setBusy(false);
 }
 async function beginBreak(kind:string){
  setBusy(true);
  try{const a=live.current.active;const location=a.demo?a.location:await getPosition();changeRide(x=>{const {ride:base,at}=claimStop(x,Date.now());return startBreak({...base,location:location||x.location},kind,at);});setModal(null);toast(location?L('Mola konumuyla kaydedildi.','Break saved with its location.'):L('Mola kaydedildi · konum yok.','Break saved · no location.'));}
  catch(e:any){toast(e.message);}
  setBusy(false);
 }
 // A ride without a route: same records (track, breaks, lean, speed), named after where it starts and ends.
 async function startFree(){
  const base=state.plan||form;
  let origin=L('Rotasız sürüş','Free ride');
  try{const fix=await currentPosition();origin=(await loadWeatherLocator())(fix);}catch{}
  await doStart(false,{...initialPlan(),hourlyMinutes:base.hourlyMinutes,longMinutes:base.longMinutes,overnightHours:base.overnightHours,overnightMode:base.overnightMode,dailyHours:base.dailyHours,origin,destination:'',via:'',departure:dateInput(0),free:true,weatherSchedule:PLAN_SPEEDS as WeatherSchedule});
 }
 async function end(){const r=finishRide(live.current.active);
  if(r.plan.free){let to=L('Rotasız sürüş','Free ride');try{if(r.location&&!r.location.demo)to=(await loadWeatherLocator())(r.location);}catch{}r.plan={...r.plan,destination:to};}
 void stopTracking();persist({...live.current,active:null,trips:[r,...live.current.trips]});setSelected(r.id);setModal(null);setTab('history');toast(L('Yolculuk geçmişe kaydedildi.','Trip saved to history.'));}
 function cancelRide(){void stopTracking();persist({...live.current,active:null});setModal(null);setTab('overview');toast(L('Sürüş iptal edildi. Yolculuk geçmişine eklenmedi.','Ride cancelled. It was not added to history.'));}
 // Every start from the ride tab begins at the current position and departs now.
 async function routeFromHere(label:string,planned:boolean,build:(here:Place)=>Promise<Plan>|Plan){
  setQuickText(label);setQuickPlanned(planned);setQuickBusy(true);setQuickError('');setQuick(null);
  try{
   const fix=await currentPosition();
   const base={...await build({id:'here',name:L('Konumum','My location'),label:L('Konumum','My location'),kind:L('Konum','Location'),lat:fix.lat,lng:fix.lng}),origin:L('Konumum','My location'),departure:dateInput(0)};
   const route=await calculateRoute(base);
   setQuick({...base,route,estimatedHours:route.durationSeconds/3600});
  }catch(e:any){setQuickError(e?.message||L('Rota hesaplanamadı.','Route could not be calculated.'));}
  finally{setQuickBusy(false);}
 }
 const quickRoute=(place:Place)=>routeFromHere(place.name,false,async here=>({...initialPlan(),destination:place.label,via:'',viaPlaces:[],originPlace:here,destinationPlace:await resolveSelection(place)}));
 // A saved plan or a past trip, ridden again from here: its stops and settings stay, its start, date and lodging picks do not.
 function startFromPlan(p:Plan){
  setTab('ride');
  return routeFromHere(p.destination,true,here=>({...p,originPlace:here,route:undefined,lodgingStops:[],tourHours:undefined,continuousLoop:undefined,weatherSchedule:{...(p.weatherSchedule||PLAN_SPEEDS as WeatherSchedule),lodgings:[]}}));
 }
 function deletePlan(p:Plan){
  const key=routeKey(p),cur=live.current;
  persist({...cur,plans:(cur.plans||[]).filter((x:Plan)=>routeKey(x)!==key),plan:cur.plan&&routeKey(cur.plan)===key?null:cur.plan});
 }
 function simulate(minutes:number){changeRide(a=>{const n=Date.now();if(a.mode==='riding')return advance({...a,lastTick:n-minutes*60000},n);const shift=(e:any,i:number)=>i===a.events.length-1?{...e,startedAt:e.startedAt-minutes*60000}:e;if(a.mode==='break')return {...a,breakCurrent:{...a.breakCurrent,startedAt:a.breakCurrent.startedAt-minutes*60000},events:a.events.map(shift)};return {...a,events:a.events.map(shift)};});}
 async function exportData(){try{await shareFile('YolArkadasi-yolculuklar.json',JSON.stringify({exportedAt:new Date().toISOString(),...live.current},null,2),'application/json');}catch{toast(L('Dışa aktarma açılamadı.','Export could not be opened.'));}}
 // With no plan yet: an idea for this season, 500–750 road km from where the rider is.
 async function suggestIdea(skip=idea?.plan.destination){
  ideaRun.current++;setIdeaBusy(true);setIdeaError('');
  try{
   if(!online)throw new Error(L('İnternet yok. Rota önerisi için bağlantı gerekli.','No internet. Route ideas need a connection.'));
   const fix=await roughPosition(),name=(await loadWeatherLocator())(fix);
   if(fix.lat<35||fix.lat>43||fix.lng<25||fix.lng>45)throw new Error(L('Rota önerisi Türkiye içindeki konumları destekliyor.','Route ideas support locations in Türkiye.'));
   setHere(fix);
   // Untried places first, then the ones tried longest ago, so "suggest another" goes round the whole list.
   const tried=ideaTried.current,spots=seasonRoutes(fix,new Date().getMonth()+1).filter(spot=>spot.name!==skip).sort((a,b)=>tried.indexOf(a.name)-tried.indexOf(b.name));
   for(const spot of spots.slice(0,5)){
    const next:Plan={...initialPlan(),origin:name,destination:spot.name,originPlace:{id:'here',name,label:name,kind:'Konum',lat:fix.lat,lng:fix.lng},destinationPlace:{id:'season-'+spot.name,name:spot.name,label:spot.name,kind:'Gezilecek yer',lat:spot.lat,lng:spot.lng}};
    ideaTried.current=[...ideaTried.current.filter(name=>name!==spot.name),spot.name];
    // Stop at the first failure: route requests share one queue, so more tries would hold up a ride's own route.
    const route=await calculateRoute(next).catch(()=>{throw new Error(L('Rota alınamadı. İnternetini kontrol edip yeniden dene.','Could not get a route. Check your internet and try again.'));});
    if(route.totalKm>=MIN_KM-20&&route.totalKm<=MAX_KM+20){setIdea({plan:{...next,route,estimatedHours:route.durationSeconds/3600},tr:spot.tr,en:spot.en});return;}
   }
   throw new Error(skip?L('Bu mevsim için uygun uzaklıkta başka bir rota bulunamadı.','No other route at a suitable distance was found for this season.'):L('Bu mevsim için uygun uzaklıkta bir rota bulunamadı.','No route at a suitable distance was found for this season.'));
  }catch(e){setIdeaError(e instanceof Error?e.message:L('Konum alınamadı. Yeniden dene.','Location unavailable. Try again.'));}
  finally{setIdeaBusy(false);}
 }
 async function refreshIdea(){
  if(!idea)return suggestIdea();
  if(!online)return;
  const run=ideaRun.current,fix=await roughPosition().catch(()=>null);
  // Positions are rounded to 1 km; 1.5 km covers a neighbouring step, so GPS jitter does not change the idea.
  const from=idea.plan.originPlace!;
  if(run!==ideaRun.current||!fix||haversineKm([from.lng!,from.lat!],[fix.lng,fix.lat])<1.5)return;
  void suggestIdea(''); // the old destination may still be the best, or the only one, from the new place
 }
 useEffect(()=>{ideaRun.current++;if(online)setIdeaError('');if(perms?.gps&&state.lang&&!state.plan&&!active&&!ideaBusy)void refreshIdea();},[perms?.gps,state.lang,!state.plan,!active,online,homeVisit]);
 function planIdea(){
  if(!idea)return;
  setForm({...idea.plan,departure:dateInput()});setWeatherDraft(true);setRouteError('');go('plan');
 }
 async function loadWeather(){
  const first=plan.route?.stops[0]||(state.plan?null:here);
  // Without a new forecast the last one stays on screen, unless it is for another start.
  const keep=(old:any[])=>!!old[0]?.hours&&(!first||haversineKm([first.lng,first.lat],[old[0].lng,old[0].lat])<25);
  if(!online&&keep(weather))return;
  const run=++weatherRun.current;
  if(!first&&!plan.origin){setWeatherBusy(false);setWeather([{error:L('Konum açıkken bulunduğun yerin havası gösterilir.','With location on, the weather where you are is shown.')}]);return;}
  setWeatherBusy(true);
  try{const value=first?(await resilientForecastBatch([{place:plan.origin,lat:first.lat,lng:first.lng,at:new Date().toISOString()}]))[0]:await browserForecast(plan.origin,new Date().toISOString());const locate=await loadWeatherLocator();const lat=value.lat??value.coords?.[0],lng=value.lng??value.coords?.[1];if(run===weatherRun.current)setWeather(old=>value.error&&keep(old)?old:[{...value,place:locate({lat,lng})}]);}
  catch{if(run===weatherRun.current)setWeather(old=>keep(old)?old:[{error:L('Hava verisi alınamadı.','Weather data unavailable.')}]);}
  if(run===weatherRun.current)setWeatherBusy(false);
 }
 useEffect(()=>{void loadWeather();},[state.plan?.origin,state.plan?.route?.fetchedAt,here,state.lang,online,homeVisit]);
 async function prepareRoute(request=draftRef.current){
  const run=++routeRun.current,key=routeKey(request);
  setRouteBusy(true);setRouteError('');
  try{const road=await calculateRoute(request);if(run!==routeRun.current||routeKey(draftRef.current)!==key)return;setForm(current=>({...current,route:road,estimatedHours:road.durationSeconds/3600}));}
  catch(error){if(run===routeRun.current)setRouteError(error instanceof Error?error.message:L('Güzergâh hesaplanamadı.','Route could not be calculated.'));}
  finally{if(run===routeRun.current)setRouteBusy(false);}
 }
 const routingKey=routeKey(form);
 useEffect(()=>{
  if(tab!=='plan'||active||!online||formRoad)return;
  const current=draftRef.current;
  if(current.origin.trim().toLocaleLowerCase('tr')===current.destination.trim().toLocaleLowerCase('tr')&&!current.tourHours)return;
  if(!(current.originPlace||exactLocal(current.origin))||!(current.destinationPlace||exactLocal(current.destination)))return;
  const timer=setTimeout(()=>void prepareRoute(current),700);
  return()=>clearTimeout(timer);
 },[routingKey,tab,active?.id,online]);
 function updatePlaces(patch:Partial<Plan>){
  setForm(current=>{
   if(!('origin' in patch||'destination' in patch))return {...current,...patch};
   const schedule=current.weatherSchedule;
   return {...current,...patch,tourHours:undefined,continuousLoop:undefined,lodgingStops:[],weatherSchedule:schedule?{...schedule,lodgings:schedule.lodgings.filter(stay=>!current.lodgingStops?.some(stop=>stop.id===stay.id))}:undefined};
  });
  setWeatherDraft(false);
 }
 function savePlan(){
  if(active){toast(L('Önce aktif yolculuğu bitir.','Finish the active trip first.'));return;}
  if(tourRepeatsRoad){toast(L('Bu hızlı tur geri dönüş manevrası içeriyor veya aynı yolu geri izliyor. Tur Planla’dan farklı bir dönüş yolu ara.','This fast tour has a U-turn or rides the same road back. Look for a different return in Plan a tour.'));return;}
  if(tourTooLong){toast(L('Taslak seçilen tur süresini aşıyor. Süreyi veya durakları güncelle.','The draft is longer than the chosen tour time. Change the time or the stops.'));return;}
  if(!formRoad||!scheduleValid){toast(L('Güzergâhı ve hız ayarını kontrol et.','Check the route and the speed setting.'));return;}
  const bad=[form.hourlyMinutes>=1&&form.hourlyMinutes<=120,form.longMinutes>=1&&form.longMinutes<=240,form.overnightHours>=1&&form.overnightHours<=24,form.dailyHours>=2&&form.dailyHours<=12].some(ok=>!ok);
  if(bad){toast(L('Mola sürelerini kontrol et: saatlik 1–120 dk, uzun 1–240 dk, konaklama 1–24 saat, günlük sürüş 2–12 saat.','Check break times: hourly 1–120 min, long 1–240 min, overnight 1–24 h, daily riding 2–12 h.'));return;}
  if(istanbulTime(form.departure)<Date.now()-60000){toast(L('İleri bir hareket zamanı seç.','Pick a departure time in the future.'));return;}
  const saved={...form,weatherSchedule:formSchedule,origin:form.origin.trim(),destination:form.destination.trim()};
  setForm(saved);persist({...live.current,plan:saved,plans:[saved,...(live.current.plans||[]).filter((x:Plan)=>routeKey(x)!==routeKey(saved))].slice(0,20)});setWeatherDraft(false);toast(L('Yolculuk planın kaydedildi.','Your trip plan is saved.'));
 }
 function deleteTrip(){if(!deleteTarget)return;const trips=live.current.trips.filter(t=>t.id!==deleteTarget.id);persist({...live.current,trips});setSelected(trips[0]?.id||null);setDeleteTarget(null);setModal(null);toast(L('Yolculuk geçmişten kaldırıldı.','Trip removed from history.'));}
 function openShare(target:any){setShareTarget(target);setModal('share');}
 async function shareGpx(){try{await shareFile('YolArkadasi-rota.gpx',gpxFile(shareTarget),'application/gpx+xml');}catch{toast(L('GPX dosyası paylaşılamadı.','GPX file could not be shared.'));}}
 async function copyText(text:string,done:string){await Clipboard.setStringAsync(text);toast(done);}
 async function enableDevice(){
  const permission=await Notifications.requestPermissionsAsync();
  if(!permission.granted){setDeviceStatus(L('Bildirim izni verilmedi. Telefon ayarlarından Yol Arkadaşı bildirimlerini açabilirsin.','Notification permission was not given. You can turn on Yol Arkadaşı notifications in the phone settings.'));return;}
  await Notifications.scheduleNotificationAsync({content:{title:'Yol Arkadaşı',body:L('Bu bir cihaz bildirimi testidir.','This is a device notification test.'),sound:'default'},trigger:alertChannel});
  setDeviceStatus(L('Cihaz bildirimi açık. Ses, cihaz ayarlarına bağlı.','Device notifications are on. Sound depends on device settings.'));
 }
 const bank=ride?Math.ceil(ride.pending.filter((p:any)=>p.type!=='overnight').reduce((a:number,p:any)=>a+p.minutes,0)):0;
 const nightDue=ride?.pending.some((p:any)=>p.type==='overnight');
 const nextMin=ride?Math.max(0,60-Math.floor(ride.drivingMs/60000)%60):60;
 const chosen=state.trips.find(t=>t.id===selected)||state.trips[0];
 // Altitude and temperature are looked up once per trip, when it is first shown online.
 useEffect(()=>{
  const t=chosen;
  if(!t||t.extras||t.demo||!online||!(t.track?.length>=2))return;
  let gone=false;
  void tripExtras(t).then(extras=>{if(gone||!extras)return;const cur=live.current;persist({...cur,trips:cur.trips.map(v=>v.id===t.id?{...v,extras}:v)});});
  return()=>{gone=true;};
 },[chosen?.id,online]);
 // Home card: the saved plan, the running ride, the typed draft, or else the idea for this season.
 const homePlan:Plan|undefined=state.plan||active?.plan||(form.destination?form:idea?.plan),showIdea=!!homePlan&&homePlan===idea?.plan;
 const displayWeather=weather[0]?.hours?.find((h:any)=>h.time+1800000>tick); // the hour nearest to now; a kept forecast can be hours old
 const go=(id:string)=>{if(id==='tour')setTourOpened(true);if(id==='overview')setHomeVisit(n=>n+1);setTab(id);};
 const off=!!active;
 const savedPlans:Plan[]=[...(state.plans||[]),...(state.plan?[state.plan]:[])].filter((p,i,all)=>p.route&&all.findIndex(x=>routeKey(x)===routeKey(p))===i);
 const pastTrips=state.trips.filter(t=>!t.demo&&t.plan?.route&&!savedPlans.some(p=>routeKey(p)===routeKey(t.plan))).filter((t,i,all)=>all.findIndex(x=>routeKey(x.plan)===routeKey(t.plan))===i).slice(0,10);
 const freeMap=!!active&&!active.demo&&!!active.plan.free;
 const mapMode=tab==='ride'&&(!!navPlan||freeMap)&&rideView==='map';
 const icon=(I:any,color=c.ink,size=18)=><I size={size} color={color}/>;

 if(!state.lang)return <SafeAreaView style={{flex:1,backgroundColor:c.bg,justifyContent:'center',padding:24,gap:14}}>
  <StatusBar style="dark"/>
  <T style={{fontSize:28,fontWeight:'800'}}>Yol <T style={{fontSize:28,fontWeight:'400'}}>Arkadaşı</T></T>
  <T v="muted">Dil seç · Choose your language</T>
  <Btn kind="primary" title="Türkçe" onPress={()=>setLanguage('tr')}/>
  <Btn kind="primary" title="English" onPress={()=>setLanguage('en')}/>
  <T v="muted">Sonra ana sayfadan değiştirebilirsin · You can change it later on the home screen</T>
 </SafeAreaView>;
 return <SafeAreaView style={{flex:1,backgroundColor:c.bg}} edges={['top','left','right']}>
  <StatusBar style="dark"/>
  <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
  {navPlan&&<View style={{flex:1,display:mapMode?'flex':'none'}}><NavPanel ride={ride} now={tick} onBreak={()=>setModal('stopKind')} onResume={()=>{changeRide(a=>resumeRide(a));toast(L('Sürüş sayacı devam ediyor.','Ride timer running again.'));}} onStop={()=>setModal('stop')} onDetails={()=>setRideView('details')}/></View>}
  {freeMap&&ride&&<View style={{flex:1,display:mapMode?'flex':'none'}}><FreeRidePanel ride={ride} now={tick} onBreak={()=>setModal('stopKind')} onResume={()=>{changeRide(a=>resumeRide(a));toast(L('Sürüş sayacı devam ediyor.','Ride timer running again.'));}} onStop={()=>setModal('stop')} onDetails={()=>setRideView('details')}/></View>}
  <ScrollView ref={scroller} style={{display:mapMode?'none':'flex'}} contentContainerStyle={{padding:16,gap:14,paddingBottom:40}} keyboardShouldPersistTaps="handled">
   <Row style={{justifyContent:'space-between'}}><T style={{fontSize:22,fontWeight:'800'}}>Yol <T style={{fontSize:22,fontWeight:'400'}}>Arkadaşı</T></T><T v="muted">{active?L('Yolculuk sürüyor','Trip in progress'):L('Kayıtlar bu telefonda','Records stay on this phone')}</T></Row>
   {!!gps.saveError&&<Notice>{gps.saveError}</Notice>}
   {permsMissing&&<Card style={{backgroundColor:c.orangeSoft}}><T style={s.bold}>{!perms!.gps?L('Konum izni kapalı.','Location permission is off.'):!perms!.background?L('Arka planda konum izni yok.','No background location permission.'):L('Bildirim izni kapalı.','Notification permission is off.')}</T><T v="small">{L('Navigasyon, mola uyarıları ve kaza algılama için gerekli.','Needed for navigation, break alerts and crash detection.')}</T><Btn title={L('İzinleri aç','Turn on permissions')} onPress={()=>setModal('perms')}/></Card>}
   <View><T v="eyebrow">{tabs().find(t=>t.id===tab)!.title.toLocaleUpperCase(locale())}</T><T v="h1">{heading()[tab][0]}</T><T v="muted">{heading()[tab][1]}</T></View>

   {tab==='overview'&&<>
    <Btn kind="primary" title={L('Yolculuk planla','Plan a trip')} icon={icon(Plus,'#fff')} onPress={()=>go('plan')}/>
    {homePlan?<Card><T v="eyebrow">{showIdea?L('BU MEVSİM İÇİN BİR ROTA','A ROUTE FOR THIS SEASON'):state.plan||active?L('PLANLANAN YOLCULUK','PLANNED TRIP'):L('TASLAK PLAN','DRAFT PLAN')}</T><T v="h2">{[homePlan.origin,homePlan.destination].filter(Boolean).join(' → ')}</T><T v="small">{showIdea?L(idea!.tr,idea!.en):active?L('Yolculuk sürüyor','Trip in progress'):state.plan?L('Planın hazır','Your plan is ready'):L('Henüz kaydedilmedi','Not saved yet')}</T>
     <RouteArt plan={homePlan}/>
     <Line label={L('Süre','Duration')} value={homePlan.route?duration(homePlan.route.durationSeconds*1000)+L(' sa:dk',' h:min'):'—'}/>
     <Line label={L('Mesafe','Distance')} value={homePlan.route?Math.round(homePlan.route.totalKm)+' km':'—'}/>
     <Line label={L('Durak','Stops')} value={homePlan.via?homePlan.via.split(',').filter(Boolean).length:0}/>
     {showIdea&&<T v="muted">{L('Bulunduğun konuma ve mevsime göre önerildi. Çıkmadan önce hava ve yol durumunu kontrol et.','Suggested from your location and the season. Check the weather and road conditions before you leave.')}</T>}
     <Btn kind="text" title={showIdea?L('Bu rotayı planla ↗','Plan this route ↗'):active?L('Sürüşe dön ↗','Back to ride ↗'):L('Planı incele ↗','Review plan ↗')} onPress={()=>showIdea?planIdea():go(active?'ride':'plan')}/>
     {showIdea&&<>{!!ideaError&&<Notice>{ideaError}</Notice>}<Btn title={ideaBusy?L('Başka rota aranıyor…','Finding another route…'):L('Başka öner','Suggest another')} disabled={ideaBusy} onPress={()=>void suggestIdea()}/></>}</Card>
    :<Card><T v="eyebrow">{L('BU MEVSİM İÇİN BİR ROTA','A ROUTE FOR THIS SEASON')}</T>
     <T v="small">{ideaBusy?L('Konumuna ve mevsime uygun bir rota aranıyor…','Finding a route for your location and the season…'):ideaError||L('Konum açıkken, bulunduğun yerden 500–750 km uzakta bu mevsimde güzel olan bir rota önerilir.','With location on, you get a route that is lovely this season, 500–750 km from where you are.')}</T>
     {!ideaBusy&&<Btn title={perms?.gps?L('Yeniden dene','Try again'):L('İzinleri aç','Turn on permissions')} onPress={()=>perms?.gps?void suggestIdea():setModal('perms')}/>}</Card>}
    <Card><T v="eyebrow">{L('ÇIKIŞ NOKTASINDA HAVA','WEATHER AT THE START')}</T><Row>{icon(MapPin,c.muted,13)}<T v="small">{weather[0]?.place||(weather[0]?.error?'—':'')||L('Konum belirleniyor','Finding location')} · {L('Şimdi','Now')}</T></Row>
     {weatherBusy?<T v="muted">{L('Tahmin alınıyor…','Getting forecast…')}</T>:displayWeather?<><T style={{fontSize:44,fontWeight:'700'}}>{Math.round(displayWeather.temp)}°</T>
      <T>{displayWeather.rain>0?L('Yağış bekleniyor','Rain expected'):displayWeather.code>3?L('Hava koşullarını incele','Check the conditions'):L('Gökyüzü yolculuğa eşlik ediyor','Clear skies for the ride')}</T>
      <Row>{icon(Wind)}<T v="small">{L('Rüzgâr','Wind')} {Math.round(displayWeather.wind)} {L('km/sa','km/h')} · {L('Yağış olasılığı','Rain chance')} {displayWeather.prob??'—'}{displayWeather.prob!=null?'%':''}</T></Row></>
      :<T v="muted">{weather[0]?.error||L('Canlı tahmin için bağlantı gerekli.','A connection is needed for a live forecast.')}</T>}
     <T v="muted">ECMWF · Open-Meteo</T><Btn kind="text" title={L('Güzergâhın havası →','Weather on the route →')} onPress={()=>go('weather')}/></Card>
    <T v="h2">{L('Mola ver, yola iyi devam et.','Take breaks, ride on refreshed.')}</T>
    {[{I:Coffee,title:L('Saatlik mola','Hourly break'),value:plan.hourlyMinutes+L(' dakika',' minutes'),desc:L('Her sürüş saatinde kısa bir nefes.','A short breather every riding hour.')},{I:Clock,title:L('4 saatlik mola','4-hour break'),value:plan.longMinutes+L(' dakika',' minutes'),desc:L('Dördüncü saatte daha uzun bir duruş.','A longer stop in the fourth hour.')},{I:Moon,title:L('Konaklama','Overnight stay'),value:plan.overnightMode==='hours'?plan.overnightHours+L(' saat',' h'):L('Sabah çıkış','Morning departure'),desc:L(`${plan.dailyHours} saat sürüş sonrası dinlenme.`,`Rest after ${plan.dailyHours} hours of riding.`)}].map(b=>
     <Pressable key={b.title} accessibilityRole="button" onPress={()=>go('plan')}><Card><Row>{icon(b.I,c.orange,22)}<T v="h3">{b.title}</T></Row><T style={{fontSize:24,fontWeight:'700'}}>{b.value}</T><T v="muted">{b.desc}</T></Card></Pressable>)}
    <Card><Row>{icon(ShieldCheck)}<T v="h3">{L('Yolun keyfi, güvenle çıkar.','Enjoy the road, safely.')}</T></Row><T v="small">{L('Planını park halindeyken tamamla. Trafik ve yakıt duruşları dinlenme molana sayılmaz.','Finish your plan while parked. Traffic and fuel stops do not count as rest.')}</T></Card>
    <Btn title={L('Önce bir deneme sürüşü? · Demoyu dene','A test ride first? · Try the demo')} icon={icon(Play)} onPress={()=>active?go('ride'):setModal('demo')}/>
    {!active&&<Btn kind="text" title={L('Uygulama turunu tekrar izle','Watch the app tour again')} onPress={()=>setTouring(true)}/>}
    <Choice label={L('Dil · sesli uyarılar dahil','Language · voice alerts too')} value={state.lang||'tr'} options={[['tr','Türkçe'],['en','English']]} onChange={setLanguage}/>
    <Card><Row>{icon(History)}<T v="h3">{L('Son yolculuklar','Recent trips')}</T></Row><T v="small">{state.trips.length?L(`${state.trips.length} yolculuk kaydedildi.`,`${state.trips.length} trip(s) saved.`):L('Yol defterinin ilk sayfası seni bekliyor.','The first page of your road log is waiting.')}</T><Btn kind="text" title={L('Geçmişe git →','Go to history →')} onPress={()=>go('history')}/></Card>
   </>}

   {tourOpened&&<View style={{display:tab==='tour'?'flex':'none'}}><TourPlanner defaults={{...form,weatherSchedule:formSchedule}} disabled={off} onDraft={(result,settings,tourHours)=>{
    if(live.current.active)return;
    setForm({...form,...settings,...result.request,route:result.route,tourHours,lodgingStops:[],selectedStops:[],estimatedHours:result.route.durationSeconds/3600});
    setWeatherDraft(true);go('plan');toast(L('Tur yolculuk taslağına alındı. Kontrol edip kaydedebilirsin.','Tour moved to the trip draft. Check it and save.'));
   }}/></View>}

   {tab==='plan'&&<>
    {off&&<Notice>{L('Aktif yolculuğun var. Yeni plan için önce yolculuğu bitir.','You have an active trip. Finish it before a new plan.')}</Notice>}
    <Card><T v="eyebrow">01</T><T v="h2">{L('Yolunu çiz.','Draw your road.')}</T><T v="muted">{L('Başlangıç, varış ve yol üstündeki durakların.','Start, destination and stops on the way.')}</T>
     {!!form.tourHours&&<Notice>{L('Dönüş turu · süre hedefi','Loop tour · target time')} {form.tourHours} {L('saat','h')}</Notice>}
     <RoutePlaces plan={form} disabled={off} onChange={updatePlaces}/>
     <Btn title={routeBusy?L('Güzergâh ve duraklar hesaplanıyor…','Calculating route and stops…'):form.selectedStops?.length?L('Seçilen duraklarla güzergâhı hesapla','Calculate the route with the chosen stops'):L('Güzergâhı hesapla','Calculate route')} disabled={off||routeBusy||!form.origin.trim()||!form.destination.trim()||(!form.viaPlaces&&form.via.split(',').filter(v=>v.trim()).length>3)||form.origin.trim().toLocaleLowerCase('tr')===form.destination.trim().toLocaleLowerCase('tr')&&!form.tourHours} onPress={()=>void prepareRoute()}/>
     {!!routeError&&<Notice>{routeError}</Notice>}
     <SpeedOptions value={formSchedule} road={formRoad} onChange={weatherSchedule=>setForm(current=>({...current,weatherSchedule}))}/>
     <DateField label={L('Hareket zamanı','Departure time')} disabled={off} value={form.departure} onChange={departure=>setForm({...form,departure})}/>
     <Line label={L('Tahmini sürüş · mola hariç','Estimated riding · without breaks')} value={planTiming?duration(planTiming.profile.totalSeconds*1000)+L(' sa:dk',' h:min'):L('Önce güzergâhı hesapla','Calculate the route first')}/>
     <Field label={L('Yolculuk notu','Trip note')} multiline maxLength={500} editable={!off} value={form.note} onChangeText={note=>setForm({...form,note})} placeholder={L('Sahil güzergâhı, konaklama düşüncelerin…','Coastal route, overnight ideas…')}/></Card>
    <Card><T v="eyebrow">02</T><T v="h2">{L('Ritmini belirle.','Set your rhythm.')}</T><T v="muted">{L('Mola süreleri sana göre.','Break times that suit you.')}</T>
     <NumField label={L('Saatlik mola','Hourly break')} unit={L('dk · 1–120','min · 1–120')} disabled={off} value={form.hourlyMinutes} onChange={hourlyMinutes=>setForm({...form,hourlyMinutes})}/>
     <NumField label={L('4 saatlik mola','4-hour break')} unit={L('dk · 1–240','min · 1–240')} disabled={off} value={form.longMinutes} onChange={longMinutes=>setForm({...form,longMinutes})}/>
     <Choice label={L('Konaklamadan sonra','After the overnight stay')} value={form.overnightMode||'morning'} options={stayModes()} disabled={off} onChange={overnightMode=>setForm({...form,overnightMode})}/>
     {form.overnightMode==='hours'&&<NumField label={L('Konaklama süresi','Overnight stay length')} unit={L('saat · 1–24','h · 1–24')} disabled={off} value={form.overnightHours} onChange={overnightHours=>setForm({...form,overnightHours})}/>}
     <NumField label={L('Konaklama uyarısı: günlük kaç saat sürüşten sonra?','Overnight alert: after how many riding hours a day?')} unit={L('saat · 2–12','h · 2–12')} disabled={off} value={form.dailyHours} onChange={dailyHours=>setForm({...form,dailyHours})}/>
     <T v="muted">{L('Ertelenen molalar birikir. Her 4. saatte, saatlik molanın yerine uzun mola eklenir. Trafik ve yakıt beklemeleri sürüş sayacını durdurur; biriken dinlenme süresini azaltmaz. Erken biten molanın kalan süresi korunur.','Postponed breaks add up. Every 4th hour a long break replaces the hourly one. Traffic and fuel waits stop the ride timer but do not reduce built-up rest. Time left from a break ended early is kept.')}</T></Card>
    {formRoad&&<LodgingRoute road={formRoad} timing={planTiming} online={online} disabled={off||routeBusy} onChoose={stay=>changeRouteStay(form,stay)}/>}
    <Card><T v="eyebrow">{L('YOLCULUK ÖZETİN','YOUR TRIP SUMMARY')}</T><T v="h2">{form.origin||L('Başlangıç','Start')} → {form.destination||L('Varış','Destination')}</T>
     <RouteArt plan={form}/>
     <Line label={L('Güzergâh uzunluğu','Route length')} value={formRoad?Math.round(formRoad.totalKm)+' km':'—'}/>
     <Line label={L('Tahmini sürüş','Estimated riding')} value={planTiming?duration(planTiming.profile.totalSeconds*1000)+L(' sa:dk',' h:min'):'—'}/>
     <Line label={L('Kısa mola','Short break')} value={form.hourlyMinutes+L(' dk / saat',' min / hour')}/><Line label={L('Uzun mola','Long break')} value={form.longMinutes+L(' dk / 4 saat',' min / 4 hours')}/><Line label={L('Konaklama','Overnight stay')} value={form.overnightMode==='hours'?form.overnightHours+L(' saat',' h'):L('sabah çıkış','morning departure')}/>
     {planTiming&&<><Line label={L('Molalar dahil toplam','Total with breaks')} value={duration(planTiming.arrival-istanbulTime(form.departure))}/><Line label={L('Tahmini varış','Estimated arrival')} value={dt(planTiming.arrival,true)}/></>}
     <T v="muted">{L('Kaynak: Valhalla / OpenStreetMap. Kaynağın mola hariç tahmini:','Source: Valhalla / OpenStreetMap. Source estimate without breaks:')} {formRoad?duration(formRoad.durationSeconds*1000):'—'}. {L('Harita verisine göre ücretli kesim:','Toll section per map data:')} {formRoad?(formRoad.hasToll?L('var','yes'):L('yok','no')):L('hesaplanmadı','not calculated')}.</T>
     {draftTourLegs&&<><Line label={L('Gidiş · son durağa kadar','Outbound · to the last stop')} value={duration(draftTourLegs.outbound)+L(' sa:dk',' h:min')}/><Line label={L('Dönüş · başlangıca','Return · to the start')} value={duration(draftTourLegs.returning)+L(' sa:dk',' h:min')}/></>}
     {tourRepeatsRoad&&<Notice>{L('Bu hızlı tur geri dönüş manevrası içeriyor veya aynı yolu geri izliyor. Tur Planla’dan farklı bir dönüş yolu ara.','This fast tour has a U-turn or rides the same road back. Look for a different return in Plan a tour.')}</Notice>}
     {tourClover&&<T v="muted">{L('Yonca tur: yolun ortasında başlangıç noktasından bir kez geçer.','Clover tour: passes the start point once midway.')}</T>}
     {tourTooLong&&<Notice>{L('Taslak seçilen tur süresini aşıyor. Tur süresini veya durakları güncelle.','The draft is longer than the chosen tour time. Change the tour time or the stops.')}</Notice>}
     {formRoad&&<Btn title={L('Taslağın hava tahmini','Weather for the draft')} onPress={()=>{setWeatherDraft(true);go('weather');}}/>}
     {formRoad?.notices.map((n,i)=><T key={i} v="small">{n}</T>)}
     {formRoad&&formRoad.stops.filter(p=>p.osmUrl).map((p,i)=><Btn key={i} kind="text" title={p.place+' · '+kindLabel(p.kind||'')+' · '+kmMark(p.distanceKm)+' ↗'} onPress={()=>open(p.osmUrl!)}/>)}
     <Btn kind="primary" title={L('Planı kaydet','Save plan')} icon={icon(Check,'#fff')} disabled={off||routeBusy||!formRoad||!scheduleValid||tourTooLong||tourRepeatsRoad} onPress={savePlan}/>
     {formRoad&&!tourRepeatsRoad&&<Fold title={L('Taslağı haritada aç','Open the draft in a map')}>{Object.entries(mapLinks(form)).map(([key,url])=><Btn key={key} title={({google:'Google Maps',yandex:L('Yandex Haritalar','Yandex Maps'),apple:L('Apple Haritalar','Apple Maps')} as Record<string,string>)[key]+' ↗'} onPress={()=>open(url as string)}/>)}<T v="muted">{L('Harita uygulaması duraklar arasında yolu yeniden hesaplayabilir. Ücretli geçişleri ve durakları kontrol et.','The map app may recalculate the road between stops. Check tolls and stops.')}</T></Fold>}
     {hasDraft&&!off&&<Btn kind="danger" title={L('Taslağı sil','Delete draft')} icon={icon(Trash2,c.danger,16)} onPress={()=>setModal('discard-draft')}/>}
     {state.plan&&<Btn title={L('Kayıtlı rotayı paylaş','Share saved route')} icon={icon(Share2,c.ink,16)} onPress={()=>openShare(state.plan)}/>}
     <Btn title={L('Planlı sürüşe başla','Start a planned ride')} icon={icon(Play,c.ink,16)} disabled={!state.plan||off} onPress={()=>void startFromPlan(state.plan)}/></Card>
   </>}

   {tab==='ride'&&(navPlan||freeMap)&&<><Btn kind="primary" title={L('Haritaya dön','Back to map')} icon={icon(Navigation,'#fff')} onPress={()=>setRideView('map')}/>{navPlan&&<Card><RoadsideList/></Card>}</>}
   {ride&&!ride.demo&&<View style={{display:tab==='ride'?'flex':'none'}}>{ride.plan.route?<RideWeather overnightEnd={overnightEnd} ride={ride} online={online} tick={tick} fresh={gpsFresh} showDetails={()=>go('weather')} onRisk={onRisk}/>:<HereWeather ride={ride} online={online} tick={tick} onRisk={onRisk}/>}</View>}
   {tab==='ride'&&!ride&&<Card><T v="h2">{quickPlanned&&(quick||quickBusy)?L('Planlı sürüş','Planned ride'):L('Nereye gidiyoruz?','Where are we going?')}</T><T v="muted">{quickPlanned&&(quick||quickBusy)?L('Plandaki duraklar korunur; rota bulunduğun konumdan başlar.','The plan’s stops are kept; the route starts from where you are.'):L('Plan yapmadan bir yer yaz, bulunduğun yerden navigasyon başlasın.','Type a place without a plan and navigation starts from where you are.')}</T>
    <PlaceInput label={L('Varış noktası','Destination')} value={quickText} onText={t=>{setQuickText(t);setQuick(null);}} onPick={p=>void quickRoute(p)}/>
    {quickBusy&&<T v="muted">{L('Konum alınıyor ve rota hesaplanıyor…','Getting location and calculating route…')}</T>}
    {!quick&&!quickBusy&&<>
     <Btn kind="primary" title={busy?L('Başlatılıyor…','Starting…'):L('Rotasız sürüşe başla','Start a ride without a route')} icon={icon(Play,'#fff')} disabled={busy} onPress={()=>void startFree()}/>
     <T v="muted">{L('Rota seçmeden sür. Gittiğin yol, molalar, duruşlar, hız ve yatış kaydedilir; bulunduğun yerin havası gösterilir.','Ride without picking a route. Your track, breaks, stops, speed and lean are recorded, and the weather where you are is shown.')}</T></>}
    {!!quickError&&<Notice>{quickError}</Notice>}
    {quick?.route&&<>
     <RouteArt plan={quick}/>
     <Line label={L('Mesafe','Distance')} value={Math.round(quick.route.totalKm)+' km'}/>
     <Line label={L('Sürüş süresi · mola hariç','Riding time · without breaks')} value={duration(quick.route.durationSeconds*1000)+L(' sa:dk',' h:min')}/>
     {quickTiming?<>
      <Notice>{quickPlanned?L('Planlı yolculuk','Planned trip'):L('Uzun yol','Long ride')}: {Math.round(quick.route.totalKm)} km. {L('Şimdi çıkarsan molalarla varış','Leaving now, arrival with breaks:')} {dt(quickTiming.arrival,true)}.</Notice>
      <Choice label={L('Mola planı','Break plan')} value={quick.hourlyMinutes} options={[[10,L('Saatte 10 dk','10 min per hour')],[15,L('Saatte 15 dk','15 min per hour')],[20,L('Saatte 20 dk','20 min per hour')]]} onChange={hourlyMinutes=>setQuick({...quick,hourlyMinutes})}/>
      <Choice label={L('Günlük sürüş sınırı','Daily riding limit')} value={quick.dailyHours} options={[[6,L('6 saat','6 h')],[8,L('8 saat','8 h')],[10,L('10 saat','10 h')]]} onChange={dailyHours=>setQuick({...quick,dailyHours})}/>
      <Choice label={L('Konaklamadan sonra','After the overnight stay')} value={quick.overnightMode||'morning'} options={stayModes()} onChange={overnightMode=>setQuick({...quick,overnightMode})}/>
      {quick.overnightMode==='hours'&&<Choice label={L('Konaklama süresi','Overnight stay length')} value={quick.overnightHours} options={[[8,L('8 saat','8 h')],[10,L('10 saat','10 h')],[12,L('12 saat','12 h')]]} onChange={overnightHours=>setQuick({...quick,overnightHours})}/>}
      {quickTiming.events.slice(0,8).map((e:any)=><Line key={e.id} label={`${time(e.startAt)} · ${kmMark(e.distanceKm)}`} value={`${e.label} · ${Math.round(e.minutes/60)>=2?Math.round(e.minutes/60)+L(' sa',' h'):Math.round(e.minutes)+L(' dk',' min')}`}/>)}
      {quickTiming.events.length>8&&<T v="muted">{L(`ve ${quickTiming.events.length-8} mola daha.`,`and ${quickTiming.events.length-8} more stops.`)}</T>}
      <Btn title={L('Planla sekmesinde ayrıntılı düzenle','Edit in detail on the Plan tab')} icon={icon(Route)} onPress={()=>{setForm(quick);setWeatherDraft(false);go('plan');}}/>
     </>:<Line label={L('Tahmini varış','Estimated arrival')} value={time(tick+quick.route.durationSeconds*1000)}/>}
     <Btn kind="primary" title={busy?L('Başlatılıyor…','Starting…'):L('Navigasyonu başlat','Start navigation')} icon={icon(Navigation,'#fff')} disabled={busy} onPress={()=>void doStart(false,quick)}/>
     <Btn title={L('Vazgeç','Cancel')} onPress={()=>{setQuick(null);setQuickText('');}}/>
    </>}
   </Card>}
   {tab==='ride'&&!ride&&quickTiming&&<WeatherPanel onScrollTo={y=>scroller.current?.scrollTo({y,animated:true})} overnightEnd={null} plan={quick} active={null} online={online} fresh={false} tick={tick} onPlan={()=>go('plan')} onSchedule={weatherSchedule=>setQuick(q=>q&&{...q,weatherSchedule})}/>}
   {tab==='ride'&&(!ride?!quick&&!quickBusy&&<Card><T v="h2">{L('Planlı sürüşe başla','Start a planned ride')}</T><T v="muted">{L('Seçtiğin rota bulunduğun konumdan, şimdi başlar. Mola ve konaklama planını başlamadan seçersin.','The route you pick starts now from where you are. You choose the break and overnight plan before starting.')}</T>
     {savedPlans.map(p=><Row key={routeKey(p)} style={{borderTopWidth:1,borderColor:c.line,paddingTop:8}}>
      <Pressable accessibilityRole="button" style={{flex:1,minHeight:44}} onPress={()=>void startFromPlan(p)}><T style={s.bold}>{p.origin} → {p.destination}</T><T v="muted">{Math.round(p.route!.totalKm)} km · {L(`${dt(istanbulTime(p.departure))} tarihli plan`,`plan for ${dt(istanbulTime(p.departure))}`)}</T></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={L(p.destination+' planını sil','Delete plan to '+p.destination)} hitSlop={10} onPress={()=>deletePlan(p)} style={{padding:10}}>{icon(Trash2,c.danger,18)}</Pressable></Row>)}
     {pastTrips.length>0&&<T v="h3">{L('Geçmiş yolculuklar','Past trips')}</T>}
     {pastTrips.map(t=><Pressable key={t.id} accessibilityRole="button" style={{minHeight:44,borderTopWidth:1,borderColor:c.line,paddingTop:8}} onPress={()=>void startFromPlan(t.plan)}><T style={s.bold}>{t.plan.origin} → {t.plan.destination}</T><T v="muted">{dt(t.startedAt)} · {Math.round(t.plan.route.totalKm)} km · {L('aynı yolu tekrar sür','ride it again')}</T></Pressable>)}
     {!savedPlans.length&&!pastTrips.length&&<T v="muted">{L('Henüz kayıtlı plan ya da yolculuk yok.','No saved plans or trips yet.')}</T>}
     <Btn title={L('Yeni plan yap','Make a new plan')} icon={icon(Plus)} onPress={()=>go('plan')}/><Btn kind="text" title={L('Demoyu dene','Try the demo')} onPress={()=>setModal('demo')}/></Card>:<>
    {ride.demo&&<Card style={{backgroundColor:c.orangeSoft}}><T style={s.bold}>{L('DEMO SÜRÜŞÜ','DEMO RIDE')}</T><T v="small">{L('Zaman ilerletme kullanılır. Konum, rotanın başlangıcında kalır.','Uses time skipping. The location stays at the start of the route.')}</T><Row><Btn title={L('+1 saat','+1 hour')} onPress={()=>simulate(60)}/><Btn title={L('+15 dk','+15 min')} onPress={()=>simulate(15)}/></Row></Card>}
    {ride.plan.free&&!ride.demo&&<Card><RideGauges now={tick}/></Card>}
    {activeStop&&overnightEnd&&<Card><MorningSummary morning={{...activeStop.morning,advice:stayAdvice}} startAt={activeStop.startAt} endAt={overnightEnd} online={online} live/></Card>}
    {!ride.plan.free&&<Btn title={L('Harici haritada aç ↗ · Google, Yandex, Apple','Open in an external map ↗ · Google, Yandex, Apple')} icon={icon(Navigation)} onPress={reopenMaps}/>}
    {!online&&<Notice>{L('İnternet bağlantısı kesildi. Son kayıt cihazda korunuyor.','Internet connection lost. The last record is kept on the device.')}</Notice>}
    {gpsFresh&&ride.routeProgress?.deviated&&<Notice>{L(`Planlanan rotadan yaklaşık ${ride.routeProgress.gapKm.toFixed(1)} km uzaktasın. Navigasyon yeni rotayı kendisi hesaplar. Planlanan rotayla karşılaştırmak için güvenli bir yerde durup Harici haritada aç’a dokun.`,`You are about ${ride.routeProgress.gapKm.toFixed(1)} km off the planned route. Navigation recalculates by itself. To compare with the planned route, stop somewhere safe and tap Open in an external map.`)}</Notice>}
    <Card><Row style={{justifyContent:'space-between'}}><T v="eyebrow">{ride.plan.free?ride.plan.origin+' · '+L('Rotasız sürüş','Free ride'):ride.plan.origin+' → '+ride.plan.destination}</T><T v="small" style={s.bold}>{ride.mode==='riding'?L('Sürüşte','Riding'):ride.mode==='break'?L('Molada','On a break'):eventName()[ride.mode]}</T></Row>
     <View style={{alignItems:'center'}}><T v="eyebrow">{L('TOPLAM SÜRÜŞ SÜRESİ','TOTAL RIDING TIME')}</T><T style={{fontSize:56,fontWeight:'800',fontVariant:['tabular-nums']}}>{duration(ride.drivingMs)}</T><T v="muted">{L('saat : dakika','hours : minutes')}</T></View>
     {ride.mode==='break'?<View style={{gap:4}}><T v="h2">{ride.breakCurrent.type==='overnight'?L('İyi dinlenmeler.','Rest well.'):L('Biraz nefes al.','Take a breather.')}</T><T>{L('Geçen','Elapsed')}: {duration(tick-ride.breakCurrent.startedAt)} · Plan: {ride.breakCurrent.minutes} {L('dk','min')}</T>
       <View style={{height:8,backgroundColor:c.line,borderRadius:4}}><View style={{height:8,borderRadius:4,backgroundColor:c.orange,width:`${Math.min(100,(tick-ride.breakCurrent.startedAt)/(ride.breakCurrent.minutes*600))}%`}}/></View>
       <T style={s.bold}>{ride.breakCurrent.type==='overnight'?L('Hazır olduğunda konaklamayı bitir.','End the overnight stay when you are ready.'):tick-ride.breakCurrent.startedAt>=ride.breakCurrent.minutes*60000?L('Planlanan dinlenme tamamlandı.','Planned rest complete.'):L('Kalan','Left')+` ${Math.ceil(Math.max(0,ride.breakCurrent.minutes*60000-(tick-ride.breakCurrent.startedAt))/60000)} `+L('dk','min')}</T></View>
      :ride.mode!=='riding'?<Row>{icon(Pause)}<T><T style={s.bold}>{eventName()[ride.mode]}</T> · {L('Sürüş sayacı durdu. Dinlenme hakkın aynı kalır.','Ride timer stopped. Your rest allowance stays the same.')}</T></Row>
      :bank>0||nightDue?<Notice><T v="h3">{nightDue?L('Konaklama zamanın geldi.','Time for your overnight stay.'):L('Mola zamanın geldi.','Time for a break.')}</T>{'\n'}{nightDue?L('Günlük sürüş hedefine ulaştın. Dinlenmek için güvenli bir yer seç.','You reached your daily riding goal. Pick a safe place to rest.'):L(`${bank} dakika dinlenme molan birikti. Uygun, güvenli bir yerde dur.`,`${bank} minutes of rest have built up. Stop somewhere suitable and safe.`)}</Notice>
      :<Row>{icon(Coffee)}<T>{L('Bir sonraki mola','Next break in')} <T style={s.bold}>{nextMin} {L('dk sonra','min')}</T></T></Row>}
     {!parked&&ride.mode==='riding'?<View style={{gap:8}}><Row>{icon(ShieldCheck)}<T>{L('Gözün yolda olsun. İşlemler için güvenli bir yerde dur.','Eyes on the road. Stop somewhere safe to use the app.')}</T></Row><Btn title={L('Güvenli alanda durdum','I have stopped safely')} onPress={()=>setParked(true)}/></View>:<View style={{gap:8}}>
      {ride.mode==='riding'?<>
       <Btn kind="primary" title={L('Molayı kullan','Take the break')+(bank>0?` · ${bank} `+L('dk','min'):'')} icon={icon(Coffee,'#fff')} onPress={()=>{setNoGps(false);setModal('break');}}/>
       <Btn title={L('Sonra kullanacağım','I’ll take it later')} onPress={()=>{changeRide(a=>({...advance(a),deferredAt:Date.now()}));toast(L('Molan korundu. Uygun yer bulana kadar bekleyen molalarda kalacak.','Break kept. It stays in pending breaks until you find a good spot.'));setParked(ride.demo);}}/>
       <T v="muted">{L('“Sonra kullanacağım” · Uygun mola yeri arıyorum.','“I’ll take it later” · I am looking for a good place to stop.')}</T>
       <Row><Btn style={{flex:1}} title={L('Trafik','Traffic')} icon={icon(TrafficCone)} onPress={()=>{changeRide(a=>pauseRide(a,'traffic'));toast(L('Trafik beklemesi başladı. Mola hakkın korunuyor.','Traffic wait started. Your break allowance is kept.'));}}/><Btn style={{flex:1}} title={L('Yakıt','Fuel')} icon={icon(Fuel)} onPress={()=>{changeRide(a=>pauseRide(a,'fuel'));toast(L('Yakıt alımı başladı. Mola hakkın korunuyor.','Refuelling started. Your break allowance is kept.'));}}/></Row>
       <Btn title={L('Konaklama','Overnight stay')} icon={icon(Moon)} onPress={()=>{setNoGps(false);setModal('overnight');}}/>
       <Btn kind="text" title={L('Sürüş ekranına dön','Back to the ride screen')} onPress={()=>setParked(false)}/></>
      :<Btn kind="primary" title={ride.mode==='break'?L('Molayı bitir ve sürüşe dön','End the break and ride on'):L('Duruşu bitir ve sürüşe dön','End the stop and ride on')} icon={icon(Play,'#fff')} onPress={()=>{changeRide(a=>resumeRide(a));setParked(ride.demo);toast(L('Sürüş sayacı devam ediyor.','Ride timer running again.'));}}/>}
      <Btn kind="text" title={L('Yolculuğu bitir','Finish trip')} icon={icon(Flag,c.orange,15)} onPress={()=>setModal('finish')}/></View>}
    </Card>
    <Card><T v="h3">{L('Süre dağılımı','Time breakdown')}</T><TimeTotals ride={ride} now={tick}/><RideStats ride={ride}/><MoreStats ride={ride} now={tick}/></Card>
    <Card><Row>{icon(Coffee)}<T v="h3">{L('Bekleyen molalar','Pending breaks')}</T></Row>
     {ride.pending.length?ride.pending.map((p:any)=><Line key={p.id} label={p.type==='overnight'?L('Konaklama','Overnight stay'):L(`${p.hour}. saat · ${p.type==='long'?'uzun':'kısa'} mola`,`hour ${p.hour} · ${p.type==='long'?'long':'short'} break`)} value={Math.ceil(p.minutes)+L(' dk',' min')}/>):<T v="muted">{L('Henüz bekleyen molan yok.','No pending breaks yet.')}</T>}
     <T v="muted">{L('Trafikte beklemek ve yakıt almak dinlenme molası değildir.','Waiting in traffic and refuelling are not rest breaks.')}</T></Card>
    {(parked||ride.mode!=='riding'||ride.demo)&&<Btn kind="danger" title={L('Sürüşü iptal et','Cancel ride')} icon={icon(Ban,c.danger)} onPress={()=>setModal('cancel')}/>}
    <Card><Row>{icon(LocateFixed)}<T v="h3">{L('Konum & uyarılar','Location & alerts')}</T></Row>
     <T v="small">{ride.demo?L('Demo · rotanın başlangıcı','Demo · start of the route'):ride.gpsEnabled===false?L('Konum kaydı kapalı','Location recording off'):!gpsFresh&&gps.ok?L('GPS güncel değil. Son konum gösteriliyor.','GPS is not current. Showing the last location.'):gps.status||L('Konum sürüşte istenir.','Location is requested during a ride.')}</T>
     <T v="muted">{ride.location?`${ride.location.lat.toFixed(5)}, ${ride.location.lng.toFixed(5)} · ${ride.demo?L('örnek','sample'):`±${Math.round(ride.location.accuracy)} m`}`:L('Konum yok. Molada yeniden istenir.','No location. It is requested again at the break.')}</T>
     <Btn title={L('Sesli uyarı ','Voice alerts ')+(state.voice!==false?L('açık','on'):L('kapalı','off'))} icon={icon(Volume2)} onPress={()=>setVoice(live.current.voice===false)}/>
     <Btn title={L('Cihaz bildirimlerine izin ver','Allow device notifications')} onPress={()=>void enableDevice()}/>
     {!!deviceStatus&&<T v="small">{deviceStatus}</T>}
     <T v="muted">{L('Arka planda konum izni verirsen ekran kilitliyken de mola ve rota uyarıları bildirim olarak gelir. Hava uyarıları uygulama açıkken üretilir.','With background location allowed, break and route alerts arrive as notifications even with the screen locked. Weather alerts are made while the app is open.')}</T></Card>
   </>)}

   {tab==='ride'&&<SafetyCard riding={sensing}/>}
   {tab==='history'&&(state.trips.length===0?<Card><T v="h2">{L('Henüz bir yolculuk kaydı yok.','No trips recorded yet.')}</T><T>{L('Tamamladığın sürüşler, mola konumları ve trafik / yakıt duruşları burada saklanır.','Your finished rides, break locations and traffic / fuel stops are kept here.')}</T><Btn kind="primary" title={L('Sürüş asistanına git','Go to the ride assistant')} onPress={()=>go('ride')}/></Card>:<>
    <Btn title={L('Dışa aktar','Export')} icon={icon(Download,c.ink,16)} onPress={()=>void exportData()}/>
    <Card>{state.trips.map(t=><Pressable key={t.id} accessibilityRole="button" accessibilityState={{selected:chosen?.id===t.id}} onPress={()=>setSelected(t.id)} style={{paddingVertical:8,borderBottomWidth:1,borderColor:c.line}}>
     <T style={[s.bold,chosen?.id===t.id?{color:c.orange}:{}]}>{t.plan.origin} → {t.plan.destination}</T><T v="muted">{dt(t.startedAt)} · {duration(t.drivingMs)} {L('sürüş','riding')}{t.stats?.km?' · '+t.stats.km.toFixed(0)+' km':''} {t.demo?'· DEMO':''}</T></Pressable>)}</Card>
    {chosen&&<Card><T v="eyebrow">{chosen.demo?L('DEMO KAYDI','DEMO RECORD'):L('TAMAMLANAN YOLCULUK','COMPLETED TRIP')}</T><T v="h2">{chosen.plan.origin} → {chosen.plan.destination}</T>
     <Row><Btn title={L('Paylaş','Share')} icon={icon(Share2,c.ink,16)} onPress={()=>openShare(chosen)}/>{!chosen.demo&&<Btn title={L('Hikâye kartı','Story card')} onPress={()=>{setStoryTrip(chosen);setModal('story');}}/>}<Btn kind="danger" title={L('Sil','Delete')} icon={icon(Trash2,c.danger,16)} onPress={()=>{setDeleteTarget(chosen);setModal('delete');}}/></Row>
     {chosen.plan.free?chosen.track.length>=2&&<RouteMap road={{geometry:chosen.track.map((p:any)=>[p.lng,p.lat]),stops:[]} as any} caption={L('Kaydedilen GPS izi','Recorded GPS track')}/>:<RouteArt plan={chosen.plan}/>}
     <TimeTotals ride={chosen} now={chosen.endedAt}/><RideStats ride={chosen}/><MoreStats ride={chosen} now={chosen.endedAt}/><Line label={L('GPS noktası','GPS points')} value={chosen.track.length}/>
     <Line label={L('Başlangıç – bitiş','Start – finish')} value={time(chosen.startedAt)+' – '+time(chosen.endedAt)}/>
     <T v="muted">{dt(chosen.startedAt,true)} — {dt(chosen.endedAt,true)}</T>
     {!!chosen.plan.via&&<T v="small">{L('Duraklar','Stops')}: {chosen.plan.via}</T>}
     {!!chosen.plan.note&&<T v="small">{chosen.plan.note}</T>}
     {!chosen.demo&&<Fold title={L('Sürüş özeti','Ride summary')}><T v="small">{journalText(chosen)}</T><Row><Btn title={L('Özeti kopyala','Copy summary')} icon={icon(Copy,c.ink,16)} onPress={()=>void copyText(journalText(chosen),L('Sürüş özeti kopyalandı.','Ride summary copied.'))}/></Row></Fold>}
     <T v="h3">{L('Duruş ve mola geçmişi','Stop and break history')}</T>
     {!chosen.events.length&&<T v="muted">{L('Bu yolculukta duruş kaydedilmedi.','No stops recorded on this trip.')}</T>}
     {chosen.events.map((e:any)=><View key={e.id} style={{borderLeftWidth:2,borderColor:c.orange,paddingLeft:10,gap:2}}>
      <T style={s.bold}>{eventName()[e.type]}</T><T v="muted">{time(e.startedAt)} — {e.endedAt?time(e.endedAt):'—'} · {Math.max(0,Math.round((e.endedAt-e.startedAt)/60000))} {L('dk','min')}</T>
      {e.type==='break'&&!e.completed&&<T v="small" style={{color:c.orange}}>{L('Planlanan dinlenme tamamlanmadı · kalan süre korundu.','Planned rest not finished · remaining time kept.')}</T>}
      {e.location?<Btn kind="text" title={`${e.location.lat.toFixed(5)}, ${e.location.lng.toFixed(5)}${chosen.demo?L(' · örnek konum',' · sample location'):` · ±${Math.round(e.location.accuracy)} m`} ↗`} onPress={()=>open(`https://www.google.com/maps/search/?api=1&query=${e.location.lat},${e.location.lng}`)}/>:<T v="muted">{L('Konum kaydedilmedi.','Location not recorded.')}</T>}
     </View>)}
     {chosen.track.length>0&&<Fold title={L('Kaydedilen GPS güzergâhı · ','Recorded GPS track · ')+chosen.track.length+L(' nokta',' points')}><T v="muted">{chosen.demo?L('Bunlar örnek konumlardır.','These are sample locations.'):L('Yaklaşık dakikada bir örneklenir; tam navigasyon izi değildir. Son 1.500 örnek korunur.','Sampled about once a minute; not a full navigation trace. The last 1,500 samples are kept.')}</T>
      {chosen.track.slice(0,200).map((p:any,i:number)=><Btn key={i} kind="text" title={`${time(p.at)} · ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} ↗`} onPress={()=>open(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`)}/>)}
      {chosen.track.length>200&&<T v="muted">{L('İlk 200 nokta gösteriliyor. Tamamı GPX dosyasında.','Showing the first 200 points. All of them are in the GPX file.')}</T>}</Fold>}
    </Card>}
   </>)}

   {tab==='weather'&&<>
    {weatherDraft&&!active&&<Notice>{L('Yolculuk taslağının hava tahmini gösteriliyor.','Showing the weather for the trip draft.')}</Notice>}
    {weatherDraft&&!active&&<Btn kind="text" title={L('Kayıtlı planı göster','Show the saved plan')} onPress={()=>setWeatherDraft(false)}/>}
    <WeatherPanel onScrollTo={y=>scroller.current?.scrollTo({y,animated:true})} overnightEnd={overnightEnd} plan={ride&&!ride.demo?ride.plan:weatherDraft?form:plan} active={ride} online={online} fresh={gpsFresh} tick={tick} onPlan={()=>go('plan')} onSchedule={weatherSchedule=>{
     const base=weatherDraft?form:plan;
     const retained=base.lodgingStops?.filter(stop=>weatherSchedule.lodgings.some(stay=>stay.id===stop.id));
     if(!active&&retained?.length!==base.lodgingStops?.length){const next={...base,lodgingStops:retained,weatherSchedule};setForm(next);setWeatherDraft(true);void prepareRoute(next);return;}
     if(weatherDraft&&!active)setForm(current=>({...current,weatherSchedule}));else updateWeatherSchedule(weatherSchedule);
    }} onStay={active?undefined:stay=>changeRouteStay(weatherDraft?form:plan,stay)}/>
   </>}
  </ScrollView>
  </KeyboardAvoidingView>

  {!!message&&<View accessibilityLiveRegion="polite" style={{position:'absolute',left:16,right:16,bottom:96,backgroundColor:c.ink,borderRadius:12,padding:14,flexDirection:'row',gap:10,alignItems:'center'}}>
   <CheckCircle2 size={19} color="#fff"/><T style={{color:'#fff',flex:1}}>{message}</T><Pressable accessibilityLabel={L('Bildirimi kapat','Dismiss')} onPress={()=>setMessage('')} hitSlop={10}><X size={16} color="#fff"/></Pressable></View>}

  {touring&&<Onboarding onTab={go} onDone={()=>{setTouring(false);go('overview');persist({...live.current,toured:true});}}/>}

  <SafeAreaView edges={['bottom']} style={{flexDirection:'row',backgroundColor:'#fff',borderTopWidth:1,borderColor:c.line}}>
   {tabs().map(t=><Pressable key={t.id} accessibilityRole="tab" accessibilityLabel={t.title} accessibilityState={{selected:tab===t.id}} onPress={()=>go(t.id)} style={{flex:1,alignItems:'center',paddingVertical:8,gap:2}}>
    <t.icon size={20} color={tab===t.id?c.orange:c.muted}/><T style={{fontSize:10,color:tab===t.id?c.orange:c.muted}}>{t.short}</T></Pressable>)}
  </SafeAreaView>

  <Sheet visible={!!modal} title={modal?modalTitle()[modal]:''} busy={busy} onClose={()=>setModal(null)} icon={modal==='maps'?icon(Navigation,c.orange,26):modal==='finish'?icon(Flag,c.orange,26):modal==='break'?icon(Coffee,c.orange,26):icon(ShieldCheck,c.orange,26)}>
   {modal==='discard-draft'&&<><T>{state.plan?L('Kaydedilmemiş değişiklikler silinecek ve kayıtlı plan açılacak.','Unsaved changes will be deleted and the saved plan opened.'):L('Kaydedilmemiş rota ve ayarlar silinecek.','The unsaved route and settings will be deleted.')}</T><Btn title={L('Vazgeç','Cancel')} onPress={()=>setModal(null)}/><Btn kind="danger" title={L('Taslağı sil','Delete draft')} onPress={discardDraft}/></>}
   {modal==='delete'&&deleteTarget&&<><T><T style={s.bold}>{deleteTarget.plan.origin} → {deleteTarget.plan.destination}</T>{'\n'}{L(`${dt(deleteTarget.startedAt,true)} tarihli yolculuk; mola ve konum kayıtlarıyla birlikte silinecek. Bu işlem geri alınamaz.`,`The trip of ${dt(deleteTarget.startedAt,true)} will be deleted with its break and location records. This cannot be undone.`)}</T><Btn title={L('Vazgeç','Cancel')} onPress={()=>setModal(null)}/><Btn kind="danger" title={L('Yolculuğu sil','Delete trip')} icon={icon(Trash2,c.danger)} onPress={deleteTrip}/></>}
   {modal==='perms'&&perms&&<><T>{L('Yol Arkadaşı’nın sürüşte, ekran kilitliyken de çalışması için bu izinler gerekli. Konumun sürüşte, rota önerisinde ve bulunduğun yerin havasında kullanılır. Kayıtların telefonda kalır; rota ve hava için konum, harita ve hava servislerine gönderilir.','Yol Arkadaşı needs these permissions to work during a ride, even with the screen locked. Your location is used during rides, for route ideas and for the local weather. Your records stay on the phone; for routes and weather, the location is sent to the map and weather services.')}</T>
    <Line label={L('Konum','Location')} value={perms.gps?L('Açık ✓','On ✓'):L('Kapalı','Off')}/>
    <Line label={L('Konum · her zaman (ekran kilitliyken)','Location · always (screen locked)')} value={perms.background?L('Açık ✓','On ✓'):L('Kapalı','Off')}/>
    <Line label={L('Bildirimler','Notifications')} value={perms.notify?L('Açık ✓','On ✓'):L('Kapalı','Off')}/>
    {Platform.OS==='android'&&!perms.background&&<T v="muted">{L('Konum ayarı açılırsa “Her zaman izin ver”i seç, sonra geri dön.','If location settings open, choose “Allow all the time”, then come back.')}</T>}
    <Btn kind="primary" title={L('İzinleri ver','Grant permissions')} icon={icon(ShieldCheck,'#fff')} onPress={()=>void askPerms().catch(()=>void Linking.openSettings())}/>
    <Btn title={L('Telefon ayarlarını aç','Open phone settings')} onPress={()=>void Linking.openSettings()}/>
    <Btn kind="text" title={L('Şimdi değil','Not now')} onPress={()=>setModal(null)}/></>}
   {modal==='stopKind'&&<><T>{L('Seçtiğin duruş, motorun durduğu andan itibaren sayılır.','The stop you pick counts from the moment the bike stopped.')}</T>
    <Btn kind="primary" title={L('Dinlenme molası','Rest break')} icon={icon(Coffee,'#fff')} onPress={()=>{setNoGps(false);setModal('break');}}/>
    <Btn title={L('Yakıt','Fuel')} icon={icon(Fuel)} onPress={()=>{changeRide(a=>{const {ride:base,at}=claimStop(a,Date.now());return pauseRide(base,'fuel',at);});setModal(null);toast(L('Yakıt duruşu başladı. Mola hakkın korunuyor.','Fuel stop started. Your break allowance is kept.'));}}/>
    <Btn title={L('Konaklama','Overnight stay')} icon={icon(Moon)} onPress={()=>{setNoGps(false);setModal('overnight');}}/>
    <Btn title={L('Vazgeç','Cancel')} onPress={()=>setModal(null)}/></>}
   {modal==='stop'&&<><T>{L('Yolculuğu bitirirsen sürüş, molalar ve yol izi geçmişe kaydedilir. İptal edersen hiçbiri kaydedilmez.','If you finish the trip, the ride, breaks and track are saved to history. If you cancel, nothing is saved.')}</T>
    <Btn kind="primary" title={L('Bitir ve geçmişe kaydet','Finish and save to history')} icon={icon(Flag,'#fff')} onPress={end}/>
    <Btn kind="danger" title={L('Kaydetmeden iptal et','Cancel without saving')} icon={icon(Ban,c.danger)} onPress={cancelRide}/>
    <Btn title={L('Sürüşe geri dön','Back to the ride')} onPress={()=>setModal(null)}/></>}
   {modal==='cancel'&&<><T>{L('Aktif sürüş, bu sürüşteki mola ve konum kayıtlarıyla birlikte kaldırılacak. Yolculuk geçmişine eklenmeyecek. Kaydettiğin yolculuk planın korunur.','The active ride will be removed with its break and location records. It will not be added to history. Your saved trip plan is kept.')}</T><Btn title={L('Sürüşe geri dön','Back to the ride')} onPress={()=>setModal(null)}/><Btn kind="danger" title={L('Kaydetmeden iptal et','Cancel without saving')} icon={icon(Ban,c.danger)} onPress={cancelRide}/></>}
   {modal==='share'&&shareTarget&&<><T>{(shareTarget.plan||shareTarget).origin} → {(shareTarget.plan||shareTarget).destination}{'\n'}{L('Haritada aç veya bağlantıları istediğin kişiye gönder.','Open it in a map or send the links to anyone.')}</T>
    {Object.entries(mapLinks(shareTarget)).map(([key,url])=><Btn key={key} title={({google:'Google Maps',yandex:L('Yandex Haritalar','Yandex Maps'),apple:L('Apple Haritalar (iOS)','Apple Maps (iOS)')} as Record<string,string>)[key]+' ↗'} icon={icon(Navigation)} onPress={()=>open(url as string)}/>)}
    <T v="muted">{L('Bağlantılar durakları aktarır; harita uygulaması yolu yeniden hesaplar. Ücretsiz geçiş tercihini açılan uygulamada kontrol et. Tüm yol izini GPX dosyasında koruyabilirsin.','The links carry the stops; the map app recalculates the road. Check the toll-free preference in the app that opens. You can keep the whole track in a GPX file.')}</T>
    <Btn kind="primary" title={L('Başkasına paylaş','Share with someone')} icon={icon(Share2,'#fff')} onPress={()=>void Share.share({title:L('Yol Arkadaşı · Rota','Yol Arkadaşı · Route'),message:shareText(shareTarget)}).catch(()=>toast(L('Paylaşım açılamadı. Bağlantıları kopyalayabilirsin.','Sharing could not open. You can copy the links.')))}/>
    <Btn title={L('Harita bağlantılarını kopyala','Copy map links')} icon={icon(Copy)} onPress={()=>void copyText(shareText(shareTarget),L('Harita bağlantıları kopyalandı. İstediğin kişiye gönderebilirsin.','Map links copied. You can send them to anyone.'))}/>
    {(shareTarget.track?.length>=2||(shareTarget.plan||shareTarget).route)&&<Btn title={L('Yol izini GPX olarak paylaş','Share track as GPX')} icon={icon(Download)} onPress={()=>void shareGpx()}/>}</>}
   {modal==='demo'&&<><T>{L('Gerçek sürüşe çıkmadan mola akışını dene. “+1 saat” ile zamanı ilerlet, molayı ertele, trafik ve yakıt duruşlarını test et.','Try the break flow without a real ride. Skip time with “+1 hour”, postpone a break, test traffic and fuel stops.')}</T>
    <T v="muted">{L('Demo kayıtları açıkça etiketlenir. Kayıtlı planın varsa o, yoksa ana sayfada sana önerilen rota kullanılır. Konum, rotanın başlangıcında kalır.','Demo records are clearly labelled. It uses your saved plan, or else the route suggested on the home screen. The location stays at the start of the route.')}</T>
    <Btn kind="primary" title={L('Demoyu başlat','Start the demo')} icon={icon(Play,'#fff')} disabled={busy||!!active} onPress={()=>void doStart(true)}/></>}
   {(modal==='break'||modal==='overnight')&&<><T>{modal==='break'?L(`Planlanan dinlenme: ${bank||ride?.plan.hourlyMinutes} dakika. Biriken saatlik ve uzun molaların birlikte kullanılır.`,`Planned rest: ${bank||ride?.plan.hourlyMinutes} minutes. Your built-up hourly and long breaks are used together.`):L(`Konaklama süren: ${ride?.plan.overnightHours} saat. Saatlik mola hakları ayrıca korunur.`,`Overnight stay: ${ride?.plan.overnightHours} hours. Hourly break allowances are kept separately.`)} {L('Başladığın an ve bulunduğun konum kaydedilir.','The start time and your location are recorded.')}</T>
    <T v="muted">{L('Konum için yeni GPS ölçümü istenir. İzin veremezsen konumsuz kayıt seçebilirsin. Erken bitirirsen kullanılmayan dinlenme süresi bekleyen molalarda kalır.','A fresh GPS reading is requested for the location. If you cannot allow it, you can save without a location. If you end early, the unused rest stays in pending breaks.')}</T>
    <CheckBox label={L('Konum olmadan kaydet','Save without location')} checked={noGps} onChange={setNoGps}/>
    <Btn kind="primary" title={busy?L('Konum alınıyor…','Getting location…'):L('Duruyorum, molayı başlat','I am stopping, start the break')} icon={icon(Coffee,'#fff')} disabled={busy} onPress={()=>void beginBreak(modal==='overnight'?'overnight':'rest')}/></>}
   {modal==='finish'&&<><T>{L('Sürüş süresi, güzergâh konumları ve tüm duruşların geçmişe kaydedilecek.','Riding time, route positions and all your stops will be saved to history.')} {bank>0?L(`Kullanılmayan ${bank} dakikalık mola da kayıtta kalacak.`,`The unused ${bank} minutes of break stay in the record too.`):''}</T><Btn kind="primary" title={L('Yolculuğu bitir ve kaydet','Finish and save the trip')} icon={icon(Flag,'#fff')} onPress={end}/><Btn title={L('Sürüşe geri dön','Back to the ride')} onPress={()=>setModal(null)}/></>}
   {modal==='story'&&storyTrip&&<StoryCard trip={storyTrip}/>}
   {modal==='maps'&&<>
    <T>{L('Yalnızca güvenli bir yerde durduğunda aç. Harita uygulaması yolu yeniden hesaplayabilir. Yol çizgisini ve ücretli geçişleri açılan haritada kontrol et.','Open only when stopped somewhere safe. The map app may recalculate the road. Check the route line and tolls in the map that opens.')}</T>
    {active&&<>
     <Choice label={L('Harita uygulaması','Map app')} value={provider} options={providers()} onChange={setProvider}/>
     {navigationStops(active.plan).length>0&&<Choice label={L('Sıradaki planlı durak','Next planned stop')} value={mapsNextStop} options={[...navigationStops(active.plan).map((stop:{place:string},i:number)=>[i,stop.place] as [number,string]),[navigationStops(active.plan).length,L('Doğrudan varış noktasına','Straight to the destination')]]} onChange={v=>{setMapsNextStop(v);setContinuation(null);}}/>}
     {!gpsFresh&&<T v="muted">{L('Yol Arkadaşı’nda güncel GPS yok. Harita kendi konumunu kullanacak. Kalan durakları kontrol et.','Yol Arkadaşı has no current GPS. The map will use its own location. Check the remaining stops.')}</T>}
     {provider==='google'&&navigationStops(active.plan).length-mapsNextStop>3&&<T v="muted">{L('Google Maps en fazla 3 durak işler.','Google Maps handles at most 3 stops.')}</T>}
     {provider==='yandex'&&<T v="muted">{L('Yandex’te ücretli geçiş tercihini ayrıca kontrol et. Konum eksikse “Konumumu kullan”ı seç.','Check the toll preference in Yandex separately. If the location is missing, choose “Use my location”.')}</T>}
     {active.routeProgress?.deviated&&<Card><T>{L(`Planlanan yolun yaklaşık ${active.routeProgress.gapKm.toFixed(1)} km dışındasın.`,`You are about ${active.routeProgress.gapKm.toFixed(1)} km off the planned road.`)}</T>
      <Btn title={busy?L('Kalan rota hesaplanıyor…','Calculating remaining route…'):L('Yeni kalan rotayı karşılaştır','Compare a new remaining route')} disabled={busy||!online} onPress={()=>void proposeContinuation()}/>
      {!!rerouteError&&<Notice>{rerouteError}</Notice>}
      {continuation&&<><RouteArt plan={continuation.plan}/><T>{L('Tahmini fark','Estimated difference')} {continuation.extraKm>=0?'+':''}{continuation.extraKm.toFixed(1)} km · {continuation.extraMinutes>=0?'+':''}{Math.round(continuation.extraMinutes)} {L('dk (mola hariç)','min (without breaks)')}</T>
       <Btn kind="primary" title={L('Yeni rotayı kullan','Use the new route')} onPress={acceptContinuation}/><Btn title={L('Mevcut rotayı koru','Keep the current route')} onPress={()=>setContinuation(null)}/></>}</Card>}
    </>}
    <Btn kind="primary" title={active?L('Kalan rotayı aç ↗','Open the remaining route ↗'):L('Google Maps’te rotayı aç ↗','Open the route in Google Maps ↗')} icon={icon(Navigation,'#fff')} onPress={()=>open(active?resumeMapUrl(active.plan,provider,{nextStop:mapsNextStop,distanceKm:mapsDistanceKm,direct:mapsNextStop===navigationStops(active.plan).length&&mapsNextStop>0,location:gpsFresh?active.location:null}):googleNavigationUrl(plan))}/>
    {active&&<Btn title={L('Konumumdan doğrudan varışa ↗','From my location straight to the destination ↗')} onPress={()=>open(resumeMapUrl(active.plan,provider,{nextStop:mapsNextStop,distanceKm:null,direct:true,location:gpsFresh?active.location:null}))}/>}
    <Btn title={active?L('Yol Arkadaşı’na dön','Back to Yol Arkadaşı'):L('Kapat','Close')} onPress={()=>setModal(null)}/>
   </>}
  </Sheet>
  <CrashAlert/>
 </SafeAreaView>;
}
