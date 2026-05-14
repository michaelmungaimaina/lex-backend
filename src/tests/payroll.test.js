'use strict';

describe('Payroll — commission accumulation and deductions', () => {
  const applyDeductions = (gross, deductions) => {
    let totalDed = 0;
    const applied = deductions.map(ded => {
      let amount = 0;
      if (ded.method === 'LUMP_SUM')    amount = ded.remaining;
      else if (ded.method === 'FIXED_DAILY') amount = ded.value;
      else if (ded.method === 'PERCENTAGE')  amount = gross * (ded.value / 100);

      amount = Math.min(amount, ded.remaining);
      totalDed += amount;
      const newRemaining = ded.remaining - amount;
      return { ...ded, appliedAmount: amount, newRemaining, cleared: newRemaining <= 0 };
    });
    return { gross, totalDeductions: totalDed, netPay: Math.max(0, gross - totalDed), applied };
  };

  test('gross 5000 with fixed deduction of 500 = net 4500', () => {
    const result = applyDeductions(5000, [{ method: 'FIXED_DAILY', value: 500, remaining: 2000 }]);
    expect(result.netPay).toBe(4500);
    expect(result.applied[0].appliedAmount).toBe(500);
    expect(result.applied[0].newRemaining).toBe(1500);
    expect(result.applied[0].cleared).toBe(false);
  });

  test('LUMP_SUM deduction clears entirely', () => {
    const result = applyDeductions(5000, [{ method: 'LUMP_SUM', value: 300, remaining: 300 }]);
    expect(result.totalDeductions).toBe(300);
    expect(result.netPay).toBe(4700);
    expect(result.applied[0].cleared).toBe(true);
  });

  test('PERCENTAGE 10% of 4000 = 400', () => {
    const result = applyDeductions(4000, [{ method: 'PERCENTAGE', value: 10, remaining: 5000 }]);
    expect(result.totalDeductions).toBe(400);
    expect(result.netPay).toBe(3600);
  });

  test('deduction cannot exceed remaining amount', () => {
    const result = applyDeductions(5000, [{ method: 'FIXED_DAILY', value: 1000, remaining: 200 }]);
    expect(result.applied[0].appliedAmount).toBe(200);
    expect(result.applied[0].cleared).toBe(true);
  });

  test('net pay cannot go below zero', () => {
    const result = applyDeductions(500, [{ method: 'LUMP_SUM', value: 1000, remaining: 1000 }]);
    expect(result.netPay).toBe(0);
  });

  test('multiple deductions sum correctly', () => {
    const result = applyDeductions(10000, [
      { method: 'FIXED_DAILY', value: 500,  remaining: 3000 },
      { method: 'PERCENTAGE',  value: 5,    remaining: 2000 },
      { method: 'LUMP_SUM',    value: 1000, remaining: 1000 }
    ]);
    // 500 + 500 (5% of 10000) + 1000 = 2000
    expect(result.totalDeductions).toBe(2000);
    expect(result.netPay).toBe(8000);
  });
});

describe('Ledger running balance', () => {
  const recalcBalance = (entries) => {
    let running = 0;
    return entries.map(e => {
      running += parseFloat(e.credit) - parseFloat(e.debit);
      return { ...e, balance: Math.round(running * 100) / 100 };
    });
  };

  test('credit entries increase balance', () => {
    const entries = [
      { credit: 100, debit: 0, description: 'Commission A' },
      { credit: 200, debit: 0, description: 'Commission B' }
    ];
    const result = recalcBalance(entries);
    expect(result[0].balance).toBe(100);
    expect(result[1].balance).toBe(300);
  });

  test('payroll payout decreases balance', () => {
    const entries = [
      { credit: 1000, debit: 0,    description: 'Commission' },
      { credit: 0,    debit: 1000, description: 'Payroll payout' }
    ];
    const result = recalcBalance(entries);
    expect(result[1].balance).toBe(0);
  });

  test('partial payout leaves remainder', () => {
    const entries = [
      { credit: 2000, debit: 0,    description: 'Commissions' },
      { credit: 0,    debit: 1500, description: 'Partial payout' }
    ];
    const result = recalcBalance(entries);
    expect(result[1].balance).toBe(500);
  });
});
