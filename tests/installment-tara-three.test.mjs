import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProviderSchedule } from '../src/installment-rules.mjs';
import { persianMonth, monthStart } from '../src/native-ledger.mjs';

test('Tara three starts on the first of next month for different purchase days, with exact total', () => {
  for (const purchaseDate of ['2026-09-23', '2026-10-15', '2026-10-22']) {
    const rows = buildProviderSchedule({ provider: 'تارا', count: 3, total: 1000001, purchaseDate });
    assert.deepEqual(
      rows.map((x) => x.dueDate),
      ['2026-10-23', '2026-11-22', '2026-12-22']
    );
    assert.equal(
      rows.reduce((a, x) => a + x.amount, 0),
      1000001
    );
    assert.ok(
      rows.every((x) => x.dueDate > purchaseDate && monthStart(persianMonth(x.dueDate)) === x.dueDate)
    );
  }
});
test('Tara rejects unsupported installment counts and keeps old two-installment policy', () => {
  for (const count of [1, 4, 12])
    assert.throws(() =>
      buildProviderSchedule({ provider: 'تارا', count, total: 1000, purchaseDate: '2026-10-15' })
    );
  const rows = buildProviderSchedule({
    provider: 'تارا',
    count: 2,
    total: 1001,
    purchaseDate: '2026-10-15',
  });
  assert.deepEqual(
    rows.map((x) => x.dueDate),
    ['2026-11-14', '2026-12-14']
  );
  assert.equal(rows[0].amount + rows[1].amount, 1001);
});
