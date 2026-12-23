import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

/** Hand the user a file: a download on the web, the share sheet on a phone. */
export async function saveFile(name: string, type: string, text: string) {
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType: type });
}
export async function pickText(): Promise<{ name: string; text: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ["text/csv", "text/comma-separated-values", "text/plain", "application/vnd.ms-excel", ".csv"], copyToCacheDirectory: true });
  const a = r.canceled ? undefined : r.assets[0];
  if (!a) return null;
  if ((a.size ?? 0) > 2_000_000) throw new Error("That file is too large. Export a shorter date range.");
  return { name: a.name, text: a.file ? await a.file.text() : await new File(a.uri).text() };
}
