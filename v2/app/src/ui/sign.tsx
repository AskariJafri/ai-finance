import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { message } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Banner, Button, Field, Skeleton, Txt } from "./index";
import { Meta } from "./site";

export function Sign({ up }: { up?: boolean }) {
  const { c } = useTheme();
  const { state, enter } = useAuth();
  const inset = useSafeAreaInsets();
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [name, setName] = useState("");
  const [bad, setBad] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (state === "in") return <Redirect href={up ? "/welcome" : "/today"} />;
  // Fields appear once the page is live: text typed before that would be lost.
  const checkEmail = () => (/^\S+@\S+\.\S+$/.test(email.trim()) ? undefined : "Enter an email like name@example.com.");
  const checkPass = () => (password.length === 0 ? "Enter your password." : up && password.length < 8 ? "Use at least 8 characters." : undefined);
  const submit = async () => {
    const b = { email: checkEmail(), password: checkPass() };
    setBad(b); setError(null);
    if (b.email || b.password) return;
    setBusy(true);
    try { await enter(up ? "sign-up" : "sign-in", email, password, name.trim() || undefined); }
    catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, paddingTop: 24 + inset.top }}>
      <Meta path={up ? "/sign-up" : "/sign-in"} title={up ? "Create an account: Headroom" : "Sign in: Headroom"} description="Know what you can safely spend." index={false} />
      <View role="main" style={{ width: "100%", maxWidth: 420, gap: 18 }}>
        <Link href="/" style={{ color: c.primary, fontFamily: "Nunito_800ExtraBold", fontSize: 24, lineHeight: 44 }}>Headroom</Link>
        <View style={{ gap: 6 }}>
          <Txt h={1} size="xxl" w="heavy">{up ? "Create an account" : "Sign in"}</Txt>
          <Txt color="soft">{up ? "Already use AI Finance? Sign in with that account instead, and your transactions will be here." : "Your AI Finance email and password work here."}</Txt>
        </View>
        {state === "loading" ? <Skeleton rows={5} /> : <>
        {error ? <View role="alert"><Banner tone="bad" title={error} /></View> : null}
        {up ? <Field label="Name (optional)" value={name} onChangeText={setName} autoComplete="name" /> : null}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" inputMode="email" error={bad.email} onBlur={() => email.trim() && setBad((b) => ({ ...b, email: checkEmail() }))} />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={up ? "new-password" : "current-password"} hint={up ? "At least 8 characters" : undefined} error={bad.password} onSubmitEditing={submit} />
        <Button full label={up ? "Create account" : "Sign in"} busy={busy} onPress={submit} />
        </>}
        <Link href={up ? "/sign-in" : "/sign-up"} style={{ color: c.primary, fontFamily: "Nunito_700Bold", fontSize: 16, lineHeight: 24, paddingVertical: 10, textAlign: "center" }}>{up ? "Sign in instead" : "Create an account"}</Link>
      </View>
    </ScrollView>
  );
}
