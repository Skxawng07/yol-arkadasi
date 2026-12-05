// Fills the browser APIs the shared web logic (../shared/lib) expects.
import {L} from '../shared/lib/i18n.mjs';
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {randomUUID} from 'expo-crypto';

const g=globalThis as any;
g.crypto??={};
g.crypto.randomUUID??=randomUUID;
// State is plain JSON, so a JSON round trip is a full clone.
g.structuredClone??=(value:unknown)=>value===undefined?value:JSON.parse(JSON.stringify(value));
g.DOMException??=class DOMException extends Error{constructor(message?:string,name='Error'){super(message);this.name=name;}};
if(typeof AbortSignal.timeout!=='function'){
 (AbortSignal as any).timeout=(ms:number)=>{const c=new AbortController();setTimeout(()=>c.abort(new DOMException(L('Zaman aşımı','Timed out'),'TimeoutError')),ms);return c.signal;};
}

// The web app falls back to its own /api routes; the phone has no server, so those calls fail fast.
const boundaries=()=>require('../shared/public/turkey-admin-2021.json');
const nativeFetch=g.fetch;
g.fetch=(input:any,init?:any)=>{
 const url=typeof input==='string'?input:String(input?.url??input);
 if(url==='/turkey-admin-2021.json')return Promise.resolve({ok:true,status:200,json:async()=>boundaries()});
 if(url.startsWith('/'))return Promise.reject(new Error(L('Bağlantı kurulamadı. İnternetini kontrol edip yeniden dene.','Could not connect. Check your internet and try again.')));
 // Photon and OpenStreetMap refuse Android's default okhttp User-Agent (403).
 const headers=new Headers(init?.headers);
 if(!headers.has('User-Agent'))headers.set('User-Agent',userAgent);
 return nativeFetch(input,{...init,headers});
};
export const userAgent='YolArkadasi/1.0 (open-source motorcycle ride planner)';

// localStorage for the shared weather cache and recent places; kept in memory, written through to AsyncStorage.
const memory=new Map<string,string>();
g.localStorage={
 getItem:(key:string)=>memory.get(key)??null,
 setItem:(key:string,value:string)=>{memory.set(key,String(value));void AsyncStorage.setItem('ls:'+key,String(value));},
 removeItem:(key:string)=>{memory.delete(key);void AsyncStorage.removeItem('ls:'+key);},
};
export const storageReady=AsyncStorage.getAllKeys()
 .then(keys=>AsyncStorage.multiGet(keys.filter(key=>key.startsWith('ls:'))))
 .then(rows=>{for(const [key,value] of rows)if(value!=null&&!memory.has(key.slice(3)))memory.set(key.slice(3),value);})
 .catch(()=>{});
