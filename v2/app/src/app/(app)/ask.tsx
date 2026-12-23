import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, message } from "@/lib/api";
import { useApi } from "@/lib/data";
import { useTheme } from "@/lib/theme";
import type { Message } from "@/lib/types";
import { Button, Card, Field, Load, Tag, Txt, useToast, useWide } from "@/ui";

const IDEAS = ["How much can I spend before payday?", "What did I spend most on last month?", "Which bills are coming up?", "How much could I invest right now?"];
export default function Ask() {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  const wide = useWide();
  const client = useQueryClient();
  const toast = useToast();
  const q = useApi<{ messages: Message[]; ai: boolean }>("/ask");
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const send = async (question: string) => {
    if (question.trim().length < 2 || waiting) return;
    setWaiting(question.trim()); setText("");
    try { await api("POST", "/ask", { question: question.trim() }); }
    catch (e) { setText(question); toast.show(message(e), { bad: true }); }
    await client.invalidateQueries({ queryKey: ["/ask"] });
    setWaiting(null);
  };
  const clear = async () => {
    try { await api("DELETE", "/ask"); await client.invalidateQueries({ queryKey: ["/ask"] }); toast.show("Questions cleared."); }
    catch (e) { toast.show(message(e), { bad: true }); }
  };
  const has = Boolean(q.data?.messages.length || waiting);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" onContentSizeChange={() => has && scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ alignItems: "center", padding: wide ? 32 : 16, paddingTop: (wide ? 32 : 16) + inset.top }}>
        <View role="main" style={{ width: "100%", maxWidth: 720, gap: 16 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <Txt h={1} size={wide ? "xxl" : "xl"} w="heavy">Ask</Txt>
            {q.data?.messages.length ? <Button small kind="plain" label="Clear questions" onPress={clear} /> : null}
          </View>
          <Load q={q}>{(d) => (
            <View aria-live="polite" style={{ gap: 14 }}>
              {!has ? (
                <Card>
                  <Txt>Answers use only the figures Headroom has worked out from your accounts, and show which ones. {d.ai ? "Your question and those figures are sent to an AI provider." : "The AI assistant is off, so you’ll get the matching figures without a written answer."}</Txt>
                  {IDEAS.map((i) => <Button key={i} small kind="soft" label={i} onPress={() => send(i)} />)}
                </Card>
              ) : null}
              {d.messages.map((m) => <Bubble key={m.id} m={m} />)}
              {waiting ? <><Bubble m={{ id: "w", role: "user", content: waiting, source: null, facts: [] }} /><Txt color="soft">Checking your figures…</Txt></> : null}
            </View>
          )}</Load>
        </View>
      </ScrollView>
      <View style={{ alignItems: "center", padding: 16, borderTopWidth: 1, borderColor: c.line }}>
        <View style={{ width: "100%", maxWidth: 720, flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Your question" value={text} onChangeText={setText} maxLength={500} onSubmitEditing={() => send(text)} submitBehavior="submit" /></View>
          <View style={{ marginTop: 26 }}><Button label="Ask" disabled={text.trim().length < 2} busy={waiting !== null} onPress={() => send(text)} /></View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
function Bubble({ m }: { m: Message }) {
  const { c } = useTheme();
  if (m.role === "user") return <View style={{ alignSelf: "flex-end", maxWidth: "85%", backgroundColor: c.primary, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 16 }}><Txt color="onPrimary" w="semi">{m.content}</Txt></View>;
  return (
    <Card>
      <Txt>{m.content}</Txt>
      {m.facts.length ? (
        <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }}>
          <Txt size="sm" w="bold" color="soft">Figures used</Txt>
          {m.facts.map((f) => <View key={f.label} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12, paddingVertical: 4 }}><Txt size="sm" color="soft">{f.label}</Txt><Txt size="sm" w="bold" num>{f.value}</Txt></View>)}
        </View>
      ) : null}
      {m.source === "ai" ? <Tag label="Written by AI, figures checked" /> : null}
    </Card>
  );
}
