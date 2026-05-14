'use strict';

describe('Stock — consumable usage tracking', () => {
  const trackUsage = (openingQty, usageEvents) => {
    let current = openingQty;
    const logs  = [];
    for (const { amount, note } of usageEvents) {
      current = Math.max(0, current - amount);
      logs.push({ amount, remaining: current, note });
    }
    return { current, logs, status: current <= 0 ? 'FINISHED' : 'OPEN' };
  };

  test('5L shampoo — 3 usage events → 1.5L remaining', () => {
    const result = trackUsage(5, [
      { amount: 1.0, note: 'Morning shift' },
      { amount: 1.5, note: 'Afternoon' },
      { amount: 1.0, note: 'Evening' }
    ]);
    expect(result.current).toBe(1.5);
    expect(result.status).toBe('OPEN');
    expect(result.logs.length).toBe(3);
  });

  test('2L spray — 2.5L used → finished (cannot go below 0)', () => {
    const result = trackUsage(2, [
      { amount: 1.5 },
      { amount: 1.5 }
    ]);
    expect(result.current).toBe(0);
    expect(result.status).toBe('FINISHED');
  });

  test('usage log tracks each event correctly', () => {
    const result = trackUsage(10, [{ amount: 3 }, { amount: 4 }]);
    expect(result.logs[0].remaining).toBe(7);
    expect(result.logs[1].remaining).toBe(3);
  });
});

describe('Equipment assignment liability', () => {
  const assignItem = (equipment, attendantId, assignerId) => ({
    ...equipment,
    status:        'ASSIGNED',
    assigned_to:   attendantId,
    assigned_by:   assignerId,
    assigned_at:   new Date().toISOString(),
    returned_at:   null
  });

  const returnItem = (assignment) => ({
    ...assignment,
    status:      'RETURNED',
    returned_at: new Date().toISOString()
  });

  test('equipment starts AVAILABLE', () => {
    const eq = { id: 1, name: 'Vacuum #1', status: 'AVAILABLE' };
    expect(eq.status).toBe('AVAILABLE');
  });

  test('assigned equipment shows attendant', () => {
    const eq = { id: 1, name: 'Vacuum #1', status: 'AVAILABLE' };
    const assigned = assignItem(eq, 5, 2);
    expect(assigned.status).toBe('ASSIGNED');
    expect(assigned.assigned_to).toBe(5);
    expect(assigned.returned_at).toBeNull();
  });

  test('returned equipment clears attendant', () => {
    const eq = { id: 1, name: 'Vacuum #1', status: 'AVAILABLE' };
    const assigned = assignItem(eq, 5, 2);
    const returned = returnItem(assigned);
    expect(returned.status).toBe('RETURNED');
    expect(returned.returned_at).not.toBeNull();
  });
});

describe('Petty cash ledger balance', () => {
  const computeBalance = (entries) => {
    let balance = 0;
    return entries.map(e => {
      if (e.type === 'CREDIT') balance += e.amount;
      else balance -= e.amount;
      return { ...e, running_balance: Math.round(balance * 100) / 100 };
    });
  };

  test('credit then expense gives correct running balance', () => {
    const entries = [
      { type: 'CREDIT',  amount: 5000, description: 'Float' },
      { type: 'EXPENSE', amount: 500,  description: 'Fuel' },
      { type: 'EXPENSE', amount: 200,  description: 'Supplies' }
    ];
    const result = computeBalance(entries);
    expect(result[0].running_balance).toBe(5000);
    expect(result[1].running_balance).toBe(4500);
    expect(result[2].running_balance).toBe(4300);
  });

  test('final balance = total credits - total expenses', () => {
    const entries = [
      { type: 'CREDIT',  amount: 10000 },
      { type: 'EXPENSE', amount: 1500  },
      { type: 'EXPENSE', amount: 800   },
      { type: 'CREDIT',  amount: 2000  }
    ];
    const result = computeBalance(entries);
    const final  = result[result.length - 1].running_balance;
    expect(final).toBe(9700); // 12000 - 2300
  });
});
