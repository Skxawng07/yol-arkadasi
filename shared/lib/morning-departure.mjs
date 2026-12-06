const HOUR=3600000;
const DAY=24*HOUR;
const ISTANBUL=3*HOUR;
const radians=Math.PI/180;

export function calendarDay(at){
 return Math.floor((at+ISTANBUL)/DAY)*DAY-ISTANBUL;
}

export function morningWindow(startAt,lat,lng){
 const day=calendarDay(startAt)+DAY;
 const localDate=new Date(day+ISTANBUL);
 const year=localDate.getUTCFullYear();
 const ordinal=(localDate.getTime()-Date.UTC(year,0,1))/DAY;
 const days=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/DAY;
 // NOAA general solar position approximation, with a 90.833° sunrise zenith.
 const angle=2*Math.PI*ordinal/days;
 const equation=229.18*(.000075+.001868*Math.cos(angle)-.032077*Math.sin(angle)-.014615*Math.cos(2*angle)-.040849*Math.sin(2*angle));
 const declination=.006918-.399912*Math.cos(angle)+.070257*Math.sin(angle)-.006758*Math.cos(2*angle)+.000907*Math.sin(2*angle)-.002697*Math.cos(3*angle)+.00148*Math.sin(3*angle);
 const latitude=lat*radians;
 const hourAngle=Math.acos(Math.cos(90.833*radians)/(Math.cos(latitude)*Math.cos(declination))-Math.tan(latitude)*Math.tan(declination))/radians;
 const sunrise=day+ISTANBUL+Math.round(720-4*(lng+hourAngle)-equation)*60000;
 const sunset=day+ISTANBUL+Math.round(720-4*(lng-hourAngle)-equation)*60000;
 return {sunrise,sunset,earliest:sunrise+30*60000,noon:day+12*HOUR};
}

// The morning to leave after a night stop: the same day's when the stop starts after midnight and
// still leaves 4 hours of rest before it, otherwise the next day's.
export function departureMorning(startAt,lat,lng){
 const same=morningWindow(startAt-DAY,lat,lng);
 return same.earliest-startAt>=4*HOUR?same:morningWindow(startAt,lat,lng);
}

export function morningKey({id,lat,lng,earliest,distanceKm}){
 return [id,lat.toFixed(5),lng.toFixed(5),earliest,distanceKm.toFixed(3)].join('/');
}
