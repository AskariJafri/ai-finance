import {
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/nunito";
import { StatusBar } from "expo-status-bar";
import { useColorScheme, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "./src/components/ErrorBoundary";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { QueryProvider } from "./src/providers/QueryProvider";
import { useTheme } from "./src/theme";

export default function App() {
  const scheme = useColorScheme();
  const theme = useTheme();
  // Hold the first frame until the type is ready, so text never jumps from
  // the system face to Nunito. A failed load falls through to system type.
  const [fontsLoaded, fontError] = useFonts({
    Nunito_400Regular,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  });

  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: theme.colors.background }} />;
  }

  return (
    <SafeAreaProvider>
      <QueryProvider>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        {/* App-wide backstop: turns any JS crash into a visible, retryable
            screen instead of a silent close. (Native crashes bypass this.) */}
        <ErrorBoundary label="App">
          <RootNavigator />
        </ErrorBoundary>
      </QueryProvider>
    </SafeAreaProvider>
  );
}
