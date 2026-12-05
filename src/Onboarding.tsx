import {useEffect,useState} from 'react';
import {View} from 'react-native';
import {L,getLang} from '../shared/lib/i18n.mjs';
import {Btn,c,Row,T} from './ui';

// Each step opens its tab behind the card, so the rider sees the real screen being described.
export const tourSteps=()=>getLang()==='en'?[
 {tab:'overview',title:'Welcome!',text:'Yol Arkadaşı plans your route, reminds you of breaks and records your ride. Let’s take a quick tour.'},
 {tab:'plan',title:'1 · Plan your trip',text:'Enter start, destination and stops. Route, break and overnight times are calculated for you.'},
 {tab:'tour',title:'2 · Create a tour',text:'Pick a short, medium or long tour; you get loops that leave from where you are and return by another road. A discovery tour picks historic and scenic places nearby by itself.'},
 {tab:'weather',title:'3 · Weather on the road',text:'See the weather at points on your route for the time you will pass them.'},
 {tab:'ride',title:'4 · Ride assistant',text:'Voice directions, break alerts, nearby cameras, fuel and the speed limit are with you. No plan? Tap Start a ride without a route and your ride is still recorded. Use the phone only when stopped somewhere safe.'},
 {tab:'ride',title:'5 · Safety',text:'After a crash, your emergency contacts get your message with your location. Save your contacts and message in settings, and calibrate the phone once for lean angle.'},
 {tab:'history',title:'6 · Your road log',text:'Finished trips are saved with their stops; share them as a story card or GPX. Ride safe!'},
]:[
 {tab:'overview',title:'Hoş geldin!',text:'Yol Arkadaşı rotanı planlar, molalarını hatırlatır ve sürüşünü kaydeder. Kısa bir tur yapalım.'},
 {tab:'plan',title:'1 · Yolculuğunu planla',text:'Başlangıç, varış ve ara durakları yaz. Güzergâh, mola ve konaklama saatleri otomatik hesaplanır.'},
 {tab:'tour',title:'2 · Tur oluştur',text:'Kısa, orta veya uzun tur seç; bulunduğun yerden çıkıp farklı yoldan dönen halkalar önerilir. Keşif turu yakındaki tarihî ve manzaralı yerleri kendisi seçer.'},
 {tab:'weather',title:'3 · Yolun havası',text:'Güzergâh üstündeki noktaların havasını, oradan geçeceğin saate göre gör.'},
 {tab:'ride',title:'4 · Sürüş asistanı',text:'Sesli yol tarifi, mola uyarıları, yakındaki kamera, akaryakıt noktaları ve hız sınırı seninle. Plan yapmadan çıkacaksan Rotasız sürüşe başla; sürüşün yine kaydedilir. Telefonu yalnızca güvenli bir yerde durunca kullan.'},
 {tab:'ride',title:'5 · Güvenlik',text:'Kaza algılandığında acil kişilerine mesajın konumunla gider. Ayarlardan acil kişilerini ve mesajını kaydet, yatış açısı için telefonu bir kez kalibre et.'},
 {tab:'history',title:'6 · Yol defterin',text:'Biten yolculuklar duruşlarıyla kaydedilir; hikâye kartı veya GPX olarak paylaşabilirsin. İyi yolculuklar!'},
];

export default function Onboarding({onTab,onDone}:{onTab:(tab:string)=>void;onDone:()=>void}){
 const [i,setI]=useState(0);
 const steps=tourSteps(),step=steps[i],last=i===steps.length-1;
 useEffect(()=>{onTab(step.tab);},[i]);
 return <View accessibilityViewIsModal style={{position:'absolute',left:12,right:12,bottom:84,backgroundColor:c.white,borderRadius:16,borderWidth:2,borderColor:c.orange,padding:16,gap:10,elevation:8,shadowColor:'#000',shadowOpacity:.2,shadowRadius:12}}>
  <T v="eyebrow">{L('TANITIM','INTRO')+` · ${i+1}/${steps.length}`}</T>
  <T v="h2">{step.title}</T>
  <T>{step.text}</T>
  <Row style={{justifyContent:'space-between'}}>
   {last?<View/>:<Btn kind="text" title={L('Turu geç','Skip tour')} onPress={onDone}/>}
   <Row>{i>0&&<Btn title={L('Geri','Back')} onPress={()=>setI(i-1)}/>}<Btn kind="primary" title={last?L('Başla','Start'):L('İleri','Next')} onPress={()=>last?onDone():setI(i+1)}/></Row>
  </Row>
 </View>;
}
