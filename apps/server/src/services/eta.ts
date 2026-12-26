const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  pune: { lat: 18.5204, lng: 73.8567 },
  chennai: { lat: 13.0827, lng: 80.2707 },
};

export function getCityDefaultCoords(city?: string): { lat: number; lng: number } {
  if (!city) return CITY_COORDS.bengaluru;
  return CITY_COORDS[city.trim().toLowerCase()] ?? CITY_COORDS.bengaluru;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Haversine distance in kilometers between two lat/lng points.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Calculates delivery ETA = prepMins + distance-based travel time.
 */
export function calculateEtaMins(params: {
  prepMins: number;
  restaurantLat: number;
  restaurantLng: number;
  userCity?: string;
  userLat?: number;
  userLng?: number;
}): number {
  const fallback = getCityDefaultCoords(params.userCity);
  const uLat = params.userLat ?? fallback.lat;
  const uLng = params.userLng ?? fallback.lng;
  const distanceKm = haversineKm(
    params.restaurantLat,
    params.restaurantLng,
    uLat,
    uLng
  );
  // ~2.5 mins per km in city traffic, minimum 5 mins, capped at 45 mins travel
  const travelMins = Math.min(45, Math.max(5, Math.round(distanceKm * 2.5)));
  return params.prepMins + travelMins;
}
