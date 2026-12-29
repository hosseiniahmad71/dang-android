import { ArrowRight, ChevronLeft, Info, Search } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import './audit-style.css';
import { SearchSelect } from './controls';
import { periodStatistics, remainingInstallment } from './finance';
import { cashAudit, memberAudit } from './household-audit.mjs';
import { PaymentHistory } from './installments';
import { accountName, money as fmt, memberName, paymentOrigin } from './presentation';
import type { Store } from './types';
import { ledger, periodOf, personalPaymentIds } from './types';
import { fnum, jalaliLabel, monthLabel, offsetMonth } from './utils';

export type AuditSection = 'dues' | 'cash' | 'expenses' | 'member';
function AuditFigure({
  label,
  value,
  description,
  emphasis = false,
}: {
  label: string;
  value: number;
  description?: string;
  emphasis?: boolean;
}) {
  return (
    <div className={'audit-figure' + (emphasis ? ' emphasis' : '')}>
      <span>{label}</span>
      <strong dir="rtl">{fmt(value)}</strong>
      {description && <small>{description}</small>}
    </div>
  );
}
function AuditHeading({
  title,
  description,
  onBack,
}: {
  title: string;
  description: string;
  onBack: () => void;
}) {
  return (
    <div className="audit-view-heading">
      <button className="audit-back" type="button" onClick={onBack}>
        <ArrowRight size={18} /> داشبورد
      </button>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}
function LedgerRow({
  label,
  amount,
  detail,
  date,
  secondary,
}: {
  label: string;
  amount: number;
  detail: string;
  date?: string;
  secondary?: string;
}) {
  return (
    <div className="audit-ledger-row">
      <div className="audit-ledger-title">
        <strong>{label}</strong>
        {date && <small>{jalaliLabel(date)}</small>}
      </div>
      <div className="audit-ledger-bottom">
        <span>{detail}</span>
        <b dir="rtl">{fmt(amount)}</b>
      </div>
      {secondary && <p>{secondary}</p>}
    </div>
  );
}
export function AuditDetailView({
  store,
  period,
  section,
  memberId,
  onBack,
  onMember,
  onPeriod,
}: {
  store: Store;
  period: string;
  section: AuditSection;
  memberId: string;
  onBack: () => void;
  onMember: (id: string) => void;
  onPeriod: (period: string) => void;
}) {
  const [query, setQuery] = useState(''),
    [limit, setLimit] = useState(80);
  const stats = useMemo(() => periodStatistics(store, period), [store, period]);
  const cash = useMemo(() => {
    try {
      return section === 'cash' ? cashAudit(store, period) : null;
    } catch {
      return null;
    }
  }, [store, period, section]);
  const member = store.members.find((x) => x.id === memberId);
  React.useEffect(() => {
    setQuery('');
    setLimit(80);
  }, [section, memberId, period]);
  const personal = useMemo(() => personalPaymentIds(store), [store]);
  type StatementRow = {
    id: string;
    kind: string;
    label: string;
    amount: number;
    date: string;
    period: string;
    affectsPeriod: boolean;
    effect: number;
    cancelled: boolean;
    cancelReason: string;
    description: string;
  };
  const memberAuditResult = useMemo<{ current: StatementRow[] }>(
    () => (section === 'member' ? memberAudit(store, memberId, period, personal) : { current: [] }),
    [store, memberId, period, personal, section]
  );
  const memberStats = stats.memberStats.find((m) => m.id === memberId);
  const eventsById = useMemo(() => new Map(store.events.map((e) => [e.id, e])), [store.events]);
  function paymentDetail(row: StatementRow) {
    const e = eventsById.get(row.id);
    if (!e) return row.description || '';
    const details: string[] = [];
    if (e.kind === 'deposit')
      details.push(
        (e.creditOnly ? 'وصول قبلی، بدون ورود وجه · ' : e.destinationId ? 'واریز به ' : 'واریز از ') +
          accountName(store, e.accountId)
      );
    if (e.kind === 'creditMove')
      details.push('از ' + monthLabel(e.sourcePeriod) + ' به ' + monthLabel(e.targetPeriod));
    if (e.kind === 'transfer')
      details.push(accountName(store, e.accountId) + ' به ' + accountName(store, e.destinationId));
    if (e.kind === 'refund') details.push('از ' + accountName(store, e.accountId || 'fund'));

    if (e.kind === 'purchase' || e.kind === 'payment') {
      details.push(paymentOrigin(store, e));
      if (e.kind === 'purchase') details.push('خرید ' + e.category);
      else {
        const plan = ledger(store).byId.get(e.installmentId)?.plan;
        if (plan) details.push('قسط ' + plan.title + ' · ' + plan.provider);
      }
    }
    if (row.period) details.push('دوره دنگ: ' + monthLabel(row.period));
    if (row.description) details.push(row.description);
    if (row.cancelReason) details.push('علت ابطال: ' + row.cancelReason);
    return details.join(' · ');
  }

  const memberPlans =
    section === 'member'
      ? ledger(store).installments.filter((i) => i.plan.creditOwnerId === memberId && i.month === period)
      : [];
  const breakdown = new Map<string, number>();
  for (const row of memberAuditResult.current) {
    if (!row || row.cancelled || !row.effect || row.kind === 'waiver' || row.kind === 'obligationAdjust')
      continue;
    const e = eventsById.get(row.id);
    const key =
      e?.kind === 'deposit'
        ? e.creditOnly
          ? 'وصول قبلی'
          : 'واریز نقدی'
        : row.kind === 'purchase'
          ? 'خرید شخصی'
          : row.kind === 'payment'
            ? 'قسط با پول شخصی'
            : row.kind === 'refund'
              ? 'بازپرداخت'
              : row.effect > 0
                ? 'انتقال ورودی'
                : 'انتقال خروجی';
    breakdown.set(key, (breakdown.get(key) ?? 0) + row.effect);
  }

  const cashRows = cash
    ? cash.records
        .filter((x) =>
          (
            x.description +
            ' ' +
            accountName(store, x.accountId) +
            ' ' +
            memberName(store, x.memberId) +
            ' ' +
            accountName(store, x.destinationId) +
            ' ' +
            x.kind
          ).includes(query)
        )
        .slice()
        .reverse()
    : [];
  const currentEvents =
    section === 'expenses' ? ledger(store).active.filter((e) => periodOf(e.date) === period) : [];
  const expenses = currentEvents
    .filter((e) => e.kind === 'purchase')
    .map((e) => ({
      id: e.id,
      kind: 'خرید خانه',
      date: e.date,
      amount: e.amount,
      detail:
        e.category +
        ' · ' +
        (e.accountId === 'fund'
          ? 'از صندوق'
          : personal.has(e.id)
            ? 'پرداخت شخصی ' + memberName(store, e.paidById)
            : 'از پول صندوق نزد ' + accountName(store, e.accountId)),
    }));
  if (section === 'expenses')
    for (const p of store.plans)
      for (const i of p.installments)
        if (periodOf(i.dueDate) === period)
          expenses.push({
            id: i.id,
            kind: 'قسط سررسید',
            date: i.dueDate,
            amount: i.amount,
            detail: p.title + ' · ' + p.provider + ' · مانده ' + fmt(remainingInstallment(store, i.id)),
          });
  const filteredExpenses = expenses
    .filter((x) => (x.kind + ' ' + x.detail).includes(query))
    .sort((a, b) => b.date.localeCompare(a.date));
  const memberRows = memberAuditResult.current.filter((x) =>
    (x.label + ' ' + paymentDetail(x) + ' ' + x.id).includes(query)
  );
  const visibleRows =
    section === 'member' ? memberRows : section === 'cash' ? cashRows : filteredExpenses;
  const title =
    section === 'member'
      ? 'حساب شخصی ' + (member?.name || 'عضو')
      : section === 'cash'
        ? 'ریز موجودی و گردش صندوق'
        : section === 'dues'
          ? 'ریز حساب دنگ اعضا'
          : 'ریز هزینه‌های خانه';
  return (
    <div className="page-block audit-view">
      <AuditHeading
        title={title}
        description={'دوره ' + monthLabel(period) + ' · همه اعداد بر اساس اسناد ثبت‌شده محاسبه شده‌اند'}
        onBack={onBack}
      />
      {section === 'cash' && cash && (
        <>
          <section className="card audit-detail-card">
            <h2>منشأ موجودی صندوق</h2>
            <div className="audit-figures">
              <AuditFigure label="مانده افتتاحیه" value={cash.openingBalance} />
              <AuditFigure label="موجودی حساب اصلی" value={cash.mainFund} />
              <AuditFigure label="پول صندوق نزد کارت‌ها" value={cash.custodyTotal} />
              <AuditFigure label="جمع پول صندوق" value={cash.totalCash} emphasis />
            </div>
            <div className="audit-formula">
              جمع موجودی نقدی = حساب اصلی + مجموع پول صندوق نزد کارت‌ها
            </div>
          </section>
          <section className="card audit-detail-card">
            <h2>حساب‌های نگهدارنده پول مشترک</h2>
            {Object.entries(cash.custodyBalances).length === 0 ? (
              <p className="audit-empty">پولی از صندوق نزد کارت دیگری ثبت نشده است.</p>
            ) : (
              Object.entries(cash.custodyBalances).map(([id, amount]) => (
                <div className="audit-account-row" key={id}>
                  <span>{accountName(store, id)}</span>
                  <strong>{fmt(amount as number)}</strong>
                </div>
              ))
            )}
            <p className="audit-help">
              <Info size={17} /> برای فهمیدن منشأ هر مانده، گردش‌های همان کارت را در فهرست زیر جست‌وجو
              کنید. ثبت خرید شخصی به معنی ورود پول واقعی به صندوق نیست.
            </p>
          </section>
        </>
      )}
      {section === 'cash' && !cash && (
        <section className="card audit-detail-card">
          <h2>بررسی موجودی صندوق</h2>
          <p className="audit-empty">
            مغایرت محاسباتی شناسایی شد. هیچ سندی تغییر نکرده است؛ پیش از اصلاح، از داده‌ها پشتیبان
            بگیرید.
          </p>
        </section>
      )}
      {section === 'dues' && (
        <section className="card audit-detail-card">
          <h2>تعهد و اعتبار اعضا</h2>
          <div className="audit-figures">
            <AuditFigure label="جمع تعهد" value={stats.required} />
            <AuditFigure label="جمع اعتبار" value={stats.credit} />
            <AuditFigure label="بخشودگی" value={stats.memberStats.reduce((n, m) => n + m.forgiven, 0)} />
            <AuditFigure label="دنگ وصول‌نشده" value={stats.remaining} emphasis />
          </div>
          {stats.memberStats.map((m) => (
            <button
              className="audit-member-link"
              key={m.id}
              type="button"
              onClick={() => onMember(m.id)}
            >
              <span>
                <strong>{m.name}</strong>
                <small>
                  تعهد {fmt(m.required)} · اعتبار {fmt(m.credit)} · بخشودگی {fmt(m.forgiven)}
                </small>
              </span>
              <b>
                {m.remain > 0
                  ? 'مانده ' + fmt(m.remain)
                  : m.surplus > 0
                    ? 'بستانکار ' + fmt(m.surplus)
                    : 'تسویه‌شده'}
              </b>
              <ChevronLeft size={17} />
            </button>
          ))}
        </section>
      )}
      {section === 'member' && (
        <>
          <section className="card audit-detail-card">
            <h2>صورت‌حساب {member?.name}</h2>
            <SearchSelect
              label="عضو خانه"
              value={memberId}
              onChange={onMember}
              options={store.members.map((m) => ({ value: m.id, label: m.name }))}
            />
            <div className="switches month-switch">
              <button
                type="button"
                disabled={period <= store.startPeriod}
                onClick={() => onPeriod(offsetMonth(period, -1))}
              >
                ماه قبل
              </button>
              <strong>{monthLabel(period)}</strong>
              <button type="button" onClick={() => onPeriod(offsetMonth(period, 1))}>
                ماه بعد
              </button>
            </div>
            <div className="audit-figures">
              <AuditFigure label="تعهد این ماه" value={memberStats?.required || 0} />
              <AuditFigure label="جمع اعتبار خالص" value={memberStats?.credit || 0} />
              <AuditFigure label="بخشودگی" value={memberStats?.forgiven || 0} />
              <AuditFigure label="بدهی ماه جاری" value={memberStats?.remain || 0} emphasis />
              <AuditFigure label="اعتبار مازاد" value={memberStats?.surplus || 0} />
              <AuditFigure label="بدهی ماه‌های قبل" value={memberStats?.previous || 0} />
            </div>
            <h3>منشأ اعتبار این ماه</h3>
            {!breakdown.size && <p className="muted">اعتباری ثبت نشده است.</p>}
            {Array.from(breakdown, ([label, value]) => (
              <div key={label} className="audit-account-row">
                <span>{label}</span>
                <strong>{fmt(value)}</strong>
              </div>
            ))}
            <p className="audit-help">
              <Info size={17} /> خرید با پول خود عضو از دنگ او کم می‌شود. خرید با پول صندوق نزد کارت،
              اعتبار شخصی ایجاد نمی‌کند.
            </p>
          </section>
        </>
      )}
      {section === 'member' && memberPlans.length > 0 && (
        <section className="card audit-detail-card">
          <h2>خریدهای اقساطی با اعتبار این عضو</h2>
          <p className="audit-help">
            نام صاحب اعتبار برای شناسایی قرارداد است؛ اقساط خرید مشترک، بدهی شخصی این عضو محسوب نمی‌شوند.
          </p>
          {memberPlans.map((r) => (
            <article className="due-item" key={r.id}>
              <div>
                <strong>
                  {r.plan.title} · {r.plan.provider}
                </strong>
                <b>{fmt(r.amount)}</b>
              </div>
              <small>
                {jalaliLabel(r.dueDate)} · {r.remaining ? 'مانده ' + fmt(r.remaining) : 'تسویه‌شده'}
              </small>
              <PaymentHistory store={store} items={r.payments} />
            </article>
          ))}
        </section>
      )}
      {section === 'expenses' && (
        <section className="card audit-detail-card">
          <h2>هزینه‌های ثبت‌شده این ماه</h2>
          <AuditFigure label="خرید نقدی + اقساط سررسیدشده" value={stats.expenses} emphasis />
          <p className="audit-help">پرداخت بعدی قسط، دوباره هزینه همان قسط محسوب نمی‌شود.</p>
        </section>
      )}
      {section !== 'dues' && (
        <section className="card audit-detail-card">
          <div className="audit-list-head">
            <h2>
              {section === 'member'
                ? 'اسناد دنگ این ماه'
                : section === 'cash'
                  ? 'ریز گردش و منشأ موجودی'
                  : 'تمام خریدها و سررسیدها'}
            </h2>
          </div>
          <div className="audit-search">
            <Search size={18} />
            <input
              aria-label="جست‌وجوی گردش مالی"
              placeholder="جست‌وجوی شرح، نام یا حساب"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(80);
              }}
            />
          </div>
          {visibleRows.length === 0 ? (
            <p className="audit-empty">سندی با این مشخصات ثبت نشده است.</p>
          ) : (
            <div className="audit-ledger-list">
              {section === 'cash'
                ? cashRows
                    .slice(0, limit)
                    .map((x) => (
                      <LedgerRow
                        key={x.id}
                        label={
                          x.kind === 'deposit'
                            ? 'واریز دنگ'
                            : x.kind === 'transfer'
                              ? 'انتقال بین حساب‌ها'
                              : x.kind === 'purchase'
                                ? 'خرید خانه'
                                : x.kind === 'payment'
                                  ? 'پرداخت قسط'
                                  : 'بازپرداخت'
                        }
                        amount={x.amount}
                        date={x.date}
                        detail={
                          x.fundedBy === 'personal'
                            ? 'پرداخت از پول خود عضو؛ موجودی صندوق تغییر نمی‌کند.'
                            : 'حساب اصلی: ' + fmt(x.fundChange) + ' · کارت‌ها: ' + fmt(x.custodyChange)
                        }
                        secondary={
                          x.fundedBy === 'personal'
                            ? 'اعتبار دنگ ' + memberName(store, x.memberId)
                            : 'حساب: ' +
                              accountName(store, x.custodyAccount || x.accountId) +
                              (x.destinationId
                                ? ' · مقصد: ' + accountName(store, x.destinationId)
                                : '') +
                              ' · جمع پول صندوق پس از عملیات: ' +
                              fmt(x.totalAfter)
                        }
                      />
                    ))
                : section === 'member'
                  ? memberRows
                      .slice(0, limit)
                      .map((x) => (
                        <LedgerRow
                          key={x.id}
                          label={x.label + (x.cancelled ? ' · باطل‌شده' : '')}
                          amount={x.amount}
                          date={x.date}
                          detail={
                            (x.affectsPeriod ? 'اثر بر تسویه این ماه' : 'اثر در دوره مربوط') +
                            ' (مثبت = کاهش بدهی): ' +
                            fmt(x.effect)
                          }
                          secondary={paymentDetail(x) + ' · سند ' + x.id.slice(0, 8)}
                        />
                      ))
                  : filteredExpenses
                      .slice(0, limit)
                      .map((x) => (
                        <LedgerRow
                          key={x.id}
                          label={x.kind}
                          amount={x.amount}
                          date={x.date}
                          detail={x.detail}
                        />
                      ))}
            </div>
          )}
          {visibleRows.length > limit && (
            <button type="button" className="audit-more" onClick={() => setLimit((v) => v + 80)}>
              نمایش ۸۰ سند دیگر ({fnum(visibleRows.length - limit)} باقی‌مانده)
            </button>
          )}
        </section>
      )}
    </div>
  );
}
