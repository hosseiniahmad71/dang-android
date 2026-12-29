import {
  ArrowDownToLine,
  ArrowLeftRight,
  CalendarClock,
  Check,
  CreditCard,
  Info,
  Plus,
  RotateCcw,
  ShoppingBasket,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { MoneyInput, Option, PersianDate, SearchSelect, TextField } from './controls';
import { validateDepositBatch } from './deposit-policy.mjs';
import { availableSurplus, previousDebt, remainingInstallment } from './finance';
import { paymentSourceOptions, resolvePaymentSource } from './installment-payment-source.mjs';
import { buildProviderSchedule, providerRule, recommendedCount } from './installment-rules.mjs';
import type { Operation } from './navigation';
import { Notice } from './notice';
import { periodOptions } from './period-options';
import { memberName, money } from './presentation';
import {
  Event,
  Plan,
  Store,
  custodyBalances,
  fundBalance,
  ledger,
  memberCredits,
  obligation,
  waived,
} from './types';
import {
  currentIso,
  fnum,
  jalaliKey,
  jalaliLabel,
  monthLabel,
  offsetMonth,
  parseToman,
  safeToman,
} from './utils';
const uuid = () => crypto.randomUUID();

const operations: { id: Operation; label: string; sub: string; icon: React.ElementType }[] = [
  { id: 'purchase', label: 'خرید', sub: 'نقدی یا شخصی', icon: ShoppingBasket },
  { id: 'deposit', label: 'واریز دنگ', sub: 'پرداخت سهم', icon: ArrowDownToLine },
  { id: 'plan', label: 'خرید اقساطی', sub: 'قرارداد جدید', icon: CreditCard },
  { id: 'payment', label: 'پرداخت قسط', sub: 'تسویه سررسید', icon: CalendarClock },
  { id: 'transfer', label: 'انتقال پول', sub: 'بین حساب‌ها', icon: ArrowLeftRight },
  { id: 'settlement', label: 'تسویه و اصلاح', sub: 'مازاد یا بخشودگی', icon: RotateCcw },
];
function SaveButton({ children = 'ثبت عملیات' }: { children?: string }) {
  return (
    <button type="submit" className="btn btn-primary">
      <Check size={18} />
      {children}
    </button>
  );
}
function validateAmount(raw: string, max?: number) {
  const n = parseToman(raw);
  if (!safeToman(n)) return { n, error: 'مبلغ را به‌صورت عدد صحیح مثبت و به تومان وارد کنید.' };
  if (max !== undefined && n > max) return { n, error: `مبلغ از حد مجاز (${money(max)}) بیشتر است.` };
  return { n, error: '' };
}

function PurchaseForm({
  store,
  saveMany,
  period,
}: {
  store: Store;
  saveMany: (e: Event[]) => boolean;
  period: string;
}) {
  const [amount, setAmount] = useState(''),
    [date, setDate] = useState(currentIso()),
    [account, setAccount] = useState(
      (custodyBalances(store)['maryam-card'] || 0) > 0 ? 'maryam-card' : 'fund'
    ),
    [category, setCategory] = useState(
      store.categories.find((x) => !store.archivedCategories.includes(x)) || ''
    ),
    [creditPeriod, setCreditPeriod] = useState(period),
    [description, setDescription] = useState(''),
    [overageAction, setOverageAction] = useState<'later' | 'carry' | 'refund'>('later'),
    [error, setError] = useState('');
  const privatePay = account !== 'fund',
    acct = store.accounts.find((a) => a.id === account),
    custody = custodyBalances(store)[account] || 0,
    isFunded = privatePay && custody > 0,
    paidBy = acct?.kind === 'personal' ? acct.ownerId || '' : '',
    potential = parseToman(amount);
  const remainingObligation = Math.max(
    0,
    obligation(store, paidBy, creditPeriod) - waived(store, paidBy, creditPeriod)
  );
  const oldSurplus = Math.max(0, memberCredits(store, paidBy, creditPeriod) - remainingObligation);
  const nextSurplus =
    privatePay && !isFunded && Number.isFinite(potential)
      ? Math.max(0, memberCredits(store, paidBy, creditPeriod) + potential - remainingObligation)
      : 0;
  const newSurplus = Math.max(0, nextSurplus - oldSurplus);
  const projected = remainingObligation - memberCredits(store, paidBy, creditPeriod) - potential;
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const a = validateAmount(amount);
    if (a.error) return setError(a.error);
    if (!category) return setError('یک دسته‌بندی انتخاب کنید.');
    if (jalaliKey(date) < store.startPeriod || creditPeriod < store.startPeriod)
      return setError(`ثبت قبل از ${monthLabel(store.startPeriod)} مجاز نیست.`);
    if (privatePay && !isFunded && !paidBy) return setError('عضو پرداخت‌کننده را انتخاب کنید.');
    if (privatePay && isFunded && a.n > custody)
      return setError(
        'مانده وجه امانی صندوق برای این خرید کافی نیست؛ ابتدا وجه امانی را تعیین تکلیف کن.'
      );
    if (privatePay && !isFunded && (!acct || acct.kind !== 'personal' || acct.ownerId !== paidBy))
      return setError(
        'برای خرید شخصی، کارت باید متعلق به همان عضو باشد؛ کارت‌های بی‌مالک اعتبار دنگ ایجاد نمی‌کنند.'
      );
    const tx: Event = {
      id: uuid(),
      kind: 'purchase',
      date,
      amount: a.n,
      accountId: account,
      paidById: privatePay && !isFunded ? paidBy : '',
      fundedBy: privatePay ? (isFunded ? 'fund' : 'personal') : undefined,
      category,
      creditPeriod,
      description,
    };
    const batch: Event[] = [tx];
    if (privatePay && !isFunded && newSurplus > 0 && overageAction === 'carry')
      batch.push({
        id: uuid(),
        kind: 'creditMove',
        date,
        amount: newSurplus,
        memberId: paidBy,
        sourcePeriod: creditPeriod,
        targetPeriod: offsetMonth(creditPeriod, 1),
        description: 'انتقال خودکار مازاد خرید شخصی',
      });
    if (privatePay && !isFunded && newSurplus > 0 && overageAction === 'refund')
      batch.push({
        id: uuid(),
        kind: 'refund',
        date,
        amount: newSurplus,
        memberId: paidBy,
        period: creditPeriod,
        description: 'بازپرداخت مازاد خرید شخصی از صندوق',
      });
    if (saveMany(batch)) {
      setAmount('');
      setDescription('');
      setOverageAction('later');
      setError('');
    }
  };
  return (
    <form onSubmit={onSubmit} className="form-section">
      <div className="form-heading">
        <h2>ثبت خرید خانه</h2>
        <p>پرداخت از صندوق یا پول شخصی اعضا</p>
      </div>
      <div className="form-grid">
        <MoneyInput label="مبلغ خرید" value={amount} onChange={setAmount} />
        <PersianDate
          minPeriod={store.startPeriod}
          label="تاریخ خرید (شمسی)"
          value={date}
          onChange={(v) => {
            setDate(v);
            setCreditPeriod(jalaliKey(v));
          }}
        />
        <SearchSelect
          label="دسته‌بندی هزینه"
          value={category}
          onChange={setCategory}
          options={store.categories
            .filter((x) => !store.archivedCategories.includes(x))
            .map((x) => ({ value: x, label: x }))}
        />
        <SearchSelect
          label="حساب پرداخت‌کننده نقدی"
          value={account}
          onChange={setAccount}
          options={store.accounts
            .filter((a) => !store.archivedAccounts.includes(a.id))
            .map((a) => ({ value: a.id, label: a.name }))}
        />
        {privatePay && (
          <>
            {!isFunded && acct?.kind === 'personal' && (
              <div className="control">
                <label className="field-label">پرداخت‌کننده (از مالک کارت)</label>
                <strong>{memberName(store, paidBy)}</strong>
                <small>این عضو به‌صورت خودکار از کارت انتخاب‌شده تعیین می‌شود.</small>
              </div>
            )}
            <SearchSelect
              label="اعتبار به دنگ کدام ماه اختصاص یابد؟"
              value={creditPeriod}
              onChange={setCreditPeriod}
              options={periodOptions(creditPeriod, store.startPeriod)}
            />
          </>
        )}
        <TextField
          label="شرح خرید (اختیاری)"
          value={description}
          onChange={setDescription}
          placeholder="مثلاً خرید هفتگی از فروشگاه"
          wide
        />
      </div>
      {privatePay && !isFunded && newSurplus > 0 && (
        <div className="surplus-choice">
          <strong>مازاد جدید خرید: {money(newSurplus)}</strong>
          <p>برای مبلغ بیش از دنگ این ماه چه کنیم؟</p>
          <div className="choice-row">
            {[
              { id: 'later', label: 'بعداً تصمیم می‌گیرم' },
              { id: 'carry', label: `انتقال به ${monthLabel(offsetMonth(creditPeriod, 1))}` },
              { id: 'refund', label: 'بازپرداخت از صندوق' },
            ].map((x) => (
              <button
                type="button"
                key={x.id}
                className={overageAction === x.id ? 'active' : ''}
                onClick={() => setOverageAction(x.id as typeof overageAction)}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <Notice tone={privatePay ? 'success' : 'info'}>
        {isFunded
          ? 'این خرید از وجه امانیِ صندوق روی کارت پرداخت می‌شود؛ اعتبار شخصی ایجاد نمی‌کند.'
          : privatePay
            ? `این خرید، اعتبار تسویه برای ${memberName(store, paidBy)} ایجاد می‌کند، ولی موجودی واقعی صندوق تغییر نمی‌کند.${projected < 0 ? ' احتمالاً اعتبار مازاد ایجاد می‌شود؛ از تب تسویه تعیین تکلیف کن.' : ''}`
            : 'مبلغ خرید از موجودی صندوق کم می‌شود؛ به هیچ عضوی اعتبار دنگ تعلق نمی‌گیرد.'}
      </Notice>
      {error && <div className="form-error">{error}</div>}
      <div className="form-footer">
        <SaveButton />
      </div>
    </form>
  );
}
function DepositForm({
  store,
  saveMany,
  period,
}: {
  store: Store;
  saveMany: (events: Event[]) => boolean;
  period: string;
}) {
  const today = currentIso();
  const thisPeriod = jalaliKey(today);
  const eligible = store.members.filter((m) => !store.archivedMembers.includes(m.id));
  const firstMember = eligible.find((m) => m.contributes) ?? eligible[0];
  function firstUnpaid(memberId: string) {
    for (let month = store.startPeriod; month < period; month = offsetMonth(month, 1)) {
      if (
        obligation(store, memberId, month) >
        waived(store, memberId, month) + memberCredits(store, memberId, month)
      )
        return month;
    }
    return period;
  }
  const [date, setDate] = useState(today),
    [members, setMembers] = useState<string[]>(() => (firstMember ? [firstMember.id] : [])),
    [account, setAccount] = useState(
      store.accounts.some((a) => a.id === 'maryam-card' && !store.archivedAccounts.includes(a.id))
        ? 'maryam-card'
        : 'fund'
    ),
    [payPeriod, setPayPeriod] = useState(() => (firstMember ? firstUnpaid(firstMember.id) : period)),
    [amounts, setAmounts] = useState<Record<string, string>>({}),
    [description, setDescription] = useState(''),
    [error, setError] = useState('');
  const historic = date < today;
  const destinationOptions = store.accounts
    .filter((a) => !store.archivedAccounts.includes(a.id))
    .map((a) => ({ value: a.id, label: a.name }));
  const options: Option[] = [];
  const lastPeriod = offsetMonth(period > thisPeriod ? period : thisPeriod, 19);
  for (let p = store.startPeriod; p <= lastPeriod; p = offsetMonth(p, 1))
    options.push({ value: p, label: monthLabel(p) });
  function outstanding(memberId: string) {
    return Math.max(
      0,
      obligation(store, memberId, payPeriod) -
        waived(store, memberId, payPeriod) -
        memberCredits(store, memberId, payPeriod)
    );
  }
  function entered(memberId: string) {
    return amounts[`${payPeriod}|${memberId}`] ?? String(outstanding(memberId));
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (members.length === 0) return setError('حداقل یک عضو برای پرداخت دنگ انتخاب کن.');
    if (!destinationOptions.some((x) => x.value === account)) return setError('حساب مقصد نامعتبر است.');
    const batch: Event[] = [];
    for (const memberId of members) {
      const value = validateAmount(entered(memberId), outstanding(memberId));
      if (value.error) return setError(`${memberName(store, memberId)}: ${value.error}`);
      batch.push({
        id: uuid(),
        kind: 'deposit',
        date,
        amount: value.n,
        memberId,
        accountId: account,
        destinationId: account,
        creditOnly: historic || undefined,
        period: payPeriod,
        description,
      });
    }
    try {
      validateDepositBatch(store, batch, today);
    } catch (ex) {
      return setError(String(ex instanceof Error ? ex.message : ex));
    }
    if (
      historic &&
      !window.confirm(
        `تاریخ دریافت ${jalaliLabel(date)} از امروز قدیمی‌تر است.\nفقط بستانکاری اعضای انتخاب‌شده ثبت می‌شود و هیچ پولی دوباره به موجودی صندوق اضافه نمی‌شود.\nادامه می‌دهید؟`
      )
    )
      return;
    if (saveMany(batch)) {
      setDescription('');
      setAmounts({});
      setError('');
    }
  }
  return (
    <form className="form-section" onSubmit={submit}>
      <div className="form-heading">
        <h2>واریز دنگ اعضا</h2>
        <p>اعتبار هر نفر جداگانه به حساب همان ماه اضافه می‌شود.</p>
      </div>
      <div className="form-grid">
        <PersianDate
          minPeriod={store.startPeriod}
          label="تاریخ واقعی دریافت وجه"
          value={date}
          onChange={setDate}
        />
        <SearchSelect
          label="حساب مقصد دریافت وجه"
          value={account}
          onChange={setAccount}
          options={destinationOptions}
        />
        <SearchSelect
          label="دوره تخصیص دنگ (ماه شمسی)"
          value={payPeriod}
          onChange={(v) => {
            setPayPeriod(v);
            setAmounts({});
          }}
          options={options}
        />
        <TextField label="توضیحات (اختیاری)" value={description} onChange={setDescription} />
      </div>
      {payPeriod < period && (
        <Notice tone="warning">
          این واریز برای بدهی {monthLabel(payPeriod)} ثبت می‌شود. دوره و مبلغ هر عضو را بررسی کنید.
        </Notice>
      )}
      <div className="deposit-member-list">
        <strong>اعضای پرداخت‌کننده (امکان انتخاب چند نفر)</strong>
        {eligible.map((m) => {
          const checked = members.includes(m.id),
            due = outstanding(m.id),
            older = previousDebt(store, m.id, payPeriod);
          return (
            <div className={`deposit-member-row ${checked ? 'selected' : ''}`} key={m.id}>
              <label className="deposit-member-toggle">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(ev) =>
                    setMembers((old) =>
                      ev.target.checked ? [...old, m.id] : old.filter((x) => x !== m.id)
                    )
                  }
                />
                <span>{m.name}</span>
              </label>
              {checked && (
                <MoneyInput
                  label="مبلغ دنگ این عضو"
                  value={entered(m.id)}
                  onChange={(value) =>
                    setAmounts((old) => ({ ...old, [`${payPeriod}|${m.id}`]: value }))
                  }
                  note={`تعهد وصول‌نشده ${money(due)}${older > 0 ? ` · بدهی ماه‌های قبلی ${money(older)}` : ''}`}
                />
              )}
            </div>
          );
        })}
      </div>
      <Notice>
        مبلغ اولیه هر عضو از تعهد همان ماه در تنظیمات می‌آید. پرداخت ماه آینده فقط پس از تسویه کامل
        ماه‌های قبلی همان عضو مجاز است.
      </Notice>
      {historic && (
        <Notice tone="warning">
          تاریخ دریافت قبل از امروز است. پس از تأیید، فقط اعتبار اعضای انتخاب‌شده ثبت می‌شود؛ موجودی
          صندوق دوباره افزایش نمی‌یابد.
        </Notice>
      )}
      {account === 'maryam-card' && (
        <Notice>
          حساب مقصد پیش‌فرض، کارت مریم است. واریزی‌های جدید در این کارت به‌صورت وجه خانوادگی امانی ثبت
          می‌شوند و خرید از این وجه، اعتبار شخصی جدید ایجاد نمی‌کند.
        </Notice>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <div className="form-footer">
        <SaveButton>{`ثبت واریز ${fnum(members.length)} عضو`}</SaveButton>
      </div>
    </form>
  );
}
type DraftInstallment = { id: string; dueDate: string; amount: string };
function PlanForm({ store, save }: { store: Store; save: (p: Plan) => boolean }) {
  const [title, setTitle] = useState(''),
    [provider, setProvider] = useState(
      store.providers.find((x) => !store.archivedProviders.includes(x)) || ''
    ),
    [owner, setOwner] = useState(
      store.members.find((m) => !store.archivedMembers.includes(m.id))?.id || ''
    ),
    [category, setCategory] = useState(
      store.categories.find((x) => !store.archivedCategories.includes(x)) || ''
    ),
    [amount, setAmount] = useState(''),
    [count, setCount] = useState(() => String(recommendedCount(provider))),
    [purchaseDate, setPurchaseDate] = useState(currentIso()),
    [firstDue, setFirstDue] = useState(currentIso()),
    [schedule, setSchedule] = useState<DraftInstallment[]>([]),
    [error, setError] = useState('');
  const rule = providerRule(provider, count);
  const countOptions: Option[] =
    rule === 'tara-two' || rule === 'tara-three'
      ? [
          { value: '2', label: '۲ قسط — همان روز در ماه‌های بعد' },
          { value: '3', label: '۳ قسط — اول هر ماه از ماه بعد' },
        ]
      : providerRule(provider, 4) === 'four-with-downpayment'
        ? [
            { value: '4', label: '۴ قسط — یک‌چهارم روز خرید' },
            { value: '1', label: '۱ قسط — تسویه اول ماه بعد' },
          ]
        : ['1', '2', '3', '4', '6', '10', '12', '18', '24', '36'].map((x) => ({
            value: x,
            label: `${fnum(Number(x))} قسط`,
          }));
  const sum = schedule.reduce(
    (a, x) => a + (Number.isFinite(parseToman(x.amount)) ? parseToman(x.amount) : 0),
    0
  );
  const guideline =
    rule === 'tara-three'
      ? 'تارا سه‌قسطه: بدون پیش‌پرداخت؛ سررسیدها روز اول سه ماه بعد از خرید هستند.'
      : rule === 'tara-two'
        ? 'تارا دو‌قسطه: بدون پیش‌پرداخت؛ اقساط در روز خرید در دو ماه بعد سررسید می‌شوند.'
        : rule === 'four-with-downpayment'
          ? 'اسنپ‌پی / دیجی‌پی چهارقسطه: ۲۵٪ مبلغ روز خرید سررسید می‌شود؛ سه قسط بعدی روز اول سه ماه شمسی بعد است.'
          : rule === 'pay-next-month'
            ? 'اسنپ‌پی / دیجی‌پی تک‌قسطه: تمام مبلغ روز اول ماه شمسی بعد تسویه می‌شود.'
            : 'سایر سرویس‌ها: تعداد اقساط و تاریخ قسط اول را انتخاب کنید.';
  function makeSchedule() {
    const v = validateAmount(amount);
    if (v.error) {
      setSchedule([]);
      return setError(v.error);
    }
    try {
      const next: { id: string; dueDate: string; amount: number }[] = buildProviderSchedule({
        provider,
        count: Number(count),
        total: v.n,
        purchaseDate,
        firstDue,
        createId: () => uuid(),
      });
      setSchedule(next.map((i) => ({ ...i, amount: String(i.amount) })));
      setError('');
    } catch (ex) {
      setSchedule([]);
      setError(String(ex instanceof Error ? ex.message : ex));
    }
  }
  useEffect(() => {
    if (amount.trim()) makeSchedule();
    else {
      setSchedule([]);
      setError('');
    }
  }, [provider, count, amount, purchaseDate, firstDue]);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateAmount(amount);
    if (v.error) return setError(v.error);
    if (!owner || !provider || !category) return setError('صاحب اعتبار، سرویس و دسته را انتخاب کنید.');
    if (!title.trim()) return setError('عنوان خرید ضروری است.');
    if (schedule.length !== Number(count)) return setError('جدول اقساط را بررسی یا بازسازی کنید.');
    if (schedule.some((i) => !safeToman(parseToman(i.amount))))
      return setError('مبلغ هر قسط باید عدد صحیح مثبت باشد.');
    if (sum !== v.n)
      return setError(`جمع اقساط ${money(sum)} است و باید با مبلغ کل ${money(v.n)} برابر باشد.`);
    if (new Set(schedule.map((i) => i.dueDate)).size !== schedule.length)
      return setError('سررسیدهای تکراری مجاز نیستند.');
    if (schedule.some((i) => i.dueDate < purchaseDate))
      return setError('سررسید قسط پیش از خرید مجاز نیست.');
    if (
      save({
        id: uuid(),
        title: title.trim(),
        provider,
        creditOwnerId: owner,
        category,
        createdDate: purchaseDate,
        total: v.n,
        installments: schedule.map((i) => ({ ...i, amount: parseToman(i.amount) })),
      })
    ) {
      setSchedule([]);
      setTitle('');
      setAmount('');
      setError('');
    }
  }
  return (
    <form className="form-section" onSubmit={submit}>
      <div className="form-heading">
        <h2>خرید جدید اقساطی</h2>
        <p>تقویم اقساط تارا، دیجی‌پی و اسنپ‌پی خودکار تنظیم می‌شود.</p>
      </div>
      <div className="form-grid">
        <TextField
          label="عنوان کالا یا خرید"
          value={title}
          onChange={setTitle}
          placeholder="مثلاً جاروبرقی"
        />
        <MoneyInput label="مبلغ کل قرارداد" value={amount} onChange={setAmount} />
        <SearchSelect
          label="سرویس اعتباری"
          value={provider}
          onChange={(v) => {
            setProvider(v);
            setCount(String(recommendedCount(v)));
            setSchedule([]);
          }}
          options={store.providers
            .filter((x) => !store.archivedProviders.includes(x))
            .map((x) => ({ value: x, label: x }))}
        />
        <SearchSelect
          label="مالک حساب اعتباری"
          value={owner}
          onChange={setOwner}
          options={store.members
            .filter((m) => !store.archivedMembers.includes(m.id))
            .map((m) => ({ value: m.id, label: m.name }))}
        />
        <SearchSelect
          label="دسته‌بندی هزینه"
          value={category}
          onChange={setCategory}
          options={store.categories
            .filter((x) => !store.archivedCategories.includes(x))
            .map((x) => ({ value: x, label: x }))}
        />
        <PersianDate
          minPeriod={store.startPeriod}
          label="تاریخ خرید"
          value={purchaseDate}
          onChange={setPurchaseDate}
        />
        <SearchSelect
          label="روش پرداخت / تعداد اقساط"
          value={count}
          onChange={(v) => {
            setCount(v);
            setSchedule([]);
          }}
          options={countOptions}
        />
        {rule === 'custom' && (
          <PersianDate
            minPeriod={store.startPeriod}
            label="سررسید قسط اول"
            value={firstDue}
            onChange={setFirstDue}
          />
        )}
      </div>
      <Notice>{guideline}</Notice>
      <div className="schedule-header">
        <strong>جدول سررسیدها (شمسی)</strong>
        <button type="button" className="btn btn-outline" onClick={makeSchedule}>
          <Plus size={16} /> بازسازی بر اساس قوانین سرویس
        </button>
      </div>
      {schedule.length > 0 && (
        <div className="schedule-list">
          {schedule.map((r, i) => (
            <div className="schedule-row" key={r.id}>
              <span className="schedule-number">{fnum(i + 1)}</span>
              {rule.startsWith('tara-') ? (
                <div className="control">
                  <span className="field-label">سررسید</span>
                  <strong>{jalaliLabel(r.dueDate)}</strong>
                </div>
              ) : (
                <PersianDate
                  minPeriod={store.startPeriod}
                  label={i === 0 && rule === 'four-with-downpayment' ? 'پیش‌پرداخت روز خرید' : 'سررسید'}
                  value={r.dueDate}
                  onChange={(v) =>
                    setSchedule((rows) => rows.map((x) => (x.id === r.id ? { ...x, dueDate: v } : x)))
                  }
                />
              )}
              <MoneyInput
                label="مبلغ قسط"
                value={r.amount}
                onChange={(v) =>
                  setSchedule((rows) => rows.map((x) => (x.id === r.id ? { ...x, amount: v } : x)))
                }
              />
            </div>
          ))}
          <div className={`schedule-total ${sum === parseToman(amount) ? 'good' : 'bad'}`}>
            جمع اقساط: <b>{money(sum)}</b>{' '}
            {sum === parseToman(amount) ? '✓' : '(با مبلغ خرید برابر نیست)'}
          </div>
        </div>
      )}
      {rule === 'four-with-downpayment' && (
        <Notice tone="warning">
          قسط اول در روز خرید سررسید دارد، اما «پرداخت‌شده» محسوب نمی‌شود. برای کاهش موجودی صندوق، مبلغ
          واقعی پرداخت‌شده را از بخش «پرداخت قسط» ثبت کن.
        </Notice>
      )}
      <Notice tone="warning">
        قرارداد به‌تنهایی موجودی صندوق یا اعتبار شخصی اعضا را تغییر نمی‌دهد؛ تنها ثبت پرداخت واقعی این
        کار را می‌کند.
      </Notice>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <div className="form-footer">
        <SaveButton>ثبت قرارداد اقساطی</SaveButton>
      </div>
    </form>
  );
}
function PaymentForm({
  store,
  save,
  initialInstallmentId = '',
}: {
  store: Store;
  save: (e: Event) => boolean;
  initialInstallmentId?: string;
}) {
  const available = useMemo(
    () =>
      ledger(store)
        .installments.filter((i) => i.remaining > 0)
        .map((i) => ({
          value: i.id,
          label: [
            i.plan.title,
            memberName(store, i.plan.creditOwnerId),
            i.plan.provider,
            jalaliLabel(i.dueDate),
            'مانده ' + money(i.remaining),
          ].join(' · '),
        })),
    [store]
  );
  const [id, setId] = useState(initialInstallmentId),
    [amount, setAmount] = useState(
      initialInstallmentId ? String(remainingInstallment(store, initialInstallmentId)) : ''
    ),
    [date, setDate] = useState(currentIso()),
    [source, setSource] = useState(''),
    [error, setError] = useState('');
  const remaining = id ? remainingInstallment(store, id) : 0,
    sourceOptions = useMemo(() => paymentSourceOptions(store), [store]);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !remaining) return setError('قسط پرداخت‌نشده‌ای را انتخاب کنید.');
    const v = validateAmount(amount, remaining);
    if (v.error) return setError(v.error);
    try {
      const payer = resolvePaymentSource(store, source);
      if (
        save({
          id: uuid(),
          kind: 'payment',
          date,
          amount: v.n,
          installmentId: id,
          ...payer,
          creditPeriod: jalaliKey(date),
          description: '',
        })
      ) {
        setId('');
        setAmount('');
        setError('');
      }
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : String(ex));
    }
  }
  return (
    <form className="form-section" onSubmit={submit}>
      <div className="form-heading">
        <h2>پرداخت قسط</h2>
        <p>ثبت پرداخت واقعی، کامل یا جزئی</p>
      </div>
      {available.length === 0 ? (
        <Notice tone="warning">
          قسط پرداخت‌نشده‌ای وجود ندارد. ابتدا از «خرید اقساطی» قرارداد بسازید.
        </Notice>
      ) : (
        <>
          <div className="form-grid">
            <div className="wide">
              <SearchSelect
                label="قسط موردنظر"
                value={id}
                onChange={(v) => {
                  setId(v);
                  setAmount(String(remainingInstallment(store, v)));
                  setError('');
                }}
                options={available}
              />
            </div>
            {id && (
              <MoneyInput
                label="مبلغ پرداختی"
                value={amount}
                onChange={setAmount}
                note={'مانده قابل پرداخت: ' + money(remaining)}
              />
            )}
            <PersianDate
              minPeriod={store.startPeriod}
              label="تاریخ واقعی پرداخت"
              value={date}
              onChange={setDate}
            />
            <SearchSelect
              label="چه کسی واقعاً پرداخت کرد؟"
              value={source}
              onChange={setSource}
              options={sourceOptions}
            />
          </div>
          <details className="payment-help">
            <summary>
              <Info size={17} /> نحوه محاسبه این پرداخت
            </summary>
            <p>
              {!source
                ? 'ابتدا مشخص کنید چه کسی پرداخت می‌کند.'
                : source === 'fund'
                  ? 'مبلغ از صندوق اصلی کم می‌شود و دنگ اعضا تغییری نمی‌کند.'
                  : source.startsWith('custody:')
                    ? 'مبلغ از پول صندوق نزد کارت کم می‌شود و دنگ شخصی تغییری نمی‌کند.'
                    : 'مبلغ پرداختی به اعتبار دنگ همان عضو اضافه می‌شود.'}{' '}
              هزینه قسط دوباره به مخارج خانه اضافه نمی‌شود.
            </p>
          </details>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="form-footer">
            <SaveButton>ثبت پرداخت قسط</SaveButton>
          </div>
        </>
      )}
    </form>
  );
}
function TransferForm({ store, save }: { store: Store; save: (e: Event) => boolean }) {
  const [amount, setAmount] = useState(''),
    [date, setDate] = useState(currentIso()),
    [from, setFrom] = useState('fund'),
    [to, setTo] = useState(
      store.accounts.find((a) => a.id !== 'fund' && !store.archivedAccounts.includes(a.id))?.id || ''
    ),
    [description, setDescription] = useState(''),
    [error, setError] = useState('');
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateAmount(amount);
    if (v.error) return setError(v.error);
    if (from === to) return setError('حساب مبدأ و مقصد نمی‌توانند یکسان باشند.');
    if (
      save({
        id: uuid(),
        kind: 'transfer',
        date,
        amount: v.n,
        accountId: from,
        destinationId: to,
        description,
      })
    ) {
      setAmount('');
      setDescription('');
      setError('');
    }
  }
  return (
    <form className="form-section" onSubmit={submit}>
      <div className="form-heading">
        <h2>انتقال وجه</h2>
        <p>صرفاً جابه‌جایی پول؛ نه هزینه و نه پرداخت دنگ</p>
      </div>
      <div className="form-grid">
        <MoneyInput label="مبلغ انتقال" value={amount} onChange={setAmount} />
        <PersianDate
          minPeriod={store.startPeriod}
          label="تاریخ انتقال"
          value={date}
          onChange={setDate}
        />
        <SearchSelect
          label="از حساب"
          value={from}
          onChange={setFrom}
          options={store.accounts
            .filter((a) => !store.archivedAccounts.includes(a.id))
            .map((a) => ({ value: a.id, label: a.name }))}
        />
        <SearchSelect
          label="به حساب"
          value={to}
          onChange={setTo}
          options={store.accounts
            .filter((a) => !store.archivedAccounts.includes(a.id))
            .map((a) => ({ value: a.id, label: a.name }))}
        />
        <TextField
          label="علت انتقال / شماره پیگیری"
          value={description}
          onChange={setDescription}
          wide
          placeholder="مثلاً انتقال برای مدیریت نقدینگی"
        />
      </div>
      <Notice tone="warning">
        این عملیات هیچ اعتبار دنگ یا هزینه‌ای ایجاد نمی‌کند. فقط تغییر حساب صندوق در مانده صندوق منعکس
        می‌شود. برای واریز سهم از «واریز دنگ» و برای بازپرداخت طلب از «تسویه» استفاده کن.{' '}
      </Notice>
      {error && <div className="form-error">{error}</div>}
      <div className="form-footer">
        <SaveButton>ثبت انتقال وجه</SaveButton>
      </div>
    </form>
  );
}
function SettlementForm({
  store,
  save,
  period,
}: {
  store: Store;
  save: (e: Event) => boolean;
  period: string;
}) {
  const [helpAction, setHelpAction] = useState<'creditMove' | 'refund' | 'waiver' | null>(null),
    [action, setAction] = useState<'creditMove' | 'refund' | 'waiver'>('creditMove'),
    [member, setMember] = useState(
      store.members.find((m) => !store.archivedMembers.includes(m.id))?.id || ''
    ),
    [source, setSource] = useState(period),
    [target, setTarget] = useState(offsetMonth(period, 1)),
    [date, setDate] = useState(currentIso()),
    [amount, setAmount] = useState(''),
    [description, setDescription] = useState(''),
    [refundAccount, setRefundAccount] = useState(
      (custodyBalances(store)['maryam-card'] || 0) > 0 ? 'maryam-card' : 'fund'
    ),
    [error, setError] = useState('');
  const spare = availableSurplus(store, member, source),
    owed = Math.max(
      0,
      obligation(store, member, source) -
        waived(store, member, source) -
        memberCredits(store, member, source)
    );
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const limit = action === 'waiver' ? owed : spare;
    const v = validateAmount(amount, limit);
    if (v.error) return setError(v.error);
    if (action === 'creditMove' && source === target)
      return setError('ماه مبدأ و ماه مقصد باید متفاوت باشند.');
    if (
      action === 'refund' &&
      refundAccount !== 'fund' &&
      (custodyBalances(store)[refundAccount] || 0) < v.n
    )
      return setError('اعتبار وجه امانی در حساب انتخابی برای بازپرداخت کافی نیست.');
    if (!description.trim() && action === 'waiver')
      return setError('برای بخشودگی، نوشتن دلیل الزامی است.');
    if (action === 'waiver' || action === 'refund') {
      const heading = action === 'waiver' ? 'بخشودگی بدهی' : 'بازپرداخت مازاد';
      const note =
        action === 'waiver'
          ? 'این مبلغ از بدهی عضو کم می‌شود و وجهی وارد صندوق نمی‌شود.'
          : 'این مبلغ از موجودی واقعی صندوق خارج و از اعتبار مازاد عضو کسر می‌شود.';
      if (
        !window.confirm(
          `${heading} برای ${memberName(store, member)} به مبلغ ${money(v.n)} در ${monthLabel(source)}؟\n${note}\nپس از ثبت مالی، حذف مستقیم این رویداد مجاز نیست.`
        )
      )
        return;
    }
    const base = { id: uuid(), date, amount: v.n, memberId: member, description };
    const tx: Event =
      action === 'creditMove'
        ? { ...base, kind: 'creditMove', sourcePeriod: source, targetPeriod: target }
        : action === 'refund'
          ? { ...base, kind: 'refund', period: source, accountId: refundAccount }
          : { ...base, kind: 'waiver', period: source };
    if (save(tx)) {
      setAmount('');
      setDescription('');
      setError('');
    }
  }
  return (
    <form className="form-section" onSubmit={submit}>
      <div className="form-heading">
        <h2>تسویه و اصلاح مانده</h2>
        <p>انتقال اعتبار مازاد، بازپرداخت از صندوق یا بخشودگی بدهی</p>
      </div>
      <div className="settlement-selector" aria-label="انتخاب نوع تسویه">
        {(
          [
            {
              id: 'creditMove',
              label: 'انتقال اعتبار',
              detail:
                'اعتبار مازاد یک ماه را به ماه دیگر اختصاص می‌دهد. هیچ پولی بین حساب‌ها جابه‌جا نمی‌شود.',
              example:
                'مثال: احمد ۱۰ میلیون تومان دنگ داشته ولی ۱۳ میلیون تومان خرید شخصی خانه انجام داده است؛ ۳ میلیون اعتبار مازاد مهر به آبان منتقل می‌شود و از تعهد آبان کم می‌کند.',
            },
            {
              id: 'refund',
              label: 'بازپرداخت مازاد',
              detail:
                'صندوق به عضو بستانکار پول پرداخت می‌کند و به همان اندازه اعتبار اضافه او مصرف می‌شود. موجودی صندوق باید کافی باشد.',
              example:
                'مثال: مریم ۲ میلیون تومان بیشتر از دنگ خود خرج کرده است؛ صندوق ۲ میلیون به او بازمی‌گرداند. موجودی صندوق ۲ میلیون کم می‌شود و طلب مازاد مریم صفر می‌شود.',
            },
            {
              id: 'waiver',
              label: 'بخشودگی بدهی',
              detail:
                'مدیر بخشی از بدهی پرداخت‌نشده عضو را با ذکر دلیل می‌بخشد؛ این عمل واریز وجه نیست و موجودی صندوق را افزایش نمی‌دهد.',
              example:
                'مثال: مهدی ۱۰ میلیون تعهد دارد و ۶ میلیون پرداخت کرده است؛ مدیر ۴ میلیون باقی‌مانده را با ذکر دلیل می‌بخشد. مانده بدهی صفر می‌شود و صندوق تغییری نمی‌کند.',
            },
          ] as const
        ).map((a) => (
          <div className="settlement-option" key={a.id}>
            <button
              type="button"
              className={`settlement-action ${action === a.id ? 'active' : ''}`}
              aria-pressed={action === a.id}
              onClick={() => {
                setAction(a.id);
                setAmount('');
                setError('');
              }}
            >
              {a.label}
            </button>
            <button
              type="button"
              className={`settlement-help-button ${helpAction === a.id ? 'active' : ''}`}
              aria-label={`راهنما و مثال ${a.label}`}
              title={`راهنما و مثال ${a.label}`}
              aria-expanded={helpAction === a.id}
              aria-controls={`help-${a.id}`}
              onClick={() => setHelpAction((v) => (v === a.id ? null : a.id))}
            >
              <Info size={18} />
            </button>
            {helpAction === a.id && (
              <div id={`help-${a.id}`} className="settlement-explanation" role="note">
                <strong>کاربرد {a.label}</strong>
                <p>{a.detail}</p>
                <strong>مثال کاربردی</strong>
                <p>{a.example}</p>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="form-grid">
        <SearchSelect
          label="عضو"
          value={member}
          onChange={setMember}
          options={store.members
            .filter((m) => !store.archivedMembers.includes(m.id))
            .map((m) => ({ value: m.id, label: m.name }))}
        />
        <SearchSelect
          label={action === 'waiver' ? 'ماه بدهی' : 'ماه دارای اعتبار مازاد'}
          value={source}
          onChange={setSource}
          options={periodOptions(source, store.startPeriod)}
        />
        {action === 'creditMove' && (
          <SearchSelect
            label="ماه مقصد اعتبار"
            value={target}
            onChange={setTarget}
            options={periodOptions(target, store.startPeriod)}
          />
        )}
        <MoneyInput
          label="مبلغ تسویه"
          value={amount}
          onChange={setAmount}
          note={`حداکثر مجاز بر مبنای مانده فعلی: ${money(action === 'waiver' ? owed : spare)}`}
        />
        <PersianDate
          minPeriod={store.startPeriod}
          label="تاریخ عملیات"
          value={date}
          onChange={setDate}
        />
        {action === 'refund' && (
          <SearchSelect
            label="حساب پرداخت‌کننده بازپرداخت"
            value={refundAccount}
            onChange={setRefundAccount}
            options={store.accounts
              .filter((a) => !store.archivedAccounts.includes(a.id))
              .map((a) => ({ value: a.id, label: a.name }))}
          />
        )}
        <TextField
          label={action === 'waiver' ? 'دلیل بخشودگی (الزامی)' : 'توضیحات'}
          value={description}
          onChange={setDescription}
          wide
          placeholder="شرح تصمیم مدیر"
        />
      </div>
      <Notice tone={action === 'waiver' ? 'warning' : 'info'}>
        {action === 'creditMove'
          ? 'اعتبار مازاد از ماه مبدأ کسر و به ماه مقصد تخصیص داده می‌شود؛ وجهی جابه‌جا نمی‌شود.'
          : action === 'refund'
            ? 'مبلغ از موجودی صندوق خارج می‌شود و اعتبار مازاد همان ماه کاهش می‌یابد.'
            : 'بدهی قابل وصول عضو کاهش می‌یابد، اما وجهی به صندوق وارد نمی‌شود.'}
      </Notice>
      {action === 'refund' && (
        <div className="settlement-available-fund">
          موجودی فعلی صندوق: <strong>{money(fundBalance(store))}</strong>
        </div>
      )}
      {error && <div className="form-error">{error}</div>}
      <div className="form-footer">
        <SaveButton>ثبت تصمیم تسویه</SaveButton>
      </div>
    </form>
  );
}
export function OperationsView({
  store,
  operation,
  setOperation,
  save,
  saveMany,
  savePlan,
  period,
  paymentSelection,
}: {
  store: Store;
  operation: Operation;
  setOperation: (op: Operation) => void;
  save: (e: Event) => boolean;
  saveMany: (e: Event[]) => boolean;
  savePlan: (p: Plan) => boolean;
  period: string;
  paymentSelection: string;
}) {
  return (
    <div className="page-block">
      <div className="page-heading">
        <div>
          <h1>ثبت عملیات مالی</h1>
          <p>هر عملیات فرم و مسیر مخصوص خودش را دارد</p>
        </div>
        <span className="count-badge">۶ عملیات</span>
      </div>
      <div className="operation-shell">
        <div className="operation-tabs">
          {operations.map((o) => (
            <button
              type="button"
              key={o.id}
              className={operation === o.id ? 'active' : ''}
              onClick={() => setOperation(o.id)}
            >
              <span className="op-icon">
                <o.icon size={19} />
              </span>
              <span className="op-copy">
                <b>{o.label}</b>
                <small>{o.sub}</small>
              </span>
            </button>
          ))}
        </div>
        <section
          className="card operation-form"
          key={operation === 'payment' ? 'payment:' + paymentSelection : operation}
        >
          {operation === 'purchase' ? (
            <PurchaseForm store={store} saveMany={saveMany} period={period} />
          ) : operation === 'deposit' ? (
            <DepositForm store={store} saveMany={saveMany} period={period} />
          ) : operation === 'plan' ? (
            <PlanForm store={store} save={savePlan} />
          ) : operation === 'payment' ? (
            <PaymentForm store={store} save={save} initialInstallmentId={paymentSelection} />
          ) : operation === 'transfer' ? (
            <TransferForm store={store} save={save} />
          ) : (
            <SettlementForm store={store} save={save} period={period} />
          )}
        </section>
      </div>
    </div>
  );
}
