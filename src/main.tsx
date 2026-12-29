import {
  AlertTriangle,
  CalendarClock,
  History,
  Info,
  LayoutDashboard,
  Plus,
  Settings,
} from 'lucide-react';
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import release from '../release/release.json';
import type { AuditSection } from './audit-views';
import './book.css';
import { SearchSelect } from './controls';
import { Dashboard } from './dashboard';
import {
  loadStore,
  restoreStore,
  reverseFinancialEvent,
  reviseMonthlyObligation,
  saveStore,
  setPeriodLock,
} from './database';
import { validateDepositBatch } from './deposit-policy.mjs';
import { availableSurplus, remainingInstallment } from './finance';
import { project } from './native-ledger.mjs';
import type { Operation } from './navigation';
import { periodOptions } from './period-options';
import { money } from './presentation';
import { assertStartPeriodChange } from './start-period.mjs';
import './style.css';
import { Event, Plan, Store, fundBalance, initialStore, periodOf } from './types';
import { currentIso, jalaliKey, monthLabel } from './utils';
const OperationsView = lazy(() => import('./operations').then((m) => ({ default: m.OperationsView })));
const InstallmentsView = lazy(() =>
  import('./installments').then((m) => ({ default: m.InstallmentsView }))
);
const HistoryView = lazy(() => import('./history').then((m) => ({ default: m.HistoryView })));
const SettingsView = lazy(() => import('./settings').then((m) => ({ default: m.SettingsView })));
const AuditDetailView = lazy(() =>
  import('./audit-views').then((m) => ({ default: m.AuditDetailView }))
);

type Page = 'dashboard' | 'operations' | 'installments' | 'history' | 'settings' | 'audit';
function App() {
  const [auditSection, setAuditSection] = useState<AuditSection>('cash');
  const [auditMemberId, setAuditMemberId] = useState('');
  function openAudit(section: AuditSection, memberId = '') {
    window.scrollTo(0, 0);
    setAuditSection(section);
    setAuditMemberId(memberId);
    setPage('audit');
    setToast('');
  }
  const [paymentSelection, setPaymentSelection] = useState('');
  const [store, setStore] = useState<Store>(() => structuredClone(initialStore)),
    [loaded, setLoaded] = useState(false),
    [page, setPage] = useState<Page>('dashboard'),
    [operation, setOperation] = useState<Operation>('purchase'),
    [period, setPeriod] = useState(jalaliKey(currentIso())),
    [toast, setToast] = useState(''),
    [failure, setFailure] = useState(''),
    [saveState, setSaveState] = useState('در حال باز کردن پایگاه داده...');
  const predicted = useRef<Store>(store),
    persisted = useRef<Store>(store),
    queue = useRef<Promise<void>>(Promise.resolve()),
    failed = useRef(false);
  useEffect(() => {
    let mounted = true;
    loadStore()
      .then((s) => {
        if (!mounted) return;
        predicted.current = s;
        persisted.current = s;
        setStore(s);
        setLoaded(true);
        setSaveState('اطلاعات آماده است');
      })
      .catch((e) => {
        if (!mounted) return;
        setFailure(
          'دسترسی به اطلاعات برنامه ممکن نشد. از تنظیمات گوشی برنامه را حذف نکنید؛ برای بررسی مشکل از فایل پشتیبان استفاده کنید.'
        );
        setSaveState('خطا در خواندن اطلاعات');
        window.dongStartup?.fail(e);
      });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (loaded) window.dongStartup?.ready();
  }, [loaded]);
  useEffect(() => {
    if (loaded && period < store.startPeriod) setPeriod(store.startPeriod);
  }, [loaded, period, store.startPeriod]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  useEffect(() => {
    if (!toast.includes('با موفقیت')) return;
    const timer = window.setTimeout(
      () => setToast((current) => (current === toast ? '' : current)),
      6000
    );
    return () => window.clearTimeout(timer);
  }, [toast]);
  function commit(next: Store, successMessage = '') {
    if (!loaded || failed.current) return;
    predicted.current = next;
    setStore(next);
    setSaveState('در حال ثبت تغییرات…');
    queue.current = queue.current
      .then(async () => {
        if (failed.current) return;
        const result = await saveStore(next);
        persisted.current = next;
        if (!failed.current) {
          setSaveState(
            result.backupWarning ? 'ثبت شد؛ پشتیبان داخلی نیاز به بررسی دارد.' : 'تغییرات ذخیره شد'
          );
          if (successMessage)
            setToast(
              result.backupWarning
                ? `${successMessage} ثبت شد؛ ${result.backupWarning}`
                : `${successMessage} با موفقیت ثبت شد.`
            );
        }
      })
      .catch((e) => {
        failed.current = true;
        predicted.current = persisted.current;
        setStore(persisted.current);
        setFailure(
          'ذخیره اطلاعات انجام نشد. برای حفاظت از حساب‌ها، ثبت عملیات موقتاً متوقف شده است؛ هیچ داده‌ای را پاک نکنید.'
        );
        setSaveState('ذخیره انجام نشد');
        setToast('ثبت عملیات ناموفق بود؛ اطلاعات به آخرین وضعیت ذخیره‌شده برگشت.');
      });
  }
  function update(updater: (s: Store) => Store) {
    if (!loaded || failed.current) return;
    try {
      const next = updater(predicted.current);
      project(next);
      commit(next);
    } catch (e) {
      setToast('خطا در تغییر تنظیمات ' + String(e));
    }
  }
  async function replace(s: Store) {
    if (failed.current) throw Error('ذخیره اطلاعات با مشکل روبه‌رو شده؛ ابتدا آن را برطرف کنید.');
    await queue.current;
    if (failed.current) throw Error('ذخیره قبلی انجام نشد.');
    await restoreStore(s);
    predicted.current = s;
    persisted.current = s;
    setStore(s);
    setSaveState('اطلاعات بازیابی و ذخیره شد.');
    setToast('بازیابی با موفقیت انجام شد.');
  }
  async function lockedAction(fn: () => Promise<Store>) {
    try {
      await queue.current;
      if (failed.current) throw Error('ذخیره قبلی انجام نشد.');
      const s = await fn();
      predicted.current = s;
      persisted.current = s;
      setStore(s);
      setToast('تغییرات مالی با موفقیت ثبت شد.');
    } catch (e) {
      setToast('خطا: ' + String(e));
    }
  }
  function reverse(id: string, reason: string, replacement?: Event) {
    return lockedAction(() => reverseFinancialEvent(id, reason, replacement));
  }
  function lockPeriod(p: string, locked: boolean, reason: string) {
    return lockedAction(() => setPeriodLock(p, locked, reason));
  }
  function adjustObligation(m: string, p: string, n: number, reason: string) {
    return lockedAction(() => reviseMonthlyObligation(m, p, n, reason));
  }
  function changeStartPeriod(start: string) {
    if (!loaded || failed.current) return;
    try {
      const prior = predicted.current;
      assertStartPeriodChange(prior, start);
      if (prior.startPeriod === start) return;
      commit({ ...prior, startPeriod: start }, 'شروع دوره دنگ');
      setPeriod((p) => (p < start ? start : p));
    } catch (e) {
      setToast('تغییر شروع دوره انجام نشد: ' + String(e));
    }
  }
  function saveMany(events: Event[]) {
    if (!loaded || failed.current || !events.length) return false;
    let next = predicted.current;
    try {
      validateDepositBatch(next, events, currentIso());
    } catch (ex) {
      setToast(String(ex));
      return false;
    }
    for (const e of events) {
      if (
        jalaliKey(e.date) < next.startPeriod ||
        ('creditPeriod' in e && e.creditPeriod < next.startPeriod) ||
        ('period' in e && e.period < next.startPeriod) ||
        ('sourcePeriod' in e && e.sourcePeriod < next.startPeriod) ||
        ('targetPeriod' in e && e.targetPeriod < next.startPeriod)
      ) {
        setToast(`ثبت رویداد مالی قبل از ${monthLabel(next.startPeriod)} مجاز نیست.`);
        return false;
      }
      if (
        next.closedPeriods.some((p) =>
          [
            periodOf(e.date),
            'period' in e ? e.period : '',
            'creditPeriod' in e ? e.creditPeriod : '',
            'sourcePeriod' in e ? e.sourcePeriod : '',
            'targetPeriod' in e ? e.targetPeriod : '',
          ].includes(p)
        )
      ) {
        setToast('ماه مالی قفل است؛ برای ثبت ابتدا با دلیل آن را باز کن.');
        return false;
      }
      if (e.kind === 'payment' && e.amount > remainingInstallment(next, e.installmentId)) {
        setToast('مبلغ پرداخت از مانده قسط بیشتر است.');
        return false;
      }
      if (e.kind === 'creditMove' && e.sourcePeriod === e.targetPeriod) {
        setToast('ماه مقصد نمی‌تواند با ماه مبدأ یکسان باشد.');
        return false;
      }
      if (
        (e.kind === 'refund' || e.kind === 'creditMove') &&
        availableSurplus(next, e.memberId, e.kind === 'refund' ? e.period : e.sourcePeriod) < e.amount
      ) {
        setToast('اعتبار مازاد کافی نیست.');
        return false;
      }
      next = { ...next, events: [...next.events, e] };
    }
    try {
      project(next);
    } catch (error) {
      setToast('خطا: ' + (error instanceof Error ? error.message : String(error)));
      return false;
    }
    const name =
      events.length > 1
        ? 'عملیات مالی گروهی'
        : (
            {
              purchase: 'خرید',
              deposit: 'واریز دنگ',
              payment: 'پرداخت قسط',
              transfer: 'انتقال وجه',
              creditMove: 'انتقال اعتبار',
              refund: 'بازپرداخت',
              waiver: 'بخشودگی بدهی',
            } as Record<string, string>
          )[events[0].kind] || 'عملیات مالی';
    commit(next, name);
    setToast('در حال ثبت عملیات…');
    return true;
  }
  function save(e: Event) {
    return saveMany([e]);
  }
  function savePlan(p: Plan) {
    if (!loaded || failed.current) return false;
    if (
      jalaliKey(p.createdDate) < predicted.current.startPeriod ||
      p.installments.some((i) => jalaliKey(i.dueDate) < predicted.current.startPeriod)
    ) {
      setToast(`قرارداد قبل از ${monthLabel(predicted.current.startPeriod)} مجاز نیست.`);
      return false;
    }
    if (
      predicted.current.closedPeriods.some(
        (month) =>
          month === periodOf(p.createdDate) || p.installments.some((i) => periodOf(i.dueDate) === month)
      )
    ) {
      setToast('دوره مالی قرارداد یا اقساط آن قفل است.');
      return false;
    }
    if (p.installments.reduce((a, i) => a + i.amount, 0) !== p.total) {
      setToast('مجموع اقساط با مبلغ خرید برابر نیست.');
      return false;
    }
    commit({ ...predicted.current, plans: [...predicted.current.plans, p] }, 'قرارداد اقساطی');
    setToast('در حال ثبت قرارداد اقساط…');
    return true;
  }
  function syncRestored(s: Store) {
    predicted.current = s;
    persisted.current = s;
    setStore(s);
    setSaveState('اطلاعات بازیابی شد');
  }
  function openOperation(o: Operation, installmentId = '') {
    setPaymentSelection(installmentId);
    setOperation(o);
    setPage('operations');
    setToast('');
  }
  const navigation: { id: Page; label: string; icon: React.ElementType }[] = [
    { id: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
    { id: 'operations', label: 'ثبت عملیات', icon: Plus },
    { id: 'installments', label: 'اقساط', icon: CalendarClock },
    { id: 'history', label: 'تاریخچه', icon: History },
    { id: 'settings', label: 'تنظیمات', icon: Settings },
  ];
  if (!loaded)
    return (
      <div className="loading-screen" dir="rtl">
        <p>{failure || saveState}</p>
      </div>
    );

  return (
    <div className="app-shell" dir="rtl">
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-symbol" src="./brand/dang-icon.png" alt="" />
          <div>
            <img className="brand-wordmark" src="./brand/dang-wordmark.png" alt="دُنگ" />
            <span>حساب‌وکتاب خانه</span>
          </div>
        </div>
        <div className="side-caption">منوی اصلی</div>
        <nav className="sidebar-nav">
          {navigation.map((n) => (
            <button
              className={page === n.id ? 'active' : ''}
              type="button"
              key={n.id}
              onClick={() => {
                setPage(n.id);
                setToast('');
              }}
            >
              <n.icon size={19} />
              <span>{n.label}</span>
              {page === n.id && <span className="nav-indicator" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="version-label">
            <span className="version-dot" /> نسخه رسمی {release.versionName} · کاملاً آفلاین
          </div>
          <div className="sidebar-wallet">
            <small>موجودی کل ثبت‌شده</small>
            <strong>{money(fundBalance(store))}</strong>
            <span>تمام مبالغ به تومان</span>
          </div>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-location">
            <img className="topbar-logo" src="./brand/dang-icon.png" alt="دُنگ" />
            <span>
              {page === 'audit' ? 'جزئیات مالی' : navigation.find((n) => n.id === page)?.label}
            </span>
          </div>
          <div className="topbar-actions">
            <small className="db-status" aria-live="polite">
              {saveState}
            </small>
            {page !== 'history' && page !== 'installments' && page !== 'operations' && (
              <div className="period-top">
                <SearchSelect
                  label="دوره مالی"
                  value={period}
                  onChange={setPeriod}
                  options={periodOptions(period, store.startPeriod)}
                />
              </div>
            )}
            <span className="admin-avatar" title="مدیر">
              ا
            </span>
          </div>
        </header>
        <main className="content">
          <Suspense
            fallback={
              <div role="status" className="card">
                در حال نمایش…
              </div>
            }
          >
            {page === 'dashboard' ? (
              <Dashboard
                store={store}
                period={period}
                openOperation={openOperation}
                onPlans={() => setPage('installments')}
                openAudit={openAudit}
              />
            ) : page === 'operations' ? (
              <OperationsView
                store={store}
                operation={operation}
                setOperation={(o) => {
                  setPaymentSelection('');
                  setOperation(o);
                }}
                save={save}
                saveMany={saveMany}
                savePlan={savePlan}
                period={period}
                paymentSelection={paymentSelection}
              />
            ) : page === 'installments' ? (
              <InstallmentsView
                store={store}
                period={period}
                onPeriod={setPeriod}
                onNew={() => openOperation('plan')}
                onPay={(id) => openOperation('payment', id)}
              />
            ) : page === 'history' ? (
              <HistoryView store={store} onReverse={reverse} />
            ) : page === 'audit' ? (
              <AuditDetailView
                store={store}
                period={period}
                section={auditSection}
                memberId={auditMemberId}
                onBack={() => setPage('dashboard')}
                onMember={(id) => openAudit('member', id)}
                onPeriod={setPeriod}
              />
            ) : (
              <SettingsView
                store={store}
                update={update}
                period={period}
                replace={replace}
                lockPeriod={lockPeriod}
                adjustObligation={adjustObligation}
                setStartPeriod={changeStartPeriod}
                reloadAfterDirectRestore={syncRestored}
              />
            )}
          </Suspense>
        </main>
        <footer className="footer">
          دُنگ · حساب‌وکتاب خانه، کنار هم · پشتیبان مستقل بدون رمز را در محل امن نگه دار.
        </footer>
      </div>
      <nav className="mobile-nav">
        {navigation.map((n) => (
          <button
            type="button"
            className={page === n.id ? 'active' : ''}
            key={n.id}
            onClick={() => {
              setPage(n.id);
              setToast('');
            }}
          >
            <span className="mobile-nav-icon">
              <n.icon size={20} />
            </span>
            <small>{n.label}</small>
          </button>
        ))}
      </nav>
      {toast && (
        <div
          className={
            'toast ' +
            (toast.includes('خطا') || toast.includes('ناموفق') || toast.includes('مجاز نیست')
              ? 'toast-error'
              : toast.includes('در حال')
                ? 'toast-pending'
                : 'toast-success')
          }
          role="status"
          aria-live="polite"
        >
          <Info size={18} />
          {toast}
          <button aria-label="بستن پیام" onClick={() => setToast('')}>
            ×
          </button>
        </div>
      )}
      {failure && (
        <div className="storage-failure" role="alert">
          <AlertTriangle size={17} />
          {failure}
        </div>
      )}
    </div>
  );
}

class StartupBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    window.dongStartup?.fail(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
createRoot(document.getElementById('root')!).render(
  <StartupBoundary>
    <App />
  </StartupBoundary>
);
