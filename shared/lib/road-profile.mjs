const limits = {urban: 50, twoWay: 80, divided: 90, motorway: 100};

/** Compact Valhalla edge attributes for storage with a route snapshot. */
export function roadSections(edges, lengthKm) {
 const measured = edges.filter(edge => edge.length > 0);
 const total = measured.reduce((sum, edge) => sum + edge.length, 0);
 if (!(lengthKm > 0) || Math.abs(total / lengthKm - 1) > 0.08) return [];
 const sections = [];
 let end = 0;
 for (const edge of measured) {
  end += edge.length * lengthKm / total;
  const posted = edge.speed_limit >= 10 && edge.speed_limit <= 130 ? edge.speed_limit : 0;
  // A posted limit alone cannot distinguish an urban road from a rural road.
  const kind = edge.road_class === 'motorway' && edge.use === 'road' ? 'motorway'
   : edge.density >= 8 && posted && posted <= 50 ? 'urban'
   : edge.traversability === 'both' && posted >= 70 && posted <= 80 ? 'twoWay'
   : edge.traversability === 'forward' && posted === 90 && edge.road_class === 'trunk' ? 'divided' : 'unknown';
  const speed = Math.min(kind === 'twoWay' ? 75 : limits[kind] || 70, posted || Infinity);
  const limit = Math.min(limits[kind] || Infinity, posted || Infinity);
  const limitValue = Number.isFinite(limit) ? limit : 0;
  const previous = sections.at(-1);
  if (previous?.kind === kind && previous.speed === speed && previous.limit === limitValue) {
   previous.endKm = end;
  } else {
   sections.push({endKm: end, kind, speed, limit: limitValue});
  }
 }
 return sections;
}

/** @param {{sections?: {endKm:number,kind:string,speed:number,limit:number}[],totalKm:number}} road */
export function sectionProfile(road) {
 const sections = road.sections?.length ? road.sections : [{endKm:road.totalKm,kind:'unknown',speed:70,limit:0}];
 const km = [0], seconds = [0];
 let unknownKm = 0, lowestLimit = Infinity;
 for (const section of sections) {
  const end = Math.min(road.totalKm, section.endKm);
  const length = end - km.at(-1);
  if (length <= 0) continue;
  if (section.kind === 'unknown') unknownKm += length;
  if (section.limit > 0) lowestLimit = Math.min(lowestLimit, section.limit);
  km.push(end);
  seconds.push(seconds.at(-1) + length / section.speed * 3600);
 }
 const remaining = road.totalKm - km.at(-1);
 if (remaining > 0.0001) {
  unknownKm += remaining;
  km.push(road.totalKm);
  seconds.push(seconds.at(-1) + remaining / 70 * 3600);
 }
 return {km, seconds, unknownKm, lowestLimit};
}
