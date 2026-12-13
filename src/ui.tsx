import {useState,type ReactNode} from 'react';
import {Linking,Modal,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View,type TextInputProps,type TextStyle,type ViewStyle} from 'react-native';
import DateTimePicker,{DateTimePickerAndroid} from '@react-native-community/datetimepicker';
import {Check as CheckIcon,X} from 'lucide-react-native';
import {L,locale} from '../shared/lib/i18n.mjs';
import {istanbulInput,istanbulTime} from '../shared/lib/weather-timing.mjs';

export const c={bg:'#f8f9f6',white:'#fff',ink:'#283c36',muted:'#89908b',line:'#e7eae3',orange:'#e8754e',orangeSoft:'#fcf0e9',sage:'#edf2e9',danger:'#b5432a'};
export const open=(url:string)=>{void Linking.openURL(url).catch(()=>{});};

type TProps={children?:ReactNode;style?:TextStyle|TextStyle[];v?:'h1'|'h2'|'h3'|'small'|'muted'|'eyebrow'|'body';role?:'alert';numberOfLines?:number};
export function T({children,style,v='body',role,numberOfLines}:TProps){
 const own=StyleSheet.flatten(style);
 // Big numbers clipped under the body's fixed 20px line height.
 const fit=own?.fontSize&&!own.lineHeight?{lineHeight:Math.round(own.fontSize*1.25)}:null;
 return <Text numberOfLines={numberOfLines} accessibilityRole={role} accessibilityLiveRegion={role?'polite':undefined} style={[s.body,v!=='body'&&s[v],style,fit]}>{children}</Text>;
}
export const Card=({children,style}:{children:ReactNode;style?:ViewStyle})=><View style={[s.card,style]}>{children}</View>;
export const Row=({children,style}:{children:ReactNode;style?:ViewStyle})=><View style={[s.row,style]}>{children}</View>;
export const Notice=({children}:{children:ReactNode})=><View style={s.notice}><T role="alert">{children}</T></View>;
// Both texts grow: Android can measure a text a hair too narrow and drop its last word.
export const Line=({label,value}:{label:string;value:ReactNode})=><Row style={s.line}><T v="muted" style={{flexGrow:1}}>{label}</T><T style={[s.bold,{flexGrow:1,textAlign:'right'}]}>{value}</T></Row>;

type BtnProps={title:string;onPress?:()=>void;kind?:'primary'|'secondary'|'danger'|'text';icon?:ReactNode;disabled?:boolean;style?:ViewStyle};
export function Btn({title,onPress,kind='secondary',icon,disabled,style}:BtnProps){
 return <Pressable accessibilityRole="button" accessibilityState={{disabled:!!disabled}} disabled={disabled} onPress={onPress}
  style={({pressed})=>[s.btn,s[kind],disabled&&{opacity:.45},pressed&&{opacity:.75},style]}>
  {icon}<Text style={[s.btnText,kind==='primary'&&{color:'#fff'},kind==='danger'&&{color:c.danger},kind==='text'&&{color:c.orange}]}>{title}</Text>
 </Pressable>;
}

export function Field({label,hint,...props}:TextInputProps&{label:string;hint?:string}){
 return <View style={s.field}><T style={s.label}>{label}{hint?<T v="muted"> · {hint}</T>:null}</T>
  <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...props} style={[s.input,props.editable===false&&{opacity:.6},props.multiline&&{minHeight:80,textAlignVertical:'top'}]}/></View>;
}
export function NumField({label,value,onChange,unit,disabled}:{label:string;value:number|undefined;onChange:(n:number)=>void;unit?:string;disabled?:boolean}){
 const [text,setText]=useState(value==null?'':String(value));
 const shown=Number(text.replace(',','.'))===value?text:value==null?'':String(value);
 return <Field label={label} hint={unit} editable={!disabled} keyboardType="decimal-pad" value={shown} onChangeText={t=>{setText(t);onChange(Number(t.replace(',','.')));}}/>;
}

export function Choice<V extends string|number>({label,value,options,onChange,disabled}:{label?:string;value:V;options:[V,string][];onChange:(v:V)=>void;disabled?:boolean}){
 return <View style={s.field}>{label&&<T style={s.label}>{label}</T>}<View style={s.chips}>{options.map(([v,l])=>
  <Pressable key={String(v)} accessibilityRole="radio" accessibilityState={{checked:v===value,disabled:!!disabled}} disabled={disabled} onPress={()=>onChange(v)} style={[s.chip,v===value&&s.chipOn,disabled&&{opacity:.45}]}>
   <Text style={[s.chipText,v===value&&{color:c.orange}]}>{l}</Text></Pressable>)}</View></View>;
}
export function Check({label,checked,onChange,disabled,children}:{label:string;checked:boolean;onChange:(v:boolean)=>void;disabled?:boolean;children?:ReactNode}){
 return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{checked,disabled:!!disabled}} disabled={disabled} onPress={()=>onChange(!checked)} style={[s.check,disabled&&{opacity:.45}]}>
  <View style={[s.box,checked&&{backgroundColor:c.orange,borderColor:c.orange}]}>{checked&&<CheckIcon size={14} color="#fff"/>}</View>
  <View style={{flex:1}}>{children??<T>{label}</T>}</View></Pressable>;
}

// Holds Turkey wall-clock time as "YYYY-MM-DDTHH:mm", the same form the web planner stores.
export function DateField({label,value,onChange,disabled}:{label:string;value:string;onChange:(v:string)=>void;disabled?:boolean}){
 const [show,setShow]=useState(false);
 const date=new Date(istanbulTime(value)||Date.now());
 const set=(d?:Date)=>{if(d)onChange(istanbulInput(d.getTime()));};
 function pick(){
  if(Platform.OS!=='android'){setShow(!show);return;}
  DateTimePickerAndroid.open({value:date,mode:'date',onChange:(e,d)=>{if(e.type!=='set'||!d)return;
   DateTimePickerAndroid.open({value:d,mode:'time',is24Hour:true,onChange:(e2,t)=>{if(e2.type==='set')set(t);}});}});
 }
 return <View style={s.field}><T style={s.label}>{label}<T v="muted">{L(' · Türkiye saati',' · Türkiye time')}</T></T>
  <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={pick} style={[s.input,disabled&&{opacity:.6}]}><T>{value.replace('T',' ')}</T></Pressable>
  {show&&Platform.OS!=='android'&&<DateTimePicker value={date} mode="datetime" display="inline" locale={locale()} onChange={(_,d)=>set(d)}/>}</View>;
}

export function Sheet({visible,title,icon,onClose,busy,children}:{visible:boolean;title:string;icon?:ReactNode;onClose:()=>void;busy?:boolean;children:ReactNode}){
 return <Modal visible={visible} transparent animationType="slide" onRequestClose={()=>{if(!busy)onClose();}}>
  <Pressable style={s.backdrop} onPress={()=>!busy&&onClose()} accessibilityLabel={L('Pencereyi kapat','Close')}/>
  <View style={s.sheet}><ScrollView contentContainerStyle={{gap:12,paddingBottom:24}} keyboardShouldPersistTaps="handled">
   <Row style={{justifyContent:'space-between'}}><View style={s.icon}>{icon}</View>
    <Pressable accessibilityRole="button" accessibilityLabel={L('Pencereyi kapat','Close')} disabled={busy} onPress={onClose} hitSlop={12}><X size={22} color={c.ink}/></Pressable></Row>
   <T v="h2">{title}</T>{children}</ScrollView></View>
 </Modal>;
}
export const Fold=({title,children,initial=false}:{title:string;children:ReactNode;initial?:boolean})=>{
 const [on,setOn]=useState(initial);
 return <View style={{gap:8}}><Pressable accessibilityRole="button" accessibilityState={{expanded:on}} onPress={()=>setOn(!on)}><T style={[s.bold,{color:c.orange}]}>{on?'▾ ':'▸ '}{title}</T></Pressable>{on&&children}</View>;
};

export const s=StyleSheet.create({
 body:{color:c.ink,fontSize:14,lineHeight:20},h1:{fontSize:27,lineHeight:34,fontWeight:'800',letterSpacing:-1},h2:{fontSize:19,lineHeight:25,fontWeight:'700'},h3:{fontSize:15,fontWeight:'700'},
 small:{fontSize:12,lineHeight:17},muted:{fontSize:12,lineHeight:17,color:c.muted},eyebrow:{fontSize:10,letterSpacing:1.5,color:c.muted,fontWeight:'600'},bold:{fontWeight:'700'},
 card:{backgroundColor:c.white,borderRadius:15,borderWidth:1,borderColor:c.line,padding:16,gap:10},
 row:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},line:{justifyContent:'space-between',borderBottomWidth:1,borderColor:c.line,paddingVertical:7},
 notice:{backgroundColor:c.orangeSoft,borderRadius:10,padding:12},
 btn:{minHeight:46,borderRadius:10,paddingHorizontal:14,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},
 primary:{backgroundColor:c.orange},secondary:{backgroundColor:c.white,borderWidth:1,borderColor:c.line},danger:{borderWidth:1,borderColor:'#e9b8ab'},text:{minHeight:36,paddingHorizontal:0,justifyContent:'flex-start'},
 btnText:{fontWeight:'700',color:c.ink,fontSize:14},
 field:{gap:6},label:{fontWeight:'600',fontSize:13},input:{borderWidth:1,borderColor:c.line,borderRadius:10,paddingHorizontal:12,paddingVertical:11,fontSize:15,color:c.ink,backgroundColor:'#fff',minHeight:46,justifyContent:'center'},
 chips:{flexDirection:'row',flexWrap:'wrap',gap:8},chip:{borderWidth:1,borderColor:c.line,borderRadius:20,paddingHorizontal:12,paddingVertical:9,backgroundColor:'#fff'},chipOn:{borderColor:c.orange,backgroundColor:c.orangeSoft},chipText:{fontSize:13,fontWeight:'600',color:c.ink},
 check:{flexDirection:'row',gap:10,alignItems:'flex-start',paddingVertical:6},box:{width:22,height:22,borderRadius:6,borderWidth:2,borderColor:c.line,alignItems:'center',justifyContent:'center',marginTop:1},
 backdrop:{flex:1,backgroundColor:'rgba(20,30,25,.4)'},sheet:{maxHeight:'88%',backgroundColor:c.bg,borderTopLeftRadius:20,borderTopRightRadius:20,padding:20},
 icon:{width:48,height:48,borderRadius:14,backgroundColor:c.orangeSoft,alignItems:'center',justifyContent:'center'},
});
