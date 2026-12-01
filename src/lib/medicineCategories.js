// Browse-by-category for the medicine list, in Telugu and English.
// This only groups medicines so people can find the NAME of something they already know they need.
// It is not advice on what to take. Medicines that are not matched go under "Other".
//
// Telugu labels: please have a Telugu-speaking friend or a doctor read them once before launch.

export const MEDICINE_CATEGORIES = [
  { id: 'fever_pain', en: 'Fever & pain relief', te: 'జ్వరం & నొప్పి నివారణ', match: ['paracetamol', 'ibuprofen', 'iburophen', 'diclofenac', 'aceclofenac'] },
  { id: 'cold_cough', en: 'Cold, cough & allergy', te: 'జలుబు, దగ్గు & అలర్జీ', match: ['cetirizine', 'levocetirizine', 'montelukast', 'ambroxol', 'salbutamol'] },
  { id: 'stomach', en: 'Stomach & digestion', te: 'కడుపు & జీర్ణం', match: ['antacid', 'aluminium', 'omeprazole', 'pantoprazole', 'rabeprazole', 'domperidone', 'ondansetron', 'loperamide', 'oral rehydration'] },
  { id: 'infection', en: 'Infection medicines', te: 'ఇన్ఫెక్షన్ మందులు', match: ['amoxicillin', 'azithromycin', 'cefixime', 'cefpodoxime', 'ciprofloxacin', 'doxycycline', 'ofloxacin', 'metronidazole', 'fluconazole', 'albendazole'] },
  { id: 'heart_bp', en: 'Heart, BP & cholesterol', te: 'గుండె, బీపీ & కొలెస్ట్రాల్', match: ['amlodipine', 'atenolol', 'metoprolol', 'losartan', 'telmisartan', 'atorvastatin', 'rosuvastatin', 'aspirin', 'clopidogrel'] },
  { id: 'sugar_thyroid', en: 'Sugar & thyroid', te: 'షుగర్ & థైరాయిడ్', match: ['metformin', 'glimepiride', 'levothyroxine'] },
  { id: 'vitamins', en: 'Vitamins & supplements', te: 'విటమిన్లు & సప్లిమెంట్లు', match: ['vitamin', 'multivitamin', 'calcium', 'cholecalciferol', 'zinc', 'ascorbic'] },
  { id: 'skin_first_aid', en: 'Skin & first aid', te: 'చర్మం & ప్రథమ చికిత్స', match: ['povidone'] },
];

export const OTHER_CATEGORY = { id: 'other', en: 'Other medicines', te: 'ఇతర మందులు', match: [] };

export function categoryOf(medicine) {
  const text = `${medicine?.name || ''} ${medicine?.generic_name || ''}`.toLowerCase();
  return MEDICINE_CATEGORIES.find((c) => c.match.some((token) => text.includes(token))) || OTHER_CATEGORY;
}

// Returns [{ ...category, items: [...] }] for the categories that actually have medicines.
export function groupByCategory(medicines) {
  const groups = new Map();
  for (const m of medicines) {
    const c = categoryOf(m);
    if (!groups.has(c.id)) groups.set(c.id, { ...c, items: [] });
    groups.get(c.id).items.push(m);
  }
  const order = [...MEDICINE_CATEGORIES, OTHER_CATEGORY].map((c) => c.id);
  return [...groups.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
