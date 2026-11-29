import { useAppState } from '../../store/store';
import { AddMedicine } from '../bill/AddMedicine';
import { Invoice } from '../bill/Invoice';
import { TodayBills } from '../bill/TodayBills';
import { useUI } from '../ui';

/** The bill screen: the open bill as an invoice, the medicine search beside it (above it on a phone), today's bills below. */
export default function Bill() {
  const s = useAppState((x) => x);
  const ui = useUI();
  return (
    <div className="space-y-5">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="xl:sticky xl:top-4 xl:col-start-2 xl:row-start-1"><AddMedicine s={s} tapList={ui.tapList} /></div>
        <div className="min-w-0 xl:col-start-1 xl:row-start-1"><Invoice s={s} /></div>
      </div>
      <TodayBills s={s} />
    </div>
  );
}
