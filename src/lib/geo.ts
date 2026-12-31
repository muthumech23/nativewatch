import { Capacitor } from '@capacitor/core';
import { Geolocation, type Position } from '@capacitor/geolocation';
import type { GeoPoint } from '../types';

/** Used until GPS gives a fix: Libertyville, near the middle of Lake County, IL. */
export const DEFAULT_LOCATION: GeoPoint = {
  lat: 42.2831,
  lng: -87.9531,
  source: 'default',
  label: 'Lake County, IL (county center)',
};

/** Approximate coordinates for quick manual selection. */
export const PRESET_LOCATIONS: GeoPoint[] = [
  DEFAULT_LOCATION,
  { lat: 42.1663, lng: -87.9631, source: 'preset', label: 'Buffalo Grove, IL (village center)' },
  { lat: 42.1712, lng: -88.0079, source: 'preset', label: 'Buffalo Creek Forest Preserve' },
  { lat: 42.1648, lng: -87.9795, source: 'preset', label: 'Mike Rylko Community Park' },
  { lat: 42.1893, lng: -87.9566, source: 'preset', label: 'Aptakisic Creek corridor' },
  { lat: 41.8781, lng: -87.6298, source: 'preset', label: 'Chicago, Cook County (the Loop)' },
  { lat: 42.0089, lng: -87.9928, source: 'preset', label: 'Busse Woods, Cook County (approx.)' },
  { lat: 41.6650, lng: -87.8650, source: 'preset', label: 'Palos Forest Preserves, Cook County (approx.)' },
];

export function formatLat(lat: number): string {
  return `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}`;
}
export function formatLng(lng: number): string {
  return `${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`;
}
export function formatCoords(p: { lat: number; lng: number }): string {
  return `${formatLat(p.lat)}, ${formatLng(p.lng)}`;
}

export type GpsStatus = 'idle' | 'locating' | 'locked' | 'denied' | 'unavailable';

const GPS_OPTIONS = { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 };
const toPoint = (pos: Position | GeolocationPosition): GeoPoint => ({
  lat: pos.coords.latitude,
  lng: pos.coords.longitude,
  accuracy: pos.coords.accuracy,
  source: 'gps',
  label: 'Device GPS fix',
});

export function requestGps(): Promise<GeoPoint> {
  // Phone apps ask through the native plugin: the web view's own request adds a second prompt that names "localhost".
  if (Capacitor.isNativePlatform()) {
    return Geolocation.getCurrentPosition(GPS_OPTIONS).then(toPoint, (e: { code?: string }) => {
      // 0003 = permission refused, 0008 = blocked by the phone's restrictions
      throw new Error(/GLOC-000[38]$/.test(e?.code ?? '') ? 'denied' : 'unavailable');
    });
  }
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('unavailable'));
      return;
    }
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(toPoint(pos)),
        (err) => reject(new Error(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable')),
        GPS_OPTIONS,
      );
    } catch {
      reject(new Error('unavailable'));
    }
  });
}
