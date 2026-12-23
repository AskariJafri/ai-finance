import * as Linking from "expo-linking";
import { useState } from "react";
import { View } from "react-native";
import { api, message } from "@/lib/api";
import { useSend } from "@/lib/data";
import type { PlaidKeys } from "@/lib/types";
import { Banner, Button, Field, Sheet, Txt } from ".";
import { useBankLink } from "./link";

/** Goes straight to the bank, or first asks for the person's own Plaid keys. */
export function ConnectBank({ ready, small }: { ready: boolean; small?: boolean }) {
  const link = useBankLink();
  const [ask, setAsk] = useState(false);
  return (
    <>
      <Button small={small} kind={small ? "soft" : "primary"} label="Connect a bank" busy={link.busy} onPress={ready ? link.start : () => setAsk(true)} />
      {ask ? <KeysSheet next onClose={() => setAsk(false)} onSaved={link.start} /> : null}
    </>
  );
}

export function KeysRow({ keys }: { keys: PlaidKeys }) {
  const [edit, setEdit] = useState(false);
  const remove = useSend(() => api("DELETE", "/plaid-keys"), { done: "Plaid keys removed." });
  return (
    <View style={{ gap: 4 }}>
      <Txt size="sm" color="soft">Your Plaid client ID ends in {keys.client_id_end}.{keys.env === "sandbox" ? " These are test keys, so only Plaid’s practice banks work." : ""}</Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button small kind="plain" label="Change Plaid keys" onPress={() => setEdit(true)} />
        <Button small kind="plain" label="Remove Plaid keys" busy={remove.isPending} onPress={() => remove.mutate()} />
      </View>
      {edit ? <KeysSheet onClose={() => setEdit(false)} /> : null}
    </View>
  );
}

function KeysSheet({ onClose, onSaved, next }: { onClose: () => void; onSaved?: () => void; next?: boolean }) {
  const [id, setId] = useState(""), [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useSend(() => api<PlaidKeys>("PUT", "/plaid-keys", { client_id: id.trim(), secret: secret.trim() }), {
    quiet: true, done: "Plaid keys saved.", onDone: () => { onClose(); onSaved?.(); }, onError: (e) => setError(message(e)),
  });
  const plain = { autoCapitalize: "none", autoCorrect: false, autoComplete: "off", spellCheck: false } as const;
  return (
    <Sheet open onClose={onClose} title="Your Plaid keys" footer={<><Button label={next ? "Save and choose a bank" : "Save keys"} disabled={!id.trim() || !secret.trim()} busy={save.isPending} onPress={() => { setError(null); save.mutate(); }} /><Button kind="plain" label="Cancel" onPress={onClose} /></>}>
      <Txt>Plaid is the service that connects to your bank. In your Plaid dashboard, open Developers, then Keys. Copy the client ID and the Production secret.</Txt>
      <View style={{ flexDirection: "row" }}><Button small kind="soft" label="Open Plaid’s dashboard" onPress={() => void Linking.openURL("https://dashboard.plaid.com/developers/keys")} /></View>
      {error ? <View role="alert"><Banner tone="bad" title={error} /></View> : null}
      <Field label="Client ID" value={id} onChangeText={setId} {...plain} />
      <Field label="Production secret" secureTextEntry value={secret} onChangeText={setSecret} {...plain} hint="Stored encrypted, and used only for your own banks." />
    </Sheet>
  );
}
