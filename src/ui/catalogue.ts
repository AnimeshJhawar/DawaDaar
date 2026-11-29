import { getState } from '../store/store';
import { findReal } from '../voice/catalogueLoader';

/** The medicine catalogue for a spoken or typed line, skipping the shop's own customer and supplier names. */
export const catalogueFor = (text: string, named = false) => {
  const s = getState();
  return findReal(text, [...s.customers.map((c) => c.name), ...s.suppliers.map((x) => x.name)], fetch, named);
};
