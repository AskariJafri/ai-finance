import { ActivityIndicator, View } from "react-native";

import { useGenerateInvestInsight, useInvestInsight } from "../api/hooks";
import { useTheme } from "../theme";
import { Banner } from "../ui/Feedback";
import { Text } from "../ui/Text";
import { Button } from "./Button";

/** Portfolio health check: rules compute it, AI explains it in plain words. */
export function InvestAiCard() {
  const theme = useTheme();
  const insight = useInvestInsight();
  const generate = useGenerateInvestInsight();

  const current = insight.data;
  const hasContent = !!current?.content;

  return (
    <View style={{ gap: 12 }}>
      {generate.isPending ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
          <ActivityIndicator color={theme.colors.primary} />
          <Text tone="muted" style={{ flex: 1 }}>
            Checking your portfolio. This can take up to a minute.
          </Text>
        </View>
      ) : hasContent ? (
        <>
          {current!.source === "fallback" ? (
            <Banner tone="warning">The AI couldn't be reached, so this is the rule-based check on its own.</Banner>
          ) : (
            <Text variant="caption" tone="muted" style={{ fontWeight: "700" }}>
              Checked by rules, explained by AI
            </Text>
          )}
          <Text style={{ lineHeight: 23 }}>{current!.content}</Text>
        </>
      ) : (
        <Text tone="muted">
          Risk level, concentration and drift from your targets, worked out by rules and explained in plain language.
        </Text>
      )}

      {generate.isError ? (
        <Text variant="label" tone="danger">
          Couldn't run the check right now. Try again in a minute.
        </Text>
      ) : null}

      {!generate.isPending ? (
        <Button
          title={hasContent ? "Run it again" : "Run health check"}
          variant="secondary"
          onPress={() => generate.mutate({ force: hasContent })}
        />
      ) : null}

      {current?.disclaimer ? (
        <Text variant="caption" tone="muted">
          {current.disclaimer}
        </Text>
      ) : null}
    </View>
  );
}
