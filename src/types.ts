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
  form: string;
  sun: string;
  soil: string;
  benefits: string;
  /** How to look after it once planted. */
  maintenance?: string;
}

export interface County {
  id: string;
  name: string;
  state: string;
  active: boolean;
  /** starter = copied from another county and still awaiting that county's review. */
  listStatus: 'verified' | 'starter';
  eddmapsUrl: string | null;
  note: string;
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
  /** How it spreads. */
  spread?: string;
  /** Why people planted it / apparent benefits, shown for balance. */
  pros?: string[];
  /** Downsides for people, property and the economy. */
  cons?: string[];
  /** How replacing it with natives helps biodiversity. */
  biodiversity?: string;
  sources?: string[];
  /** Only approved content is shown to the public. */
  contentStatus?: 'draft' | 'approved';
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
  /** Set when the person confirms they filed it on EDDMapS. */
  filedAt?: string;
}
