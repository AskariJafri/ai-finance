import { View } from "react-native";
import { Txt } from "@/ui";
import { LinkButton, Meta, Site } from "@/ui/site";
export default function NotFound() {
  return (
    <Site>
      <Meta path="/404" index={false} title="Page not found: Headroom" description="This page does not exist." />
      <View style={{ paddingVertical: 60, gap: 16, alignItems: "flex-start" }}><Txt h={1} size="xxl" w="heavy">Page not found</Txt><Txt color="soft">The link may be old or mistyped.</Txt><LinkButton href="/" label="Go to the start" /></View>
    </Site>
  );
}
