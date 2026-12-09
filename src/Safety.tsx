// Safety settings (crash alarm, emergency contacts, phone mount, lean calibration) and the crash alarm screen.
import {useState} from 'react';
import {Alert,Modal,Platform,View} from 'react-native';
import * as Sharing from 'expo-sharing';
import {ShieldAlert} from 'lucide-react-native';
import {AUTO_SEND_MS,askSmsPermission,calibrate,cancelCrash,closeCrash,contactList,defaultCrashText,logPath,sendCrash,setSafety,testCrash,testSms,useMotion} from './motionSensors';
import {guard} from '../modules/ride-guard';
import {useStore} from './store';
import {Btn,c,Card,Check,Choice,Field,open,Row,T} from './ui';
import {L} from '../shared/lib/i18n.mjs';

const mmss=(ms:number)=>{const s=Math.ceil(ms/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};

export function SafetyCard({riding}:{riding:boolean}){
 const state=useStore(),s={crash:true,contacts:'',mount:'bar' as 'bar'|'tank',log:false,...state.safety};
 const {lean}=useMotion();
 const [contacts,setContacts]=useState(s.contacts),[message,setMessage]=useState(s.message||''),[msg,setMsg]=useState('');
 async function saveContacts(){
  setSafety({contacts,message:message.trim()});
  const n=contactList(contacts).length;
  if(!n){setMsg(L('Geçerli telefon numarası yok. Kaza olursa yalnızca uyarı çıkar.','No valid phone number. After a crash only the alert will show.'));return;}
  const direct=await askSmsPermission().catch(()=>false);
  setMsg(L(`${n} acil kişi kaydedildi. `,`${n} emergency contact(s) saved. `)+(direct?L('Mesaj otomatik gönderilebilir.','The message can be sent automatically.'):L('SMS izni yok: mesaj uygulaması açılır, gönder’e dokunmak gerekir.','No SMS permission: the messaging app opens and you need to tap send.')));
 }
 // Real SMS: asked first, since it reaches people and the operator may charge for it.
 function confirmTestSms(){
  const n=contactList(s.contacts).length;
  Alert.alert(L('Deneme SMS’i','Test SMS'),L(`${n} acil kişiye “Yol Arkadaşı DENEME mesajı: Kaza yok, her şey yolunda.” diye başlayan, konum bağlantılı bir SMS gidecek. Operatörün ücret alabilir.`,`An SMS starting “Yol Arkadaşı TEST message: No crash, all is well.” with your location link will go to ${n} emergency contact(s). Your operator may charge for it.`),[
   {text:L('Vazgeç','Cancel'),style:'cancel'},
   {text:L('Gönder','Send'),onPress:async()=>{if(!await askSmsPermission().catch(()=>false)){setMsg(L('SMS izni olmadan deneme SMS’i gönderilemez.','A test SMS needs the SMS permission.'));return;}testSms();setMsg(L('Deneme SMS’i gönderiliyor, sonuç birazdan çıkacak.','Sending the test SMS, the result will show shortly.'));}},
  ]);
 }
 return <Card>
  <Row><ShieldAlert color={c.orange} size={20}/><T v="h3">{L('Güvenlik ve yatış açısı','Safety and lean angle')}</T></Row>
  {riding&&!!s.g0&&lean!=null&&<View style={{alignItems:'center'}}><T v="eyebrow">{L('YATIŞ AÇISI','LEAN ANGLE')}</T>
   <T style={{fontSize:48,fontWeight:'800',fontVariant:['tabular-nums']}}>{Math.abs(Math.round(lean))}°</T><T v="muted">{lean>2?L('sağa','right'):lean<-2?L('sola','left'):L('dik','upright')}</T></View>}
  <Choice label={L('Telefon nerede duruyor?','Where is the phone mounted?')} value={s.mount} options={[['bar',L('Gidonda, dik','On the handlebar, upright')],['tank',L('Depo üstünde, yatay','On the tank, flat')]]} onChange={mount=>{setSafety({mount,g0:undefined});setMsg(L('Yer değişti: yeniden kalibre et.','Mount changed: calibrate again.'));}}/>
  <T v="small">{s.g0?L('Yatış açısı kalibre edildi.','Lean angle calibrated.'):L('Yatış açısı için bir kez kalibre et.','Calibrate once for the lean angle.')}</T>
  <Btn title={L('Kalibre et · motor dik, telefon tutucuda','Calibrate · bike upright, phone in mount')} onPress={()=>{calibrate().then(()=>setMsg(L('Kalibrasyon kaydedildi. Motor dikken 0° görmelisin.','Calibration saved. You should see 0° with the bike upright.')),(e:any)=>setMsg(e?.message||L('Kalibrasyon yapılamadı.','Calibration failed.')));}}/>
  <Check label={L('Kaza algılama açık','Crash detection on')} checked={s.crash} onChange={crash=>setSafety({crash})}/>
  <Field label={L('Acil kişiler','Emergency contacts')} hint={L('telefon numaraları, virgülle ayır','phone numbers, separated by commas')} value={contacts} onChangeText={setContacts} placeholder="0532 000 00 00, 0505 000 00 00"/>
  <Field label={L('Acil durum mesajın','Your emergency message')} hint={L('isteğe bağlı','optional')} value={message} onChangeText={setMessage} multiline placeholder={L('Kendi mesajını yaz','Write your own message')}/>
  <T v="small">{message.trim()?L('Kazada bu mesaj gider, sonuna konum bağlantın eklenir.','After a crash this message is sent, with your location link added at the end.'):L('Boş bırakırsan hazır mesaj gönderilir:','If you leave it empty, the default message is sent:')}</T>
  {!message.trim()&&<T v="muted">“{defaultCrashText()} {L('Son konumum','My last location')}: https://maps.google.com/?q=…”</T>}
  <Btn title={L('Acil kişileri ve mesajı kaydet','Save emergency contacts and message')} onPress={()=>void saveContacts()}/>
  <Btn title={L('Kaza uyarısını dene · SMS gönderilmez','Test the crash alert · no SMS is sent')} onPress={testCrash}/>
  {!!guard&&contactList(s.contacts).length>0&&<Btn title={L('Deneme SMS’i gönder','Send a test SMS')} onPress={confirmTestSms}/>}
  {!!msg&&<T v="small" role="alert">{msg}</T>}
  <T v="muted">{L(`Darbe, ani dönüş ya da devrilmeden sonra motor kayıp durursa ve yan yatmış kalırsa kaza uyarısı çıkar. Sürüşe devam edersen uyarı kendiliğinden kapanır. Gönder’e basarsan konumun SMS ile gider. Ne Gönder’e ne İptal’e basılmaz ve telefon ${AUTO_SEND_MS/60000} dakika hareketsiz kalırsa mesaj kendiliğinden gönderilir.`,`If the bike stops and stays on its side after an impact, a sudden spin or a fall, a crash alert appears. It closes by itself if you ride on. Press Send to text your location. If neither Send nor Cancel is pressed and the phone stays still for ${AUTO_SEND_MS/60000} minutes, the message is sent automatically.`)}</T>
  <T v="muted">{guard?L('Ekran kapalı ve telefon kilitliyken de çalışır. Sürüş sırasında uygulama kilit ekranının üstünde açılır.','Works with the screen off and the phone locked too. During a ride the app opens over the lock screen.'):Platform.OS==='ios'?L('iPhone’da sensörler yalnızca uygulama ekranda açıkken çalışır.','On iPhone the sensors work only while the app is on screen.'):L('Bu sürümde sensörler yalnızca uygulama ekranda açıkken çalışır.','In this version the sensors work only while the app is on screen.')}</T>
  {!!guard&&<>
   <Check label={L('Sensör kaydı tut · eşik ayarı için','Keep a sensor log · for tuning')} checked={!!s.log} onChange={log=>setSafety({log})}/>
   {!!s.log&&<Btn title={L('Sensör kaydını paylaş','Share sensor log')} onPress={()=>{const p=logPath();if(!p){setMsg(L('Henüz kayıt yok. Bir sürüş yap.','No log yet. Go for a ride.'));return;}void Sharing.shareAsync('file://'+p,{mimeType:'text/csv',dialogTitle:L('Sensör kaydı','Sensor log')});}}/>}
  </>}
 </Card>;
}

export function CrashAlert(){
 const {crash}=useMotion();
 if(crash.phase==='idle')return null;
 const done=crash.phase==='sent';
 return <Modal visible transparent animationType="fade" onRequestClose={()=>{}}>
  <View style={{flex:1,backgroundColor:'rgba(0,0,0,.6)',justifyContent:'center',padding:20}}>
   <View style={{backgroundColor:c.white,borderRadius:20,padding:20,gap:12,borderWidth:4,borderColor:c.danger}}>
    <T v="h1" style={{color:c.danger}} role="alert">{done?L('Acil durum mesajı','Emergency message'):crash.test?L('Kaza uyarısı (deneme)','Crash alert (test)'):L('Kaza algılandı','Crash detected')}</T>
    {done?<T>{crash.result}</T>:<>
     <T style={{fontSize:18}}>{L('İyi misin? İyiysen İptal’e bas.','Are you okay? If so, press Cancel.')}</T>
     <T>{L('Telefon hareketsiz kalırsa ','If the phone stays still, your location will be sent to your emergency contacts automatically in ')}<T style={{fontWeight:'800'}}>{mmss(Math.max(0,AUTO_SEND_MS-crash.stillMs))}</T>{L(' sonra konumun acil kişilerine otomatik gönderilecek.','.')}</T>
     <Btn kind="danger" title={crash.phase==='sending'?L('Gönderiliyor…','Sending…'):L('Gönder','Send')} disabled={crash.phase==='sending'} onPress={()=>void sendCrash(false)}/>
     <Btn kind="primary" title={L('İyiyim, iptal','I’m okay, cancel')} disabled={crash.phase==='sending'} onPress={cancelCrash}/>
    </>}
    <Btn title={L('112’yi ara','Call 112')} onPress={()=>open('tel:112')}/>
    {done&&crash.retry&&<Btn kind="primary" title={L('İyiyim, sorun yok','I’m okay, all good')} onPress={cancelCrash}/>}
    {done&&<Btn title={L('Kapat','Close')} onPress={closeCrash}/>}
   </View>
  </View>
 </Modal>;
}
