import {sampleRoad} from './route-sampling.mjs';
import {projectLodging} from './weather-timing.mjs';

const coordinate = point => Number.isFinite(point?.lat) && Number.isFinite(point?.lng)
  ? `${point.lat},${point.lng}` : null;

export function navigationStops(plan) {
  const stops = plan.route?.stops;
  if (stops?.length >= 2) {
    return stops.slice(1, -1).map(stop => ({...stop, address: coordinate(stop) || stop.place}));
  }
  return (plan.via || '').split(',').map(place => place.trim()).filter(Boolean)
    .map(place => ({place, address: place}));
}

export function suggestedNextStop(plan, location, now = Date.now()) {
  if (!(plan.route?.geometry?.length >= 2) || !(plan.route?.totalKm > 0) || !coordinate(location) || location.demo ||
      !Number.isFinite(location.at) || now - location.at > 120000 ||
      !Number.isFinite(location.accuracy) || location.accuracy > 100) {
    return {index: 0, distanceKm: null};
  }
  const progress = projectLodging(plan.route, location);
  if (progress.gapKm > 0.5) return {index: 0, distanceKm: null};
  const stops = navigationStops(plan);
  const next = stops.findIndex(stop => stop.distanceKm >= progress.distanceKm - 0.5);
  return {index: next < 0 ? stops.length : next, distanceKm: progress.distanceKm};
}

/** @param {any} plan @param {{resume?: boolean, nextStop?: number, distanceKm?: number | null}} [options] */
export function googleNavigationUrl(plan, {resume = false, nextStop = 0, distanceKm = null} = {}) {
  const road = plan.route;
  const stops = road?.stops || [];
  const params = new URLSearchParams({
    api: '1',
    destination: coordinate(stops.at(-1)) || plan.destination,
    travelmode: 'driving',
  });
  if (resume) params.set('dir_action', 'navigate');
  else params.set('origin', coordinate(stops[0]) || plan.origin);
  if (plan.tolls === 'avoid') params.set('avoid', 'tolls');

  const waypoints = navigationStops(plan).slice(resume ? nextStop : 0);
  const startKm = resume ? distanceKm : 0;
  // Keep explicit stops first in priority. Use spare mobile-browser slots to
  // guide Maps through the longest stretches of the planned road.
  if (road?.geometry?.length >= 2 && road.totalKm > 0 && road.totalKm <= 10000 && startKm !== null && waypoints.length < 3) {
    const returnStart = Math.max(startKm, stops.at(-2)?.distanceKm ?? road.totalKm);
    if (plan.continuousLoop && road.totalKm - returnStart >= 2) {
      const distanceKm = (returnStart + road.totalKm) / 2;
      const point = sampleRoad(road.geometry, 35, road.totalKm, [{distanceKm}]).points
        .find(point => Math.abs(point.distanceKm - distanceKm) < .001);
      if (point) waypoints.push({...point, address: coordinate(point)});
    }
    const samples = sampleRoad(road.geometry, 35, road.totalKm).points;
    while (waypoints.length < 3) {
      const bounds = [startKm, ...waypoints.map(stop => stop.distanceKm).filter(km => km > startKm), road.totalKm]
        .sort((a, b) => a - b);
      const gaps = bounds.slice(1).map((end, index) => ({start: bounds[index], end}))
        .sort((a, b) => (b.end - b.start) - (a.end - a.start));
      const gap = gaps[0];
      if (!gap || gap.end - gap.start < 70) break;
      const middle = (gap.start + gap.end) / 2;
      const sample = samples.filter(point => point.distanceKm > gap.start + 10 && point.distanceKm < gap.end - 10)
        .sort((a, b) => Math.abs(a.distanceKm - middle) - Math.abs(b.distanceKm - middle))[0];
      if (!sample) break;
      waypoints.push({...sample, address: coordinate(sample)});
    }
    waypoints.sort((a, b) => a.distanceKm - b.distanceKm);
  }
  if (waypoints.length) params.set('waypoints', waypoints.map(stop => stop.address).slice(0, 9).join('|'));
  return 'https://www.google.com/maps/dir/?' + params;
}

/** @param {any} plan @param {'google'|'apple'|'yandex'} provider @param {{nextStop:number,distanceKm:number|null,direct?:boolean,location?:any}} options */
export function resumeMapUrl(plan,provider,{nextStop,distanceKm,direct=false,location}){
 const count=navigationStops(plan).length;
 if(provider==='google')return googleNavigationUrl(plan,{resume:true,nextStop:direct?count:nextStop,distanceKm:direct?null:distanceKm});
 const destination=coordinate(plan.route?.stops?.at(-1))||plan.destination;
 const via=direct?[]:navigationStops(plan).slice(nextStop).map(stop=>stop.address);
 if(provider==='apple'){
  const params=new URLSearchParams({destination,mode:'driving'});
  via.forEach(stop=>params.append('waypoint',stop));
  if(plan.tolls==='avoid')params.set('avoid','tolls');
  return 'https://maps.apple.com/directions?'+params;
 }
 const params=new URLSearchParams({rtext:[coordinate(location)||'',...via,destination].join('~'),rtt:'auto'});
 return 'https://yandex.com/maps/?'+params;
}
