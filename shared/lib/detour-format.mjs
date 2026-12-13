import {L,locale} from './i18n.mjs';
export function extraKm(km){const value=Math.round(km*10)/10||0;return (value>0?'+':'')+value.toLocaleString(locale(),{minimumFractionDigits:1,maximumFractionDigits:1})+' km';}
export function extraTime(seconds){const minutes=Math.round(Math.abs(seconds)/60),sign=minutes?(seconds<0?'−':'+'):'';return sign+(minutes>=60?Math.floor(minutes/60)+L(' sa',' h')+(minutes%60?' '+minutes%60+L(' dk',' min'):''):minutes+L(' dk',' min'));}
/** Position along the route: '35. km' / 'km 35'. */
export const kmMark=km=>L(`${Math.round(km)}. km`,`km ${Math.round(km)}`);
