import {L} from './i18n.mjs';
// Sample along GeoJSON road geometry, never a straight line between towns.
export function haversineKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}
export function sampleRoad(geometry, spacingKm, roadKm, stops = []) {
  if (![.25, 1, 5, 10, 35].includes(spacingKm) || geometry.length < 2 || !geometry.every(p => p.length >= 2 && p.every(Number.isFinite))) throw new Error(L('Yol geometrisi geçersiz.','The road geometry is invalid.'));
  const distances = [0];
  for (let i = 1; i < geometry.length; i++) distances.push(distances[i - 1] + haversineKm(geometry[i - 1], geometry[i]));
  const length = distances.at(-1), totalKm = roadKm || length;
  if (!(length > 0) || !(totalKm > 0) || totalKm > 10000) throw new Error(L('Güzergâh uzunluğu desteklenmiyor.','This route length is not supported.'));
  const targets = [{distanceKm: 0}, {distanceKm: totalKm}];
  for (let km = spacingKm; km < totalKm; km += spacingKm) targets.push({distanceKm: km});
  for (const stop of stops) targets.push({...stop, distanceKm: Math.max(0, Math.min(totalKm, stop.distanceKm))});
  targets.sort((a, b) => a.distanceKm - b.distanceKm);
  const unique = [];
  for (const t of targets) {
    const previous = unique.at(-1);
    if (previous && Math.abs(previous.distanceKm - t.distanceKm) < 0.001) Object.assign(previous, t);
    else unique.push({...t});
  }
  let segment = 1;
  const points = unique.map(t => {
    const at = t.distanceKm / totalKm * length;
    while (segment < geometry.length - 1 && distances[segment] < at) segment++;
    const span = distances[segment] - distances[segment - 1];
    const fraction = span ? (at - distances[segment - 1]) / span : 0;
    const a = geometry[segment - 1], b = geometry[segment];
    return {...t, lat: a[1] + (b[1] - a[1]) * fraction, lng: a[0] + (b[0] - a[0]) * fraction};
  });
  return {points, totalKm};
}
