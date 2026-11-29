import { Money } from "@life-os/finance-core";
import { useState } from "react";
import { StyleSheet } from "react-native";

import {
  Button,
  Card,
  Input,
  SectionHead,
  Select,
  Text,
} from "@/components/ui";
import { space } from "@/design/tokens";
import {
  useEmergencyFund,
  usePaymentAccounts,
  useSetEmergencyFund,
} from "@/lib/queries/accounts";

/**
 * Choose which account is the emergency fund, and the balance it should
 * reach. The fund is that account's money (PRD: a designation, never an
 * extra asset), so it grows as you move money into the account.
 */
export function EmergencyFundCard() {
  const fund = useEmergencyFund();
  const accounts = usePaymentAccounts();
  const set = useSetEmergencyFund();

  const assets = (accounts.data ?? []).filter((a) => a.kind === "asset");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [targetText, setTargetText] = useState<string | null>(null);

  const chosen = accountId ?? fund.data?.accountId ?? assets[0]?.id ?? "";
  const text =
    targetText ??
    (fund.data?.target != null ? Money.toRupees(fund.data.target) : "");
  const parsed = text.trim() ? Money.parseAmount(text) : null;
  const changed =
    chosen !== (fund.data?.accountId ?? "") ||
    (parsed?.ok ? parsed.amount : null) !== (fund.data?.target ?? null);

  return (
    <Card style={styles.panel}>
      <SectionHead
        title="Emergency fund"
        subtitle="Money set aside for the unexpected"
      />
      {assets.length === 0 ? (
        <Text variant="secondary" color="textSecondary">
          Add a bank or cash account first.
        </Text>
      ) : (
        <>
          <Select
            label="Which account holds it?"
            options={assets.map((a) => ({ value: a.id, label: a.name }))}
            value={chosen}
            onChange={setAccountId}
          />
          <Input
            label="Target"
            placeholder="e.g. 300000"
            value={text}
            onChangeText={setTargetText}
            keyboardType="decimal-pad"
            numeric
            error={parsed && !parsed.ok ? parsed.reason : null}
          />
          {set.isError ? (
            <Text variant="secondary" color="danger">
              {set.error.message}
            </Text>
          ) : null}
          <Button
            label={fund.data ? "Save" : "Set up emergency fund"}
            disabled={!chosen || (parsed !== null && !parsed.ok) || !changed}
            loading={set.isPending}
            onPress={() =>
              set.mutate(
                {
                  accountId: chosen,
                  target: parsed?.ok ? parsed.amount : null,
                },
                {
                  onSuccess: () => {
                    setAccountId(null);
                    setTargetText(null);
                  },
                },
              )
            }
            style={styles.left}
          />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3] },
  left: { alignSelf: "flex-start" },
});
