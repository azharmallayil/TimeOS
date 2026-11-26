import { describe, expect, it } from 'vitest';
import {
  GPS_IDENTITY_DISCLAIMER,
  evaluateCircularGeofence,
  haversineDistanceMeters,
} from '../index';

describe('Phase 6 Geofencing & Distance Intelligence', () => {
  const hqFence = {
    id: 'loc-hq',
    name: 'HQ Riyadh Tower',
    latitude: 24.7136,
    longitude: 46.6753,
    geofenceRadiusMeters: 150,
    maxAccuracyMeters: 100,
  };

  const projectFence = {
    id: 'loc-site-b',
    name: 'Project Site North',
    latitude: 24.774265,
    longitude: 46.738586,
    geofenceRadiusMeters: 200,
    maxAccuracyMeters: 80,
  };

  it('computes Haversine distance accurately and verifies within circular radius', () => {
    const distSame = haversineDistanceMeters(24.7136, 46.6753, 24.7136, 46.6753);
    expect(distSame).toBe(0);

    const res = evaluateCircularGeofence({
      latitude: 24.7141,
      longitude: 46.6756,
      gpsAccuracyMeters: 18,
      candidates: [hqFence, projectFence],
    });

    expect(res.status).toBe('verified');
    expect(res.matchedLocationId).toBe('loc-hq');
    expect(res.distanceMeters).toBeLessThanOrEqual(150);
    expect(res.identityDisclaimer).toBe(GPS_IDENTITY_DISCLAIMER);
  });

  it('matches secondary authorized project site when employee punches from another location', () => {
    const res = evaluateCircularGeofence({
      latitude: 24.7745,
      longitude: 46.7389,
      gpsAccuracyMeters: 25,
      candidates: [hqFence, projectFence],
    });

    expect(res.status).toBe('verified');
    expect(res.matchedLocationId).toBe('loc-site-b');
  });

  it('distinguishes inaccurate-location when GPS accuracy exceeds threshold even inside fence', () => {
    const res = evaluateCircularGeofence({
      latitude: 24.7137,
      longitude: 46.6754,
      gpsAccuracyMeters: 320,
      candidates: [hqFence],
    });

    expect(res.status).toBe('inaccurate-location');
    expect(res.identityDisclaimer).toBe(GPS_IDENTITY_DISCLAIMER);
  });

  it('distinguishes outside-geofence when coordinates are accurate but outside radius', () => {
    const res = evaluateCircularGeofence({
      latitude: 24.72,
      longitude: 46.68,
      gpsAccuracyMeters: 12,
      candidates: [hqFence],
    });

    expect(res.status).toBe('outside-geofence');
    expect(res.distanceMeters).toBeGreaterThan(150);
  });

  it('marks punches unverified when GPS coordinates or configured geofences are unavailable', () => {
    const noCoords = evaluateCircularGeofence({
      latitude: null,
      longitude: null,
      gpsAccuracyMeters: null,
      candidates: [hqFence],
    });
    expect(noCoords.status).toBe('unverified');

    const noFences = evaluateCircularGeofence({
      latitude: 24.7136,
      longitude: 46.6753,
      gpsAccuracyMeters: 10,
      candidates: [{ ...hqFence, latitude: null, longitude: null, geofenceRadiusMeters: null }],
    });
    expect(noFences.status).toBe('unverified');
  });
});
