import { userEvent } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { useState } from "react";
import { Platform, Text } from "react-native";
import { Segmented } from "@/ui";
import Shell from "@/app/(app)/_layout";

jest.mock("@react-native-async-storage/async-storage", () => jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"));
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ state: "in" }) }));
jest.mock("@/lib/data", () => ({ useApi: () => ({ data: { onboarded: true } }) }));

jest.useFakeTimers();
const user = userEvent.setup();
/** The library calls any onPress it finds. Android needs a real touch responder, so require one. */
async function tap(label: string) {
  let node: ReturnType<typeof screen.getByText> | null = screen.getByText(label);
  while (node && !(typeof node.type === "string" && node.props.onStartShouldSetResponder?.())) node = node.parent;
  if (!node) throw new Error(`Android would ignore a tap on "${label}"`);
  await user.press(node);
}
const page = (name: string) => function Page() { return <Text>{`${name} page`}</Text>; };

test("every bottom tab opens its screen on Android", async () => {
  expect(Platform.OS).toBe("android");
  const names = ["today", "activity", "plan", "wealth", "ask"];
  renderRouter({ "(app)/_layout": Shell, ...Object.fromEntries(names.map((n) => [`(app)/${n}`, page(n)])) }, { initialUrl: "/today" });
  for (const label of ["Activity", "Plan", "Wealth", "Ask", "Today"]) {
    await tap(label);
    expect(screen.getByText(`${label.toLowerCase()} page`)).toBeTruthy();
  }
});

function Choice() {
  const [v, set] = useState<"a" | "b">("a");
  return <><Segmented label="Pick" value={v} onChange={set} options={[{ value: "a", label: "Budgets" }, { value: "b", label: "Goals" }]} /><Text>{`chosen ${v}`}</Text></>;
}
test("tabs inside a screen respond on Android", async () => {
  renderRouter({ index: Choice });
  await tap("Goals");
  expect(screen.getByText("chosen b")).toBeTruthy();
});
