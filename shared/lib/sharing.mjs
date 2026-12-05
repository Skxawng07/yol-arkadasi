import {googleNavigationUrl} from './google-navigation.mjs';
import {L} from './i18n.mjs';

export function sharingStops(target) {
 const plan=target.plan||target;
 if(target.track?.length>=2){const track=target.track;return [track[0],...target.events.filter(e=>e.location&&['break','overnight'].includes(e.type)).map(e=>e.location),track.at(-1)].map(p=>p.lat+','+p.lng);}
 if(plan.route?.stops?.length)return plan.route.stops.map(p=>p.lat+','+p.lng);
 return [plan.origin,...plan.via.split(',').map(s=>s.trim()).filter(Boolean),plan.destination];
}
export function mapLinks(target) {
 const plan=target.plan||target,stops=sharingStops(target),origin=stops[0],destination=stops.at(-1),via=stops.slice(1,-1);
 const google=new URLSearchParams({api:'1',origin,destination,travelmode:'driving'});
 if(via.length)google.set('waypoints',via.slice(0,9).join('|'));
 if(plan.tolls==='avoid')google.set('avoid','tolls');
 const yandex=new URLSearchParams({rtext:stops.join('~'),rtt:'auto'});
 const apple=new URLSearchParams({source:origin,destination,mode:'driving'});
 via.forEach(p=>apple.append('waypoint',p));
 if(plan.tolls==='avoid')apple.set('avoid','tolls');
 return {google:target.track?.length>=2?'https://www.google.com/maps/dir/?'+google:googleNavigationUrl(plan),yandex:'https://yandex.com/maps/?'+yandex,apple:'https://maps.apple.com/directions?'+apple};
}
const xml=s=>String(s).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
export function gpxFile(target) {
 const plan=target.plan||target;
 const points=target.track?.length>=2?target.track:plan.route?.geometry?.map(p=>({lat:p[1],lng:p[0]}))||[];
 const title=plan.origin+' → '+plan.destination;
 const track=points.map(p=>'<trkpt lat="'+p.lat+'" lon="'+p.lng+'">'+(p.at?'<time>'+new Date(p.at).toISOString()+'</time>':'')+'</trkpt>').join('');
 const stops=(plan.route?.stops||[]).map(p=>'<wpt lat="'+p.lat+'" lon="'+p.lng+'"><name>'+xml(p.place)+'</name></wpt>').join('');
 return '<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Yol Arkadaşı" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>'+xml(title)+'</name></metadata>'+stops+'<trk><name>'+xml(title)+'</name><trkseg>'+track+'</trkseg></trk></gpx>';
}
export function shareText(target) {
 const plan=target.plan||target,links=mapLinks(target),road=plan.route;
 return 'Yol Arkadaşı · '+plan.origin+' → '+plan.destination+'\n'+(road?Math.round(road.totalKm)+' km · '+Math.floor(road.durationSeconds/3600)+L(' sa ',' h ')+Math.round(road.durationSeconds%3600/60)+L(' dk tahmini sürüş',' min estimated riding')+'\n':'')+(plan.tolls==='avoid'?L('Ücretsiz geçiş','Toll-free'):L('Ücretli geçiş kullanılabilir','Tolls allowed'))+' · '+(plan.routeStyle==='scenic'?L('Tarihî / manzaralı','Historic / scenic'):plan.routeStyle==='fastest'?L('En hızlı rota','Fastest route'):L('En kısa rota','Shortest route'))+'\nGoogle Maps: '+links.google+L('\nYandex Haritalar: ','\nYandex Maps: ')+links.yandex+L('\nApple Haritalar: ','\nApple Maps: ')+links.apple+L('\nHarita uygulaması rotayı yeniden hesaplayabilir. Ücretli geçiş tercihini kontrol et.','\nThe map app may recalculate the route. Check the toll preference.');
}
