import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { cashAudit, memberAudit } from '../src/household-audit.mjs';
import { validateDepositBatch } from '../src/deposit-policy.mjs';
import { buildProviderSchedule } from '../src/installment-rules.mjs';

const compiled = await build({
  stdin: {
    contents: "export * from './src/types';export * from './src/finance';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const domain = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64')
);
const month = '1405/10';
const date = '2026-12-29';
const create = () => ({
  ...structuredClone(domain.initialStore),
  openingBalance: 1000,
  defaultContribution: 100,
});
const receipt = {
  id: 'deposit',
  kind: 'deposit',
  memberId: 'ahmad',
  date,
  amount: 100,
  accountId: 'maryam-card',
  destinationId: 'maryam-card',
  period: '1405/07',
  description: '',
};

test('an unpaid month older than one month remains collectible, in order', () => {
  const store = create();
  assert.equal(validateDepositBatch(store, [receipt], date), true);
  assert.throws(() => validateDepositBatch(store, [{ ...receipt, period: month }], date), /قبلی/);
});

test('legacy personal purchase, custody transfer and card refund reconcile across screens', () => {
  const store = create();
  store.events = [
    receipt,
    {
      id: 'personal',
      kind: 'purchase',
      date,
      amount: 150,
      accountId: 'ahmad-card',
      paidById: 'ahmad',
      category: 'میوه',
      creditPeriod: month,
    },
    {
      id: 'move',
      kind: 'transfer',
      date,
      amount: 70,
      accountId: 'maryam-card',
      destinationId: 'mom-card',
    },
    {
      id: 'refund',
      kind: 'refund',
      date,
      amount: 50,
      period: month,
      memberId: 'ahmad',
      accountId: 'mom-card',
    },
  ];
  assert.equal(domain.fundBalanceThrough(store, month), 1050);
  assert.equal(cashAudit(store, month).totalCash, 1050);
  assert.deepEqual(domain.periodFlow(store, month), { in: 100, out: 50 });
  assert.equal(domain.memberCredits(store, 'ahmad', month), 100);
  assert.equal(
    memberAudit(store, 'ahmad', month).current.reduce((sum, row) => sum + row.effect, 0),
    100
  );
  assert.equal(memberAudit(store, 'maryam', month).current[0].effect, 0);
});

test('partial payment, settlement and reversal invalidate only the edited revision', () => {
  const store = create();
  store.plans = [
    {
      id: 'p',
      creditOwnerId: 'ahmad',
      category: 'میوه',
      title: 'خرید',
      total: 100,
      installments: [{ id: 'i', amount: 100, dueDate: date }],
    },
  ];
  const payment = {
    id: 'a',
    kind: 'payment',
    date,
    amount: 25,
    creditPeriod: month,
    accountId: '__dong_member_cash__',
    paidById: 'maryam',
    fundedBy: 'personal',
    installmentId: 'i',
  };
  store.events = [payment];
  const paid = {
    ...store,
    events: [
      payment,
      { ...payment, id: 'b', amount: 75, accountId: 'fund', paidById: '', fundedBy: 'fund' },
    ],
  };
  const reopened = {
    ...paid,
    events: [
      ...paid.events,
      { id: 'cancel', kind: 'reversal', originalId: 'b', date, amount: 0, reason: 'ابطال آزمایشی' },
    ],
  };
  assert.equal(domain.ledger(store), domain.ledger(store));
  assert.deepEqual(
    [store, paid, reopened].map((s) => domain.remainingInstallment(s, 'i')),
    [75, 0, 75]
  );
  assert.deepEqual(
    [store, paid, reopened].map((s) => domain.expensesPeriod(s, month)),
    [100, 100, 100]
  );
  assert.deepEqual(domain.ledger(reopened).installments[0].payments, [payment]);
  assert.equal(domain.memberCredits(reopened, 'maryam', month), 25);
  assert.equal(domain.memberCredits(reopened, 'ahmad', month), 0);
});

test('Tara day 30 clamps in Esfand and returns to day 30 in Farvardin', () => {
  const rows = buildProviderSchedule({
    provider: 'تارا',
    count: 2,
    purchaseDate: '2027-02-19',
    total: 101,
  });
  assert.deepEqual(
    rows.map((x) => x.dueDate),
    ['2027-03-20', '2027-04-19']
  );
});
