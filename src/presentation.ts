import { ledger, type Payment, type Purchase, type Store } from './types';
import { fnum } from './utils';
export const money = (n: number) => fnum(n) + ' تومان';
export const memberName = (s: Store, id: string) => ledger(s).members.get(id)?.name || '—';
export const accountName = (s: Store, id: string) => s.accounts.find((a) => a.id === id)?.name || '—';
export function paymentOrigin(s: Store, e: Purchase | Payment) {
  if (e.accountId === 'fund') return 'صندوق اصلی';
  if (ledger(s).personal.has(e.id) || e.fundedBy === 'personal')
    return (
      'شخصی · ' +
      memberName(s, e.paidById) +
      (e.accountId === '__dong_member_cash__' ? '' : ' · ' + accountName(s, e.accountId))
    );
  return 'وجه امانی · ' + accountName(s, e.accountId);
}
