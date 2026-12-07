import type { PlantNetMatch } from '../types';
import rhamnusPhoto from '../assets/specimens/rhamnus.jpg';
import alliariaPhoto from '../assets/specimens/alliaria.jpg';
import lythrumPhoto from '../assets/specimens/lythrum.jpg';
import echinaceaPhoto from '../assets/specimens/echinacea.jpg';

export type SpecimenId = 'rhamnus' | 'alliaria' | 'lythrum' | 'echinacea';

export interface FieldSpecimen {
  id: SpecimenId;
  scientificName: string;
  commonName: string;
  family: string;
  role: 'Invasive' | 'Native Control';
  /** Real field photograph (bundled into the app). */
  photo: string;
  /** Photo credit, shown on screen to meet the Creative Commons attribution terms. */
  photoCredit: string;
  /** Simulated Pl@ntNet response for offline field testing. */
  best: PlantNetMatch;
  alternatives: PlantNetMatch[];
}

export const FIELD_SPECIMENS: FieldSpecimen[] = [
  {
    id: 'rhamnus',
    photo: rhamnusPhoto,
    photoCredit: 'Krzysztof Ziarnek, Kenraiz (CC BY-SA 4.0)',
    scientificName: 'Rhamnus cathartica',
    commonName: 'Common Buckthorn',
    family: 'Rhamnaceae',
    role: 'Invasive',
    best: { scientificName: 'Rhamnus cathartica', commonName: 'Common Buckthorn', family: 'Rhamnaceae', score: 0.924 },
    alternatives: [
      { scientificName: 'Frangula alnus', commonName: 'Glossy Buckthorn', family: 'Rhamnaceae', score: 0.041 },
      { scientificName: 'Prunus virginiana', commonName: 'Chokecherry', family: 'Rosaceae', score: 0.012 },
    ],
  },
  {
    id: 'alliaria',
    photo: alliariaPhoto,
    photoCredit: 'Robert Flogaus-Faust (CC BY 4.0)',
    scientificName: 'Alliaria petiolata',
    commonName: 'Garlic Mustard',
    family: 'Brassicaceae',
    role: 'Invasive',
    best: { scientificName: 'Alliaria petiolata', commonName: 'Garlic Mustard', family: 'Brassicaceae', score: 0.887 },
    alternatives: [
      { scientificName: 'Cardamine concatenata', commonName: 'Cutleaf Toothwort', family: 'Brassicaceae', score: 0.038 },
      { scientificName: 'Viola sororia', commonName: 'Common Blue Violet', family: 'Violaceae', score: 0.021 },
    ],
  },
  {
    id: 'lythrum',
    photo: lythrumPhoto,
    photoCredit: 'Robert Flogaus-Faust (CC BY 4.0)',
    scientificName: 'Lythrum salicaria',
    commonName: 'Purple Loosestrife',
    family: 'Lythraceae',
    role: 'Invasive',
    best: { scientificName: 'Lythrum salicaria', commonName: 'Purple Loosestrife', family: 'Lythraceae', score: 0.941 },
    alternatives: [
      { scientificName: 'Liatris spicata', commonName: 'Dense Blazing Star', family: 'Asteraceae', score: 0.027 },
      { scientificName: 'Verbena hastata', commonName: 'Blue Vervain', family: 'Verbenaceae', score: 0.014 },
    ],
  },
  {
    id: 'echinacea',
    photo: echinaceaPhoto,
    photoCredit: 'Krzysztof Golik (CC BY-SA 4.0)',
    scientificName: 'Echinacea purpurea',
    commonName: 'Purple Coneflower',
    family: 'Asteraceae',
    role: 'Native Control',
    best: { scientificName: 'Echinacea purpurea', commonName: 'Purple Coneflower', family: 'Asteraceae', score: 0.963 },
    alternatives: [
      { scientificName: 'Echinacea pallida', commonName: 'Pale Purple Coneflower', family: 'Asteraceae', score: 0.022 },
      { scientificName: 'Rudbeckia hirta', commonName: 'Black-eyed Susan', family: 'Asteraceae', score: 0.006 },
    ],
  },
];

export function getSpecimen(id: string | undefined): FieldSpecimen | undefined {
  return FIELD_SPECIMENS.find((s) => s.id === id);
}
