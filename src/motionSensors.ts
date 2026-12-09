// Live lean angle and crash alarm, plus the emergency SMS.
// Android: the native RideGuard service does it all (works with the screen off). Elsewhere: this file, screen on only.
import {useSyncExternalStore} from 'react';
import {Linking,PermissionsAndroid,Platform} from 'react-native';
import {DeviceMotion,type DeviceMotionMeasurement} from 'expo-sensors';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import {crashGravity,crashMonitor,crashSpeed,leanAngle,stillFor} from './motion.mjs';
import {actionListeners,alertChannel,fixListeners,load,update,type GpsFix,type Safety} from './store';
import {guard} from '../modules/ride-guard';
import {L,getLang,locale,speechLang} from '../shared/lib/i18n.mjs';

// Spec: if the rider neither sends nor cancels and the phone stays still this long, the message goes out by itself.
export const AUTO_SEND_MS=5*60000;

export const safety=():Safety=>({crash:true,contacts:'',mount:'bar',...load().safety});
export const setSafety=(patch:Partial<Safety>)=>{update(s=>({...s,safety:{...safety(),...patch}}));if(guardOn)guard?.start(guardConfig());};
export const contactList=(text:string)=>text.split(/[,;\n]+/).map(n=>n.replace(/[^\d+]/g,'')).filter(n=>n.replace(/\D/g,'').length>=7);

type Crash={phase:'idle'|'alert'|'sending'|'sent';at:number;stillMs:number;result:string;test?:boolean;retry?:boolean};
type Snap={lean:number|null;crash:Crash};
let snap:Snap={lean:null,crash:{phase:'idle',at:0,stillMs:0,result:''}};
const listeners=new Set<()=>void>();
const publish=(patch:Partial<Snap>)=>{snap={...snap,...patch};listeners.forEach(fn=>fn());};
export function useMotion(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn);};},()=>snap);}

let sub:{remove():void}|null=null,gravity:number[]|null=null,lean=0,kmh=0,lastFix:GpsFix|null=null,lastPublish=0,lastLeanSave=0;
let monitor=crashMonitor(),still:any={},lastNag=0,guardOn=false,guardSubs:{remove():void}[]=[];

const guardConfig=()=>{const s=safety();return {contacts:contactList(s.contacts),mount:s.mount,g0:s.g0??null,crash:s.crash,log:!!s.log,autoSendMs:AUTO_SEND_MS,lang:getLang(),message:s.message?.trim()||''};};
function startGuard(){
 if(!guard)return;
 if(!guardSubs.length)guardSubs=[
  guard.addListener('onLean',e=>{lean=e.lean;publish({lean:e.lean});saveLean(e.maxLeanL,e.maxLeanR);}),
  guard.addListener('onCrash',e=>publish({crash:{phase:e.phase,at:Date.now(),stillMs:e.stillMs||0,result:e.result||'',test:e.test,retry:e.retry}})),
 ];
 guard.start(guardConfig());guardOn=true;
 // The app may have been reopened by the alarm itself: show what the service is in the middle of.
 const st=guard.status().crash;
 if(st.phase==='alert')publish({crash:{phase:'alert',at:Date.now(),stillMs:st.stillMs||0,result:'',test:st.test}});
}
function stopGuard(){if(!guard)return;guard.setShowWhenLocked(false);guard.stop();guardOn=false;publish({lean:null});}
let lastMaxSave=0;
// The service keeps the ride's extremes; copy them into the ride record now and then.
function saveLean(maxLeanL:number,maxLeanR:number){
 const st=load().active?.stats||{},now=Date.now();
 if((maxLeanL<=(st.maxLeanL||0)&&maxLeanR<=(st.maxLeanR||0))||now-lastMaxSave<5000)return;
 lastMaxSave=now;
 update(x=>x.active?{...x,active:{...x.active,stats:{...x.active.stats,maxLeanL:Math.max(maxLeanL,x.active.stats?.maxLeanL||0),maxLeanR:Math.max(maxLeanR,x.active.stats?.maxLeanR||0)}}}:x);
}

export function startMotion(){
 if(guard){startGuard();guard.setShowWhenLocked(true);return;}
 if(sub)return;
 DeviceMotion.setUpdateInterval(100);
 sub=DeviceMotion.addListener(onMotion);
}
export function stopMotion(){if(guard){stopGuard();return;}sub?.remove();sub=null;gravity=null;publish({lean:null});}

function onMotion(e:DeviceMotionMeasurement){
 const a=e.accelerationIncludingGravity,l=e.acceleration;
 if(!a)return;
 const g=l?[a.x-l.x,a.y-l.y,a.z-l.z]:[a.x,a.y,a.z];
 gravity=g;
 const s=safety(),now=Date.now(),ride=load().active;
 if(s.g0){
  lean=lean*0.7+leanAngle(s.g0,g,s.mount)*0.3;
  recordLean(ride,now);
  if(now-lastPublish>200){lastPublish=now;publish({lean});}
 }
 if(s.crash&&ride&&!ride.demo&&snap.crash.phase==='idle'&&crashGravity(monitor,now,g))raise();
}

// Ride extremes, only at riding speed and within what a road bike can do (drops and handling the phone are bigger).
function recordLean(ride:any,now:number){
 if(!ride||ride.demo||kmh<15||Math.abs(lean)>65)return;
 const st=ride.stats||{},key=lean>=0?'maxLeanR':'maxLeanL',v=Math.round(Math.abs(lean));
 if(v<=(st[key]||0)||now-lastLeanSave<5000)return;
 lastLeanSave=now;
 update(x=>x.active?{...x,active:{...x.active,stats:{...x.active.stats,[key]:Math.max(v,x.active.stats?.[key]||0)}}}:x);
}

// Phone held upright on the bike, bike standing straight: remember which way is up.
export async function calibrate(){
 if(guard){setSafety({g0:await guard.gravity()});lean=0;return;}
 const running=!!sub;
 startMotion();
 await new Promise(done=>setTimeout(done,700));
 const g=gravity;
 if(!running&&!load().active)stopMotion();
 if(!g)throw new Error(L('Hareket sensörü okunamadı.','Could not read the motion sensor.'));
 setSafety({g0:g});lean=0;
}

fixListeners.add(fix=>{
 if(guard)return;// the service has its own GPS
 lastFix=fix;
 if(fix.speed!=null&&fix.speed>=0)kmh=fix.speed*3.6;
 const ride=load().active;
 if(safety().crash&&ride&&!ride.demo&&snap.crash.phase==='idle'&&crashSpeed(monitor,fix.at,kmh))raise();
 tick();// GPS keeps the clock going when the screen is locked
});

function raise(){
 still={};lastNag=0;
 publish({crash:{phase:'alert',at:Date.now(),stillMs:0,result:''}});
 tick();
}

let timer:ReturnType<typeof setInterval>|null=null;
function tick(){
 const c=snap.crash;
 if(c.phase!=='alert'){if(timer){clearInterval(timer);timer=null;}return;}
 timer??=setInterval(tick,1000);
 const now=Date.now(),stillMs=stillFor(still,now,kmh,gravity||[0,0,1]);
 publish({crash:{...c,stillMs}});
 if(stillMs>=AUTO_SEND_MS){void sendCrash(true);return;}
 // Repeat the alarm every minute so a rider lying nearby hears it.
 if(now-lastNag>=60000){
  lastNag=now;
  Speech.speak(L('Kaza algılandı. İyiysen iptale bas. Hareketsiz kalırsan acil kişilerine konumun gönderilecek.','Crash detected. If you are okay, press cancel. If you stay still, your location will be sent to your emergency contacts.'),{language:speechLang()});
  void Notifications.scheduleNotificationAsync({identifier:'crash',content:{title:L('Kaza algılandı','Crash detected'),body:L(`İyiysen İptal’e bas. ${Math.round(AUTO_SEND_MS/60000)} dk hareketsiz kalırsan acil kişilerine konumun gönderilir.`,`If you are okay, press Cancel. If you stay still for ${Math.round(AUTO_SEND_MS/60000)} min, your location is sent to your emergency contacts.`),categoryIdentifier:'crash',sound:'default',sticky:true},trigger:alertChannel}).catch(()=>{});
 }
}

export function cancelCrash(){
 if(guard){guard.cancel();return;}
 if(snap.crash.phase==='idle')return;
 publish({crash:{phase:'idle',at:0,stillMs:0,result:''}});
 Speech.stop();tick();
 void Notifications.dismissNotificationAsync('crash').catch(()=>{});
}

// Sent when the rider wrote no text of their own; the settings screen shows it.
export const defaultCrashText=(auto=false)=>L(`Yol Arkadaşı ${auto?'otomatik ':''}acil durum mesajı: Motosikletle kaza geçirmiş olabilirim.`,`Yol Arkadaşı ${auto?'automatic ':''}emergency message: I may have had a motorcycle crash.`);

export function crashMessage(auto:boolean){
 const at=load().active?.location||lastFix;
 const where=at?`${L('Son konumum','My last location')}: https://maps.google.com/?q=${at.lat.toFixed(6)},${at.lng.toFixed(6)} (${new Date(at.at).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'})})`:L('Konum alınamadı.','Location unavailable.');
 // The rider writes their own text; the location is always added.
 const own=safety().message?.trim();
 return `${own||defaultCrashText(auto)} ${where}`;
}

export async function sendCrash(auto:boolean){
 if(snap.crash.phase!=='alert')return;
 if(guard){publish({crash:{...snap.crash,phase:'sending'}});guard.sendNow();return;}
 const numbers=contactList(safety().contacts),text=crashMessage(auto);
 publish({crash:{...snap.crash,phase:'sending'}});
 let result:string;
 if(snap.crash.test)result=L('Deneme tamamlandı, SMS gönderilmedi. Gerçek bir kazada gidecek mesaj: ','Test finished, no SMS sent. In a real crash this message would be sent: ')+text;
 else if(!numbers.length)result=L('Acil kişi kayıtlı değil, mesaj gönderilemedi. Gerekirse 112’yi ara.','No emergency contacts saved, the message could not be sent. Call 112 if needed.');
 else{
  try{
   await Linking.openURL(`sms:${numbers.join(',')}${Platform.OS==='ios'?'&':'?'}body=${encodeURIComponent(text)}`);
   result=L('Mesaj uygulaması açıldı. Göndermek için gönder’e dokun.','The messaging app opened. Tap send to send it.');
  }catch(e:any){result=L('SMS gönderilemedi: ','SMS could not be sent: ')+(e?.message||L('bilinmeyen hata','unknown error'))+L('. Gerekirse 112’yi ara.','. Call 112 if needed.');}
 }
 publish({crash:{...snap.crash,phase:'sent',result}});// fallback path only: Android sends from the service
 Speech.stop();
 void Notifications.scheduleNotificationAsync({identifier:'crash',content:{title:L('Acil durum mesajı','Emergency message'),body:result,sound:'default'},trigger:alertChannel}).catch(()=>{});
}
export function closeCrash(){
 if(snap.crash.phase!=='sent')return;
 publish({crash:{phase:'idle',at:0,stillMs:0,result:''}});
 if(guardOn&&!load().active)stopGuard();// it was started only for the test
}

// Runs the whole alarm without sending anything.
export function testCrash(){
 if(guard){if(!guardOn)startGuard();guard.test();return;}
 still={};lastNag=0;
 publish({crash:{phase:'alert',at:Date.now(),stillMs:0,result:'',test:true}});
 tick();
}
// A real SMS to every contact, marked as a test; the result comes back like a crash message's.
export function testSms(){if(!guard)return;if(!guardOn)startGuard();guard.testSms();}
export const logPath=()=>guard?.logPath()??null;

export async function askSmsPermission(){
 if(Platform.OS!=='android'||!guard)return false;
 return await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS,{title:L('SMS izni','SMS permission'),message:L('Kaza algılandığında konumunu acil kişilerine otomatik gönderebilmek için gerekli. Başka hiçbir mesaj gönderilmez.','Needed to send your location to your emergency contacts automatically after a crash. No other message is ever sent.'),buttonPositive:L('İzin ver','Allow')})===PermissionsAndroid.RESULTS.GRANTED;
}

const button=(identifier:string,buttonTitle:string)=>({identifier,buttonTitle,options:{opensAppToForeground:false}});
// The crash notification buttons are registered with the others in store.ts, in the app language.
actionListeners.add(action=>{if(action==='crash-send')void sendCrash(false);if(action==='crash-cancel')cancelCrash();});
