import {
  ArchiveRestore,
  ChevronDown,
  CloudDownload,
  Download,
  HardDrive,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import release from '../release/release.json';
import { MoneyInput, SearchSelect, TextField } from './controls';
import {
  BackupPolicy,
  Snapshot,
  backupNow,
  exportPortableBackup,
  fromEnvelope,
  importPortableBackup,
  inspectPortableBackup,
  listBackups,
  readBackupStore,
} from './database';
import { eventMonths } from './native-ledger.mjs';
import { assertStartPeriodChange } from './start-period.mjs';
import { Store, baseObligation, initialStore, obligation } from './types';
import {
  MIN_FINANCIAL_PERIOD,
  currentIso,
  fnum,
  jalaliKey,
  monthLabel,
  offsetMonth,
  parseMonthKey,
  parseToman,
  tomanWords,
} from './utils';
import { periodOptions } from './period-options';
import { money } from './presentation';
const id = () => crypto.randomUUID();

function startChoices(selected: string) {
  const until = offsetMonth(jalaliKey(currentIso()) > selected ? jalaliKey(currentIso()) : selected, 12),
    a = [];
  for (let p = MIN_FINANCIAL_PERIOD, i = 0; p <= until && i < 240; p = offsetMonth(p, 1), i++)
    a.push({ value: p, label: monthLabel(p) });
  return a;
}
// Native details preserve keyboard accessibility and start collapsed on every mount.
function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="card settings-card settings-accordion">
      <summary className="settings-accordion-heading">
        <h3>{title}</h3>
        <span className="settings-accordion-hint">
          برای نمایش جزئیات لمس کنید <ChevronDown size={18} />
        </span>
      </summary>
      <div className="settings-accordion-body">{children}</div>
    </details>
  );
}
function Confirm({
  text,
  onConfirm,
  onCancel,
}: {
  text: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="danger-confirm">
      <p>{text}</p>
      <div className="button-row">
        <button type="button" className="btn btn-danger" onClick={onConfirm}>
          تأیید
        </button>
        <button type="button" className="btn btn-outline" onClick={onCancel}>
          انصراف
        </button>
      </div>
    </div>
  );
}
function EditableRows({
  title,
  rows,
  create,
  rename,
  remove,
  restore,
}: {
  title: string;
  rows: { key: string; label: string; sub?: string; archived?: boolean }[];
  create: (name: string) => string | void;
  rename: (key: string, name: string) => string | void;
  remove: (key: string) => string | void;
  restore: (key: string) => void;
}) {
  const [text, setText] = useState(''),
    [editing, setEditing] = useState(''),
    [name, setName] = useState(''),
    [confirm, setConfirm] = useState(''),
    [message, setMessage] = useState('');
  return (
    <Box title={title}>
      <div className="category-add">
        <input
          value={text}
          placeholder={`افزودن ${title}...`}
          onChange={(e) => setText(e.target.value)}
          maxLength={80}
        />
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            const msg = create(text.trim());
            if (msg) setMessage(msg);
            else {
              setMessage('مورد جدید ثبت شد.');
              setText('');
            }
          }}
        >
          <Plus size={16} /> افزودن
        </button>
      </div>
      <div className="settings-items">
        {rows.map((r) => (
          <div className={`settings-item ${r.archived ? 'item-archived' : ''}`} key={r.key}>
            <div className="settings-item-info">
              <strong>{r.label}</strong>
              {r.sub && <small>{r.sub}</small>}
              {r.archived && <small>بایگانی شده؛ در فرم‌های جدید نمایش داده نمی‌شود.</small>}
            </div>
            <div className="settings-item-actions">
              {r.archived ? (
                <button
                  type="button"
                  className="btn btn-outline small-action"
                  onClick={() => restore(r.key)}
                >
                  <ArchiveRestore size={15} /> بازگردانی
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-outline small-action"
                    onClick={() => {
                      setEditing(r.key);
                      setName(r.label);
                      setConfirm('');
                    }}
                  >
                    <Pencil size={15} /> ویرایش
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline small-action danger"
                    onClick={() => {
                      setConfirm(r.key);
                      setEditing('');
                    }}
                  >
                    <Trash2 size={15} /> حذف
                  </button>
                </>
              )}
            </div>
            {editing === r.key && (
              <div className="inline-edit">
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const result = rename(r.key, name.trim());
                    if (result) setMessage(result);
                    else {
                      setMessage('نام با موفقیت تغییر کرد.');
                      setEditing('');
                    }
                  }}
                >
                  ذخیره
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setEditing('')}>
                  لغو
                </button>
              </div>
            )}
            {confirm === r.key && (
              <Confirm
                text={`«${r.label}» حذف شود؟ اگر در سوابق استفاده شده باشد، به‌جای حذف دائمی بایگانی خواهد شد.`}
                onConfirm={() => {
                  const result = remove(r.key);
                  setConfirm('');
                  setMessage(result || 'حذف / بایگانی انجام شد.');
                }}
                onCancel={() => setConfirm('')}
              />
            )}
          </div>
        ))}
      </div>
      {message && (
        <p className="status-note" role="status">
          {message}
        </p>
      )}
    </Box>
  );
}
export function SettingsView({
  store,
  update,
  period,
  replace,
  lockPeriod,
  adjustObligation,
  reloadAfterDirectRestore,
  setStartPeriod,
}: {
  store: Store;
  update: (fn: (s: Store) => Store) => void;
  period: string;
  setStartPeriod: (period: string) => void;
  replace: (s: Store) => Promise<void>;
  lockPeriod: (p: string, locked: boolean, reason: string) => Promise<void>;
  adjustObligation: (m: string, p: string, n: number, reason: string) => Promise<void>;
  reloadAfterDirectRestore: (s: Store) => void;
}) {
  const [startCandidate, setStartCandidate] = useState(store.startPeriod);
  const [adjustPerson, setAdjustPerson] = useState(store.members[0]?.id || ''),
    [adjustPeriod, setAdjustPeriod] = useState(period),
    [adjustMoney, setAdjustMoney] = useState(''),
    [adjustReason, setAdjustReason] = useState('');
  const [lockReason, setLockReason] = useState(''),
    [lockMonth, setLockMonth] = useState(period);
  const [month, setMonth] = useState(period),
    [defaultMoney, setDefaultMoney] = useState(String(store.defaultContribution)),
    [openingMoney, setOpeningMoney] = useState(String(store.openingBalance));
  const [accountKind, setAccountKind] = useState<'personal' | 'other'>('other'),
    [accountOwner, setAccountOwner] = useState(''),
    [selectedAccount, setSelectedAccount] = useState(''),
    [editAccountKind, setEditAccountKind] = useState<'personal' | 'other'>('other'),
    [editAccountOwner, setEditAccountOwner] = useState(''),
    [feedback, setFeedback] = useState(''),
    [confirmReset, setConfirmReset] = useState(false),
    [snapshots, setSnapshots] = useState<Snapshot[]>([]),
    [restoreId, setRestoreId] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => setStartCandidate(store.startPeriod), [store.startPeriod]);
  useEffect(() => {
    setMonth((p) => (p < store.startPeriod ? store.startPeriod : p));
    setLockMonth((p) => (p < store.startPeriod ? store.startPeriod : p));
    setAdjustPeriod((p) => (p < store.startPeriod ? store.startPeriod : p));
  }, [store.startPeriod]);
  useEffect(() => setDefaultMoney(String(store.defaultContribution)), [store.defaultContribution]);
  useEffect(() => setOpeningMoney(String(store.openingBalance)), [store.openingBalance]);
  const status = (t: string) => setFeedback(t);
  const refresh = () =>
    listBackups()
      .then(setSnapshots)
      .catch((e) => status(String(e)));
  useEffect(() => {
    refresh();
  }, []);
  const change = (fn: (s: Store) => Store) => update(fn);
  const protectedMonths = React.useMemo(
    () => new Set([...store.closedPeriods, ...store.events.flatMap(eventMonths)]),
    [store]
  );
  const freezePast = (s: Store) => {
    const overrides = { ...s.contributionOverrides };
    const current = jalaliKey(currentIso());
    for (
      let p = s.startPeriod, i = 0;
      parseMonthKey(p) <= parseMonthKey(current) && i < 400;
      p = offsetMonth(p, 1), i++
    ) {
      for (const member of s.members) {
        const k = `${p}|${member.id}`;
        if (overrides[k] === undefined) overrides[k] = baseObligation(s, member.id, p);
      }
    }
    for (const p of protectedMonths)
      for (const m of s.members) overrides[p + '|' + m.id] ??= baseObligation(s, m.id, p);
    return overrides;
  };
  const renameMember = (key: string, name: string) => {
    if (!name) return 'نام عضو خالی است.';
    if (store.members.some((m) => m.id !== key && m.name === name)) return 'نام عضو تکراری است.';
    change((s) => ({ ...s, members: s.members.map((m) => (m.id === key ? { ...m, name } : m)) }));
  };
  const removeMember = (key: string) => {
    const used =
      store.events.some(
        (e) => ('memberId' in e && e.memberId === key) || ('paidById' in e && e.paidById === key)
      ) ||
      store.plans.some((p) => p.creditOwnerId === key) ||
      store.accounts.some((a) => a.ownerId === key) ||
      Object.keys(store.contributionOverrides).some((x) => x.endsWith('|' + key));
    if (used) {
      change((s) => ({
        ...s,
        contributionOverrides: freezePast(s),
        members: s.members.map((m) => (m.id === key ? { ...m, contributes: false } : m)),
        archivedMembers: [...new Set([...s.archivedMembers, key])],
      }));
      return 'عضو دارای سابقه است و از ماه‌های آینده معاف و بایگانی شد.';
    }
    change((s) => ({ ...s, members: s.members.filter((m) => m.id !== key) }));
  };
  const renameAccount = (key: string, name: string) => {
    if (!name) return 'نام حساب خالی است.';
    if (store.accounts.some((a) => a.id !== key && a.name === name)) return 'حساب تکراری است.';
    change((s) => ({ ...s, accounts: s.accounts.map((a) => (a.id === key ? { ...a, name } : a)) }));
  };
  const removeAccount = (key: string) => {
    if (key === 'fund') return 'صندوق اصلی را نمی‌توان حذف کرد.';
    const used = store.events.some(
      (e) =>
        ('accountId' in e && e.accountId === key) || ('destinationId' in e && e.destinationId === key)
    );
    if (used) {
      change((s) => ({ ...s, archivedAccounts: [...new Set([...s.archivedAccounts, key])] }));
      return 'حساب در سوابق استفاده شده و بایگانی شد.';
    }
    change((s) => ({ ...s, accounts: s.accounts.filter((a) => a.id !== key) }));
  };
  const renameCategory = (key: string, name: string) => {
    if (!name) return 'عنوان دسته خالی است.';
    if (store.categories.includes(name) && name !== key) return 'دسته تکراری است.';
    if (
      (store.events.some((e) => e.kind === 'purchase' && e.category === key) ||
        store.plans.some((p) => p.category === key)) &&
      !confirm(
        'این دسته در سوابق استفاده شده است. تغییر نام در گزارش‌های گذشته هم نمایش داده می‌شود. ادامه می‌دهی؟'
      )
    )
      return 'تغییر نام لغو شد.';
    change((s) => ({
      ...s,
      categories: s.categories.map((c) => (c === key ? name : c)),
      archivedCategories: s.archivedCategories.map((c) => (c === key ? name : c)),
      events: s.events.map((e) =>
        e.kind === 'purchase' && e.category === key ? { ...e, category: name } : e
      ),
      plans: s.plans.map((p) => (p.category === key ? { ...p, category: name } : p)),
    }));
  };
  const removeCategory = (key: string) => {
    if (
      store.events.some((e) => e.kind === 'purchase' && e.category === key) ||
      store.plans.some((p) => p.category === key)
    ) {
      change((s) => ({ ...s, archivedCategories: [...new Set([...s.archivedCategories, key])] }));
      return 'دسته مورد استفاده است و بایگانی شد.';
    }
    change((s) => ({ ...s, categories: s.categories.filter((x) => x !== key) }));
  };
  const renameProvider = (key: string, name: string) => {
    if (!name) return 'عنوان ارائه‌دهنده خالی است.';
    if (store.providers.includes(name) && name !== key) return 'نام تکراری است.';
    if (
      store.plans.some((p) => p.provider === key) &&
      !confirm('نام این سرویس در قراردادهای قبلی هم تغییر می‌کند. ادامه می‌دهی؟')
    )
      return 'تغییر نام لغو شد.';
    change((s) => ({
      ...s,
      providers: s.providers.map((x) => (x === key ? name : x)),
      archivedProviders: s.archivedProviders.map((x) => (x === key ? name : x)),
      plans: s.plans.map((p) => (p.provider === key ? { ...p, provider: name } : p)),
    }));
  };
  const removeProvider = (key: string) => {
    if (store.plans.some((p) => p.provider === key)) {
      change((s) => ({ ...s, archivedProviders: [...new Set([...s.archivedProviders, key])] }));
      return 'ارائه‌دهنده دارای قرارداد است و بایگانی شد.';
    }
    change((s) => ({ ...s, providers: s.providers.filter((x) => x !== key) }));
  };
  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
      refresh();
    } catch (e) {
      status(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function importJson(file?: File) {
    if (!file) return;
    await run(async () => {
      if (file.size > 12_000_000) throw Error('فایل بیش از ۱۲ مگابایت است.');
      const json = JSON.parse(await file.text()) as unknown;
      const restored =
        json && typeof json === 'object' && (json as { format?: string }).format === 'dang-encrypted'
          ? await (
              await import('./drive')
            ).decryptBackup(json, window.prompt('رمز فایل پشتیبان قدیمی را وارد کنید') ?? '')
          : fromEnvelope(json);
      if (
        !confirm(
          `اطلاعات فعلی با ${restored.events.length} تراکنش جایگزین شوند؟ قبل از بازیابی یک فایل پشتیبان خارج از گوشی نگه دار.`
        )
      )
        return;
      await replace(restored);
      status('بازیابی انجام شد.');
    });
  }
  async function restoreSnapshot() {
    const item = snapshots.find((x) => x.id === restoreId);
    if (!item) return status('یک نسخه انتخاب کن.');
    await run(async () => {
      const data = await readBackupStore(item.id);
      if (!confirm('تمام داده‌های فعلی با این نسخه جایگزین شوند؟')) return;
      await replace(data);
      setRestoreId('');
      status('نسخه محلی بازیابی شد.');
    });
  }
  return (
    <div className="page-block">
      <div className="page-heading">
        <div>
          <h1>تنظیمات و امنیت دُنگ</h1>
          <p>بخش‌ها به‌صورت پیش‌فرض بسته‌اند؛ هر بخش را برای ویرایش باز کنید.</p>
        </div>
        <span className="count-badge">نسخه V{release.versionName}</span>
      </div>
      <div className="settings-stack">
        <Box title="تنظیمات پایه صندوق و دنگ">
          <div className="form-grid">
            <div className="control">
              <MoneyInput label="دنگ پیش‌فرض هر عضو" value={defaultMoney} onChange={setDefaultMoney} />
              <button
                className="btn btn-outline small-action"
                onClick={() => {
                  const n = parseToman(defaultMoney);
                  if (!Number.isSafeInteger(n) || n < 0 || n > 900_000_000_000_000)
                    return status('مبلغ دنگ نامعتبر است.');
                  change((s) => ({
                    ...s,
                    contributionOverrides: freezePast(s),
                    defaultContribution: n,
                  }));
                  status('مبلغ پیش‌فرض برای ماه‌های آینده ذخیره شد.');
                }}
              >
                ذخیره دنگ پیش‌فرض
              </button>
            </div>
            <div className="control">
              <MoneyInput
                label="موجودی افتتاحیه صندوق"
                value={openingMoney}
                onChange={setOpeningMoney}
              />
              <button
                className="btn btn-outline small-action"
                onClick={() => {
                  const n = parseToman(openingMoney);
                  if (!Number.isSafeInteger(n) || n < 0 || n > 900_000_000_000_000)
                    return status('مبلغ نامعتبر است.');
                  if (store.events.length > 0)
                    return status(
                      'موجودی افتتاحیه پس از ثبت تراکنش قفل است؛ برای اصلاح، رویداد مالی اصلاحی لازم است.'
                    );
                  change((s) => ({ ...s, openingBalance: n }));
                  status('موجودی افتتاحیه ذخیره شد.');
                }}
              >
                ذخیره موجودی افتتاحیه
              </button>
            </div>
          </div>
          <div className="form-grid">
            <div className="control">
              <SearchSelect
                label="شروع دوره‌های دنگ"
                value={startCandidate}
                onChange={setStartCandidate}
                options={startChoices(startCandidate)}
              />
              <button
                type="button"
                className="btn btn-outline small-action"
                disabled={startCandidate === store.startPeriod}
                onClick={() => {
                  try {
                    assertStartPeriodChange(store, startCandidate);
                    if (
                      !confirm(
                        `شروع دنگ از ${monthLabel(store.startPeriod)} به ${monthLabel(startCandidate)} تغییر کند؟ سوابق قبلی حذف نخواهند شد.`
                      )
                    )
                      return;
                    setStartPeriod(startCandidate);
                    status('در حال ثبت ماه شروع…');
                  } catch (e) {
                    status(e instanceof Error ? e.message : String(e));
                  }
                }}
              >
                ذخیره شروع دنگ
              </button>
              <small>
                شروع فعلی: {monthLabel(store.startPeriod)}. انتخاب ماه جدید، تعهد ماه‌های پیش از شروع را
                صفر می‌کند؛ ماه‌های دارای سند یا قسط قبلی قابل حذف از دوره نیستند.
              </small>
            </div>
            <div className="control">
              <small>
                موجودی و دنگ ماهانه به تومان هستند. در صورت وجود سوابق، تغییر مبنای افتتاحیه قفل می‌شود.
              </small>
            </div>
          </div>
        </Box>
        <Box title="تعهد ماهانه هر عضو">
          <div className="settings-period">
            <SearchSelect
              label="ماه شمسی"
              value={month}
              onChange={setMonth}
              options={periodOptions(month, store.startPeriod)}
            />
          </div>
          {protectedMonths.has(month) && (
            <p>این ماه سابقه دارد. مبلغ دنگ را از بخش تعدیل حسابرسی‌شده تغییر دهید.</p>
          )}
          <div className="override-list">
            {store.members
              .filter((m) => !store.archivedMembers.includes(m.id))
              .map((m) => {
                const key = `${month}|${m.id}`,
                  n =
                    store.contributionOverrides[key] ?? (m.contributes ? store.defaultContribution : 0);
                return (
                  <div className="override-row" key={m.id}>
                    <div className="person">
                      <span className="avatar">{m.name[0]}</span>
                      <strong>{m.name}</strong>
                    </div>
                    <label className="toggle" title="عضو پرداخت‌کننده در ماه‌های آینده">
                      <input
                        type="checkbox"
                        checked={m.contributes}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          change((s) => ({
                            ...s,
                            contributionOverrides: freezePast(s),
                            members: s.members.map((x) =>
                              x.id === m.id ? { ...x, contributes: enabled } : x
                            ),
                          }));
                        }}
                      />
                      <span />
                    </label>
                    <div className="override-money">
                      <input
                        disabled={protectedMonths.has(month)}
                        aria-label={`دنگ ${m.name}`}
                        dir="ltr"
                        inputMode="numeric"
                        value={fnum(n)}
                        onChange={(e) => {
                          const val = parseToman(e.target.value);
                          if (Number.isSafeInteger(val) && val >= 0 && val <= 900_000_000_000_000)
                            change((s) => ({
                              ...s,
                              contributionOverrides: { ...s.contributionOverrides, [key]: val },
                            }));
                        }}
                      />
                      <span>تومان</span>
                      <small className="override-words">{tomanWords(n)}</small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      title="پاک‌کردن استثنای این ماه"
                      disabled={
                        protectedMonths.has(month) || store.contributionOverrides[key] === undefined
                      }
                      onClick={() =>
                        change((s) => {
                          const overrides = { ...s.contributionOverrides };
                          delete overrides[key];
                          return { ...s, contributionOverrides: overrides };
                        })
                      }
                    >
                      <RotateCcw size={16} />
                    </button>
                  </div>
                );
              })}
          </div>
        </Box>
        <EditableRows
          title="اعضای خانه"
          rows={store.members.map((m) => ({
            key: m.id,
            label: m.name,
            sub: m.contributes ? 'دارای دنگ پیش‌فرض' : 'معاف از دنگ پیش‌فرض',
            archived: store.archivedMembers.includes(m.id),
          }))}
          create={(name) => {
            if (!name) return 'نام وارد کن.';
            if (store.members.some((m) => m.name === name)) return 'نام تکراری است.';
            change((s) => {
              const key = id(),
                overrides = { ...s.contributionOverrides };
              for (let p = s.startPeriod; p < jalaliKey(currentIso()); p = offsetMonth(p, 1))
                overrides[p + '|' + key] = 0;
              for (const p of s.closedPeriods) overrides[p + '|' + key] = 0;
              return {
                ...s,
                contributionOverrides: overrides,
                members: [...s.members, { id: key, name, contributes: true }],
              };
            });
          }}
          rename={renameMember}
          remove={removeMember}
          restore={(key) =>
            change((s) => ({ ...s, archivedMembers: s.archivedMembers.filter((x) => x !== key) }))
          }
        />
        <Box title="نوع و مالک حساب جدید">
          <div className="form-grid">
            <SearchSelect
              label="نوع حساب جدید"
              value={accountKind}
              onChange={(v) => setAccountKind(v as 'personal' | 'other')}
              options={[
                { value: 'other', label: 'حساب دیگر' },
                { value: 'personal', label: 'حساب شخصی' },
              ]}
            />
            <SearchSelect
              label="مالک (اختیاری)"
              value={accountOwner}
              onChange={setAccountOwner}
              options={[
                { value: '', label: 'بدون مالک مشخص' },
                ...store.members.map((m) => ({ value: m.id, label: m.name })),
              ]}
            />
          </div>
          <p className="muted">
            هنگام افزودن حساب در بخش بعد، این نوع و مالک به حساب جدید اختصاص داده می‌شود. صندوق اصلی ثابت
            است.
          </p>
        </Box>
        <EditableRows
          title="حساب‌ها و کارت‌ها"
          rows={store.accounts.map((a) => ({
            key: a.id,
            label: a.name,
            sub:
              a.kind === 'fund' ? 'صندوق اصلی ثابت' : a.kind === 'personal' ? 'حساب شخصی' : 'حساب دیگر',
            archived: store.archivedAccounts.includes(a.id),
          }))}
          create={(name) => {
            if (!name) return 'نام حساب را وارد کن.';
            if (store.accounts.some((a) => a.name === name)) return 'حساب تکراری است.';
            change((s) => ({
              ...s,
              accounts: [
                ...s.accounts,
                { id: id(), name, kind: accountKind, ownerId: accountOwner || undefined },
              ],
            }));
          }}
          rename={renameAccount}
          remove={removeAccount}
          restore={(key) =>
            change((s) => ({ ...s, archivedAccounts: s.archivedAccounts.filter((x) => x !== key) }))
          }
        />
        <Box title="ویرایش نوع و مالک حساب‌های موجود">
          <div className="form-grid">
            <SearchSelect
              label="حساب موردنظر"
              value={selectedAccount}
              onChange={(v) => {
                setSelectedAccount(v);
                const a = store.accounts.find((a) => a.id === v);
                setEditAccountKind(a?.kind === 'personal' ? 'personal' : 'other');
                setEditAccountOwner(a?.ownerId || '');
              }}
              options={store.accounts
                .filter((a) => a.id !== 'fund')
                .map((a) => ({ value: a.id, label: a.name }))}
            />
            <SearchSelect
              label="نوع حساب"
              value={editAccountKind}
              onChange={(v) => setEditAccountKind(v as 'personal' | 'other')}
              options={[
                { value: 'personal', label: 'شخصی' },
                { value: 'other', label: 'سایر' },
              ]}
            />
            <SearchSelect
              label="مالک حساب"
              value={editAccountOwner}
              onChange={setEditAccountOwner}
              options={[
                { value: '', label: 'بدون مالک' },
                ...store.members.map((m) => ({ value: m.id, label: m.name })),
              ]}
            />
          </div>
          <button
            type="button"
            className="btn btn-outline"
            disabled={!selectedAccount}
            onClick={() => {
              change((s) => ({
                ...s,
                accounts: s.accounts.map((a) =>
                  a.id === selectedAccount
                    ? { ...a, kind: editAccountKind, ownerId: editAccountOwner || undefined }
                    : a
                ),
              }));
              status('نوع و مالک حساب ذخیره شد.');
            }}
          >
            ثبت مشخصات حساب
          </button>
        </Box>
        <EditableRows
          title="دسته‌بندی هزینه‌ها"
          rows={store.categories.map((c) => ({
            key: c,
            label: c,
            archived: store.archivedCategories.includes(c),
          }))}
          create={(name) => {
            if (!name) return 'نام دسته را وارد کن.';
            if (store.categories.includes(name)) return 'دسته تکراری است.';
            change((s) => ({ ...s, categories: [...s.categories, name] }));
          }}
          rename={renameCategory}
          remove={removeCategory}
          restore={(key) =>
            change((s) => ({ ...s, archivedCategories: s.archivedCategories.filter((x) => x !== key) }))
          }
        />
        <EditableRows
          title="سرویس‌های خرید اقساطی"
          rows={store.providers.map((c) => ({
            key: c,
            label: c,
            archived: store.archivedProviders.includes(c),
          }))}
          create={(name) => {
            if (!name) return 'نام سرویس را وارد کن.';
            if (store.providers.includes(name)) return 'نام تکراری است.';
            change((s) => ({ ...s, providers: [...s.providers, name] }));
          }}
          rename={renameProvider}
          remove={removeProvider}
          restore={(key) =>
            change((s) => ({ ...s, archivedProviders: s.archivedProviders.filter((x) => x !== key) }))
          }
        />
        <Box title="نگهداری و پشتیبان‌گیری از اطلاعات">
          <div className="form-grid">
            <SearchSelect
              label="زمان‌بندی نسخه پشتیبان"
              value={store.backupPolicy}
              onChange={(x) => change((s) => ({ ...s, backupPolicy: x as BackupPolicy }))}
              options={[
                { value: 'change', label: 'بعد از هر تغییر' },
                { value: 'hourly', label: 'ساعتی (هنگام باز کردن برنامه)' },
                { value: 'daily', label: 'روزانه (هنگام باز کردن برنامه)' },
                { value: 'off', label: 'فقط دستی' },
              ]}
            />
            <div className="control">
              <label className="field-label">نسخه‌های پشتیبان محلی</label>
              <strong>{fnum(snapshots.length)} نسخه (حداکثر ۶۰ نسخه آخر)</strong>
            </div>
          </div>
          <p className="muted">
            دیتابیس SQLite و پشتیبان‌های داخلی در حافظه اختصاصی همین اپ اندروید قرار دارند؛ پاک‌کردن داده
            مرورگر اثری ندارد، ولی حذف داده‌های خود اپ آن‌ها را پاک می‌کند. برای حفظ داده در صورت حذف
            برنامه، خروجی مستقل بدون رمز را در محل امن نگه دارید.
          </p>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await backupNow(store, 'manual');
                  status('بک‌آپ داخلی در حافظه اختصاصی برنامه ساخته شد.');
                })
              }
            >
              <HardDrive size={17} /> ساخت بک‌آپ داخلی
            </button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={refresh}>
              <RotateCcw size={17} /> به‌روزرسانی فهرست
            </button>
          </div>
          <p className="muted">
            فایل خروجی بدون رمز است و حاوی اطلاعات مالی خصوصی؛ آن را در محل امن خارج از حافظه برنامه
            نگهداری کنید.
          </p>
          <div className="settings-period">
            <SearchSelect
              label="نسخه داخلی برای بازیابی"
              value={restoreId}
              onChange={setRestoreId}
              options={snapshots.map((s) => ({
                value: s.id,
                label: `${new Date(s.createdAt).toLocaleString('fa-IR')} · ${s.reason} · ${fnum(s.revision)}`,
              }))}
            />
          </div>
          <div className="button-row">
            <button
              className="btn btn-outline danger"
              type="button"
              disabled={busy || !restoreId}
              onClick={restoreSnapshot}
            >
              <ArchiveRestore size={17} /> بازیابی نسخه داخلی
            </button>
            <label className="btn btn-outline file-import">
              <CloudDownload size={17} /> ورود بک‌آپ JSON نسخه‌های قدیمی
              <input
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  void importJson(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </Box>
        <Box title="تعدیل حسابرسی‌شده دنگ یک ماه">
          <p className="muted">
            اگر بعد از ثبت تراکنش، مبلغ دنگ عضو اشتباه بود، مبلغ قبلی را ویرایش مستقیم نکن. این عملیات
            سند افزایش/کاهش تعهد با دلیل ثبت می‌کند؛ در ماه بسته ابتدا آن را بازگشایی کن.
          </p>
          <div className="form-grid">
            <SearchSelect
              label="عضو"
              value={adjustPerson}
              onChange={setAdjustPerson}
              options={store.members.map((m) => ({ value: m.id, label: m.name }))}
            />
            <SearchSelect
              label="ماه مالی"
              value={adjustPeriod}
              onChange={setAdjustPeriod}
              options={periodOptions(adjustPeriod, store.startPeriod)}
            />
            <MoneyInput label="مبلغ صحیح دنگ ماه" value={adjustMoney} onChange={setAdjustMoney} />
            <TextField label="دلیل اصلاح (الزامی)" value={adjustReason} onChange={setAdjustReason} />
          </div>
          <p>
            تعهد فعلی: <b>{money(obligation(store, adjustPerson, adjustPeriod))}</b>
          </p>
          <button
            type="button"
            className="btn btn-outline"
            disabled={
              busy ||
              adjustReason.trim().length < 8 ||
              !Number.isSafeInteger(parseToman(adjustMoney)) ||
              parseToman(adjustMoney) < 0
            }
            onClick={() =>
              run(async () => {
                if (!confirm('سند تعدیل تعهد ماهانه ثبت شود؟')) return;
                await adjustObligation(
                  adjustPerson,
                  adjustPeriod,
                  parseToman(adjustMoney),
                  adjustReason
                );
                setAdjustMoney('');
                setAdjustReason('');
                status('تعدیل تعهد با سند ثبت شد.');
              })
            }
          >
            ثبت سند تعدیل دنگ
          </button>
        </Box>
        <Box title="قفل و بازگشایی ماه مالی">
          <p className="muted">
            ماه قفل‌شده اجازه ثبت، ابطال یا قرارداد با اثر مالی در همان ماه را نمی‌دهد. برای بازگشایی
            باید دلیل حداقل ۸ نویسه‌ای وارد کنید؛ هر دو اقدام در تاریخچه حسابرسی ذخیره می‌شوند.
          </p>
          <div className="form-grid">
            <SearchSelect
              label="ماه مالی"
              value={lockMonth}
              onChange={setLockMonth}
              options={periodOptions(lockMonth, store.startPeriod)}
            />
            <TextField
              label="دلیل قفل یا بازگشایی (الزامی)"
              value={lockReason}
              onChange={setLockReason}
            />
          </div>
          <p>
            وضعیت: <b>{store.closedPeriods.includes(lockMonth) ? 'قفل‌شده' : 'باز'}</b>
          </p>
          <button
            className="btn btn-outline"
            type="button"
            disabled={busy || lockReason.trim().length < 8}
            onClick={() =>
              run(async () => {
                const locked = !store.closedPeriods.includes(lockMonth);
                if (
                  !confirm(
                    `${locked ? 'قفل' : 'بازگشایی'} ماه ${monthLabel(lockMonth)} با دلیل ثبت شود؟`
                  )
                )
                  return;
                await lockPeriod(lockMonth, locked, lockReason.trim());
                setLockReason('');
                status('وضعیت ماه با سابقه حسابرسی ثبت شد.');
              })
            }
          >
            {store.closedPeriods.includes(lockMonth) ? 'بازگشایی ماه با دلیل' : 'قفل و بستن ماه'}
          </button>
        </Box>
        <Box title="بک‌آپ و بازیابی آسان، بدون رمز">
          <p className="muted">
            فایل مستقل .dangbak با قالب نسخه‌دار و اثر انگشت SHA-256 ذخیره می‌شود؛ برای خروجی و بازیابی
            جدید هیچ رمزی لازم نیست. این فایل رمزگذاری نشده و شامل اطلاعات مالی است؛ فقط در حافظه شخصی
            امن، کارت حافظه یا محل منتخب خودتان نگهداری کنید. بک‌آپ‌های داخلی با حذف داده برنامه از بین
            می‌روند.
          </p>
          <div className="button-row">
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const x = await exportPortableBackup();
                  status(
                    'پشتیبان بدون رمز با موفقیت در محل انتخاب‌شده ذخیره شد. نام فایل: ' + x.filename
                  );
                })
              }
            >
              <Download size={17} /> تهیه بک‌آپ و انتخاب محل ذخیره
            </button>
            <label className="btn btn-outline file-import">
              <ArchiveRestore size={17} /> انتخاب فایل برای بازیابی
              <input
                type="file"
                accept=".dangbak,.json,application/json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f)
                    void run(async () => {
                      if (f.size > 45_000_000) throw Error('فایل پشتیبان بیش از ۴۵ مگابایت است.');
                      const envelope = JSON.parse(await f.text()) as { format?: string };
                      let secret: string | undefined;
                      if (envelope?.format === 'dang-android-encrypted') {
                        secret =
                          window.prompt(
                            'این فایل مربوط به نسخه قدیمی رمزدار است. رمز اصلی همان فایل را وارد کنید:'
                          ) ?? undefined;
                        if (!secret) return status('بازیابی نسخه قدیمی لغو شد.');
                      }
                      const checked = await inspectPortableBackup(envelope, secret);
                      if (
                        !confirm(
                          'اعتبارسنجی پشتیبان انجام شد.\\n' +
                            checked.events +
                            ' رویداد، ' +
                            checked.plans +
                            ' قرارداد، ' +
                            checked.members +
                            ' عضو\\nوجه خانوادگی: ' +
                            money(checked.totalCash) +
                            '\\nSHA-256: ' +
                            checked.digest +
                            '\\nآیا اطلاعات فعلی با این فایل جایگزین شود؟ ابتدا از اطلاعات فعلی یک نسخه خارجی جداگانه داشته باشید.'
                        )
                      )
                        return;
                      const fresh = await importPortableBackup(envelope, secret);
                      reloadAfterDirectRestore(fresh);
                      status(
                        'بازیابی موفق بود؛ کل داده SQLite دوباره خوانده و با پشتیبان مطابقت داده شد.'
                      );
                    });
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <p className="muted">
            فایل‌های قدیمی رمزگذاری‌شده ۷.۱ تا ۷.۳ نیز پشتیبانی می‌شوند؛ فقط همان فایل‌های قدیمی برای
            رمزگشایی به رمز قبلی احتیاج دارند. اثر انگشت SHA-256 خطاهای تصادفی را تشخیص می‌دهد، اما جای
            رمزگذاری یا حفاظت فایل در گوشی را نمی‌گیرد.
          </p>
        </Box>
        <Box title="بازنشانی امن اطلاعات">
          <p className="muted">
            پاک‌سازی فقط برای شروع دوباره است و داده‌های مالی حذف‌شده را نمی‌توان بدون بک‌آپ برگرداند.
          </p>
          <button className="btn btn-outline danger" onClick={() => setConfirmReset(true)}>
            <Trash2 size={17} /> بازنشانی کامل اطلاعات
          </button>
          {confirmReset && (
            <Confirm
              text="همه رویدادها، اعضا و تنظیمات با پیش‌فرض‌ها جایگزین شوند؟ برای ایمنی، ابتدا از بخش بک‌آپ آسان یک فایل .dangbak خارج از گوشی ذخیره کن."
              onCancel={() => setConfirmReset(false)}
              onConfirm={() =>
                run(async () => {
                  await replace(structuredClone(initialStore));
                  setConfirmReset(false);
                  status('اطلاعات بازنشانی شد.');
                })
              }
            />
          )}
        </Box>
        {feedback && (
          <p className="status-note" role="status">
            {feedback}
          </p>
        )}
      </div>
    </div>
  );
}
