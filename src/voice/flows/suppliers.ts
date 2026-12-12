// The supplier account by voice: a bill from a supplier, a payment to one, and what is owed.

import { supplierBalance, supplierSummary } from '../../domain/suppliers';
import type { Supplier } from '../../domain/types';
import * as store from '../../store/store';
import { getRole } from '../../data/profile';
import { canDo } from '../../domain/roles';
import { L, money, reply } from '../say';
import type { Reply } from '../say';
import { confirm } from '../conversation';

const supplierCalled = (n: string): Supplier | undefined => store.getState().suppliers.find((x) => x.name === n);
const owedNow = (id: string) => supplierBalance(id, store.getState().supplierLedger ?? []);

/** "Lakshmi Traders को अब ₹3,400 देने हैं" / settled / paid ahead. */
function standing(sp: Supplier): [string, string] {
  const b = owedNow(sp.id);
  if (b > 0) return [`${sp.name} को अब ${money(b)} देने हैं।`, `You now owe ${sp.name} ${money(b)}.`];
  if (b < 0) return [`${sp.name} के पास आपके ${money(-b)} ज़्यादा गए हैं।`, `You have paid ${sp.name} ${money(-b)} more than their bills.`];
  return [`${sp.name} का हिसाब बराबर है।`, `${sp.name} is settled.`];
}

/** Asked before writing, like customer credit. A payment more than what is owed says so in the question. */
export function supplierEntry(kind: 'bill' | 'pay', supplierName: string, amt: number): Reply {
  const sp = supplierCalled(supplierName);
  if (!sp) return reply('यह सप्लायर नहीं मिला।', 'That supplier was not found.');
  const spot = { kind: 'supplier' as const, id: sp.id };
  const staffPays = () => kind === 'pay' && !canDo(getRole(), 'supplier.pay');
  const ownersJob = () => reply(`सप्लायर को पैसे देना मालिक का काम है, मालिक के व्यू में लिखिए। ${standing(sp)[0]}`, `Paying a supplier is the owner's job: switch to Owner to record it. ${standing(sp)[1]}`, { nav: 'suppliers', spot });
  if (staffPays()) return ownersJob();
  return confirm(
    () => {
      if (kind === 'bill') return L(`सप्लायर ${sp.name} का ${money(amt)} का बिल, लिख दूं?`, `Record a ${money(amt)} bill from supplier ${sp.name}?`);
      const due = owedNow(sp.id);
      if (amt > Math.max(0, due)) return L(`${sp.name} को सिर्फ ${money(Math.max(0, due))} देने बाकी हैं, यह ${money(amt - Math.max(0, due))} ज़्यादा है। फिर भी सप्लायर को ${money(amt)} दिए लिख दूं?`,
        `Only ${money(Math.max(0, due))} is owed to ${sp.name}; this is ${money(amt - Math.max(0, due))} more. Record ${money(amt)} paid to the supplier anyway?`);
      return L(`सप्लायर ${sp.name} को ${money(amt)} दिए, लिख दूं?`, `Record ${money(amt)} paid to supplier ${sp.name}?`);
    },
    () => {
      // Asked as Owner, answered after switching to Staff: still the Owner's.
      if (staffPays()) return ownersJob();
      store.addSupplierEntry(sp.id, kind === 'bill' ? amt : -amt);
      const [hi, en] = standing(sp);
      return reply(`लिख दिया। ${hi}`, `Done. ${en}`, { nav: 'suppliers', spot });
    },
    () => reply('ठीक है, नहीं लिखा।', 'OK, not recorded.'),
  );
}

/** An amount with neither "paid" nor "bill": which one, as two buttons. Nothing is written. */
export function supplierWhich(supplierName: string, amt: number): Reply {
  return reply(`सप्लायर ${supplierName}, ${money(amt)}: बिल आया, या आपने दिए?`, `Supplier ${supplierName}, ${money(amt)}: a bill from them, or a payment you made?`, {
    buttons: [
      { label: L('बिल आया', 'Bill came'), intent: { type: 'supplier.bill', supplierName, amount: amt } },
      { label: L('पैसे दिए', 'Paid them'), intent: { type: 'supplier.pay', supplierName, amount: amt } },
    ],
  });
}

const dateText = (at: number) => new Date(at).toLocaleDateString(L('hi-IN', 'en-IN'), { day: 'numeric', month: 'short' });

/** What is owed to one supplier, or to each, with a small table, on the Suppliers screen. */
export function supplierAnswer(supplierName: string | null): Reply {
  const s = store.getState();
  if (supplierName) {
    const sp = supplierCalled(supplierName);
    if (!sp) return reply('यह सप्लायर नहीं मिला।', 'That supplier was not found.', { nav: 'suppliers' });
    const x = supplierSummary(s, sp.id);
    const [hi, en] = standing(sp);
    const open = x.orders.filter((o) => o.status !== 'received').length;
    const rows = [
      { name: L('कुल बिल', 'Bills'), detail: money(x.billed) },
      { name: L('दिए', 'Paid'), detail: money(x.paid) },
      { name: L('बाकी', 'Owed'), detail: money(x.owed) },
      ...(x.sent[0] ? [{ name: L('आखिरी माल', 'Last delivery'), detail: dateText(x.sent[0].receivedAt) }] : []),
      { name: L('खुले ऑर्डर', 'Open orders'), detail: String(open) },
    ];
    return reply(hi, en, { nav: 'suppliers', spot: { kind: 'supplier', id: sp.id }, card: { kind: 'list', title: sp.name, rows } });
  }
  const each = s.suppliers.map((sp) => ({ sp, owed: owedNow(sp.id) })).sort((a, b) => b.owed - a.owed);
  const total = each.reduce((n, x) => n + Math.max(0, x.owed), 0);
  const owing = each.filter((x) => x.owed > 0);
  const named = owing.slice(0, 3).map((x) => `${x.sp.name} ${money(x.owed)}`).join(', ');
  const card = { kind: 'list' as const, title: L('सप्लायरों का हिसाब', 'Owed to suppliers'), rows: each.map((x) => ({ name: x.sp.name, detail: money(x.owed) })) };
  if (!total) return reply('किसी सप्लायर का कुछ बाकी नहीं है।', 'Nothing is owed to any supplier.', { nav: 'suppliers', card });
  return reply(`सप्लायरों को कुल ${money(total)} देने हैं: ${named}।`, `You owe suppliers ${money(total)} in all: ${named}.`, { nav: 'suppliers', card });
}
