// App language. The phone app sets it from the rider's choice; the web app never does, so it stays Turkish.
let lang='tr';
export const getLang=()=>lang;
export function setLang(next){lang=next==='en'?'en':'tr';}
/** Picks the text for the current language: L('Merhaba','Hello'). */
export const L=(tr,en)=>lang==='en'?en:tr;
export const speechLang=()=>lang==='en'?'en-US':'tr-TR';
export const locale=()=>lang==='en'?'en-GB':'tr-TR';
