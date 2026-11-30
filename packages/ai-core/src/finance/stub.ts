/**
 * The deterministic stub: reads a short English or Hinglish money message
 * with rules, and produces the same proposal shape a model would.
 *
 * D8: the pipeline (routing, validation, drafts, confirmation, logging) is
 * built and tested against this before any provider sees real data. It is
 * deliberately conservative: anything it cannot read stays null, and the
 * validator and completion then fill it from the user's own data or ask.
 */

import type { FinanceProposal, PaymentMethod, ProposalVocabulary } from './proposal';

const AMOUNT =
  /(?:₹|\brs\.?|\binr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|l|lakhs?|lacs?|cr|crores?|hazaar|hazar|thousand)?(?![\w.])/i;

/** Money arriving. */
const INCOME = /\b(?:received|recieved|got paid|credited|mila|mile|aaya|aaye|aayi|bonus|income|payslip|stipend)\b/i;
/** "salary" is income unless it is salary paid to someone. */
const SALARY = /\bsalary\b/i;
const PAID_STAFF = /\b(?:maid|bai|didi|cook|driver|staff|helper|nanny|guard|watchman)\b/i;

/** Moving money between one's own accounts. */
const TRANSFER =
  /\b(?:moved?|transfer(?:red)?|shift(?:ed)?|deposit(?:ed)?|withdr[ae]w|withdrawn|atm|put|sent|send|daale?|dale|daala|bheje?|bheja|dala)\b/i;
/** Putting money aside: "50k to savings", "saved 20000", "EF mein 10k". */
const SAVING =
  /\b(?:to|into|in|as|for|towards?)\s+(?:my\s+|the\s+)?(?:savings?|ef|emergency\s+fund)\b|\b(?:add(?:ed)?|put|move[ds]?|transfer(?:red)?)\b[^.]*?\b(?:to|into|in)\s+(?:my\s+|the\s+)?(?:\w+\s+)?fund\b|\bsav(?:e|ed|ing)\b|\b(?:savings?|ef|emergency\s+fund)\s+(?:mein|me|main)\b|\d\s*(?:k|l|lakhs?|thousand)?\s+(?:savings?|ef)\s*$/i;
/** "...from savings" is money leaving savings, not going in. */
const FROM_SAVINGS = /\bfrom\s+(?:my\s+|the\s+)?(?:savings?|ef|emergency\s+fund)\b/i;
/** Paying off a card, as opposed to spending on one. */
const CARD_PAYMENT = /\b(?:bill|payment|repa(?:y|id)|dues?|clear(?:ed)?|settle(?:d)?|bhara|bhar diya)\b/i;

const PAYMENT: ReadonlyArray<readonly [RegExp, PaymentMethod]> = [
  [/\b(?:upi|gpay|google pay|phonepe|phone pe|paytm|bhim)\b/i, 'upi'],
  [/\bcredit\s*card\b|\bcc\b/i, 'credit_card'],
  [/\bdebit\s*card\b/i, 'debit_card'],
  [/\b(?:cash|nakad|nakd)\b/i, 'cash'],
  [/\b(?:bank transfer|neft|imps|rtgs)\b/i, 'bank_transfer'],
];

const MERCHANTS = [
  'Zomato', 'Swiggy', 'Uber', 'Ola', 'Rapido', 'Amazon', 'Flipkart', 'Myntra',
  'Blinkit', 'Zepto', 'BigBasket', 'Instamart', 'Netflix', 'Spotify', 'Airtel', 'Jio',
];

/**
 * Cue words for common spending, each with the words a matching category
 * name is likely to contain, best first. Cues only ever map onto a category
 * the user actually has. More specific cues come first so "whey" beats "food".
 */
const CATEGORY_CUES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/\b(?:whey|creatine|protein|supplements?|pre-?workout)\b/i, ['whey', 'creatine', 'supplement', 'protein', 'nutrition']],
  [/\b(?:gym|boxing|muay\s*thai|kickboxing|bjj|trainer|coach|membership)\b/i, ['gym', 'boxing', 'fitness', 'sport']],
  [/\b(?:maid|bai|cook|tiffin|didi)\b/i, ['maid', 'household', 'home', 'food']],
  [/\b(?:grocery|groceries|sabzi|sabji|kirana|ration|blinkit|zepto|bigbasket|instamart|milk|doodh|eggs|anda)\b/i, ['grocer', 'kirana', 'food']],
  [/\b(?:lunch|dinner|breakfast|brunch|zomato|swiggy|restaurant|cafe|coffee|chai|tea|snacks?|pizza|burger|biryani|momos|party|drinks|beer|bar|treat)\b/i, ['eating', 'dining', 'restaurant', 'social', 'food']],
  [/\b(?:petrol|diesel|fuel|bike|service|puncture|parking|toll)\b/i, ['petrol', 'fuel', 'bike', 'vehicle', 'car', 'transport']],
  [/\b(?:uber|ola|rapido|auto|cab|taxi|metro|bus)\b/i, ['transport', 'commute', 'cab', 'travel', 'petrol']],
  [/\b(?:flight|hotel|trip|irctc|train|makemytrip|goibibo|airbnb|holiday|vacation)\b/i, ['travel', 'trip', 'holiday']],
  [/\b(?:amazon|flipkart|myntra|ajio|clothes|kapde|shirt|jeans|shoes|haircut|salon|barber|grooming|perfume)\b/i, ['shopping', 'grooming', 'clothes', 'personal']],
  [/\b(?:electricity|bijli|power bill)\b/i, ['electric', 'utilit', 'bill', 'power']],
  [/\b(?:recharge|wifi|wi-fi|internet|broadband|airtel|jio|vi|mobile bill|phone bill)\b/i, ['mobile', 'wi-fi', 'wifi', 'internet', 'phone', 'bill']],
  [/\b(?:rent|kiraya)\b/i, ['rent', 'housing']],
  [/\b(?:doctor|medicine|medicines|dawai|pharmacy|hospital|clinic|insurance|premium|test|lab)\b/i, ['health', 'medical', 'insurance', 'doctor']],
  [/\b(?:netflix|spotify|prime|hotstar|youtube|icloud|chatgpt|subscription)\b/i, ['subscription', 'entertainment', 'ott']],
];

const INCOME_CUES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/\b(?:salary|payslip|bonus|stipend)\b/i, ['salary', 'pay', 'employ']],
  [/\b(?:freelance|client|invoice|project)\b/i, ['freelance', 'consult', 'business']],
  [/\b(?:interest|fd)\b/i, ['interest']],
];

const DATE_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:today|aaj)\b/i, 'today'],
  [/\byesterday\b/i, 'yesterday'],
  // "kal" means both yesterday and tomorrow, so it is left unresolved.
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Words of an account name worth matching on: not "account", "bank" or "a/c". */
const GENERIC = new Set(['account', 'accounts', 'bank', 'a/c', 'ac', 'and', 'the', 'my']);
const tokensOf = (name: string) =>
  name.toLowerCase().split(/[\s/&-]+/).filter((t) => t.length > 1 && !GENERIC.has(t));

interface Mention {
  readonly name: string;
  readonly at: number;
}

/**
 * Which of the user's accounts the message names, in order of appearance.
 * Each word belongs to the best-matching account, so "sbi credit card"
 * names the card, not "SBI Emergency fund"; a true tie names neither.
 */
function mentionedAccounts(text: string, accounts: readonly string[], ambiguous: Mention[] = []): Mention[] {
  const words = [...text.toLowerCase().matchAll(/[a-z0-9-]+/g)].map((m) => ({ w: m[0], at: m.index! }));
  const scored = accounts
    .map((name) => {
      const tokens = tokensOf(name);
      return { name, hits: words.filter((x) => tokens.includes(x.w)) };
    })
    .filter((s) => s.hits.length > 0)
    .sort((a, b) => b.hits.length - a.hits.length);

  const claimed = new Set<number>();
  const result: Mention[] = [];
  for (const s of scored) {
    const free = s.hits.filter((h) => !claimed.has(h.at));
    if (free.length === 0) continue;
    // Another account matching the same words just as well: ambiguous.
    const tied = scored.some(
      (o) =>
        o !== s &&
        o.hits.filter((h) => !claimed.has(h.at)).length === free.length &&
        o.hits.some((h) => free.some((f) => f.at === h.at)),
    );
    for (const h of free) claimed.add(h.at);
    const mention = { name: s.name, at: Math.min(...free.map((h) => h.at)) };
    if (tied) ambiguous.push(mention);
    else result.push(mention);
  }
  return result.sort((a, b) => a.at - b.at);
}

/** The text with each mentioned account's run of name words blanked out. */
function withoutAccountNames(text: string, mentions: readonly Mention[]): string {
  const words = [...text.matchAll(/[a-z0-9-]+/gi)].map((m) => ({ w: m[0].toLowerCase(), at: m.index! }));
  const blank = new Set<number>();
  for (const m of mentions) {
    const own = new Set([...tokensOf(m.name), ...m.name.toLowerCase().split(/[\s/&-]+/)]);
    for (const word of words.filter((x) => x.at >= m.at)) {
      if (!own.has(word.w)) break;
      blank.add(word.at);
    }
  }
  return text.replace(/[a-z0-9-]+/gi, (w, at: number) => (blank.has(at) ? ' ' : w));
}

/** Splits mentioned accounts into source and destination, English or Hinglish. */
function direction(text: string, mentions: readonly Mention[]): { from: string | null; to: string | null } {
  const lower = text.toLowerCase();
  const before = (m: Mention) => lower.slice(Math.max(0, m.at - 12), m.at);
  // The words right after a mention, up to the next mention or preposition.
  const after = (m: Mention) => lower.slice(m.at).split(/\b(?:to|into)\b/)[0]!.slice(0, 40);
  const isSource = (m: Mention) => /\bfrom\s+(?:my\s+)?$/.test(before(m)) || /\bse\b/.test(after(m));
  const isDest = (m: Mention) =>
    /\b(?:to|into|in)\s+(?:my\s+)?(?:the\s+)?$/.test(before(m)) || /\b(?:mein|me|main)\b/.test(after(m));

  if (mentions.length >= 2) {
    const [a, b] = [mentions[0]!, mentions[1]!];
    // "to B from A" reverses the usual reading order.
    if (isDest(a) && isSource(b)) return { from: b.name, to: a.name };
    return { from: a.name, to: b.name };
  }
  if (mentions.length === 1) {
    const m = mentions[0]!;
    return isSource(m) && !isDest(m) ? { from: m.name, to: null } : { from: null, to: m.name };
  }
  return { from: null, to: null };
}

function findByCue(
  text: string,
  names: readonly string[],
  cues: ReadonlyArray<readonly [RegExp, readonly string[]]>,
): { name: string; cue: string } | null {
  // The user's own name for it, said outright, wins.
  for (const name of names) {
    if (new RegExp(`\\b${escape(name)}\\b`, 'i').test(text)) return { name, cue: name };
  }
  for (const [cue, nameWords] of cues) {
    const hit = cue.exec(text);
    if (!hit) continue;
    for (const word of nameWords) {
      const name = names.find((c) => c.toLowerCase().includes(word));
      if (name) return { name, cue: hit[0] };
    }
  }
  return null;
}

const EMPTY: FinanceProposal = {
  intent: 'unsupported',
  amount_text: null,
  date: null,
  merchant: null,
  category: null,
  payment_method: null,
  description: null,
  from_account: null,
  to_account: null,
};

/** "refund", "cashback", "money back": money returned, never income (F-47). */
export function isRefundMessage(text: string): boolean {
  return /\b(?:refund(?:ed|s)?|cash\s?back|money\s+back|paise\s+wapas)\b/i.test(text);
}

export function stubFinanceProposal(text: string, vocabulary: ProposalVocabulary): FinanceProposal {
  const amount = AMOUNT.exec(text);
  if (!amount) return EMPTY;
  // F-47: a refund reverses an earlier expense; never income. Not read by
  // message yet, so the app asks about it instead.
  if (isRefundMessage(text)) return EMPTY;

  const common = {
    amount_text: amount[0].trim(),
    date: DATE_WORDS.find(([re]) => re.test(text))?.[1] ?? null,
  };
  const paymentMethod = PAYMENT.find(([re]) => re.test(text))?.[1] ?? null;
  const accountNames = vocabulary.accounts;
  const ambiguous: Mention[] = [];
  const mentions = mentionedAccounts(text, accountNames, ambiguous);
  const isCard = (name: string) => /\bcard\b/i.test(name);
  const cardMention = mentions.find((m) => isCard(m.name));
  const assetMentions = mentions.filter((m) => !isCard(m.name));

  // Paying a card: a named card plus "bill", "payment", "clear"... Spending
  // on a card ("dinner 1200 on sbi credit card") stays an expense.
  const paidTheCard =
    cardMention !== undefined &&
    /\b(?:paid|pay|paying)\s+(?:off\s+)?(?:my\s+|the\s+)?$/i.test(text.slice(Math.max(0, cardMention.at - 20), cardMention.at));
  if (cardMention && (CARD_PAYMENT.test(text) || paidTheCard)) {
    return {
      ...EMPTY,
      ...common,
      intent: 'record_card_payment',
      from_account: assetMentions[0]?.name ?? null,
      to_account: cardMention.name,
    };
  }

  // Putting money into savings is a transfer, never spending. The savings
  // account is the one named, or the user's only savings account; with
  // several and none named, it stays empty and the user picks.
  if (SAVING.test(text) && !FROM_SAVINGS.test(text) && !findByCue(text, vocabulary.categories, CATEGORY_CUES)) {
    const savings = vocabulary.savingsAccounts ?? [];
    const namedSavings = assetMentions.find((m) => savings.includes(m.name));
    const others = assetMentions.filter((m) => m !== namedSavings);
    const to = namedSavings?.name ?? (savings.length === 1 ? savings[0]! : null);
    const from = others.find((m) => m.name !== to)?.name ?? null;
    return { ...EMPTY, ...common, intent: 'record_transfer', from_account: from, to_account: to };
  }

  // F-47: moving money needs two of the user's own accounts ("canara se EF
  // mein"). A second one named too vaguely to pick ("to sbi") still counts;
  // the user picks it. "Sent 500 to Rahul from ICICI" is spending from ICICI.
  const vagueAssets = ambiguous.filter((m) => !isCard(m.name));
  if (assetMentions.length >= 2 || (TRANSFER.test(text) && assetMentions.length === 1 && vagueAssets.length > 0)) {
    const { from, to } = direction(text, assetMentions);
    return { ...EMPTY, ...common, intent: 'record_transfer', from_account: from, to_account: to };
  }

  // Words inside a named account ("ICICI Salary account") are not cues, but
  // the same word elsewhere is ("salary 1.2L in ICICI Salary account").
  const cueText = withoutAccountNames(text, mentions);
  if (INCOME.test(cueText) || (SALARY.test(cueText) && !PAID_STAFF.test(cueText))) {
    const source = findByCue(text, vocabulary.incomeSources, INCOME_CUES);
    const payer = /\bfrom\s+([A-Z][\w.&-]*)/.exec(text)?.[1] ?? null;
    const payerIsAccount = payer !== null && tokensOf(accountNames.join(' ')).includes(payer.toLowerCase());
    return {
      ...EMPTY,
      ...common,
      intent: 'record_income',
      merchant: payer && !payerIsAccount ? payer : null,
      category: source?.name ?? null,
      to_account: assetMentions[assetMentions.length - 1]?.name ?? null,
    };
  }

  const category = findByCue(text, vocabulary.categories, CATEGORY_CUES);
  return {
    ...EMPTY,
    ...common,
    intent: 'record_expense',
    payment_method: paymentMethod,
    // F-49: a named card or account pays.
    from_account: cardMention?.name ?? assetMentions[0]?.name ?? null,
    merchant: MERCHANTS.find((m) => new RegExp(`\\b${m}\\b`, 'i').test(text)) ?? null,
    category: category?.name ?? null,
    description: category && category.cue !== category.name ? category.cue.toLowerCase() : null,
  };
}

/** First-version entry point: expenses only; anything else is unsupported. */
export function stubExpenseProposal(text: string, categories: readonly string[]): FinanceProposal {
  const p = stubFinanceProposal(text, { categories, incomeSources: [], accounts: [] });
  return p.intent === 'record_expense' ? p : EMPTY;
}
