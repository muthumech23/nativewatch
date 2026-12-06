export type TabId = 'home' | 'scanner' | 'guide' | 'log' | 'about' | 'contact' | 'account' | 'admin' | 'signin' | 'terms' | 'privacy';

export type LocationSource = 'gps' | 'preset' | 'default';

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracy?: number;
  source: LocationSource;
  label: string;
}

export interface PlantNetMatch {
  scientificName: string;
  commonName: string;
  family?: string;
  /** 0–1 */
  score: number;
}

export interface IdentifyResult {
  /** live = real Pl@ntNet response; demo = offline simulation */
  mode: 'live' | 'demo';
  reason?: string;
  best: PlantNetMatch;
  alternatives: PlantNetMatch[];
  /** Set when the server saved this scan to the signed-in person's account. */
  saved?: { scanId: string; registryStatus: RegistryStatus; speciesId: string | null };
}

export type ThreatTier = 1 | 2 | 3;

export interface NativePlant {
  id: string;
  scientificName: string;
  commonName: string;
  form: 'Shrub' | 'Small tree' | 'Perennial' | 'Groundcover' | 'Vine' | 'Grass / sedge';
  sun: string;
  soil: string;
  benefits: string;
}

export interface InvasiveEntry {
  id: string;
  scientificName: string;
  synonyms?: string[];
  commonName: string;
  family: string;
  tier: ThreatTier;
  habitat: string;
  origin: string;
  introduced: string;
  impact: string[];
  identification: string;
  bestTiming: string;
  eradication: string[];
  disposal: string;
  safety?: string;
  replacements: string[];
}

export type RegistryStatus = 'invasive' | 'native' | 'unlisted';

export interface RegistryCheck {
  status: RegistryStatus;
  invasive?: InvasiveEntry;
  native?: NativePlant;
}

export type ScanSource = 'camera' | 'upload' | 'specimen';

export interface ScanRecord {
  id: string;
  timestamp: string;
  source: ScanSource;
  specimenId?: string;
  thumbnail?: string;
  location: GeoPoint;
  identify: IdentifyResult;
  registry: RegistryCheck;
}

export type Density = 'Single Plant' | 'Scattered Patch' | 'Dense Monoculture';

export interface EddmapsReceipt {
  id: string;
  submittedAt: string;
  observedAt: string;
  observer: string;
  lat: number;
  lng: number;
  locationLabel: string;
  county: string;
  scientificName: string;
  commonName: string;
  density: Density;
  confidence: number;
  identificationMode: 'live' | 'demo';
  notes: string;
  scanId: string;
}
