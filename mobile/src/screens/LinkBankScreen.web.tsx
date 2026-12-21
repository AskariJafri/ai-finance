import { useNavigation } from "@react-navigation/native";
import { View } from "react-native";

import { Button } from "../components/Button";
import { Screen } from "../ui/Screen";
import { Text } from "../ui/Text";

/**
 * Web build of the Link Bank screen.
 *
 * `react-native-plaid-link-sdk` is native-only and has no browser build, so on
 * web we can't import it at all (it would crash the whole bundle at load).
 * Metro picks this `.web` file automatically in a browser. Bank linking stays
 * a phone-only flow; the rest of the app works here.
 */
export function LinkBankScreen() {
  const navigation = useNavigation<any>();
  return (
    <Screen title="Connect a bank">
      <View style={{ paddingHorizontal: 20, gap: 16, paddingTop: 8 }}>
        <Text style={{ lineHeight: 23 }}>
          Connecting a bank uses Plaid's app-only sign-in, so it has to happen on your phone. Everything else works
          here in the browser.
        </Text>
        <Button title="Go back" variant="secondary" onPress={() => navigation.goBack()} />
      </View>
    </Screen>
  );
}
