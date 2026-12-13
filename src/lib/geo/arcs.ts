/**
 * Generates smooth curved geodesic-style coordinates between two [lng, lat] points,
 * splitting segments at the antimeridian (±180° longitude) so Pacific corridors
 * render cleanly without wrapping horizontally across the Prime Meridian.
 */
export function buildAntimeridianSafeArc(
  start: [number, number],
  end: [number, number],
  steps = 32
): GeoJSON.MultiLineString {
  const [lng1, lat1] = start;
  const [rawEndLng, lat2] = end;
  let lng2 = rawEndLng;

  const dLng = lng2 - lng1;
  if (dLng > 180) lng2 -= 360;
  else if (dLng < -180) lng2 += 360;

  const span = Math.hypot(lng2 - lng1, lat2 - lat1);
  const archBoost = Math.min(18, span * 0.14);

  const segments: Array<Array<[number, number]>> = [[]];

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const rawLng = lng1 + (lng2 - lng1) * t;
    const baseLat = lat1 + (lat2 - lat1) * t;
    const curveSign = baseLat >= 0 ? 1 : -1;
    const curvedLat = Math.max(
      -82,
      Math.min(82, baseLat + Math.sin(Math.PI * t) * archBoost * curveSign)
    );

    const wrappedLng =
      rawLng > 180 ? rawLng - 360 : rawLng < -180 ? rawLng + 360 : rawLng;

    const currentSegment = segments[segments.length - 1];
    if (currentSegment.length > 0) {
      const prevLng = currentSegment[currentSegment.length - 1][0];
      if (Math.abs(wrappedLng - prevLng) > 180) {
        segments.push([[wrappedLng, curvedLat]]);
        continue;
      }
    }
    currentSegment.push([wrappedLng, curvedLat]);
  }

  return {
    type: "MultiLineString",
    coordinates: segments.filter((seg) => seg.length >= 2),
  };
}
