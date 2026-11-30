import { describe, expect, it } from 'vitest';

import { routeMessage } from '../router';
import { type AccountRef, type CompletedDraft, type PastIncome, completeDraft } from './complete';
import { stubFinanceProposal } from './stub';
import { validateFinanceProposal } from './validate';

// A real chart of accounts: two banks and an emergency fund share prefixes
// with two cards, which is exactly what makes name matching hard.
const ACCOUNTS = [
  { id: 'canara', name: 'Canara Spending account', kind: 'asset' as const },
  { id: 'icici-sal', name: 'ICICI Salary account', kind: 'asset' as const },
  { id: 'sbi-ef', name: 'SBI Emergency fund', kind: 'asset' as const },
  { id: 'icici-cc', name: 'ICICI credit card', kind: 'card' as const },
  { id: 'sbi-cc', name: 'SBI credit card', kind: 'card' as const },
];
const REFS: AccountRef[] = ACCOUNTS.map((a) => ({ id: a.id, kind: a.kind, isDefault: a.id === 'canara' }));
const CATEGORIES = ['Eating out & social', 'Buffer', 'Gym & boxing'].map((name, i) => ({ id: `c${i}`, name }));
// Realized gains come from the lot engine, so they are never offered here.
const SOURCES = [{ id: 'salary', name: 'Salary' }];

function read(
  text: string,
  incomes: PastIncome[] = [],
  recentCardId: string | null = null,
  savingsAccounts: string[] = ['SBI Emergency fund'],
  incomeAccountId: string | null = null,
): CompletedDraft {
  const proposal = stubFinanceProposal(text, {
    categories: CATEGORIES.map((c) => c.name),
    incomeSources: SOURCES.map((s) => s.name),
    accounts: ACCOUNTS.map((a) => a.name),
    savingsAccounts,
  });
  const v = validateFinanceProposal(proposal, {
    categories: CATEGORIES,
    incomeSources: SOURCES,
    accounts: ACCOUNTS,
    today: '2026-11-29',
  });
  if (!v.ok) throw new Error(`no draft for "${text}": ${v.reason}`);
  return completeDraft(v.draft, {
    categories: CATEGORIES,
    incomeSources: SOURCES,
    history: [],
    incomes,
    accounts: REFS,
    recentCardId,
    incomeAccountId,
  });
}

describe('routing', () => {
  it.each(['salary 1.25 lakh credited', 'moved 10k to emergency fund', 'canara se emergency fund mein 5k', 'paid sbi credit card 8000'])(
    '"%s" is finance',
    (text) => expect(routeMessage(text)).toEqual({ module: 'finance' }),
  );
});

describe('income', () => {
  it('salary credited: exact amount, the only income source, default bank', () => {
    const d = read('salary 1.25 lakh credited');
    expect(d.kind).toBe('income');
    if (d.kind !== 'income') return;
    expect(d.amount).toBe(1_25_00_000);
    expect(d.sourceId).toBe('salary');
    // "salary" also names ICICI Salary account, which is where it landed.
    expect(d.toAccountId).toBe('icici-sal');
  });

  it('money received with no account named lands where that source landed before', () => {
    const incomes: PastIncome[] = [
      { merchant: null, sourceId: 'salary', accountId: 'icici-sal', date: '2026-10-31' },
      { merchant: null, sourceId: 'salary', accountId: 'icici-sal', date: '2026-09-30' },
    ];
    const d = read('got paid 90000 bonus', incomes);
    expect(d.kind === 'income' && d.toAccountId).toBe('icici-sal');
    expect(d.kind === 'income' && d.accountSource).toBe('history');
  });

  it('with no history, money received lands in the default bank account', () => {
    const d = read('received 5000 from Rahul');
    expect(d.kind).toBe('income');
    if (d.kind !== 'income') return;
    expect(d.merchant).toBe('Rahul');
    expect(d.toAccountId).toBe('canara');
    expect(d.accountSource).toBe('default');
  });

  it('a refund is not income', () => {
    expect(stubFinanceProposal('zomato refund 300 credited', { categories: [], incomeSources: [], accounts: [] }).intent).toBe(
      'unsupported',
    );
  });

  it('salary paid to staff is still spending', () => {
    expect(read('maid salary 4000').kind).toBe('expense');
  });
});

describe('transfers between own accounts', () => {
  it('"moved 10k to emergency fund": from the default bank to the fund', () => {
    const d = read('moved 10k to emergency fund');
    expect(d.kind).toBe('transfer');
    if (d.kind !== 'transfer') return;
    expect(d.amount).toBe(10_00_000);
    expect(d.toAccountId).toBe('sbi-ef');
    expect(d.fromAccountId).toBe('canara');
    expect(d.fromSource).toBe('default');
  });

  it('Hinglish "X se Y mein" reads X as source', () => {
    const d = read('canara se emergency fund mein 5k');
    expect(d.kind === 'transfer' && [d.fromAccountId, d.toAccountId]).toEqual(['canara', 'sbi-ef']);
  });

  it('Hinglish "Y mein X se" reads X as source even when named second', () => {
    const d = read('emergency fund mein canara se 5k daale');
    expect(d.kind === 'transfer' && [d.fromAccountId, d.toAccountId]).toEqual(['canara', 'sbi-ef']);
  });

  it('one account with "se" is the source, not the destination', () => {
    const d = read('emergency fund se 2000 nikale canara mein');
    expect(d.kind === 'transfer' && d.fromAccountId).toBe('sbi-ef');
  });

  it('"to Y from X" reads in either order', () => {
    const d = read('transferred 2000 to canara from icici salary account');
    expect(d.kind === 'transfer' && [d.fromAccountId, d.toAccountId]).toEqual(['icici-sal', 'canara']);
  });

  it('"sbi" alone is ambiguous and names no account', () => {
    const d = read('moved 3000 from canara to sbi');
    expect(d.kind).toBe('transfer');
    expect(d.kind === 'transfer' && d.toAccountId).toBeNull();
  });

  it('money sent to a person is spending, not a transfer', () => {
    expect(read('sent 500 to Ramesh').kind).toBe('expense');
  });

  it('a transfer to the same account is refused, not saved', () => {
    const v = validateFinanceProposal(
      { intent: 'record_transfer', amount_text: '100', date: null, merchant: null, category: null,
        payment_method: null, description: null, from_account: 'Canara Spending account', to_account: 'canara spending account' },
      { categories: CATEGORIES, accounts: ACCOUNTS, today: '2026-11-29' },
    );
    expect(v.ok && v.draft.warnings).toContain('same_account');
    expect(v.ok && v.draft.kind === 'transfer' && v.draft.toAccountId).toBeNull();
  });
});

describe('paying a card', () => {
  it('"paid sbi credit card 8000" pays the SBI card from the default bank', () => {
    const d = read('paid sbi credit card 8000');
    expect(d.kind).toBe('card_payment');
    if (d.kind !== 'card_payment') return;
    expect(d.cardAccountId).toBe('sbi-cc');
    expect(d.fromAccountId).toBe('canara');
  });

  it('"icici credit card bill 12k" names the ICICI card, not the salary account', () => {
    const d = read('icici credit card bill 12k');
    expect(d.kind === 'card_payment' && d.cardAccountId).toBe('icici-cc');
  });

  it('spending on a card stays spending', () => {
    const d = read('dinner 1200 on sbi credit card');
    expect(d.kind).toBe('expense');
  });

  it('a card is never a transfer destination or an income account', () => {
    const v = validateFinanceProposal(
      { intent: 'record_transfer', amount_text: '100', date: null, merchant: null, category: null,
        payment_method: null, description: null, from_account: 'Canara Spending account', to_account: 'SBI credit card' },
      { categories: CATEGORIES, accounts: ACCOUNTS, today: '2026-11-29' },
    );
    expect(v.ok && v.draft.kind === 'transfer' && v.draft.toAccountId).toBeNull();
    expect(v.ok && v.draft.warnings).toContain('account_not_recognised');
  });
});

describe('putting money into savings', () => {
  // The messages that were drafted as a ₹50,000 "Buffer" expense.
  for (const text of ['50k to savings', '50k as savings', '50k into savings', '50k savings', '50000 savings', 'saved 50k']) {
    it(`"${text}" is a transfer from the default bank to the savings account, not spending`, () => {
      const d = read(text);
      expect(d.kind).toBe('transfer');
      if (d.kind !== 'transfer') return;
      expect(d.amount).toBe(50_000_00);
      expect(d.toAccountId).toBe('sbi-ef');
      expect(d.fromAccountId).toBe('canara');
    });
  }

  it('"Add 15k to emergenxy fund" (as typed, typo included) is a transfer to the fund', () => {
    const d = read('Add 15k to emergenxy fund');
    expect(d.kind).toBe('transfer');
    if (d.kind !== 'transfer') return;
    expect(d.amount).toBe(15_000_00);
    expect(d.toAccountId).toBe('sbi-ef');
    expect(d.fromAccountId).toBe('canara');
  });

  it('"added 5000 to emergency fund" is a transfer too', () => {
    expect(read('added 5000 to emergency fund').kind).toBe('transfer');
  });

  it('"EF mein 10k" goes to the emergency fund', () => {
    const d = read('EF mein 10k');
    expect(d.kind === 'transfer' && d.toAccountId).toBe('sbi-ef');
  });

  it('with several savings accounts and none named, the user picks', () => {
    const d = read('20k to savings', [], null, ['SBI Emergency fund', 'ICICI Salary account']);
    expect(d.kind === 'transfer' && d.toAccountId).toBe(null);
  });

  it('a named savings account wins', () => {
    const d = read('saved 20k in emergency fund', [], null, ['SBI Emergency fund', 'ICICI Salary account']);
    expect(d.kind === 'transfer' && d.toAccountId).toBe('sbi-ef');
  });

  it('spending is still spending: "gym 500" is an expense', () => {
    expect(read('gym 500').kind).toBe('expense');
  });
});

describe('finance rules v2', () => {
  it('F-40: savings come from where income lands, not the default', () => {
    const d = read('moved 10k to emergency fund', [], null, ['SBI Emergency fund'], 'icici-sal');
    expect(d.kind === 'transfer' && [d.fromAccountId, d.fromSource]).toEqual(['icici-sal', 'income_account']);
  });

  it('F-40: with no income yet, the default account', () => {
    const d = read('50k to savings', [], null, ['SBI Emergency fund'], null);
    expect(d.kind === 'transfer' && [d.fromAccountId, d.fromSource]).toEqual(['canara', 'default']);
  });

  it('F-47: one account named is spending from it, not a transfer', () => {
    const d = read('sent 500 to Rahul from icici salary account');
    expect(d.kind).toBe('expense');
    expect(d.kind === 'expense' && [d.accountId, d.accountSource]).toEqual(['icici-sal', 'proposal']);
  });

  it('F-49: a named card pays for the purchase', () => {
    const d = read('dinner 1200 on sbi credit card');
    expect(d.kind === 'expense' && d.accountId).toBe('sbi-cc');
  });

  it.each(['zomato cashback 50', 'amazon refunds 300', 'got money back 200 from myntra', 'cash back 75'])(
    'F-47: "%s" is a refund: never income, never a draft',
    (text) => {
      expect(stubFinanceProposal(text, { categories: [], incomeSources: ['Salary'], accounts: [] }).intent).toBe('unsupported');
    },
  );
});

describe('account names are not cues', () => {
  it('"salary" before the account name is still income', () => {
    expect(read('salary 125000 icici salary account').kind).toBe('income');
  });
});
