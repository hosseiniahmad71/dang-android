import {
  CalendarClock,
  ChevronLeft,
  Landmark,
  Plus,
  ReceiptText,
  TrendingDown,
  Users,
} from 'lucide-react';
import { memo, useMemo } from 'react';
import type { AuditSection } from './audit-views';
import { expenseByCategory, periodFlow, periodStatistics } from './finance';
import type { Operation } from './navigation';
import { memberName, money } from './presentation';
import { ledger, type Store } from './types';
import { currentIso, fnum, jalaliLabel, monthLabel } from './utils';

type Props = {
  store: Store;
  period: string;
  openOperation: (o: Operation, id?: string) => void;
  onPlans: () => void;
  openAudit: (a: AuditSection, id?: string) => void;
};
function Metric({
  title,
  value,
  sub,
  icon: Icon,
  tone = 'primary',
  onClick,
}: {
  title: string;
  value: number;
  sub: string;
  icon: React.ElementType;
  tone?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={`metric metric-${tone} metric-button`} onClick={onClick}>
      <div className="metric-head">
        <span>{title}</span>
        <Icon size={17} />
      </div>
      <strong>{fnum(value)}</strong>
      <small>{sub}</small>
    </button>
  );
}
export const Dashboard = memo(function Dashboard({
  store,
  period,
  openOperation,
  onPlans,
  openAudit,
}: Props) {
  const { stats, categories, flow, dues } = useMemo(
    () => ({
      stats: periodStatistics(store, period),
      categories: expenseByCategory(store, period),
      flow: periodFlow(store, period),
      dues: ledger(store).installments.filter((r) => r.month === period && r.remaining > 0),
    }),
    [store, period]
  );
  const today = currentIso(),
    overdue = dues.filter((r) => r.dueDate < today).length;
  const remaining = dues.reduce((sum, r) => sum + r.remaining, 0);
  const top = categories.slice(0, 5);
  if (categories.length > 5)
    top.push({ name: 'سایر هزینه‌ها', value: categories.slice(5).reduce((a, c) => a + c.value, 0) });
  return (
    <div className="page-block overview">
      <div className="book-head">
        <div>
          <h1>{monthLabel(period)}</h1>
          <small>مبالغ به تومان{store.closedPeriods.includes(period) ? ' · ماه بسته است' : ''}</small>
        </div>
        <button className="btn btn-primary" onClick={() => openOperation('purchase')}>
          <Plus size={17} /> ثبت تراکنش
        </button>
      </div>
      <div className="metric-grid">
        <Metric
          title="موجودی کل صندوق"
          value={stats.fund}
          sub="تا پایان ماه، با وجه امانی"
          icon={Landmark}
          onClick={() => openAudit('cash')}
        />
        <Metric
          title="دنگ مورد انتظار ماه"
          value={stats.required}
          sub={'اعتبار خالص ' + fnum(stats.credit)}
          icon={Users}
          tone="blue"
          onClick={() => openAudit('dues')}
        />
        <Metric
          title="دنگ وصول‌نشده"
          value={stats.remaining}
          sub={stats.surplus ? 'مازاد جداگانه ' + fnum(stats.surplus) : 'پس از کسر بخشودگی'}
          icon={TrendingDown}
          tone="orange"
          onClick={() => openAudit('dues')}
        />
        <Metric
          title="هزینه‌های این ماه"
          value={stats.expenses}
          sub="خرید و اقساط سررسید"
          icon={ReceiptText}
          tone="purple"
          onClick={() => openAudit('expenses')}
        />
      </div>
      <button type="button" className="month-link" onClick={onPlans}>
        <CalendarClock size={21} />
        <span>
          مانده اقساط ماه
          <small>
            {fnum(dues.length)} قسط باز{overdue ? ' · ' + fnum(overdue) + ' معوق' : ''}
          </small>
        </span>
        <b>{money(remaining)}</b>
        <ChevronLeft size={17} />
      </button>
      <div className="dashboard-columns">
        <section className="card">
          <div className="book-head">
            <h2>حساب اعضا</h2>
            <button className="text-action" onClick={() => openAudit('dues')}>
              جزئیات دنگ <ChevronLeft size={14} />
            </button>
          </div>
          <div className="member-list">
            {stats.memberStats.map((m) => (
              <button
                type="button"
                className="statement-link"
                key={m.id}
                aria-label={'دیدن صورت‌حساب کامل ' + m.name}
                onClick={() => openAudit('member', m.id)}
              >
                <span className="avatar">{m.name[0]}</span>
                <span>
                  <b>{m.name}</b>
                  <small>
                    اعتبار {fnum(m.credit)}
                    {m.forgiven ? ' · بخشودگی ' + fnum(m.forgiven) : ''}
                  </small>
                </span>
                <span>
                  <b className={m.remain ? 'negative' : m.surplus ? 'positive' : ''}>
                    {m.remain
                      ? 'بدهی ' + fnum(m.remain)
                      : m.surplus
                        ? 'طلب ' + fnum(m.surplus)
                        : m.required
                          ? 'تسویه‌شده'
                          : 'معاف'}
                  </b>
                  {m.previous > 0 && <small>بدهی قبلی {fnum(m.previous)}</small>}
                </span>
                <ChevronLeft size={16} />
              </button>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>گردش نقدی</h2>
          <div className="flow-summary">
            <div>
              <span>دریافتی</span>
              <strong className="positive">{fnum(flow.in)}</strong>
            </div>
            <div>
              <span>پرداختی</span>
              <strong className="negative">{fnum(flow.out)}</strong>
            </div>
          </div>
          <h2>سهم از هزینه ماه</h2>
          {top.length === 0 ? (
            <p className="muted">برای این ماه هزینه‌ای ثبت نشده است.</p>
          ) : (
            <div className="category-chart">
              {top.map((c, index) => (
                <div className="chart-row" key={index}>
                  <div className="chart-row-header">
                    <strong>{c.name}</strong>
                    <span>{money(c.value)}</span>
                  </div>
                  <div className="chart-track">
                    <i style={{ width: (c.value / stats.expenses) * 100 + '%' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      {dues.length > 0 && (
        <section className="card">
          <div className="book-head">
            <h2>سررسیدهای ماه</h2>
            <button className="text-action" onClick={onPlans}>
              همه اقساط
            </button>
          </div>
          {dues.slice(0, 4).map((r) => (
            <button key={r.id} className="month-link" onClick={() => openOperation('payment', r.id)}>
              <span>
                {r.plan.title}
                <small>
                  {memberName(store, r.plan.creditOwnerId)} · {jalaliLabel(r.dueDate)}
                </small>
              </span>
              <b>{money(r.remaining)}</b>
              <ChevronLeft size={16} />
            </button>
          ))}
        </section>
      )}
    </div>
  );
});
