import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";

import { useLogin, useRegister } from "../api/hooks";
import { useAppConfig } from "../stores/appConfig";
import { useTheme } from "../theme";
import { Button, Text, TextInput } from "../ui";

type FormValues = { email: string; password: string; full_name?: string };

export function AuthScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<"login" | "register">("login");
  const login = useLogin();
  const register = useRegister();
  const pending = login.isPending || register.isPending;
  const failed = mode === "login" ? login.isError : register.isError;
  const failure = serverReason(mode === "login" ? login.error : register.error);

  // Server URL is configurable before sign-in so the installed app can point
  // at any backend without a rebuild. Mirrors Settings.
  const baseUrl = useAppConfig((s) => s.baseUrl);
  const setBaseUrl = useAppConfig((s) => s.setBaseUrl);
  const [showServer, setShowServer] = useState(false);
  const [serverDraft, setServerDraft] = useState(baseUrl);
  const [serverSaved, setServerSaved] = useState(false);
  useEffect(() => setServerDraft(baseUrl), [baseUrl]);

  const { control, handleSubmit, formState } = useForm<FormValues>({
    defaultValues: { email: "", password: "", full_name: "" },
  });

  const onSubmit = (values: FormValues) => {
    if (mode === "login") {
      login.mutate({ email: values.email.trim(), password: values.password });
    } else {
      register.mutate({
        email: values.email.trim(),
        password: values.password,
        full_name: values.full_name?.trim() || undefined,
      });
    }
  };

  const field = {
    minHeight: 50,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 14,
    fontSize: 16,
  } as const;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: theme.colors.field, paddingTop: insets.top + 48, paddingBottom: 32, paddingHorizontal: 24 }}>
        <Text variant="title" style={{ color: theme.colors.fieldText }} accessibilityRole="header">
          AI Finance
        </Text>
        <Text style={{ color: theme.colors.fieldBody, marginTop: 6 }}>
          Your budget and your portfolio, in one calm place.
        </Text>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: insets.bottom + 24, gap: 16, width: "100%", maxWidth: 480, alignSelf: "center" }} keyboardShouldPersistTaps="handled">
          <Text variant="heading">{mode === "login" ? "Sign in" : "Create your account"}</Text>

          {mode === "register" && (
            <Labelled label="Name (optional)">
              <Controller
                control={control}
                name="full_name"
                render={({ field: { onChange, value } }) => (
                  <TextInput value={value} onChangeText={onChange} autoComplete="name" accessibilityLabel="Name" style={field} />
                )}
              />
            </Labelled>
          )}

          <Labelled label="Email" error={formState.errors.email ? "Enter your email." : undefined}>
            <Controller
              control={control}
              name="email"
              rules={{ required: true }}
              render={({ field: { onChange, value } }) => (
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  value={value}
                  onChangeText={onChange}
                  accessibilityLabel="Email"
                  style={field}
                />
              )}
            />
          </Labelled>

          <Labelled
            label="Password"
            hint={mode === "register" ? "At least 8 characters" : undefined}
            error={formState.errors.password ? "Passwords are at least 8 characters." : undefined}
          >
            <Controller
              control={control}
              name="password"
              rules={{ required: true, minLength: 8 }}
              render={({ field: { onChange, value } }) => (
                <TextInput
                  secureTextEntry
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={value}
                  onChangeText={onChange}
                  onSubmitEditing={handleSubmit(onSubmit)}
                  accessibilityLabel="Password"
                  style={field}
                />
              )}
            />
          </Labelled>

          {failed ? (
            <Text tone="danger" accessibilityLiveRegion="polite">
              {failure ??
                (mode === "login"
                  ? "That email and password don't match. Try again."
                  : "Couldn't create the account. That email may already be registered.")}
            </Text>
          ) : null}

          <Button title={mode === "login" ? "Sign in" : "Create account"} onPress={handleSubmit(onSubmit)} loading={pending} />

          <Button
            title={mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}
            variant="quiet"
            onPress={() => setMode(mode === "login" ? "register" : "login")}
          />

          {/* Phone-only: a web build is served by the deployment that already chose its backend. */}
          {Platform.OS !== "web" ? (
            <>
              <Button
                title={showServer ? "Hide server settings" : "Can't connect? Server settings"}
                variant="quiet"
                onPress={() => setShowServer((v) => !v)}
              />
              {showServer ? (
                <View style={{ gap: 10 }}>
                  <Labelled label="Server address">
                    <TextInput
                      value={serverDraft}
                      onChangeText={(v) => {
                        setServerDraft(v);
                        setServerSaved(false);
                      }}
                      autoCapitalize="none"
                      keyboardType="url"
                      placeholder="http://192.168.x.x:8010/api/v1"
                      accessibilityLabel="Server address"
                      style={field}
                    />
                  </Labelled>
                  <Button
                    title={serverSaved ? "Saved" : "Save server"}
                    variant="secondary"
                    onPress={async () => {
                      await setBaseUrl(serverDraft);
                      setServerSaved(true);
                    }}
                  />
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/**
 * The server's own reason, when it gave one we can show: a 422 names the
 * field at fault, which beats guessing "already registered". No response at
 * all means the server wasn't reached, which is a different fix.
 */
function serverReason(error: unknown): string | null {
  const e = error as any;
  if (!e) return null;
  if (e.response == null && (e.code === "ERR_NETWORK" || e.message === "Network Error")) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  const detail = e.response?.data?.detail;
  if (Array.isArray(detail) && detail[0]?.msg) {
    const msg = String(detail[0].msg).replace(/^value is not a valid email address: /, "");
    return detail[0].loc?.includes("email") ? `That email won't work. ${msg}` : msg;
  }
  return null;
}

function Labelled({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" style={{ fontWeight: "600" }}>{label}</Text>
      {children}
      {error ? (
        <Text variant="caption" tone="danger">{error}</Text>
      ) : hint ? (
        <Text variant="caption" tone="muted">{hint}</Text>
      ) : null}
    </View>
  );
}
