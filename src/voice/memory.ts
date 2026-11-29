// A short memory of the conversation (spec: understanding v2): the last medicine and customer that something was done
// or asked about, so "इसे ऑर्डर बुक में डाल दो" and "Order book में add करो" right after "Zincovit कितना है?" mean
// Zincovit. Cleared when the panel closes.
import type { Intent } from '../domain/intents';
import { matchName } from '../domain/match';
import type { Customer, Medicine } from '../domain/types';

let medicine: Medicine | null = null;
let customer: string | null = null;

/** Remembers what an intent that ran was about; customers by their name on the shop's list. */
export function remember(i: Intent, customers: Customer[]): void {
  if (i.type === 'many') { i.intents.forEach((x) => remember(x, customers)); return; }
  if (i.type === 'bill.add' && i.items.length) medicine = i.items[i.items.length - 1].medicine;
  if ('medicine' in i && i.medicine && typeof i.medicine === 'object' && 'id' in i.medicine) medicine = i.medicine as Medicine;
  if ('customerName' in i && typeof i.customerName === 'string' && i.customerName) {
    const c = matchName(i.customerName, customers);
    if (c) customer = customers.find((x) => x.id === c.id)?.name ?? customer;
  }
}
export function recall(): { medicine: Medicine | null; customer: string | null } { return { medicine, customer }; }
export function forget(): void { medicine = null; customer = null; }
