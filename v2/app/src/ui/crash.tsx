import type { ErrorBoundaryProps } from "expo-router";
import { View } from "react-native";
import { Button, Txt } from "./index";

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View role="alert" style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, maxWidth: 480, alignSelf: "center" }}>
      <Txt size="xl" w="heavy">This screen stopped working</Txt>
      <Txt color="soft">Your money and data are not affected. Reload the screen to carry on.</Txt>
      <Button label="Reload the screen" onPress={() => retry()} />
    </View>
  );
}
