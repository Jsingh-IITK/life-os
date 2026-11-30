/**
 * What a model (or the stub) may propose for a finance entry.
 *
 * NO IMPORTS: the Edge Function (Deno) imports this file directly.
 *
 * The model does no arithmetic: `amount_text` is the amount exactly as the
 * user wrote it, and finance-core parses it. Dates are words or calendar
 * dates; code resolves them. Every name must be one of the user's own, and
 * every field is untrusted until validated.
 */

export const PAYMENT_METHODS = ['upi', 'credit_card', 'debit_card', 'cash', 'bank_transfer'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const FINANCE_INTENTS = [
  'record_expense',
  'record_income',
  'record_transfer',
  'record_card_payment',
  'unsupported',
] as const;
export type FinanceIntent = (typeof FINANCE_INTENTS)[number];

export interface FinanceProposal {
  intent: FinanceIntent;
  amount_text: string | null;
  /** "today", "yesterday", or YYYY-MM-DD. Null when not stated. */
  date: string | null;
  /** Shop or person paid (expense), or who paid the user (income). */
  merchant: string | null;
  /** Expense: one of the user's spending categories. Income: one of their income sources. */
  category: string | null;
  /** Only when the user stated it. Never inferred. */
  payment_method: PaymentMethod | null;
  description: string | null;
  /** Transfer or card payment: the account money left, if named. */
  from_account: string | null;
  /** Transfer: the account money went to. Card payment: the card. Income: where it landed. */
  to_account: string | null;
}

export interface ProposalVocabulary {
  /** Spending categories. */
  readonly categories: readonly string[];
  /** Income sources the user can record by message. */
  readonly incomeSources: readonly string[];
  /** Bank, cash and card accounts. */
  readonly accounts: readonly string[];
  /** Of those, the accounts the user marked as savings. */
  readonly savingsAccounts?: readonly string[];
}

/**
 * JSON Schema handed to the model as its structured-output contract. Every
 * name list is the user's own, so the model cannot invent a category,
 * source or account.
 */
export function financeProposalSchema(vocabulary: ProposalVocabulary): Record<string, unknown> {
  const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] });
  const oneOf = (names: readonly string[], description: string) =>
    nullable(names.length > 0 ? { type: 'string', enum: [...names], description } : { type: 'string', description });

  return {
    type: 'object',
    properties: {
      intent: {
        type: 'string',
        enum: [...FINANCE_INTENTS],
        description:
          'record_expense: money spent. record_income: money received. record_transfer: money moved between ' +
          'the user\'s own accounts. record_card_payment: paying off a credit card. Otherwise unsupported.',
      },
      amount_text: nullable({
        type: 'string',
        description: 'The amount exactly as the user wrote it, e.g. "300", "1.5k", "₹2,000". Never calculate or convert.',
      }),
      date: nullable({ type: 'string', description: '"today", "yesterday", or YYYY-MM-DD. Null if not said.' }),
      merchant: nullable({ type: 'string', description: 'Shop or person paid, or who paid the user, if named.' }),
      category: oneOf(
        [...vocabulary.categories, ...vocabulary.incomeSources],
        'Expense: a spending category. Income: an income source. Null if none fits.',
      ),
      payment_method: nullable({
        type: 'string',
        enum: [...PAYMENT_METHODS],
        description: 'Only if the user said how they paid. Otherwise null.',
      }),
      description: nullable({ type: 'string', description: 'A few words on what it was for.' }),
      from_account: oneOf(vocabulary.accounts, 'The account money came out of, only if named.'),
      to_account: oneOf(
        vocabulary.accounts,
        vocabulary.savingsAccounts && vocabulary.savingsAccounts.length > 0
          ? `The account money went into, or the card being paid, only if named. Money put into savings goes to a savings account: ${vocabulary.savingsAccounts.join(', ')}.`
          : 'The account money went into, or the card being paid, only if named.',
      ),
    },
    required: [
      'intent', 'amount_text', 'date', 'merchant', 'category',
      'payment_method', 'description', 'from_account', 'to_account',
    ],
  };
}

export const FINANCE_SYSTEM_INSTRUCTION = [
  'You turn one message about personal money into a JSON draft for a finance tracker in India.',
  'Messages may be English, Hindi in Latin script (Hinglish), or a mix.',
  'Copy the amount exactly as written into amount_text. Never add, convert or calculate.',
  'Leave a field null when the message does not say it. Do not guess the payment method, date or accounts.',
  'Use only the category, income source and account names you are given.',
  'Moving money between the user\'s own accounts is a transfer, not spending. Paying a credit card bill is a card payment.',
  'Putting money into savings ("50k to savings", "saved 20000") is a transfer to a savings account, never an expense.',
  'A transfer needs two of the user\'s own accounts. Money sent to a person or shop is an expense, paid from the account named.',
  'A refund, cashback or money back is never income: set intent to "unsupported".',
  'If the message is not about money, set intent to "unsupported" and every other field to null.',
].join(' ');
