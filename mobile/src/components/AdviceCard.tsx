import { ActivityIndicator, View } from "react-native";

import { useAdvice, useGenerateAdvice } from "../api/hooks";
import { useTheme } from "../theme";
import { Banner } from "../ui/Feedback";
import { Text } from "../ui/Text";
import { Button } from "./Button";

/** The month's AI advice: a plain-language read on the numbers above it. */
export function AdviceCard({ month }: { month: string }) {
  const theme = useTheme();
  const advice = useAdvice(month);
  const generate = useGenerateAdvice();

  const current = advice.data;
  const hasContent = !!current?.content;

  return (
    <View style={{ gap: 12 }}>
      {generate.isPending ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
          <ActivityIndicator color={theme.colors.primary} />
          <Text tone="muted" style={{ flex: 1 }}>
            The AI is reading this month's numbers. This can take up to a minute.
          </Text>
        </View>
      ) : hasContent ? (
        <>
          {current!.source === "fallback" ? (
            <Banner tone="warning">
              The AI couldn't be reached, so these are standard tips rather than advice on your numbers.
            </Banner>
          ) : (
            <Text variant="caption" tone="muted" style={{ fontWeight: "700" }}>
              Written by AI
            </Text>
          )}
          <Text style={{ lineHeight: 23 }}>{current!.content}</Text>
        </>
      ) : (
        <Text tone="muted">
          A plain-language read on this month: how you're tracking against 50/30/20 and what to do with what's left.
        </Text>
      )}

      {generate.isError ? (
        <Text variant="label" tone="danger">
          Couldn't get advice right now. Try again in a minute.
        </Text>
      ) : null}

      {!generate.isPending ? (
        <Button
          title={hasContent ? "Refresh advice" : "Get AI advice"}
          variant={hasContent ? "secondary" : "primary"}
          onPress={() => generate.mutate({ month, force: hasContent })}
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
