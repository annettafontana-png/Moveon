export interface LatLng { lat: number; lng: number }
export interface RouteEstimate { distanceKm: number; durationMin: number; source: string; estimated: boolean }

/** Plug in a real routing/traffic provider (e.g. a maps API) by implementing this. */
export interface RoutingProvider { estimate(from: LatLng, to: LatLng): Promise<RouteEstimate> }
export const ROUTING_PROVIDER = 'ROUTING_PROVIDER';

const AVG_KMH = Number(process.env.FALLBACK_AVG_SPEED_KMH ?? 30);
const ROAD_FACTOR = 1.3;

/** Honest fallback: straight-line distance x road factor at an assumed speed. Always labelled as an estimate. */
export class HaversineRoutingProvider implements RoutingProvider {
  async estimate(a: LatLng, b: LatLng): Promise<RouteEstimate> {
    const r = (d: number) => (d * Math.PI) / 180;
    const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
    const km = 6371 * 2 * Math.asin(Math.sqrt(h)) * ROAD_FACTOR;
    return { distanceKm: Math.round(km * 10) / 10, durationMin: Math.max(1, Math.round((km / AVG_KMH) * 60)), source: 'HAVERSINE_ESTIMATE', estimated: true };
  }
}
