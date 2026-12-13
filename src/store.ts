// One store for the screen and the background location task: both read and write the same file.
import {useSyncExternalStore} from 'react';
import {Platform} from 'react-native';
import {File,Paths} from 'expo-file-system';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import {HOUR,advance,emptyState,pauseRide,resumeRide,startBreak} from '../shared/lib/engine.mjs';
import {matchRideLocation,reliableLocation} from '../shared/lib/live-route.mjs';
import {addFix,heldSpeed} from './ride-stats.mjs';
import {autoTraffic} from './auto-stop.mjs';
import {guard} from '../modules/ride-guard';
import {navFix,navTurn,setMuted} from './navEngine';
import {L,setLang,speechLang} from '../shared/lib/i18n.mjs';

export type Safety={crash:boolean;contacts:string;mount:'bar'|'tank';g0?:number[];log?:boolean;message?:string};
export type Store={plan:any;plans?:any[];active:any;trips:any[];voice?:boolean;toured?:boolean;lang?:'tr'|'en';safety?:Partial<Safety>};
type Gps={ok:boolean;status:string;saveError?:string};

const main=new File(Paths.document,'yolarkadasi-state.json');
const spare=new File(Paths.document,'yolarkadasi-state.spare.json');
let state:Store|null=null;
let gps:Gps={ok:true,status:''};
const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(fn=>fn());

function read(file:File):Store|null{
 try{return file.exists?JSON.parse(file.textSync()):null;}catch{return null;}
}
export function load():Store{
 // The spare copy covers a crash in the middle of writing the main file.
 if(!state){
  state=read(main)||read(spare)||emptyState();
  setLang(state!.lang);registerLabels();
 }
 return state!;
}
function write(file:File,text:string){if(!file.exists)file.create();file.write(text);}
export function save(next:Store){
 state=next;emit();
 const text=JSON.stringify(next);
 try{write(spare,text);write(main,text);if(gps.saveError){gps={...gps,saveError:''};emit();}}
 catch{gps={...gps,saveError:L('Kayıt cihaza yazılamadı. Depolama alanını kontrol et.','Could not save to the device. Check your storage.')};emit();}
}
export const update=(fn:(s:Store)=>Store)=>save(fn(load()));
// Switches every text, spoken alert and notification button to the chosen language.
export function setLanguage(lang:'tr'|'en'){setLang(lang);save({...load(),lang});registerLabels();}
export function useStore(){return useSyncExternalStore(subscribe,load);}
export function useGps(){return useSyncExternalStore(subscribe,()=>gps);}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
function setGps(ok:boolean,status:string){if(gps.ok!==ok||gps.status!==status){gps={...gps,ok,status};emit();}}
export const gpsError=(status:string)=>setGps(false,status);

let lastGeo=0,recentSpeeds:(number|null)[]=[],peak:number|null=null;
export function applyLocation(location:{lat:number;lng:number;accuracy:number;at:number;speed?:number|null}){
 let s=load(),a=s.active;
 if(!a||a.demo||a.gpsEnabled===false){recentSpeeds=[];peak=null;return;}
 if(location.accuracy>100){setGps(false,L('GPS doğruluğu düşük. Son güvenilir konum korunuyor.','GPS accuracy is low. Keeping the last reliable position.'));return;}
 setGps(true,L('GPS açık','GPS on'));
 // Checked on every fix, before the 12 s throttle below; writes only when the ride state changes.
 const stopped=autoTraffic(a,location,Date.now());
 if(stopped!==a){save({...s,active:stopped});s=load();a=stopped;rideNotice();}
 // Every fix feeds the top speed; the stats are saved below at most every 12 s with the best held speed since.
 const h=heldSpeed(recentSpeeds,location.speed??null);recentSpeeds=h.recent;
 if(h.held!=null)peak=Math.max(peak??0,h.held);
 if(Date.now()-lastGeo<12000||a.location?.at>=location.at&&a.routeProgress?.key===a.plan.route?.key)return;
 const last=a.track.at(-1);
 const track=!last||location.at-last.at>=60000?[...a.track,location]:a.track;
 if(track.length>1500)track.splice(1,1);
 lastGeo=Date.now();const best=peak;peak=null;
 save({...s,active:{...advance(a),location,track,stats:addFix(a.stats,a.location,{...location,speed:best}),routeProgress:matchRideLocation(a.plan.route,location,a.routeProgress)}});
 rideAlerts();rideNotice();
}

// Voice is on unless the rider turned it off; one switch covers ride alerts and turn-by-turn guidance.
export function setVoice(on:boolean){save({...load(),voice:on});setMuted(!on);}
export function alert(key:string,body:string,severity=1){
 const s=load(),a=s.active;
 if(!a)return;
 const sent=a.sentAlerts||{},previous=sent[key],at=Date.now();
 if(previous&&(severity<=previous.severity||at-previous.at<30000))return;
 save({...s,active:{...a,sentAlerts:{...sent,[key]:{severity,at}}}});
 if(s.voice!==false)Speech.speak(body,{language:speechLang()});
 Notifications.scheduleNotificationAsync({content:{title:L('Yol Arkadaşı','Yol Arkadaşı'),body,sound:'default'},trigger:alertChannel}).catch(()=>{});
}
// Break and route alerts; run by the screen every second and by the background task on each GPS fix.
export function rideAlerts(){
 const a=load().active;
 if(!a)return;
 const latest=advance(a).pending.at(-1);
 if(latest)alert('rest-'+latest.id,latest.type==='overnight'?L('Konaklama zamanı. Uygun ve güvenli bir yerde dur.','Time to stop for the night. Pull over somewhere safe.'):L('Mola zamanı. Uygun ve güvenli bir yerde dur.','Time for a break. Pull over somewhere safe.'));
 if(gps.ok&&reliableLocation(a.location)&&a.routeProgress?.deviated)alert('route-'+a.routeProgress.key,L('Planlanan rotadan sapmış olabilirsin. Güvenli bir yerde durduğunda rotayı kontrol et.','You may have left the planned route. Check it once you have stopped somewhere safe.'),2);
}

const TASK='yolarkadasi-location';
const toLocation=(p:Location.LocationObject)=>({lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy??999,at:p.timestamp,speed:p.coords.speed,heading:p.coords.heading});
// Ride log and turn-by-turn get every fix; with the screen locked this runs from the background task.
// Other modules (motion sensors) hook in here instead of importing back into this file.
export type GpsFix=ReturnType<typeof toLocation>;
export const fixListeners=new Set<(fix:GpsFix)=>void>();
export const actionListeners=new Set<(action:string)=>void>();
const onFix=(fix:GpsFix)=>{applyLocation(fix);navFix(fix);fixListeners.forEach(fn=>fn(fix));};
try{
 TaskManager.defineTask(TASK,async({data,error}:any)=>{
  if(error){setGps(false,L('GPS kesildi. Son güvenilir konum korunuyor.','GPS lost. Keeping the last reliable position.'));return;}
  // Android keeps delivering fixes after the app is swiped away; stop them until the app is opened again.
  if(guard?.appClosed()){await Location.stopLocationUpdatesAsync(TASK).catch(()=>{});return;}
  for(const p of data?.locations||[])onFix(toLocation(p));
  rideNotice();// applyLocation skips it between its 12 s saves; the turn line on the card must keep up
 });
}catch{/* Expo Go on Android has no task manager; tracking falls back to the foreground watch. */}

// The ride card updates every minute: keep it silent and off the banner.
Notifications.setNotificationHandler({handleNotification:async n=>{const loud=n.request.identifier!=='ride';return {shouldPlaySound:loud,shouldSetBadge:false,shouldShowBanner:loud,shouldShowList:true};}});
// Break and route alerts must be heard and felt through the helmet; the old 'default' channel had no vibration and channels cannot be changed.
if(Platform.OS==='android')void Notifications.deleteNotificationChannelAsync('default').catch(()=>{});
export const alertChannel=Platform.OS==='android'?{channelId:'alerts'}:null;
// Lock screens hide LOW ("silent") notifications, so DEFAULT importance without sound or vibration. Channel ids are immutable: new id.
if(Platform.OS==='android')void Notifications.deleteNotificationChannelAsync('ride').catch(()=>{});

let watch:Location.LocationSubscription|null=null;
// Starts GPS for the active ride: background updates when allowed, otherwise only while the app is open.
export async function startTracking(){
 guard?.setClosed(false);
 await stopTracking();
 const fg=await Location.requestForegroundPermissionsAsync();
 if(fg.status!=='granted'){setGps(false,L('GPS izni reddedildi. Telefon ayarlarından Yol Arkadaşı için konumu aç.','Location permission denied. Turn on location for Yol Arkadaşı in phone settings.'));return;}
 try{
  const bg=await Location.requestBackgroundPermissionsAsync();
  if(bg.status!=='granted')throw new Error('no background');
  await Location.startLocationUpdatesAsync(TASK,{
   // ~1 s fixes so turn instructions are on time; costs more battery than the old 15 s ride log.
   accuracy:Location.Accuracy.BestForNavigation,distanceInterval:5,timeInterval:1000,
   showsBackgroundLocationIndicator:true,pausesUpdatesAutomatically:false,activityType:Location.ActivityType.AutomotiveNavigation,
   foregroundService:{notificationTitle:L('Yol Arkadaşı sürüşte','Yol Arkadaşı is riding'),notificationBody:L('Navigasyon, mola ve rota uyarıları için konum izleniyor.','Tracking location for navigation, break and route alerts.'),notificationColor:'#E8764F',killServiceOnDestroy:true},
  });
  setGps(true,L('GPS açık · arka planda da izleniyor','GPS on · also in the background'));
 }catch{
  watch=await Location.watchPositionAsync({accuracy:Location.Accuracy.BestForNavigation,distanceInterval:5,timeInterval:1000},p=>{onFix(toLocation(p));rideNotice();});
  setGps(true,L('GPS açık · yalnızca uygulama açıkken','GPS on · only while the app is open'));
 }
}
export async function stopTracking(){
 watch?.remove();watch=null;
 try{if(await Location.hasStartedLocationUpdatesAsync(TASK))await Location.stopLocationUpdatesAsync(TASK);}catch{}
}
export async function currentPosition(){
 const fg=await Location.requestForegroundPermissionsAsync();
 if(fg.status!=='granted')throw new Error(L('Konum izni verilmedi. Telefon ayarlarından izin ver veya konumsuz devam et.','Location permission not given. Allow it in phone settings or continue without location.'));
 return toLocation(await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High}));
}

// Good enough for a home-screen idea; the caller checks the permission, so this never prompts.
// Rounded to about 1 km: it goes to the route and weather services without a tap.
export async function roughPosition(){
 try{
  // High: lower accuracies never use GPS. Indoors a fix may never come; give up after 20 s so the card can offer a retry.
  const fix=toLocation(await Location.getLastKnownPositionAsync({maxAge:3600000})||await Promise.race([
   Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High,mayShowUserSettingsDialog:false}),
   new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('timeout')),20000))]));
  return {lat:Number(fix.lat.toFixed(2)),lng:Number(fix.lng.toFixed(2))};
 }catch{throw new Error(L('Konum alınamadı. Telefonun konumu açık mı bak, sonra yeniden dene.','Location unavailable. Check that location is on, then try again.'));}
}

// Sticky lock-screen card with the ride time and stop buttons; refreshed by the screen and by the background GPS task.
let lastNotice='?';
const hm=(ms:number)=>{const m=Math.floor(Math.max(0,ms)/60000);return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;};
const stopName=(type:string)=>({break:L('Mola','Break'),overnight:L('Konaklama','Overnight'),fuel:L('Yakıt','Fuel'),traffic:L('Trafik','Traffic')} as Record<string,string>)[type]||L('Duruş','Stop');
const button=(identifier:string,buttonTitle:string)=>({identifier,buttonTitle,options:{opensAppToForeground:false}});
// Channel names and notification buttons in the app language; registered again when the language changes.
function registerLabels(){
 if(Platform.OS==='android'){
  void Notifications.setNotificationChannelAsync('alerts',{name:L('Mola ve rota uyarıları','Break and route alerts'),importance:Notifications.AndroidImportance.HIGH,enableVibrate:true,vibrationPattern:[0,500,250,500],lockscreenVisibility:Notifications.AndroidNotificationVisibility.PUBLIC}).catch(()=>{});
  void Notifications.setNotificationChannelAsync('ride-time',{name:L('Sürüş süresi','Ride time'),importance:Notifications.AndroidImportance.DEFAULT,sound:null,enableVibrate:false,vibrationPattern:null,lockscreenVisibility:Notifications.AndroidNotificationVisibility.PUBLIC}).catch(()=>{});
 }
 // Android shows at most three action buttons, so Konaklama replaces Mola once the daily riding limit is reached.
 void Notifications.setNotificationCategoryAsync('ride-riding',[button('break',stopName('break')),button('fuel',stopName('fuel')),button('traffic',stopName('traffic'))]).catch(()=>{});
 void Notifications.setNotificationCategoryAsync('ride-night',[button('overnight',stopName('overnight')),button('fuel',stopName('fuel')),button('traffic',stopName('traffic'))]).catch(()=>{});
 void Notifications.setNotificationCategoryAsync('ride-stopped',[button('resume',L('Sürüşe devam et','Resume riding'))]).catch(()=>{});
 void Notifications.setNotificationCategoryAsync('crash',[button('crash-send',L('Gönder','Send')),button('crash-cancel',L('İptal','Cancel'))]).catch(()=>{});
 lastNotice='?';
}
// Riding time plus every stop; the demo's time skip moves the riding counter, not startedAt, so wall time would be wrong there.
export const stopMs=(ride:any,type:string,now:number)=>ride.events.filter((e:any)=>e.type===type).reduce((a:number,e:any)=>a+Math.max(0,(e.endedAt||now)-e.startedAt),0);
export const rideTotal=(ride:any,now:number)=>ride.drivingMs+['break','fuel','traffic','overnight','pause'].reduce((a,type)=>a+stopMs(ride,type,now),0);
let lastCheck=0;
export function rideNotice(){
 const a=load().active;
 if(!a){if(lastNotice){lastNotice='';void Notifications.dismissNotificationAsync('ride').catch(()=>{});}return;}
 // Android 14+ lets users swipe away ongoing notifications while unlocked; put it back within ~15 s.
 if(Date.now()-lastCheck>15000){lastCheck=Date.now();void Notifications.getPresentedNotificationsAsync().then(list=>{if(load().active&&!list.some(n=>n.request.identifier==='ride')){lastNotice='?';rideNotice();}}).catch(()=>{});}
 const r=advance(a),now=Date.now(),total=L('Toplam ','Total ')+hm(rideTotal(r,now));
 const night=r.pending.some((p:any)=>p.type==='overnight');
 let body,category;
 if(r.mode==='riding'){
  category=night?'ride-night':'ride-riding';
  const next=Math.ceil((HOUR-r.drivingMs%HOUR)/60000);
  body=`${L('Sürüş','Riding')} ${hm(r.drivingMs)} · ${night?L('Konaklama zamanı','Time for the night stop'):r.pending.length?L('Mola zamanı','Time for a break'):L(`Sonraki mola ${next} dk`,`Next break ${next} min`)} · ${total}`;
 }else{
  const stop=r.events.at(-1),type=r.mode==='break'?r.breakCurrent?.type==='overnight'?'overnight':'break':r.mode;
  const passed=Math.floor((now-(stop?.startedAt??now))/60000);
  category='ride-stopped';
  const min=L(' dk',' min');
  body=`${stopName(type)} · ${passed}${min}${L(' geçti','')}${r.mode==='break'&&r.breakCurrent?' / '+Math.round(r.breakCurrent.minutes)+min:''} · ${L('Sürüş','Riding')} ${hm(r.drivingMs)} · ${total}`;
 }
 // The next turn leads the lock-screen card while navigating.
 const title=a.demo?L('Yol Arkadaşı · demo sürüş','Yol Arkadaşı · demo ride'):navTurn()||L('Yol Arkadaşı · sürüşte','Yol Arkadaşı · riding');
 if(title+category+body===lastNotice)return;
 lastNotice=title+category+body;
 void Notifications.scheduleNotificationAsync({identifier:'ride',content:{title,body,categoryIdentifier:category,sticky:true,autoDismiss:false},trigger:Platform.OS==='android'?{channelId:'ride-time'}:null}).catch(()=>{});
}
// Buttons on the ride card; a second delivery of the same press fails the engine's mode check and changes nothing.
// A fresh GPS fix for a stop started from the notification; 10 s cap, otherwise the last known fix is kept.
async function stopLocation(a:any){
 if(a.demo||a.gpsEnabled===false)return a.location;
 const timeout=new Promise<null>(done=>setTimeout(()=>done(null),10000));
 try{const p=await Promise.race([Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High}),timeout]);if(p&&(p.coords.accuracy??999)<=100)return toLocation(p);}catch{}
 return a.location;
}
async function rideAction(action:string){
 actionListeners.forEach(fn=>fn(action));
 if(!load().active)return;
 const stop=['break','overnight','fuel','traffic'].includes(action);
 const location=stop?await stopLocation(load().active):null;
 const a=load().active;
 if(!a)return;
 try{
  const at={...a,location:location||a.location};
  const next=action==='resume'?resumeRide(a):action==='break'||action==='overnight'?startBreak(at,action):action==='fuel'||action==='traffic'?pauseRide(at,action):null;
  if(next)save({...load(),active:next});
 }catch{}
 rideNotice();
}
Notifications.addNotificationResponseReceivedListener(r=>void rideAction(r.actionIdentifier));
const NOTIFY_TASK='yolarkadasi-notification-action';
try{
 // Runs the button press while the app is in the background or closed.
 TaskManager.defineTask(NOTIFY_TASK,async({data}:any)=>{if(data&&'actionIdentifier' in data)await rideAction(data.actionIdentifier);});
 void Notifications.registerTaskAsync(NOTIFY_TASK).catch(()=>{});
}catch{}
