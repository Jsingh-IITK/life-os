import type { FinanceAssistant } from '@life-os/ai-core';
import { Money } from '@life-os/finance-core';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Input, Screen, SectionHead, Select, Text } from '@/components/ui';
import { space } from '@/design/tokens';
import { type PaymentAccount, useHasChartOfAccounts, usePaymentAccounts } from '@/lib/queries/accounts';
import {
  type AssistantReply,
  type ConfirmedEntry,
  useAssistantPropose,
  useConfirmDraft,
  useDismissDraft,
  useFinanceHistory,
  useIncomeSources,
} from '@/lib/queries/assistant';

/**
 * Functional first version: type a money message, check the draft, confirm.
 * Visual design follows later (docs/design/DIRECTION_B.md); this screen is
 * about the flow being correct.
 */

const PAYMENT_LABELS: Record<FinanceAssistant.PaymentMethod, string> = {
  upi: 'UPI',
  credit_card: 'Credit card',
  debit_card: 'Debit card',
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
};

const TITLES: Record<FinanceAssistant.CompletedDraft['kind'], string> = {
  expense: 'Check this expense',
  income: 'Check this income',
  transfer: 'Check this transfer',
  card_payment: 'Check this card payment',
};

const SAVE_LABELS: Record<FinanceAssistant.CompletedDraft['kind'], string> = {
  expense: 'Save expense',
  income: 'Save income',
  transfer: 'Save transfer',
  card_payment: 'Save card payment',
};

/** Why each pre-filled value was chosen, in plain words. */
const WHY: Record<string, string> = {
  'category:history': 'Category from your past expenses.',
  'category:proposal': 'Category suggested from what you wrote.',
  'category:fallback': 'Best guess: nothing matched, so it went to your catch-all category.',
  'source:proposal': 'Income source from what you wrote.',
  'source:history': 'Income source from earlier payments by the same payer.',
  'source:only_one': 'Your only income source.',
  'account:default': 'Your default account.',
  'account:recent_card': 'The card you used most recently.',
  'account:only_card': 'Your only card.',
  'account:history': 'Where this kind of income landed before.',
  'account:proposal': 'Account from what you wrote.',
  'account:income_account': 'Where your income usually lands.',
};

const WARNING_TEXT: Record<FinanceAssistant.DraftWarning, string> = {
  date_assumed_today: 'No date was given, so this uses today. Change it in History after saving if needed.',
  future_date: 'This date is in the future. It will show as scheduled.',
  category_not_recognised: 'The suggested category is not one of yours. Pick one below.',
  payment_method_not_recognised: 'The payment method was not recognised, so it was left blank.',
  account_not_recognised: 'An account name was not recognised. Pick it below.',
  same_account: 'Money cannot move from an account to itself. Pick the two accounts below.',
};

export default function AssistantScreen() {
  const accounts = useHasChartOfAccounts();
  const all = accounts.data ?? [];
  const categories = useMemo(
    () => all.filter((a) => a.accountClass === 'EXPENSE').map((a) => ({ id: a.id, name: a.name })),
    [all],
  );

  const payment = usePaymentAccounts();
  const history = useFinanceHistory();
  const sources = useIncomeSources();
  const paymentAccounts = payment.data ?? [];
  const propose = useAssistantPropose({
    categories,
    incomeSources: sources.data ?? [],
    accounts: paymentAccounts.map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind,
      isDefault: a.isDefault,
      countsAsSavings: a.countsAsSavings,
    })),
    history: history.data ?? { expenses: [], incomes: [], recentCardId: null },
  });
  // Drafts are completed from history and the default account, so wait for
  // them rather than produce a draft that asks for what we could have known.
  const contextReady = payment.isSuccess && history.isSuccess && sources.isSuccess;

  const [text, setText] = useState('');
  const [reply, setReply] = useState<AssistantReply | null>(null);

  const send = () => {
    if (!text.trim()) return;
    propose.mutate(text, {
      onSuccess: (r) => {
        setReply(r);
        if (r.kind === 'draft') setText('');
      },
    });
  };

  const noAccounts = accounts.isSuccess && categories.length === 0;

  return (
    <Screen
      title="Assistant"
      subtitle="Tell it what you spent, received or moved, in English or Hinglish. Nothing is saved until you confirm.">
      <Card style={styles.panel}>
        <Input
          label="Message"
          value={text}
          onChangeText={setText}
          placeholder='e.g. "lunch 250 upi", "salary 1.25 lakh credited", "moved 10k to emergency fund"'
          maxLength={1000}
          onSubmitEditing={send}
        />
        <Button
          label="Read it"
          loading={propose.isPending}
          disabled={!text.trim() || noAccounts || !contextReady}
          onPress={send}
          style={styles.send}
        />
        {noAccounts ? (
          <Text variant="caption" color="textSecondary">
            Set up your accounts in Finance first.
          </Text>
        ) : null}
        {propose.isError ? (
          <Text variant="caption" color="danger">
            {propose.error.message}
          </Text>
        ) : null}
      </Card>

      {reply === null ? null : reply.kind === 'draft' ? (
        <DraftCard
          key={reply.logId}
          reply={reply}
          categories={categories}
          incomeSources={sources.data ?? []}
          accounts={paymentAccounts}
          onDone={() => setReply(null)}
        />
      ) : (
        <Card style={styles.panel}>
          <Text variant="secondary">{reply.detail}</Text>
        </Card>
      )}
    </Screen>
  );
}

const choose = { value: '', label: 'Choose…' };

function accountOptions(accounts: readonly PaymentAccount[]) {
  return [choose, ...accounts.map((a) => ({ value: a.id, label: a.isDefault ? `${a.name} (default)` : a.name }))];
}

function DraftCard({
  reply,
  categories,
  incomeSources,
  accounts,
  onDone,
}: {
  reply: Extract<AssistantReply, { kind: 'draft' }>;
  categories: readonly { id: string; name: string }[];
  incomeSources: readonly { id: string; name: string }[];
  accounts: readonly PaymentAccount[];
  onDone: () => void;
}) {
  const { draft } = reply;
  const confirm = useConfirmDraft();
  const dismiss = useDismissDraft();

  // The two picks every kind has, under kind-appropriate labels. Each starts
  // at the draft's own pick, which the user can change.
  const initial = (() => {
    switch (draft.kind) {
      case 'expense':
        return { first: draft.categoryId, second: draft.accountId };
      case 'income':
        return { first: draft.sourceId, second: draft.toAccountId };
      case 'transfer':
        return { first: draft.fromAccountId, second: draft.toAccountId };
      case 'card_payment':
        return { first: draft.fromAccountId, second: draft.cardAccountId };
    }
  })();
  const [first, setFirst] = useState(initial.first ?? '');
  const [second, setSecond] = useState(initial.second ?? '');
  const [saved, setSaved] = useState(false);

  const assets = accounts.filter((a) => a.kind === 'asset');
  const cards = accounts.filter((a) => a.kind === 'card');

  // Labels, options and reasons per kind.
  const picks = (() => {
    switch (draft.kind) {
      case 'expense': {
        const isCard = cards.some((c) => c.id === second);
        return {
          firstLabel: 'Category',
          firstOptions: [choose, ...categories.map((c) => ({ value: c.id, label: c.name }))],
          firstWhy: draft.categorySource && first === draft.categoryId ? WHY[`category:${draft.categorySource}`] : null,
          secondLabel: isCard ? 'Charged to' : 'Paid from',
          secondOptions: accountOptions(accounts),
          secondWhy: draft.accountSource && second === draft.accountId ? WHY[`account:${draft.accountSource}`] : null,
        };
      }
      case 'income':
        return {
          firstLabel: 'Income source',
          firstOptions: [choose, ...incomeSources.map((s) => ({ value: s.id, label: s.name }))],
          firstWhy: draft.sourceSource && first === draft.sourceId ? WHY[`source:${draft.sourceSource}`] : null,
          secondLabel: 'Received in',
          secondOptions: accountOptions(assets),
          secondWhy: draft.accountSource && second === draft.toAccountId ? WHY[`account:${draft.accountSource}`] : null,
        };
      case 'transfer':
        return {
          firstLabel: 'From',
          firstOptions: accountOptions(assets),
          firstWhy: draft.fromSource && first === draft.fromAccountId ? WHY[`account:${draft.fromSource}`] : null,
          secondLabel: 'To',
          secondOptions: accountOptions(assets),
          secondWhy: null,
        };
      case 'card_payment':
        return {
          firstLabel: 'Paid from',
          firstOptions: accountOptions(assets),
          firstWhy: draft.fromSource && first === draft.fromAccountId ? WHY[`account:${draft.fromSource}`] : null,
          secondLabel: 'Card',
          secondOptions: accountOptions(cards),
          secondWhy: draft.cardSource && second === draft.cardAccountId ? WHY[`account:${draft.cardSource}`] : null,
        };
    }
  })();

  const entry: ConfirmedEntry | null = (() => {
    if (!first || !second) return null;
    switch (draft.kind) {
      case 'expense':
        return { kind: 'expense', categoryId: first, accountId: second, isCard: cards.some((c) => c.id === second) };
      case 'income':
        return { kind: 'income', sourceId: first, toAccountId: second };
      case 'transfer':
        return first === second ? null : { kind: 'transfer', fromAccountId: first, toAccountId: second };
      case 'card_payment':
        return { kind: 'card_payment', fromAccountId: first, cardAccountId: second };
    }
  })();

  if (saved) {
    return (
      <Card style={styles.panel}>
        <Text variant="secondary">
          Saved {Money.formatINR(draft.amount)} on {draft.date}.
        </Text>
        <Button label="Done" variant="ghost" size="small" onPress={onDone} style={styles.send} />
      </Card>
    );
  }

  const details = [
    `From “${draft.amountText}”`,
    draft.date,
    draft.merchant,
    draft.kind === 'expense' && draft.paymentMethod ? PAYMENT_LABELS[draft.paymentMethod] : null,
    draft.description,
  ].filter(Boolean);

  return (
    <Card style={styles.panel}>
      <SectionHead
        title={TITLES[draft.kind]}
        subtitle={reply.engine === 'gemini' ? `Read by ${reply.model ?? 'Gemini'}` : 'Read by the built-in rules'}
      />

      <Text variant="metric" tabular>
        {Money.formatINR(draft.amount)}
      </Text>
      <Text variant="caption" color="textSecondary">
        {details.join(' · ')}
      </Text>
      {draft.kind === 'transfer' || draft.kind === 'card_payment' ? (
        <Text variant="caption" color="textSecondary">
          {draft.kind === 'transfer'
            ? 'Moving money between your own accounts. It does not count as spending.'
            : 'Paying off a card. The purchases were already counted when made, so this is not spending again.'}
        </Text>
      ) : null}

      {[picks.firstWhy, picks.secondWhy].filter(Boolean).map((why) => (
        <Text key={why} variant="caption" color="textSecondary">
          {why}
        </Text>
      ))}
      {draft.warnings
        .filter((w) => w !== 'category_not_recognised' || !first)
        .map((w) => (
          <Text key={w} variant="caption" color="textSecondary">
            {WARNING_TEXT[w]}
          </Text>
        ))}

      <Select label={picks.firstLabel} value={first} onChange={setFirst} options={picks.firstOptions} />
      <Select label={picks.secondLabel} value={second} onChange={setSecond} options={picks.secondOptions} />
      {draft.kind === 'transfer' && first !== '' && first === second ? (
        <Text variant="caption" color="danger">
          From and To must be different accounts.
        </Text>
      ) : null}

      {confirm.isError ? (
        <Text variant="caption" color="danger">
          {confirm.error.message}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          label={SAVE_LABELS[draft.kind]}
          disabled={entry === null || saved}
          loading={confirm.isPending}
          onPress={() => {
            if (!entry) return;
            confirm.mutate({ logId: reply.logId, draft, entry }, { onSuccess: () => setSaved(true) });
          }}
        />
        <Button
          label="Discard"
          variant="ghost"
          loading={dismiss.isPending}
          onPress={() => dismiss.mutate(reply.logId, { onSettled: onDone })}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[2] },
  send: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', gap: space[2], marginTop: space[2] },
});
