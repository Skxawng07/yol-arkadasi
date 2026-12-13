// Ride ideas for the home screen: places that are at their best in certain months, picked by distance from the rider.
import {haversineKm} from '../shared/lib/route-sampling.mjs';

export const MIN_KM=500,MAX_KM=750;
// Roads in Türkiye run about 1.3 times the straight line; the caller checks the real road distance.
const ROAD_FACTOR=1.3;
/** @type {[name:string,lat:number,lng:number,months:number[],tr:string,en:string][]} */
const PLACES=[
 ['Kaş',36.2,29.64,[11,12,1,2,3,4,5],'Kıyı bu aylarda ılık ve sakin; virajlı sahil yolu en keyifli zamanında.','The coast is mild and quiet now, and the winding shore road is at its best.'],
 ['Datça',36.727,27.686,[12,1,2,3,4],'Yarımada kışın ılıman, şubatta badem çiçekleri açar.','The peninsula stays mild in winter; almond trees bloom in February.'],
 ['Bodrum',37.034,27.43,[11,12,1,2,3,4],'Yaz kalabalığı yok, kıyı yolları boş ve hava ılıman.','No summer crowds, empty coast roads and mild air.'],
 ['Fethiye',36.621,29.116,[11,12,1,2,3,4],'Toros etekleri yeşil, sahil ılıman.','Green Taurus foothills and a mild shore.'],
 ['Kuşadası',37.86,27.26,[11,12,1,2,3,4],'Ege kıyısı iç kesimlerden ılıman, Efes sakin.','The Aegean shore is milder than inland, and Ephesus is quiet.'],
 ['Alanya',36.544,31.999,[11,12,1,2,3],'Toroslar rüzgârı keser; kışın en ılık kıyılardan biri.','Sheltered by the Taurus, one of the warmest shores in winter.'],
 ['Anamur',36.076,32.836,[11,12,1,2,3,4],'Türkiye’nin en güney ucu; kış ılık, sahil yolu bol virajlı.','The southern tip of Türkiye: warm winters and a curvy coast road.'],
 ['Arsuz',36.412,35.886,[11,12,1,2,3,4],'Amanosların eteğinde ılık ve sakin bir sahil.','A mild, quiet shore below the Amanos mountains.'],
 ['Halfeti',37.246,37.87,[10,11,12,1,2,3,4,5],'Fırat kıyısı yazın çok sıcak olur; gezmek için doğru mevsim bu.','The Euphrates shore is scorching in summer; this is the season for it.'],
 ['Perşembe',41.066,37.771,[12,1,2,5,6,7,8,9],'Karadeniz kıyısı kışın ılıman, yazın serin; eski sahil yolu sakin.','The Black Sea shore is mild in winter and cool in summer, and the old coast road is quiet.'],
 ['Mardin',37.313,40.735,[3,4,5,10,11],'Ova yeşerir, taş sokaklar yaz sıcağı olmadan gezilir.','Stone streets without the summer heat, above a wide plain.'],
 ['Akyaka',37.054,28.325,[3,4,5,6,9,10,11],'Sakar Geçidi’nin virajları ve Gökova manzarası bu mevsimde çok güzel.','The bends of the Sakar Pass and the Gökova view are lovely this season.'],
 ['Akyaka',37.054,28.325,[7,8],'Gökova’nın yaz rüzgârı eser, Azmak’ın suyu buz gibidir; sıcağa kalmamak için sabah erken yola çık.','The summer wind blows over Gökova and the Azmak stream runs ice cold; leave early to beat the heat.'],
 ['Ürgüp',38.6295,34.9118,[4,5,6,9,10],'Vadiler ne çok sıcak ne soğuk; Kapadokya’nın en güzel zamanı.','Neither hot nor cold in the valleys: Cappadocia at its best.'],
 ['Ürgüp',38.6295,34.9118,[7,8],'Bin metre yükseklikte geceler serin ve hava kuru; vadileri sabah erken ya da akşamüstü gez.','Cool nights and dry air at a thousand metres; see the valleys early or late in the day.'],
 ['Safranbolu',41.25,32.69,[4,5,6,9,10,11],'Orman yolları renkli, eski çarşı sakin.','Colourful forest roads and a quiet old bazaar.'],
 ['Amasya',40.653,35.833,[4,5,6,9,10],'Yeşilırmak vadisi yumuşak havada çok güzel.','The Yeşilırmak valley is beautiful in mild weather.'],
 ['Eğirdir',37.875,30.85,[4,5,6,9,10],'Göl çevresi serin ve açık; elma bahçeleri yol boyunca.','Cool, clear lake air with apple orchards along the road.'],
 ['Eğirdir',37.875,30.85,[7,8],'Göl dokuz yüz metrede; suyu yüzmeye uygun, akşamları serin.','A lake at nine hundred metres: warm enough to swim, with cool evenings.'],
 ['Ayvalık',39.319,26.695,[4,5,6,7,8,9,10],'Deniz, zeytinlikler ve akşam serinliğinde sahil yolu.','Sea, olive groves and a coast road in the evening cool.'],
 ['İğneada',41.876,27.988,[5,6,7,8,9,10],'Longoz ormanının gölgesinde serin yollar.','Cool roads in the shade of the floodplain forest.'],
 ['Amasra',41.747,32.386,[5,6,7,8,9,10],'Karadeniz serinliği ve ormanla deniz arasında virajlar.','Black Sea breeze and bends between forest and sea.'],
 ['Amasra',41.747,32.386,[11,12,1,2,3,4],'Batı Karadeniz kıyısı iç kesimlerden ılıman, sahil sakin.','The western Black Sea shore is milder than inland and quiet.'],
 ['İnebolu',41.976,33.761,[11,12,1,2,3,4],'Karadeniz kıyısı iç kesimlerden ılıman; eski liman kasabası bu aylarda sakin.','The Black Sea shore is milder than inland, and the old harbour town is quiet now.'],
 ['Akçakoca',41.088,31.116,[11,12,1,2,3,4,5],'Sahil iç kesimlerden ılıman, fındık bahçeleri arasından inen yollar sakin.','The shore is milder than inland, with quiet roads down through hazelnut groves.'],
 ['Sinop',42.027,35.152,[5,6,7,8,9],'İç kesimler sıcakken kuzey kıyısı serin kalır.','The northern shore stays cool while the interior heats up.'],
 ['Kemaliye',39.262,38.497,[5,6,7,8,9,10],'Karanlık Kanyon ve Fırat manzarası yolların açık olduğu bu aylarda görülür.','The Dark Canyon and the Euphrates, while the mountain roads are open.'],
 ['Uzungöl',40.619,40.295,[6,7,8,9],'Yaylalar yeşil ve serin.','Green, cool highlands.'],
 ['Çamlıhemşin',41.048,41.005,[6,7,8,9],'Fırtına Vadisi ve yayla yolları yalnızca bu aylarda rahat geçilir.','The Fırtına Valley and highland roads are easy only in these months.'],
 ['Şavşat',41.243,42.365,[6,7,8,9,10],'Yüksek yaylalar açık, ormanlar sonbahara doğru renklenir.','High meadows are open, and the forests colour towards autumn.'],
 ['Kars',40.601,43.097,[6,7,8,9],'Yüksek plato yazın serin, Ani çevresi yemyeşil.','The high plateau is cool in summer and open around Ani.'],
 ['Gevaş',38.297,43.105,[5,6,7,8,9,10],'Van Gölü kıyısı yazın serin, karşıda karlı dağlar.','Cool lakeside riding on Lake Van below high peaks.'],
];
const SPOTS=PLACES.map(([name,lat,lng,months,tr,en])=>({name,lat,lng,months,tr,en}));

/** In-season places about 500–750 road km from here, the closest to the middle of that range first. month is 1–12. */
export function seasonRoutes(here,month){
 return SPOTS.filter(s=>s.months.includes(month))
  .map(s=>({...s,roughKm:haversineKm([here.lng,here.lat],[s.lng,s.lat])*ROAD_FACTOR}))
  .filter(s=>s.roughKm>=MIN_KM*.9&&s.roughKm<=MAX_KM*1.1)
  .sort((a,b)=>Math.abs(a.roughKm-(MIN_KM+MAX_KM)/2)-Math.abs(b.roughKm-(MIN_KM+MAX_KM)/2));
}
