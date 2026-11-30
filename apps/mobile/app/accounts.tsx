import { EmergencyFundCard } from '@/components/finance/EmergencyFundCard';
import { Money } from '@life-os/finance-core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  LoadingState,
  Screen,
  SectionHead,
  Select,
  Text,
  type Option,
} from '@/components/ui';
import { useLayout } from '@/design/theme';
import { space } from '@/design/tokens';
import {
  useAccountBalances,
  useArchiveAccount,
  useCreateAccount,
  useRenameAccount,
  usePaymentAccounts,
  useHasChartOfAccounts,
  useEmergencyFund,
  useSetCountsAsSavings,
  useSetDefaultAccount,
  useSetOpeningBalance,
  type AccountBalance,
  type AccountClass,
} from '@/lib/queries/accounts';

const CLASS_LABEL: Record<AccountClass, string> = {
  ASSET: 'Accounts',
  LIABILITY: 'Cards & loans',
  INCOME: 'Income sources',
  EXPENSE: 'Spending categories',
  EQUITY: 'Opening balances',
};

const NEW_KINDS: readonly Option<string>[] = [
  { value: 'ASSET', label: 'Bank or cash', hint: 'Money you hold' },
  { value: 'LIABILITY', label: 'Card or loan', hint: 'Money you owe' },
  { value: 'EXPENSE', label: 'Spending category', hint: 'Where money goes' },
  { value: 'INCOME', label: 'Income source', hint: 'Where money comes from' },
];

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function AccountsScreen() {
  const balances = useAccountBalances();
  const create = useCreateAccount();
  const rename = useRenameAccount();
  const archive = useArchiveAccount();
  const openingBalance = useSetOpeningBalance();
  const payment = usePaymentAccounts();
  const setDefault = useSetDefaultAccount();
  const chart = useHasChartOfAccounts();
  const setSavings = useSetCountsAsSavings();
  const fund = useEmergencyFund();
  const savingsById = new Map((chart.data ?? []).map((a) => [a.id, a.countsAsSavings ?? false]));
  const paymentById = new Map((payment.data ?? []).map((p) => [p.id, p]));

  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<string>('ASSET');

  if (balances.isPending) {
    return (
      <Screen eyebrow="SETTINGS" title="Accounts & categories">
        <LoadingState label="Loading accounts…" />
      </Screen>
    );
  }
  if (balances.isError) {
    return (
      <Screen eyebrow="SETTINGS" title="Accounts & categories">
        <ErrorState message={balances.error.message} onRetry={() => void balances.refetch()} />
      </Screen>
    );
  }

  const rows = balances.data ?? [];
  const groups: AccountClass[] = ['ASSET', 'LIABILITY', 'EXPENSE', 'INCOME', 'EQUITY'];

  return (
    <Screen
      eyebrow="SETTINGS"
      title="Accounts & categories"
      subtitle="Rename, add or archive. Everything here is yours to change.">
      <Card style={styles.panel}>
        <SectionHead title="Add something new" />
        <Select label="What kind?" options={NEW_KINDS} value={newKind} onChange={setNewKind} />
        <Input
          label="Name"
          placeholder="e.g. HDFC Savings, Physio, Freelance"
          value={newName}
          onChangeText={setNewName}
        />
        {create.isError ? (
          <Text variant="secondary" color="danger">
            {create.error.message}
          </Text>
        ) : null}
        <Button
          label={create.isPending ? 'Adding…' : 'Add'}
          disabled={newName.trim().length === 0}
          loading={create.isPending}
          onPress={() =>
            create.mutate({ name: newName, accountClass: newKind as AccountClass }, { onSuccess: () => setNewName('') })
          }
        />
      </Card>

      <EmergencyFundCard />

      {setDefault.isError ? (
        <Text variant="caption" color="danger">
          {setDefault.error.message}
        </Text>
      ) : null}
      {/* The database explains refusals in plain words (F-11, F-12). */}
      {setSavings.isError ? (
        <Text variant="caption" color="danger">
          {setSavings.error.message}
        </Text>
      ) : null}

      {groups.map((cls) => {
        const inGroup = rows.filter((r) => r.accountClass === cls);
        if (inGroup.length === 0) return null;
        return (
          <Card key={cls} style={styles.panel}>
            <SectionHead
              title={CLASS_LABEL[cls]}
              subtitle={
                cls === 'ASSET'
                  ? 'Net worth is the accounts marked ✓ Savings, and money moved into them counts as saved. Your salary and default accounts are day-to-day money.'
                  : undefined
              }
            />
            {inGroup.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                // Only bank, cash and card accounts can be the default: the
                // one the assistant pre-selects when you don't say how you paid.
                isDefault={paymentById.get(account.id)?.isDefault ?? false}
                onMakeDefault={
                  paymentById.has(account.id) && !paymentById.get(account.id)!.isDefault
                    ? () => setDefault.mutate(account.id)
                    : undefined
                }
                settingDefault={setDefault.isPending && setDefault.variables === account.id}
                onRename={(name) => rename.mutate({ id: account.id, name })}
                onArchive={() => archive.mutate({ id: account.id, archived: true })}
                onOpeningBalance={(amount) =>
                  openingBalance.mutate({ accountId: account.id, amount, date: todayISO() })
                }
                balanceError={openingBalance.isError ? openingBalance.error.message : null}
                // Assets only: money moved into a savings account counts as saved.
                // The default account is day-to-day money, so it gets no switch (F-11).
                isSavings={
                  account.accountClass === 'ASSET' && !(paymentById.get(account.id)?.isDefault ?? false)
                    ? (savingsById.get(account.id) ?? false)
                    : undefined
                }
                // F-12: the emergency fund always counts as savings.
                savingsLocked={fund.data?.accountId === account.id}
                onToggleSavings={() =>
                  setSavings.mutate({ id: account.id, value: !(savingsById.get(account.id) ?? false) })
                }
                togglingSavings={setSavings.isPending && setSavings.variables?.id === account.id}
              />
            ))}
          </Card>
        );
      })}
    </Screen>
  );
}

function AccountRow({
  account,
  isDefault,
  onMakeDefault,
  settingDefault,
  onRename,
  onArchive,
  onOpeningBalance,
  balanceError,
  isSavings,
  savingsLocked = false,
  onToggleSavings,
  togglingSavings,
}: {
  account: AccountBalance;
  isDefault: boolean;
  onMakeDefault?: () => void;
  settingDefault: boolean;
  onRename: (name: string) => void;
  onArchive: () => void;
  onOpeningBalance: (amount: Money.Paise) => void;
  balanceError: string | null;
  /** Undefined when the account cannot hold savings. */
  isSavings?: boolean;
  savingsLocked?: boolean;
  onToggleSavings: () => void;
  togglingSavings: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { isMobile } = useLayout();
  const [name, setName] = useState(account.name);
  const [balanceText, setBalanceText] = useState('');

  const canHoldBalance = account.accountClass === 'ASSET' || account.accountClass === 'LIABILITY';
  const parsed = balanceText.trim() ? Money.parseAmount(balanceText) : null;

  if (!editing) {
    return (
      // On a phone the name always sits above its buttons. Explicit, not left
      // to wrapping: Android's layout engine squeezed the name to one letter.
      <View style={[styles.row, isMobile ? styles.rowStacked : null]}>
        <View style={[styles.rowText, isMobile ? styles.rowTextStacked : null]}>
          <Text variant="secondary">{account.name}</Text>
          {canHoldBalance ? (
            <Text variant="caption" color="textMuted" tabular>
              {Money.formatINR(account.balance)}
            </Text>
          ) : null}
        </View>
        <View style={styles.actions}>
          {isDefault ? <Badge label="✓ Default" tone="brand" /> : null}
          {isSavings !== undefined ? (
            <Button
              label={savingsLocked ? '✓ Savings (emergency fund)' : isSavings ? '✓ Savings' : 'Count as savings'}
              variant={isSavings ? 'secondary' : 'ghost'}
              size="small"
              loading={togglingSavings}
              disabled={savingsLocked}
              accessibilityLabel={
                savingsLocked
                  ? `${account.name} is your emergency fund, so it always counts as savings`
                  : isSavings
                    ? `Stop counting ${account.name} as savings`
                    : `Count money moved into ${account.name} as savings`
              }
              onPress={onToggleSavings}
            />
          ) : null}
          {onMakeDefault ? (
            <Button
              label="Make default"
              variant="ghost"
              size="small"
              loading={settingDefault}
              accessibilityLabel={`Make ${account.name} the default account`}
              onPress={onMakeDefault}
            />
          ) : null}
          <Button label="Edit" variant="ghost" size="small" onPress={() => setEditing(true)} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.editor}>
      <Input label="Name" value={name} onChangeText={setName} />

      {canHoldBalance ? (
        <Input
          label="Set opening balance"
          placeholder="Leave blank to skip"
          value={balanceText}
          onChangeText={setBalanceText}
          keyboardType="decimal-pad"
          numeric
          error={parsed && !parsed.ok ? parsed.reason : null}
          hint={
            account.accountClass === 'LIABILITY'
              ? 'What you owe. Posted against opening-balance equity.'
              : 'What this held before you started tracking. Replaces any earlier opening balance.'
          }
        />
      ) : null}

      {balanceError ? (
        <Text variant="secondary" color="danger">
          {balanceError}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Save"
          size="small"
          onPress={() => {
            if (name.trim() && name !== account.name) onRename(name);
            if (parsed?.ok && !Money.isZero(parsed.amount)) {
              // A liability's opening balance is money owed, so it is posted
              // as a credit rather than a debit.
              const signed = account.accountClass === 'LIABILITY' ? Money.negate(parsed.amount) : parsed.amount;
              onOpeningBalance(signed);
            }
            setBalanceText('');
            setEditing(false);
          }}
        />
        <Button label="Cancel" variant="ghost" size="small" onPress={() => setEditing(false)} />
        <Button label="Archive" variant="destructive" size="small" onPress={onArchive} />
      </View>
      {/* Archiving, not deleting: an account with history cannot be removed
          without silently changing past balances. */}
      <Text variant="caption" color="textMuted">
        Archiving hides it from pickers. History is kept.
      </Text>
      <Badge label={account.accountClass} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  // Wraps rather than squeezes: the name keeps at least ~160px, and on a
  // phone the buttons drop to their own line beneath it.
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: space[3],
    rowGap: space[1],
    paddingVertical: space[2],
  },
  rowText: { gap: 2, flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0 },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', flexWrap: 'nowrap' },
  rowTextStacked: { flexBasis: 'auto', flexGrow: 0 },
  editor: { gap: space[3], paddingVertical: space[3] },
  actions: { flexDirection: 'row', gap: space[2], alignItems: 'center', flexWrap: 'wrap' },
});
