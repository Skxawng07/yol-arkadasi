export type Lodging={id:string;label:string;lat:number;lng:number;startAt:number;minutes:number;status:'planned'|'started';actualEndAt?:number;distanceKm?:number;routeKey?:string;fromRide?:boolean};
export type WeatherSchedule={straightKph:number;curvedKph:number;lodgings:Lodging[];method?:'turkey'|'average'|'legacy';averageKph?:number};
