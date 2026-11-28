export type Lang = 'hi' | 'en';
export type Unit = 'strip' | 'bottle' | 'tube';
export type SaleUnit = 'strip' | 'tablet' | 'piece';
export type Screen = 'home' | 'bill' | 'stock' | 'orders' | 'udhaar' | 'insights' | 'more' | 'customer';

export interface Medicine {
  id: string;
  name: string;
  nameHi: string;
  salt: string;
  unit: Unit;
  /** Tablets per strip for strip medicines; 1 for bottles and tubes. */
  packSize: number;
  /** MRP per strip or piece, inclusive of taxes. */
  mrp: number;
  /** In strips or pieces. */
  reorderLevel: number;
  defaultSupplierId: string | null;
  /** Words that tell look-alikes apart (650, 10, LC). */
  variant: string[];
  /** Spoken name words in Latin and Devanagari, including the salt. */
  base: string[];
}
