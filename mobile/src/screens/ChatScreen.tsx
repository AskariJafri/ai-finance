import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  useChatMessages,
  useChatSessions,
  useChatStatus,
  useDeleteChatSession,
  useSendChatMessage,
} from "../api/hooks";
import { ChatMessage, ChatSuggestion } from "../api/types";
import { useTheme } from "../theme";
import { CAP } from "../ui/Screen";
import { Group, GroupRow, Icon, IconButton, Section, Sheet, Skeleton, Text, TextInput } from "../ui";

export function ChatScreen() {
  const theme = useTheme();
  const status = useChatStatus();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [useMyData, setUseMyData] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);

  const messages = useChatMessages(sessionId);
  const send = useSendChatMessage();
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const thread = messages.data ?? [];
  const isEmpty = !sessionId || thread.length === 0;

  // The question stays on screen while the model writes, instead of
  // disappearing into the input box.
  const pendingQuestion = send.isPending ? send.variables?.message : undefined;

  const rows = useMemo(() => {
    if (!pendingQuestion) return thread;
    return [
      ...thread,
      {
        id: "pending",
        session_id: sessionId ?? "",
        role: "user" as const,
        content: pendingQuestion,
        source: null,
        model: null,
        context_used: [],
        created_at: new Date().toISOString(),
      },
    ];
  }, [thread, pendingQuestion, sessionId]);

  useEffect(() => {
    if (rows.length) listRef.current?.scrollToEnd({ animated: true });
  }, [rows.length, send.isPending]);

  const submit = (text: string) => {
    const message = text.trim();
    if (!message || send.isPending) return;
    setDraft("");
    send.mutate(
      { message, session_id: sessionId, include_finances: useMyData },
      { onSuccess: (data) => setSessionId(data.session_id) },
    );
  };

  const canSend = !!draft.trim() && !send.isPending;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={["top"]}>
      <View style={[CAP, { flex: 1 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 20, paddingRight: 8, paddingTop: 8 }}>
        <View style={{ flex: 1 }}>
          <Text variant="title" accessibilityRole="header">Ask</Text>
          <Text variant="label" tone="muted">
            {status.data?.llm_available
              ? "Questions about your money, answered from your data"
              : "The AI is offline. Definitions still work."}
          </Text>
        </View>
        <IconButton label="Past chats" onPress={() => setHistoryOpen(true)}>
          <Icon name="history" size={22} color={theme.colors.text} />
        </IconButton>
        {sessionId ? (
          <IconButton label="New chat" onPress={() => setSessionId(null)}>
            <Icon name="plus" size={22} color={theme.colors.text} />
          </IconButton>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        {isEmpty && !send.isPending ? (
          <Suggestions suggestions={status.data?.suggestions ?? []} loading={status.isLoading} onPick={submit} />
        ) : (
          <FlatList
            ref={listRef}
            data={rows}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: 20, gap: 20 }}
            renderItem={({ item }) => <Message message={item} />}
            ListFooterComponent={send.isPending ? <Thinking /> : send.isError ? <SendFailed onRetry={() => send.variables && submit(send.variables.message)} /> : null}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            backgroundColor: theme.colors.chrome,
            paddingHorizontal: 12,
            paddingTop: 8,
            paddingBottom: 10,
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Ask about your money or a term"
              accessibilityLabel="Your question"
              multiline
              onSubmitEditing={() => submit(draft)}
              style={{
                flex: 1,
                maxHeight: 120,
                minHeight: 44,
                paddingHorizontal: 14,
                paddingTop: 11,
                paddingBottom: 11,
                borderRadius: 22,
                backgroundColor: theme.colors.surfaceAlt,
              }}
            />
            <Pressable
              onPress={() => submit(draft)}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !canSend }}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: canSend ? theme.colors.primary : theme.colors.surfaceAlt,
              }}
            >
              <Icon name="arrowUp" size={20} strokeWidth={2.4} color={canSend ? theme.colors.primaryText : theme.colors.textFaint} />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, minHeight: 32 }}>
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              {useMyData ? "Uses your accounts, spending and portfolio" : "General answers only, none of your data"}
            </Text>
            <Switch
              value={useMyData}
              onValueChange={setUseMyData}
              accessibilityLabel="Use my data in answers"
              trackColor={{ true: theme.colors.primary, false: theme.colors.borderStrong }}
              thumbColor={Platform.OS === "android" ? theme.colors.surface : undefined}
              style={Platform.OS === "web" ? undefined : { transform: [{ scale: 0.85 }] }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
      </View>

      <HistorySheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        activeId={sessionId}
        onSelect={(id) => {
          setSessionId(id);
          setHistoryOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

/**
 * The question is a quiet bubble on the right; the answer is plain text with
 * a label saying where it came from, so AI-written text is never unmarked.
 */
function Message({ message }: { message: ChatMessage }) {
  const theme = useTheme();
  const mine = message.role === "user";
  // Only the sections that grounded the answer, not the glossary internals.
  const grounded = message.context_used.filter((c) => !c.startsWith("glossary:"));

  if (mine) {
    return (
      <View style={{ alignItems: "flex-end" }}>
        <View
          style={{
            maxWidth: "85%",
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 18,
            borderBottomRightRadius: 6,
            backgroundColor: theme.colors.surfaceAlt,
          }}
        >
          <Text style={{ lineHeight: 22 }}>{message.content}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" tone="muted" style={{ fontWeight: "700" }}>
        {message.source === "glossary" ? "Written explainer (AI offline)" : "AI answer"}
      </Text>
      <Text style={{ lineHeight: 23 }}>{message.content}</Text>
      {grounded.length ? (
        <Text variant="caption" tone="muted">
          Based on your {grounded.join(", ")} data.
        </Text>
      ) : null}
    </View>
  );
}

function Thinking() {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 20 }}>
      <ActivityIndicator color={theme.colors.primary} />
      <Text tone="muted">Working on an answer…</Text>
    </View>
  );
}

function SendFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={{ paddingTop: 16, gap: 4 }}>
      <Text variant="label" tone="danger">Couldn't reach the server, so this wasn't answered.</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={10} style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}>
        <Text tone="primary" style={{ fontWeight: "700" }}>Try again</Text>
      </Pressable>
    </View>
  );
}

function Suggestions({
  suggestions,
  loading,
  onPick,
}: {
  suggestions: ChatSuggestion[];
  loading: boolean;
  onPick: (prompt: string) => void;
}) {
  const groups: { key: ChatSuggestion["group"]; title: string }[] = [
    { key: "money", title: "Your money" },
    { key: "invest", title: "Your investments" },
    { key: "learn", title: "Learn the terms" },
  ];

  if (loading) return <Skeleton lines={5} style={{ marginTop: 24 }} />;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
      <Text tone="muted" style={{ paddingHorizontal: 20, paddingTop: 16 }}>
        Every figure in an answer comes from your own data, never guessed. Try one of these, or ask your own.
      </Text>
      {groups.map((g) => {
        const items = suggestions.filter((s) => s.group === g.key);
        if (!items.length) return null;
        return (
          <Section key={g.key} title={g.title}>
            <Group>
              {items.map((s) => (
                <GroupRow key={s.label} title={s.label} onPress={() => onPick(s.prompt)} />
              ))}
            </Group>
          </Section>
        );
      })}
    </ScrollView>
  );
}

function HistorySheet({
  visible,
  onClose,
  activeId,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const theme = useTheme();
  const sessions = useChatSessions();
  const remove = useDeleteChatSession();

  return (
    <Sheet visible={visible} onClose={onClose} title="Past chats">
      {sessions.isLoading ? (
        <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 16 }} />
      ) : !sessions.data?.length ? (
        <Text tone="muted">No chats yet. Your questions are saved here.</Text>
      ) : (
        <View style={{ marginHorizontal: -20 }}>
          {sessions.data.map((s, i) => (
            <View
              key={s.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 20,
                paddingRight: 8,
                borderBottomWidth: i < sessions.data!.length - 1 ? 1 : 0,
                borderBottomColor: theme.colors.border,
              }}
            >
              <Pressable
                style={{ flex: 1, paddingVertical: 12, minHeight: 56, justifyContent: "center" }}
                onPress={() => onSelect(s.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: s.id === activeId }}
              >
                <Text numberOfLines={1} tone={s.id === activeId ? "primary" : "default"} style={{ fontWeight: s.id === activeId ? "700" : "400" }}>
                  {s.title}
                </Text>
                <Text variant="caption" tone="muted">
                  {s.message_count} messages · {new Date(s.updated_at).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}
                </Text>
              </Pressable>
              <IconButton label={`Delete chat: ${s.title}`} onPress={() => remove.mutate(s.id)}>
                <Icon name="trash" size={18} color={theme.colors.danger} />
              </IconButton>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}
