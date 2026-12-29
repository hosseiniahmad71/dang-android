import { project } from './native-ledger.mjs';
import {
  balanceMemberPeriod,
  Event,
  expensesPeriod,
  fundBalance,
  fundBalanceThrough,
  installmentDue,
  ledger,
  memberCredits,
  obligation,
  paidAmount,
  Store,
  waived,
} from './types';
import { offsetMonth } from './utils';
export function previousDebt(s: Store, id: string, period: string) {
  let debt = 0;
  for (let p = s.startPeriod; p < period; p = offsetMonth(p, 1))
    debt += Math.max(0, balanceMemberPeriod(s, id, p));
  return debt;
}
export function periodStatistics(s: Store, period: string) {
  const memberStats = s.members.map((m) => {
    const required = obligation(s, m.id, period),
      credit = memberCredits(s, m.id, period),
      forgiven = waived(s, m.id, period);
    return {
      ...m,
      required,
      credit,
      forgiven,
      remain: Math.max(0, required - forgiven - credit),
      surplus: Math.max(0, credit - (required - forgiven)),
      previous: previousDebt(s, m.id, period),
    };
  });
  return {
    memberStats,
    required: memberStats.reduce((a, m) => a + m.required, 0),
    credit: memberStats.reduce((a, m) => a + m.credit, 0),
    remaining: memberStats.reduce((a, m) => a + m.remain, 0),
    surplus: memberStats.reduce((a, m) => a + m.surplus, 0),
    expenses: expensesPeriod(s, period),
    fund: fundBalanceThrough(s, period),
    currentFund: fundBalance(s),
  };
}
export function expenseByCategory(s: Store, period: string) {
  return Array.from(ledger(s).categories.get(period) ?? [], ([name, value]) => ({ name, value })).sort(
    (a, b) => b.value - a.value
  );
}
export function periodFlow(s: Store, period: string) {
  return ledger(s).flows.get(period) ?? { in: 0, out: 0 };
}
export function canRegister(s: Store, e: Event) {
  try {
    project({ ...s, events: [...s.events, e] });
    return true;
  } catch {
    return false;
  }
}
export function availableSurplus(s: Store, member: string, period: string) {
  return Math.max(
    0,
    memberCredits(s, member, period) + waived(s, member, period) - obligation(s, member, period)
  );
}
export function remainingInstallment(s: Store, id: string) {
  const i = installmentDue(s, id);
  return i ? Math.max(0, i.amount - paidAmount(s, id)) : 0;
}
