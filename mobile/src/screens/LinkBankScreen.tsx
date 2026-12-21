import { useNavigation } from "@react-navigation/native";
import { useRef, useState } from "react";
import {
  View,
} from "react-native";
import { Text } from "../ui/Text";
import { Screen } from "../ui/Screen";
import {
  LinkLogLevel,
  create,
  destroy,
  open,
  usePlaidEmitter,
} from "react-native-plaid-link-sdk";

import { useCreateLinkToken, useExchangePublicToken } from "../api/hooks";
import { Button } from "../components/Button";
import { alert } from "../lib/alert";
import { useTheme } from "../theme";

export function LinkBankScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const linkToken = useCreateLinkToken();
  const exchange = useExchangePublicToken();
  const [busy, setBusy] = useState(false);
  // Last event carrying an error — OAuth banks often EXIT with a null error
  // while the real cause only appears on an earlier ERROR event.
  const lastErrorEvent = useRef<string | null>(null);

  usePlaidEmitter((event: any) => {
    console.log("[PlaidLink]", JSON.stringify(event));
    const m = event?.metadata;
    if (m?.errorCode || m?.errorMessage) {
      lastErrorEvent.current = `${event.eventName}: ${m.errorCode ?? ""} ${m.errorMessage ?? ""}`.trim();
    }
  });

  const onConnect = async () => {
    setBusy(true);
    lastErrorEvent.current = null;
    try {
      // A failed OAuth attempt can leave a dead native Link session behind;
      // clear it so this attempt starts fresh.
      await destroy().catch(() => {});
      const { link_token } = await linkToken.mutateAsync();
      create({ token: link_token, logLevel: LinkLogLevel.DEBUG });
      open({
        logLevel: LinkLogLevel.DEBUG,
        onSuccess: async (success: any) => {
          try {
            await exchange.mutateAsync({
              public_token: success.publicToken,
              institution_id: success.metadata?.institution?.id,
              institution_name: success.metadata?.institution?.name,
            });
            navigation.goBack();
          } catch {
            alert("Sync failed", "Linked, but we couldn't sync. Try Sync on the dashboard.");
          } finally {
            setBusy(false);
          }
        },
        onExit: (exit: any) => {
          setBusy(false);
          // Surface why Link exited — OAuth banks (e.g. TD/Chase) often exit
          // with a null error and only a metadata.status (e.g. requires_oauth),
          // which otherwise looks like "nothing happened".
          console.log("[PlaidLink] exit", JSON.stringify(exit));
          const err = exit?.error;
          const meta = exit?.metadata;
          const lines = [
            err?.displayMessage,
            err?.errorMessage,
            err?.errorCode ? `Code: ${JSON.stringify(err.errorCode)}` : null,
            lastErrorEvent.current ? `Last error event: ${lastErrorEvent.current}` : null,
            meta?.status ? `Status: ${meta.status}` : null,
            meta?.institution?.name ? `Institution: ${meta.institution.name}` : null,
            meta?.linkSessionId ? `Session: ${meta.linkSessionId}` : null,
            meta?.requestId ? `Request: ${meta.requestId}` : null,
          ].filter(Boolean);
          if (lines.length > 0) {
            alert("Plaid Link exited", lines.join("\n"));
          }
        },
      });
    } catch (err) {
      setBusy(false);
      alert(
        "Could not start Plaid Link",
        "Make sure you're running a dev build (not Expo Go) and the backend is reachable.",
      );
    }
  };

  return (
    <Screen title="Connect a bank">
      <View style={{ paddingHorizontal: 20, gap: 16, paddingTop: 8 }}>
        <Text style={{ lineHeight: 23 }}>
          Plaid opens next so you can sign in to your bank. This app never sees your bank password; it only keeps an
          encrypted token that lets it read transactions.
        </Text>
        <Text variant="label" tone="muted">
          Testing in sandbox? Sign in with user_good and pass_good.
        </Text>
        <View style={{ gap: 10, marginTop: 8 }}>
          <Button title="Continue to Plaid" onPress={onConnect} loading={busy || linkToken.isPending || exchange.isPending} />
          <Button title="Not now" variant="secondary" onPress={() => navigation.goBack()} />
        </View>
      </View>
    </Screen>
  );
}
