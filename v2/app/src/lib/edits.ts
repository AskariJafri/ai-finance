import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/ui/toast";
import { api, message } from "./api";
import { useSend } from "./data";
import type { EditResult } from "./types";

export type Edit = { category_id?: string | null; note?: string | null; excluded?: boolean; splits?: { category_id: string; amount_cents: number }[] | null };
/** Every edit applies at once and offers Undo, so nothing needs an "are you sure?". */
export function useEdit(onDone?: () => void) {
  const toast = useToast();
  const client = useQueryClient();
  return useSend<{ ids: string[]; edit: Edit; remember?: boolean; said: string }, EditResult>(
    ({ ids, edit, remember }) => api("POST", "/transactions/edit", { ids, edit, remember: remember ?? false }),
    { onDone: (r, v) => {
      onDone?.();
      toast.show(v.said, { undo: () => {
        api("POST", "/transactions/undo", { rows: r.undo, forget: r.remembered })
          .then(() => client.invalidateQueries()).then(() => toast.show("Undone.")).catch((e) => toast.show(message(e), { bad: true }));
      } });
    } },
  );
}
