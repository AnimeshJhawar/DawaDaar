import type { Medicine } from '../src/domain/types';

const m = (id: string, name: string, nameHi: string, salt: string, base: string[], variant: string[], packSize = 15, mrp = 30): Medicine => ({
  id, name, nameHi, salt, unit: 'strip', packSize, mrp, reorderLevel: 5, defaultSupplierId: null, base, variant,
});

export const MEDS: Medicine[] = [
  m('dolo650', 'Dolo 650', 'डोलो 650', 'paracetamol', ['dolo', 'डोलो', 'paracetamol', 'पेरासिटामोल'], ['650']),
  m('crocin', 'Crocin Advance', 'क्रोसिन एडवांस', 'paracetamol', ['crocin', 'क्रोसिन', 'paracetamol', 'पेरासिटामोल'], ['advance', 'एडवांस']),
  m('montair10', 'Montair 10', 'मोंटेयर 10', 'montelukast', ['montair', 'मोंटेयर'], ['10', 'das', 'दस', 'ten']),
  m('montairlc', 'Montair LC', 'मोंटेयर एलसी', 'montelukast levocetirizine', ['montair', 'मोंटेयर'], ['lc', 'एलसी', 'elsi']),
  m('telma40', 'Telma 40', 'टेल्मा 40', 'telmisartan', ['telma', 'टेल्मा'], ['40']),
  m('pantocid', 'Pantocid 40', 'पैंटोसिड 40', 'pantoprazole', ['pantocid', 'पैंटोसिड'], ['40']),
  m('combiflam', 'Combiflam', 'कॉम्बिफ्लेम', 'ibuprofen paracetamol', ['combiflam', 'कॉम्बिफ्लेम'], [], 20),
  { ...m('benadryl', 'Benadryl Syrup', 'बेनाड्रिल सिरप', 'diphenhydramine', ['benadryl', 'बेनाड्रिल'], [], 1, 120), unit: 'bottle' },
];
export const med = (id: string) => MEDS.find((x) => x.id === id)!;
