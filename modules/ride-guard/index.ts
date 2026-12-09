// Android ride guard: foreground service for lean and crash detection with the screen off, alarm and SMS.
// Missing on iOS and in Expo Go; the app then falls back to its in-app (screen-on) detection.
import {requireOptionalNativeModule} from 'expo';

export type GuardConfig={contacts:string[];mount:'bar'|'tank';g0?:number[]|null;crash:boolean;log:boolean;autoSendMs:number;lang?:string;message?:string};
export type GuardCrash={phase:'idle'|'alert'|'sent';stillMs?:number;autoSendMs?:number;result?:string;test?:boolean;reason?:string;retry?:boolean};
type Sub={remove():void};
type RideGuardModule={
 start(config:GuardConfig):void;
 stop():void;
 sendNow():void;
 cancel():void;
 test():void;
 testSms():void;
 status():{crash:GuardCrash;lean:number|null;maxLeanL:number;maxLeanR:number};
 logPath():string|null;
 appClosed():boolean;
 setClosed(on:boolean):void;
 gravity():Promise<number[]>;
 setShowWhenLocked(on:boolean):void;
 addListener(event:'onLean',fn:(e:{lean:number;maxLeanL:number;maxLeanR:number})=>void):Sub;
 addListener(event:'onCrash',fn:(e:GuardCrash)=>void):Sub;
};

export const guard=requireOptionalNativeModule<RideGuardModule>('RideGuard');
