import { History, Info, ReceiptText, Search } from 'lucide-react';
import { useState } from 'react';
import { MoneyInput, SearchSelect } from './controls';
import { Notice } from './notice';
import { accountName, memberName, money, paymentOrigin } from './presentation';
import { Event, ledger, Store } from './types';
import { fnum, jalaliLabel, monthLabel, parseToman, safeToman } from './utils';
const uuid = () => crypto.randomUUID();

function EventTitle(e: Event, s: Store) {
  switch (e.kind) {
    case 'obligationAdjust':
      return 'تعدیل تعهد ماهانه';
    case 'reversal':
      return 'ابطال سند قبلی';
    case 'purchase':
      return `خرید ${e.category}`;
    case 'deposit':
      return `واریز دنگ ${memberName(s, e.memberId)}`;
    case 'payment':
      return `پرداخت قسط ${ledger(s).byId.get(e.installmentId)?.plan.title || ''}`;
    case 'transfer':
      return 'انتقال وجه';
    case 'waiver':
      return 'بخشودگی بدهی';
    case 'creditMove':
      return 'انتقال اعتبار بین ماه‌ها';
    case 'refund':
      return 'بازپرداخت طلب عضو';
  }
}
function EventDescription(e: Event, s: Store) {
  switch (e.kind) {
    case 'obligationAdjust':
      return 'تعدیل تعهد ماهانه';
    case 'reversal':
      return 'ابطال سند قبلی';
    case 'purchase':
      return paymentOrigin(s, e);
    case 'deposit':
      return `دنگ ${monthLabel(e.period)} · ${e.destinationId ? 'مقصد' : 'مبدأ'} ${accountName(s, e.accountId)}${e.creditOnly ? ' · اعتبار تاریخی بدون ورود وجه' : ''}`;
    case 'payment':
      return paymentOrigin(s, e);
    case 'transfer':
      return `${accountName(s, e.accountId)} ← ${accountName(s, e.destinationId)}`;
    case 'waiver':
      return `${memberName(s, e.memberId)} · ${monthLabel(e.period)}`;
    case 'creditMove':
      return `${memberName(s, e.memberId)} · ${monthLabel(e.sourcePeriod)} ← ${monthLabel(e.targetPeriod)}`;
    case 'refund':
      return `${memberName(s, e.memberId)} · از ${accountName(s, e.accountId || 'fund')}`;
  }
}
export function HistoryView({
  store,
  onReverse,
}: {
  store: Store;
  onReverse: (id: string, reason: string, replacement?: Event) => Promise<void>;
}) {
  const [limit, setLimit] = useState(60);
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all');
  const reversalByOriginal = new Map(
    store.events
      .filter((event): event is Extract<Event, { kind: 'reversal' }> => event.kind === 'reversal')
      .map((event) => [event.originalId, event] as const)
  );
  const mapLabels: Record<string, string> = {
    obligationAdjust: 'تعدیل تعهد',
    cancelled: 'باطل‌شده',
    purchase: 'خرید',
    deposit: 'واریز دنگ',
    payment: 'پرداخت قسط',
    transfer: 'انتقال',
    creditMove: 'انتقال اعتبار',
    waiver: 'بخشودگی',
    refund: 'بازپرداخت',
  };
  const rows = store.events
    .filter((event) => {
      if (event.kind === 'reversal') return false; // Audit evidence remains in SQLite, not a duplicate history row.
      if (
        filter !== 'all' &&
        (filter === 'cancelled' ? !reversalByOriginal.has(event.id) : event.kind !== filter)
      )
        return false;
      if (!query) return true;
      return `${EventTitle(event, store)} ${EventDescription(event, store)} ${event.description || ''} ${reversalByOriginal.has(event.id) ? 'باطل‌شده' : ''}`.includes(
        query
      );
    })
    .slice()
    .reverse();
  const [pending, setPending] = useState<Event | null>(null),
    [pendingAction, setPendingAction] = useState<'cancel' | 'correct'>('cancel'),
    [correctedValue, setCorrectedValue] = useState(''),
    [dialogError, setDialogError] = useState('');
  function confirmReversal(event: Event) {
    setPending(event);
    setPendingAction('cancel');
    setDialogError('');
  }
  function correctAmount(event: Event) {
    if (event.kind === 'reversal') return;
    setPending(event);
    setPendingAction('correct');
    setCorrectedValue(String(event.amount));
    setDialogError('');
  }
  function confirmHistoryChange() {
    if (!pending) return;
    if (pendingAction === 'cancel') {
      void onReverse(pending.id, 'ابطال با تأیید مدیر');
      setPending(null);
      return;
    }
    if (pending.kind === 'reversal') return;
    const amount = parseToman(correctedValue);
    if (!safeToman(amount) || amount === pending.amount) {
      setDialogError('مبلغ جدید باید عددی معتبر و متفاوت با مبلغ فعلی باشد.');
      return;
    }
    void onReverse(pending.id, 'اصلاح مبلغ با تأیید مدیر', { ...pending, id: uuid(), amount });
    setPending(null);
  }
  return (
    <div className="page-block">
      <div className="page-heading">
        <div>
          <h1>تاریخچه مالی</h1>
          <p>تمام اسناد و اصلاحات مالی ثبت‌شده</p>
        </div>
        <span className="count-badge">{fnum(rows.length)} سند</span>
      </div>
      <section className="card">
        <div className="filter-row">
          <div className="searchbox">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(60);
              }}
              placeholder="جست‌وجوی شرح، عضو یا حساب..."
            />
          </div>
          <div className="compact-select">
            <SearchSelect
              label="نوع عملیات"
              value={filter}
              onChange={(value) => {
                setFilter(value);
                setLimit(60);
              }}
              options={[
                { value: 'all', label: 'همه عملیات' },
                ...Object.entries(mapLabels).map(([value, label]) => ({ value, label })),
              ]}
            />
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty-state">
            <History size={34} />
            <strong>سابقه‌ای پیدا نشد</strong>
            <small>تراکنش‌های ثبت‌شده در این صفحه نمایش داده می‌شوند.</small>
          </div>
        ) : (
          <div className="records">
            {rows.slice(0, limit).map((event) => {
              const cancelled = reversalByOriginal.get(event.id);
              return (
                <div
                  className={`record record-kind-${cancelled ? 'reversal' : event.kind} ${cancelled ? 'reversed-record' : ''}`}
                  key={event.id}
                >
                  <div className="record-icon">
                    <ReceiptText size={18} />
                  </div>
                  <div className="record-main">
                    <b>
                      {EventTitle(event, store)}{' '}
                      {cancelled && <span className="cancelled-stamp">باطل‌شده</span>}
                    </b>
                    <small>{EventDescription(event, store)}</small>
                    {event.description && <small>توضیحات: {event.description}</small>}
                    {cancelled && <small>علت ابطال: {cancelled.reason} · بدون اثر در محاسبات</small>}
                  </div>
                  <div className="record-amount">
                    <b>{money(event.amount)}</b>
                    <small>{jalaliLabel(event.date)}</small>
                    {!cancelled && (
                      <button
                        type="button"
                        className="btn btn-outline small-action"
                        onClick={() => confirmReversal(event)}
                      >
                        ابطال
                      </button>
                    )}
                    {!cancelled && (
                      <button
                        type="button"
                        className="btn btn-outline small-action"
                        onClick={() => correctAmount(event)}
                      >
                        اصلاح مبلغ
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {rows.length > limit && (
          <button className="audit-more" onClick={() => setLimit((n) => n + 60)}>
            نمایش بیشتر
          </button>
        )}
      </section>
      <Notice>سند باطل‌شده برای بررسی حفظ می‌شود، اما دیگر در محاسبات اثر ندارد.</Notice>
      {pending && (
        <div
          className="dong-dialog-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPending(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-dialog-title"
            className="dong-dialog"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPending(null);
            }}
          >
            <div className="dong-dialog-heading">
              <Info size={23} />
              <h2 id="history-dialog-title">
                {pendingAction === 'cancel' ? 'تأیید ابطال سند' : 'اصلاح مبلغ ثبت‌شده'}
              </h2>
            </div>
            <p>
              {EventTitle(pending, store)} · {money(pending.amount)}
            </p>
            {pendingAction === 'cancel' ? (
              <p>اثر مالی این سند برداشته می‌شود؛ سابقه آن برای بررسی باقی می‌ماند.</p>
            ) : (
              <>
                <MoneyInput
                  label="مبلغ صحیح به تومان"
                  value={correctedValue}
                  onChange={setCorrectedValue}
                />
                <p>سند فعلی باطل می‌شود و سند اصلاح‌شده جای آن را می‌گیرد.</p>
              </>
            )}
            {dialogError && (
              <p className="dong-dialog-error" role="alert">
                {dialogError}
              </p>
            )}
            <div className="dong-dialog-actions">
              <button
                type="button"
                autoFocus
                className="btn btn-outline"
                onClick={() => setPending(null)}
              >
                انصراف
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmHistoryChange}>
                {pendingAction === 'cancel' ? 'ابطال سند' : 'ثبت اصلاح'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
