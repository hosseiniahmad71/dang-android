import { fundDelta as mainDelta, persianMonth, project } from './native-ledger.mjs';
export type Member = { id: string; name: string; contributes: boolean };
export type Account = {
  id: string;
  name: string;
  kind: 'fund' | 'personal' | 'other';
  ownerId?: string;
};
export type ObligationAdjust = {
  id: string;
  kind: 'obligationAdjust';
  date: string;
  amount: number;
  direction: 'increase' | 'decrease';
  memberId: string;
  period: string;
  reason: string;
  recordedAt: string;
  description: string;
};
export type Reversal = {
  id: string;
  kind: 'reversal';
  date: string;
  amount: 0;
  originalId: string;
  reason: string;
  recordedAt: string;
  description: string;
};
export type Purchase = {
  id: string;
  kind: 'purchase';
  date: string;
  amount: number;
  accountId: string;
  paidById: string;
  category: string;
  description: string;
  creditPeriod: string;
  fundedBy?: 'fund' | 'personal';
};
export type Deposit = {
  id: string;
  kind: 'deposit';
  date: string;
  amount: number;
  memberId: string;
  accountId: string;
  destinationId?: string;
  creditOnly?: boolean;
  period: string;
  description: string;
};
export type Payment = {
  id: string;
  kind: 'payment';
  date: string;
  amount: number;
  installmentId: string;
  accountId: string;
  paidById: string;
  creditPeriod: string;
  description: string;
  fundedBy?: 'fund' | 'personal';
};
export type Transfer = {
  id: string;
  kind: 'transfer';
  date: string;
  amount: number;
  accountId: string;
  destinationId: string;
  description: string;
};
export type Waiver = {
  id: string;
  kind: 'waiver';
  date: string;
  amount: number;
  memberId: string;
  period: string;
  description: string;
};
export type CreditMove = {
  id: string;
  kind: 'creditMove';
  date: string;
  amount: number;
  memberId: string;
  sourcePeriod: string;
  targetPeriod: string;
  description: string;
};
export type Refund = {
  id: string;
  kind: 'refund';
  date: string;
  amount: number;
  memberId: string;
  period: string;
  description: string;
  accountId?: string;
};
export type Event =
  | Purchase
  | Deposit
  | Payment
  | Transfer
  | Waiver
  | CreditMove
  | Refund
  | Reversal
  | ObligationAdjust;
export type Installment = { id: string; dueDate: string; amount: number };
export type Plan = {
  id: string;
  title: string;
  provider: string;
  creditOwnerId: string;
  category: string;
  createdDate: string;
  total: number;
  installments: Installment[];
};
export type Store = {
  version: 3;
  providers: string[];
  backupPolicy: 'change' | 'hourly' | 'daily' | 'off';
  googleClientId: string;
  archivedMembers: string[];
  archivedAccounts: string[];
  archivedCategories: string[];
  archivedProviders: string[];
  members: Member[];
  accounts: Account[];
  categories: string[];
  plans: Plan[];
  events: Event[];
  openingBalance: number;
  defaultContribution: number;
  contributionOverrides: Record<string, number>;
  startPeriod: string;
  closedPeriods: string[];
};
export const initialStore: Store = {
  version: 3,
  providers: ['اسنپ‌پی', 'تارا', 'دیجی‌پی', 'سایر'],
  backupPolicy: 'change',
  googleClientId: '',
  archivedMembers: [],
  archivedAccounts: [],
  archivedCategories: [],
  archivedProviders: [],
  members: [
    { id: 'ahmad', name: 'احمد', contributes: true },
    { id: 'maryam', name: 'مریم', contributes: true },
    { id: 'fatemeh', name: 'فاطمه', contributes: true },
    { id: 'mehdi', name: 'مهدی', contributes: true },
    { id: 'erfan', name: 'عرفان', contributes: false },
  ],
  accounts: [
    { id: 'fund', name: 'صندوق اصلی', kind: 'fund' },
    { id: 'ahmad-card', name: 'کارت احمد', kind: 'personal', ownerId: 'ahmad' },
    { id: 'maryam-card', name: 'کارت مریم', kind: 'personal', ownerId: 'maryam' },
    { id: 'fatemeh-card', name: 'کارت فاطمه', kind: 'personal', ownerId: 'fatemeh' },
    { id: 'mehdi-card', name: 'کارت مهدی', kind: 'personal', ownerId: 'mehdi' },
    { id: 'mom-card', name: 'کارت مامان', kind: 'other' },
    { id: 'dad-card', name: 'کارت بابا', kind: 'other' },
  ],
  categories: [
    'میوه',
    'صیفی‌جات',
    'لبنیات',
    'سوپرمارکت',
    'لوازم خانه',
    'اینترنت',
    'قبوض',
    'مخارج شمال',
    'گوشت',
    'مرغ',
    'ماهی',
    'سوسیس و کالباس',
    'تخم مرغ',
    'نان',
    'ظروف آشپزخانه',
    'کارت مامان',
    'کارت بابا',
    'کارت مریم',
  ],
  plans: [],
  events: [],
  closedPeriods: [],
  openingBalance: 0,
  defaultContribution: 10_000_000,
  contributionOverrides: {},
  startPeriod: '1405/07',
};

// A Store is an immutable revision. Share the derived values across all views
// without writing anything to the ledger or retaining obsolete revisions.
export const periodOf = (iso: string): string => persianMonth(iso);
export const fundDelta = (event: Event): number => mainDelta(event);
function indexLedger(store: Store) {
  const result = project(store);
  const active = result.active as Exclude<Event, Reversal>[];
  const personal = result.personalIds as Set<string>;
  const paid = new Map<string, number>(),
    payments = new Map<string, Payment[]>();
  const byId = new Map<string, { plan: Plan; installment: Installment; index: number }>();
  const flows = new Map<string, { in: number; out: number }>();
  const categories = new Map<string, Map<string, number>>();
  function expense(period: string, name: string, n: number) {
    const group = categories.get(period) ?? new Map<string, number>();
    group.set(name, (group.get(name) ?? 0) + n);
    categories.set(period, group);
  }
  for (const plan of store.plans)
    plan.installments.forEach((installment, index) => {
      byId.set(installment.id, { plan, installment, index: index + 1 });
      expense(periodOf(installment.dueDate), plan.category, installment.amount);
    });
  for (const e of active) {
    const period = periodOf(e.date);
    const flow = flows.get(period) ?? { in: 0, out: 0 };
    if (e.kind === 'deposit' && !e.creditOnly) flow.in += e.amount;
    if (e.kind === 'refund' || ((e.kind === 'purchase' || e.kind === 'payment') && !personal.has(e.id)))
      flow.out += e.amount;
    flows.set(period, flow);
    if (e.kind === 'purchase') expense(period, e.category, e.amount);
    if (e.kind === 'payment') {
      const list = payments.get(e.installmentId) ?? [];
      list.push(e);
      payments.set(e.installmentId, list);
      paid.set(e.installmentId, (paid.get(e.installmentId) ?? 0) + e.amount);
    }
  }
  const installments = Array.from(byId.values(), ({ plan, installment: i, index }) => {
    const amountPaid = paid.get(i.id) ?? 0;
    return {
      ...i,
      index,
      plan,
      month: periodOf(i.dueDate),
      paid: amountPaid,
      remaining: i.amount - amountPaid,
      payments: payments.get(i.id) ?? [],
    };
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    active,
    personal,
    paid,
    byId,
    installments,
    flows,
    categories,
    members: new Map(store.members.map((m) => [m.id, m])),
    credits: result.credits as Record<string, number>,
    waivers: result.waivers as Record<string, number>,
    adjustments: result.adjustments as Map<string, number>,
    custody: result.custody as Record<string, number>,
    cash: result.totalCash as number,
  };
}
const indexes = new WeakMap<Store, ReturnType<typeof indexLedger>>();
export function ledger(store: Store) {
  let view = indexes.get(store);
  if (!view) {
    view = indexLedger(store);
    indexes.set(store, view);
  }
  return view;
}
export function baseObligation(s: Store, memberId: string, period: string) {
  const member = ledger(s).members.get(memberId);
  if (!member || period < s.startPeriod) return 0;
  return (
    s.contributionOverrides[period + '|' + memberId] ?? (member.contributes ? s.defaultContribution : 0)
  );
}
export function obligation(s: Store, id: string, p: string) {
  return baseObligation(s, id, p) + (ledger(s).adjustments.get(p + '|' + id) ?? 0);
}
export const installmentPlan = (s: Store, id: string) => ledger(s).byId.get(id)?.plan;
export const installmentDue = (s: Store, id: string) => ledger(s).byId.get(id)?.installment;
export const effectiveEvents = (s: Store): Event[] => ledger(s).active;
export const fundBalance = (s: Store) => ledger(s).cash;
export function fundBalanceThrough(s: Store, period: string) {
  let total = s.openingBalance;
  for (const [month, flow] of ledger(s).flows) if (month <= period) total += flow.in - flow.out;
  return total;
}
export const personalPaymentIds = (s: Store) => ledger(s).personal;
export const custodyBalances = (s: Store) => ledger(s).custody;
export const memberCredits = (s: Store, id: string, p: string) => ledger(s).credits[p + '|' + id] ?? 0;
export const waived = (s: Store, id: string, p: string) => ledger(s).waivers[p + '|' + id] ?? 0;
export function balanceMemberPeriod(s: Store, id: string, p: string) {
  return obligation(s, id, p) - waived(s, id, p) - memberCredits(s, id, p);
}
export function expensesPeriod(s: Store, p: string) {
  return Array.from(ledger(s).categories.get(p)?.values() ?? []).reduce((a, b) => a + b, 0);
}
export const paidAmount = (s: Store, id: string) => ledger(s).paid.get(id) ?? 0;
