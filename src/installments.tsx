import { CalendarClock, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SearchSelect } from './controls';
import { memberName, money, paymentOrigin } from './presentation';
import { ledger, type Payment, type Store } from './types';
import { currentIso, digitsToEnglish, fnum, jalaliLabel, monthLabel } from './utils';

export function PaymentHistory({ store, items }: { store: Store; items: Payment[] }) {
  if (!items.length) return null;
  return (
    <details className="receipts">
      <summary>ریز پرداخت‌ها ({fnum(items.length)})</summary>
      {items.map((e) => (
        <div key={e.id}>
          <span>
            {jalaliLabel(e.date)} · {paymentOrigin(store, e)}
          </span>
          <b>{money(e.amount)}</b>
        </div>
      ))}
    </details>
  );
}
type Row = ReturnType<typeof ledger>['installments'][number];
const normalize = (value: string) =>
  digitsToEnglish(value)
    .replace(/[ي]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\s\u200c]/g, '')
    .toLowerCase();
export function InstallmentsView({
  store,
  period,
  onPeriod,
  onPay,
  onNew,
}: {
  store: Store;
  period: string;
  onPeriod: (p: string) => void;
  onPay: (id: string) => void;
  onNew: () => void;
}) {
  const [query, setQuery] = useState(''),
    [paid, setPaid] = useState(false),
    [owner, setOwner] = useState(''),
    [all, setAll] = useState(false),
    [late, setLate] = useState(false);
  const today = currentIso();
  const rows = ledger(store).installments;
  const months = [...new Set([period, ...rows.map((r) => r.month)])].sort();
  const owners = new Set(rows.map((r) => r.plan.creditOwnerId));
  const matching = useMemo(() => {
    const q = normalize(query);
    return rows.filter(
      (r) =>
        (all || r.month === period) &&
        (!owner || owner === r.plan.creditOwnerId) &&
        (!q ||
          normalize(
            [r.plan.title, r.plan.provider, memberName(store, r.plan.creditOwnerId)].join(' ')
          ).includes(q))
    );
  }, [rows, owner, period, all, query, store]);
  const open = matching.filter((r) => r.remaining > 0),
    settled = matching.filter((r) => r.remaining === 0);
  const past = open.filter((r) => r.dueDate < today);
  const visible = paid ? settled : late ? past : open;
  const groups = new Map<string, Map<string, Row[]>>();
  for (const row of visible) {
    const byOwner = groups.get(row.month) ?? new Map<string, Row[]>();
    const id = row.plan.creditOwnerId,
      list = byOwner.get(id) ?? [];
    list.push(row);
    byOwner.set(id, list);
    groups.set(row.month, byOwner);
  }
  const sum = (list: Row[]) => list.reduce((n, r) => n + (paid ? r.amount : r.remaining), 0);
  function reset() {
    setAll(true);
    setOwner('');
    setQuery('');
    setLate(false);
  }
  return (
    <div className="page-block debts">
      <div className="book-head">
        <div>
          <h1>اقساط</h1>
          <small>بر اساس ماه سررسید و صاحب اعتبار</small>
        </div>
        <button className="btn btn-primary" onClick={onNew}>
          <Plus size={16} /> قرارداد جدید
        </button>
      </div>
      <section className="card">
        <div className="switches" role="group" aria-label="وضعیت اقساط">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={paid === value}
              onClick={() => {
                setPaid(value);
                setLate(false);
              }}
            >
              {value ? 'تسویه‌شده' : 'باقی‌مانده'} · {fnum(value ? settled.length : open.length)}
            </button>
          ))}
        </div>
        <div className="book-filters">
          <SearchSelect
            label="ماه سررسید"
            value={all ? '' : period}
            onChange={(v) => {
              setAll(!v);
              if (v) onPeriod(v);
            }}
            options={[
              { value: '', label: 'همه ماه‌ها' },
              ...months.map((p) => ({ value: p, label: monthLabel(p) })),
            ]}
          />
          <SearchSelect
            label="صاحب اعتبار"
            value={owner}
            onChange={setOwner}
            options={[
              { value: '', label: 'همه اعضا' },
              ...store.members
                .filter((m) => owners.has(m.id))
                .map((m) => ({ value: m.id, label: m.name })),
            ]}
          />
        </div>
        <div className="searchbox">
          <Search size={17} />
          <input
            aria-label="جست‌وجوی اقساط"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="کالا، سرویس یا نام عضو"
          />
        </div>
        <div className="book-total">
          <div>
            <small>{paid ? 'جمع تسویه‌شده' : late ? 'مانده معوق' : 'مانده قابل پرداخت'}</small>
            <strong>{money(sum(visible))}</strong>
          </div>
          {!paid && (
            <button className="late" aria-pressed={late} onClick={() => setLate(!late)}>
              {late ? 'همه اقساط باز' : fnum(past.length) + ' معوق'}
            </button>
          )}
        </div>
      </section>
      {!visible.length && (
        <section className="card empty-state">
          <CalendarClock />
          <strong>با این انتخاب قسطی وجود ندارد</strong>
          <button className="text-action" onClick={reset}>
            نمایش همه ماه‌ها و اعضا
          </button>
        </section>
      )}
      {Array.from(groups, ([month, byOwner]) => (
        <section className="card book-month" key={month}>
          <h2>{monthLabel(month)}</h2>
          {Array.from(byOwner, ([id, items]) => (
            <div className="owner-group" key={id}>
              <div className="owner-caption">
                <b>{memberName(store, id)}</b>
                <span>{money(sum(items))}</span>
              </div>
              {items.map((r) => (
                <article key={r.id} className="due-item">
                  <div>
                    <strong>{r.plan.title}</strong>
                    <b>{money(paid ? r.amount : r.remaining)}</b>
                  </div>
                  <small>
                    {r.plan.provider} · قسط {fnum(r.index)} از {fnum(r.plan.installments.length)} ·{' '}
                    {jalaliLabel(r.dueDate)}
                  </small>
                  <div>
                    <span className={paid ? 'positive' : r.dueDate < today ? 'negative' : ''}>
                      {paid
                        ? 'تسویه‌شده'
                        : r.dueDate < today
                          ? 'معوق'
                          : r.dueDate === today
                            ? 'سررسید امروز'
                            : 'مانده'}
                      {!paid && r.paid > 0
                        ? ' · پرداخت ' + money(r.paid) + ' از ' + money(r.amount)
                        : ''}
                    </span>
                    {!paid && (
                      <button
                        className="btn btn-primary installment-pay-direct"
                        onClick={() => onPay(r.id)}
                      >
                        پرداخت این قسط
                      </button>
                    )}
                  </div>
                  <PaymentHistory store={store} items={r.payments} />
                </article>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
