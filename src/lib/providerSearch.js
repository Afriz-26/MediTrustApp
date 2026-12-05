// Search helpers for the patient "Find doctors" and "Pharmacies" screens.
// A typed name is matched word by word against MediTrust's own onboarded providers first (instant, no internet needed).
// The public OpenStreetMap results are only a fallback for people who are not on MediTrust yet.
import { useEffect, useState } from 'react';

const strip = (s) => String(s || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9\u0c00-\u0c7f\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export const normalize = strip;

// Titles people type in front of a name. "Dr Ravi" must still find "Ravi Kumar".
const HONORIFICS = new Set(['dr', 'doctor', 'mr', 'mrs', 'ms', 'sri', 'smt']);

export function tokenize(query) {
  return strip(query).split(' ').filter((t) => t && !HONORIFICS.has(t));
}

// Specialty words people type, and the speciality they mean.
const SPEC_ALIASES = {
  general: 'general_physician', physician: 'general_physician', gp: 'general_physician', medicine: 'general_physician',
  cardio: 'cardiologist', cardiologist: 'cardiologist', heart: 'cardiologist',
  derma: 'dermatologist', dermatologist: 'dermatologist', skin: 'dermatologist',
  neuro: 'neurologist', neurologist: 'neurologist', brain: 'neurologist', nerve: 'neurologist',
  ortho: 'orthopedic', orthopedic: 'orthopedic', orthopaedic: 'orthopedic', bone: 'orthopedic', joint: 'orthopedic',
  pediatric: 'pediatrician', pediatrician: 'pediatrician', child: 'pediatrician', kids: 'pediatrician',
  psych: 'psychiatrist', psychiatrist: 'psychiatrist', mental: 'psychiatrist',
  gyno: 'gynecologist', gynecologist: 'gynecologist', gynaecologist: 'gynecologist', women: 'gynecologist',
  ophthal: 'ophthalmologist', ophthalmologist: 'ophthalmologist', eye: 'ophthalmologist',
  dental: 'dentist', dentist: 'dentist', teeth: 'dentist',
  ent: 'ent', ear: 'ent', nose: 'ent', throat: 'ent',
};

// A typed word counts as a speciality only if it IS that word (or starts like a long one, e.g. "cardiologists").
// Never "contains": a name like "Vincent" must not be read as the speciality "ent".
function specialityOf(token) {
  if (SPEC_ALIASES[token]) return SPEC_ALIASES[token];
  if (token.length >= 4) {
    const key = Object.keys(SPEC_ALIASES).find((k) => k.length >= 5 && (token.startsWith(k) || k.startsWith(token)));
    if (key) return SPEC_ALIASES[key];
  }
  return null;
}

// Every typed word must match the doctor's name, clinic, area or speciality.
export function doctorMatches(doctor, query, specLabels = {}) {
  const tokens = tokenize(query);
  if (!tokens.length) return true;
  const place = strip([doctor.name, doctor.hospital_name, doctor.hospital_address, doctor.city, doctor.state].join(' '));
  const spec = strip([specLabels[doctor.specialization] || '', doctor.specialization || ''].join(' '));
  return tokens.every((t) => place.includes(t) || spec.includes(t) || (specialityOf(t) && specialityOf(t) === doctor.specialization));
}

export function pharmacyMatches(pharmacy, query) {
  const tokens = tokenize(query);
  if (!tokens.length) return true;
  const hay = strip([pharmacy.name, pharmacy.owner_name, pharmacy.city, pharmacy.state, pharmacy.address].join(' '));
  return tokens.every((t) => hay.includes(t));
}

// For OpenStreetMap and directory entries: name, speciality, address.
export function placeMatches(place, query) {
  const tokens = tokenize(query);
  if (!tokens.length) return true;
  const hay = strip([place.name, place.osm_name, place.specialization, place.speciality, place.facility_name, place.osm_address, place.address, place.city].join(' '));
  return tokens.every((t) => hay.includes(t));
}

// Is this public map listing probably the same place as one of our onboarded partners?
export function isSamePartner(place, partners, distanceKm) {
  const name = strip(place.osm_name || place.name);
  return partners.some((p) => {
    const names = [p.name, p.altName].map(strip).filter(Boolean);
    const close = p.lat != null && p.lng != null && place.lat != null && place.lng != null
      && distanceKm(place.lat, place.lng, p.lat, p.lng) < 0.1;
    return (name && names.includes(name)) || (close && names.some((n) => n && (name.includes(n) || n.includes(name))));
  });
}

// Waits until the person stops typing, so the slow public map is not started for every letter.
export function useDebounced(value, delay = 600) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}
