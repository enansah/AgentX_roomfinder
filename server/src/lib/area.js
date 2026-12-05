// Finds the town or neighbourhood name for a map point (e.g. "East Legon") from OpenStreetMap.
// Falls back to the region name if the lookup is slow or fails, so publishing never waits long.
// Later: move this onto the job queue and fill the area in after the room is saved.
export async function areaFor(lat, lng, region) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': process.env.GEOCODE_UA || 'AGENTX/0.1 (room listings)', 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return region;
    const a = (await res.json()).address || {};
    return a.suburb || a.neighbourhood || a.quarter || a.village || a.town || a.city_district || a.city || a.county || region;
  } catch {
    return region;
  }
}
