import {
  GPS_IDENTITY_DISCLAIMER,
  type LocationVerificationStatus,
} from '../types/mobile';

export interface GeofenceCandidate {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: number | null;
  maxAccuracyMeters?: number;
}

export interface GeofenceEvaluationInput {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  gpsAccuracyMeters: number | null | undefined;
  candidates: GeofenceCandidate[];
  preferredLocationId?: string | null;
  fallbackMaxAccuracyMeters?: number;
}

export interface GeofenceEvaluationResult {
  status: LocationVerificationStatus;
  matchedLocationId: string | null;
  matchedLocationName: string | null;
  distanceMeters: number | null;
  geofenceRadiusMeters: number | null;
  reason: string;
  identityDisclaimer: string;
}

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c * 100) / 100;
}

/**
 * Evaluates a mobile GPS fix against one or more authorized circular geofences.
 * Clearly distinguishes 'verified', 'outside-geofence', 'inaccurate-location', and 'unverified'.
 * Never claims GPS proves employee identity.
 */
export function evaluateCircularGeofence(
  input: GeofenceEvaluationInput,
): GeofenceEvaluationResult {
  const { latitude, longitude, gpsAccuracyMeters, candidates, preferredLocationId } = input;
  const defaultMaxAcc = input.fallbackMaxAccuracyMeters ?? 100;

  if (
    latitude === null ||
    latitude === undefined ||
    longitude === null ||
    longitude === undefined ||
    Number.isNaN(latitude) ||
    Number.isNaN(longitude)
  ) {
    return {
      status: 'unverified',
      matchedLocationId: preferredLocationId ?? null,
      matchedLocationName: null,
      distanceMeters: null,
      geofenceRadiusMeters: null,
      reason: 'GPS coordinates unavailable or permission denied during clock action.',
      identityDisclaimer: GPS_IDENTITY_DISCLAIMER,
    };
  }

  const activeFences = candidates.filter(
    (c) =>
      c.latitude !== null &&
      c.longitude !== null &&
      c.geofenceRadiusMeters !== null &&
      c.geofenceRadiusMeters > 0,
  );

  if (activeFences.length === 0) {
    return {
      status: 'unverified',
      matchedLocationId: preferredLocationId ?? null,
      matchedLocationName: null,
      distanceMeters: null,
      geofenceRadiusMeters: null,
      reason: 'No circular geofence coordinates configured for employee locations.',
      identityDisclaimer: GPS_IDENTITY_DISCLAIMER,
    };
  }

  // Prefer explicit selected location if present among active fences, otherwise evaluate all
  const orderedFences = preferredLocationId
    ? [
        ...activeFences.filter((f) => f.id === preferredLocationId),
        ...activeFences.filter((f) => f.id !== preferredLocationId),
      ]
    : activeFences;

  const evaluated = orderedFences.map((fence) => {
    const dist = haversineDistanceMeters(
      latitude,
      longitude,
      fence.latitude as number,
      fence.longitude as number,
    );
    const radius = fence.geofenceRadiusMeters as number;
    const maxAcc = fence.maxAccuracyMeters ?? defaultMaxAcc;
    return {
      fence,
      dist,
      radius,
      maxAcc,
      inside: dist <= radius,
    };
  });

  // Sort by preference: inside fence first (closest distance), then closest overall
  evaluated.sort((a, b) => {
    if (a.inside !== b.inside) return a.inside ? -1 : 1;
    if (preferredLocationId) {
      const aPref = a.fence.id === preferredLocationId ? 0 : 1;
      const bPref = b.fence.id === preferredLocationId ? 0 : 1;
      if (aPref !== bPref && a.inside && b.inside) return aPref - bPref;
    }
    return a.dist - b.dist;
  });

  const best = evaluated[0];
  if (!best) {
    return {
      status: 'unverified',
      matchedLocationId: null,
      matchedLocationName: null,
      distanceMeters: null,
      geofenceRadiusMeters: null,
      reason: 'Unable to evaluate geofence candidates.',
      identityDisclaimer: GPS_IDENTITY_DISCLAIMER,
    };
  }

  // Accuracy check before granting 'verified'
  if (
    gpsAccuracyMeters === null ||
    gpsAccuracyMeters === undefined ||
    gpsAccuracyMeters > best.maxAcc
  ) {
    return {
      status: 'inaccurate-location',
      matchedLocationId: best.fence.id,
      matchedLocationName: best.fence.name,
      distanceMeters: best.dist,
      geofenceRadiusMeters: best.radius,
      reason:
        gpsAccuracyMeters == null
          ? `GPS accuracy metric missing (max acceptable ${best.maxAcc}m).`
          : `GPS accuracy ${Math.round(gpsAccuracyMeters)}m exceeds threshold (${best.maxAcc}m).`,
      identityDisclaimer: GPS_IDENTITY_DISCLAIMER,
    };
  }

  if (best.inside) {
    return {
      status: 'verified',
      matchedLocationId: best.fence.id,
      matchedLocationName: best.fence.name,
      distanceMeters: best.dist,
      geofenceRadiusMeters: best.radius,
      reason: `Within circular geofence "${best.fence.name}" (${Math.round(best.dist)}m <= ${best.radius}m).`,
      identityDisclaimer: GPS_IDENTITY_DISCLAIMER,
    };
  }

  return {
    status: 'outside-geofence',
    matchedLocationId: best.fence.id,
    matchedLocationName: best.fence.name,
    distanceMeters: best.dist,
    geofenceRadiusMeters: best.radius,
    reason: `Outside circular geofence "${best.fence.name}" (${Math.round(best.dist)}m > ${best.radius}m).`,
    identityDisclaimer: GPS_IDENTITY_DISCLAIMER,
  };
}
