import { useNavigation } from "@react-navigation/native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";

import {
  useBrokerageConnections,
  useCompleteBrokerageLink,
  useDeletePlaidCredentials,
  usePlaidStatus,
  useSetPlaidCredentials,
  useStartBrokerageLink,
  useSyncBrokerage,
  useUnlinkBrokerage,
} from "../api/hooks";
import { alert } from "../lib/alert";
import { useAppConfig } from "../stores/appConfig";
import { useSession } from "../stores/session";
import { useTheme } from "../theme";
import { Button, Group, GroupRow, Screen, Section, Segmented, Sheet, Tag, Text, TextInput } from "../ui";
import { formatCurrency } from "../utils/format";

function since(iso: string | null): string {
  if (!iso) return "not synced yet";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "synced just now";
  if (mins < 60) return `synced ${mins} min ago`;
  if (mins < 1440) return `synced ${Math.floor(mins / 60)} h ago`;
  return `synced ${new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}`;
}

export function SettingsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<any>();
  const baseUrl = useAppConfig((s) => s.baseUrl);
  const setBaseUrl = useAppConfig((s) => s.setBaseUrl);
  const signOut = useSession((s) => s.signOut);

  const status = usePlaidStatus();
  const setCreds = useSetPlaidCredentials();
  const deleteCreds = useDeletePlaidCredentials();

  const connections = useBrokerageConnections();
  const startLink = useStartBrokerageLink();
  const completeLink = useCompleteBrokerageLink();
  const syncBrokerage = useSyncBrokerage();
  const unlinkBrokerage = useUnlinkBrokerage();
  const linked = connections.data ?? [];

  const [sheet, setSheet] = useState<null | "plaid" | "server">(null);
  const [urlDraft, setUrlDraft] = useState(baseUrl);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [env, setEnv] = useState<"sandbox" | "production">("sandbox");

  useEffect(() => setUrlDraft(baseUrl), [baseUrl]);

  const finishLinkBrokerage = async () => {
    try {
      const accounts = await completeLink.mutateAsync();
      alert(
        "Brokerage linked",
        `Linked ${accounts.length} account${accounts.length === 1 ? "" : "s"}. Sync to bring your positions in.`,
      );
    } catch (e: any) {
      alert("Not linked yet", detailOf(e) ?? "Please try again.");
    }
  };

  /**
   * Open SnapTrade's portal in an auth session and pull the authorized
   * accounts when it returns. Credentials are entered on SnapTrade's page,
   * never here. If the session is dismissed without the redirect firing, the
   * "Finish linking" row is the manual fallback.
   */
  const linkBrokerage = async () => {
    try {
      const redirectUri = Linking.createURL("brokerage-linked");
      const { portal_url } = await startLink.mutateAsync(redirectUri);
      const result = await WebBrowser.openAuthSessionAsync(portal_url, redirectUri);
      if (result.type === "success") {
        await finishLinkBrokerage();
      } else {
        alert("Almost there", 'If you authorized your brokerage, tap "Finish linking" to bring your accounts in.');
      }
    } catch (e: any) {
      alert("Couldn't start linking", detailOf(e) ?? "Please try again.");
    }
  };

  const confirmUnlink = () =>
    alert(
      "Unlink brokerage?",
      "Positions synced from your broker are removed. Holdings you entered by hand are kept.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Unlink", style: "destructive", onPress: () => unlinkBrokerage.mutate() },
      ],
    );

  const confirmSignOut = () =>
    alert("Sign out?", "You'll need your password to get back in.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => signOut() },
    ]);

  const onSaveUrl = async () => {
    await setBaseUrl(urlDraft);
    status.refetch();
    setSheet(null);
  };

  const onSaveKeys = () => {
    if (!clientId.trim() || !secret.trim()) return;
    setCreds.mutate(
      { client_id: clientId.trim(), secret: secret.trim(), plaid_env: env },
      {
        onSuccess: () => {
          setSecret("");
          setSheet(null);
        },
      },
    );
  };

  const s = status.data;
  const plaidValue = status.isLoading
    ? "Checking…"
    : s?.source === "user"
      ? `Your keys · ${s.plaid_env}`
      : s?.source === "environment"
        ? `Server keys · ${s.plaid_env}`
        : "Demo data";

  const field = {
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    minHeight: 48,
  } as const;

  return (
    <Screen
      title="Settings"
      // Presented as a modal from Home, so it carries its own dismiss.
      actions={<Button title="Done" variant="quiet" onPress={() => navigation.goBack()} />}
    >
      <Section title="Accounts" first>
        <Group label="Banks">
          <GroupRow
            title="Connect another bank"
            subtitle="Through Plaid. Your bank login never touches this app."
            onPress={() => navigation.navigate("LinkBank")}
          />
        </Group>

        <Group label="Brokerage">
          {linked.length === 0 ? (
            <>
              <GroupRow
                title="Link your brokerage"
                subtitle="Wealthsimple or Questrade, through SnapTrade. Brings in your real positions."
                onPress={linkBrokerage}
                value={startLink.isPending ? "Opening…" : undefined}
              />
              <GroupRow title="Finish linking" subtitle="Use this if you authorized but came back here by hand." onPress={finishLinkBrokerage} value={completeLink.isPending ? "Checking…" : undefined} />
            </>
          ) : (
            <>
              {linked.map((c) => (
                <GroupRow
                  key={c.id}
                  title={`${c.institution_name ?? "Brokerage"} · ${c.account_name ?? "Account"}${c.number_masked ? ` ${c.number_masked}` : ""}`}
                  subtitle={`${formatCurrency(c.total_value)}, ${formatCurrency(c.cash)} cash · ${since(c.last_synced_at)}`}
                  trailing={<Tag tone={c.trading_enabled ? "info" : "neutral"}>{c.trading_enabled ? "Can trade" : "Read-only"}</Tag>}
                  chevron={false}
                />
              ))}
              <GroupRow
                title="Sync positions"
                onPress={() => syncBrokerage.mutate()}
                value={syncBrokerage.isPending ? "Syncing…" : syncBrokerage.isError ? "Failed, tap to retry" : undefined}
                chevron={false}
              />
              <GroupRow title="Unlink brokerage" onPress={confirmUnlink} destructive chevron={false} />
            </>
          )}
        </Group>
        {linked.some((c) => c.trading_enabled) ? (
          <Text variant="caption" tone="muted" style={{ marginHorizontal: 20, marginTop: 8 }}>
            Orders are only ever sent after you approve each one.
          </Text>
        ) : null}
      </Section>

      <Section title="Budget">
        <Group>
          <GroupRow
            title="Categories"
            subtitle="Rename, recolour or delete the ones you've made"
            onPress={() => navigation.navigate("ManageCategories")}
          />
        </Group>
      </Section>

      <Section title="Advanced">
        <Group>
          <GroupRow title="Plaid keys" value={plaidValue} onPress={() => setSheet("plaid")} />
          {/* The web build is served from the deployment that chose its backend,
              so pointing it elsewhere would only outlive the next deploy. */}
          {Platform.OS !== "web" ? (
            <GroupRow
              title="Server"
              value={baseUrl.replace(/^https?:\/\//, "").split("/")[0]}
              onPress={() => setSheet("server")}
            />
          ) : null}
        </Group>
      </Section>

      <View style={{ marginTop: 32 }}>
        <Group>
          <GroupRow title="Sign out" onPress={confirmSignOut} destructive chevron={false} />
        </Group>
      </View>

      <Sheet visible={sheet === "plaid"} onClose={() => setSheet(null)} title="Plaid keys">
        <Text tone="muted">
          Use your own keys from the Plaid dashboard. The secret is encrypted on the server and never shown again.
          {s?.source === "user" ? ` Current client ID: ${s.client_id_masked}.` : ""}
        </Text>
        <View style={{ gap: 10, marginTop: 16 }}>
          <TextInput value={clientId} onChangeText={setClientId} autoCapitalize="none" placeholder="Client ID" accessibilityLabel="Plaid client ID" style={field} />
          <TextInput value={secret} onChangeText={setSecret} autoCapitalize="none" secureTextEntry placeholder="Secret" accessibilityLabel="Plaid secret" style={field} />
          <Segmented
            options={[
              { value: "sandbox", label: "Sandbox" },
              { value: "production", label: "Production" },
            ]}
            value={env}
            onChange={setEnv}
          />
          {setCreds.isError ? (
            <Text variant="label" tone="danger">Couldn't save the keys. Check the server connection.</Text>
          ) : null}
          <Button title="Save keys" onPress={onSaveKeys} loading={setCreds.isPending} disabled={!clientId.trim() || !secret.trim()} />
          {s?.source === "user" ? (
            <Button
              title="Remove my keys and use demo data"
              variant="secondary"
              onPress={() => deleteCreds.mutate(undefined, { onSuccess: () => setSheet(null) })}
              loading={deleteCreds.isPending}
            />
          ) : null}
        </View>
      </Sheet>

      <Sheet visible={sheet === "server"} onClose={() => setSheet(null)} title="Server">
        <Text tone="muted">
          The backend this app talks to. On a phone, use your computer's address on the local network, like
          http://192.168.1.50:8000/api/v1.
        </Text>
        <TextInput
          value={urlDraft}
          onChangeText={setUrlDraft}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="http://host:8000/api/v1"
          accessibilityLabel="Server address"
          style={[field, { marginTop: 16 }]}
        />
        <Button title="Save server" onPress={onSaveUrl} style={{ marginTop: 12 }} />
      </Sheet>
    </Screen>
  );
}

/** Pull the API's error message out of an axios failure, if there is one. */
function detailOf(e: any): string | undefined {
  return e?.response?.data?.detail;
}
