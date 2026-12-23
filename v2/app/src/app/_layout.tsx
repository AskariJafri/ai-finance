import { Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, useFonts } from "@expo-google-fonts/nunito";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ApiError } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { ToastProvider } from "@/ui/toast";

if (Platform.OS !== "web") SplashScreen.preventAutoHideAsync().catch(() => undefined);
export { ErrorBoundary } from "@/ui/crash";

export default function Root() {
  const [loaded, error] = useFonts({ Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold });
  const ready = Platform.OS === "web" || loaded || Boolean(error);
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: {
      staleTime: 30_000,
      // Only a dropped connection is worth repeating by itself.
      retry: (n, e) => n < 2 && e instanceof ApiError && e.status === 0,
    } },
  }));
  useEffect(() => { if (ready && Platform.OS !== "web") SplashScreen.hideAsync().catch(() => undefined); }, [ready]);
  if (!ready) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <ThemeProvider><ToastProvider><AuthProvider><Screens /></AuthProvider></ToastProvider></ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
function Screens() {
  const { c, dark } = useTheme();
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
    </>
  );
}
