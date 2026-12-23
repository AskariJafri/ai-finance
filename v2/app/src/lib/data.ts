import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/ui/toast";
import { api, message } from "./api";

/** Read a path. The path is the cache key. */
export function useApi<T>(path: string, opts: { enabled?: boolean; poll?: (d: T | undefined) => number | false; keep?: boolean } = {}) {
  return useQuery<T, Error>({
    queryKey: [path],
    queryFn: () => api<T>("GET", path),
    enabled: opts.enabled ?? true,
    refetchInterval: opts.poll ? (q) => opts.poll!(q.state.data) : false,
    placeholderData: opts.keep ? (prev) => prev : undefined,
  });
}
/** Any write can move any total, so what is on screen reloads after each one. */
export function useSend<V = void, R = unknown>(run: (v: V) => Promise<R>, opts: { done?: string; onDone?: (r: R, v: V) => void; quiet?: boolean; onError?: (e: Error) => void } = {}) {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation<R, Error, V>({
    mutationFn: run,
    onSuccess: async (r, v) => {
      if (opts.done) toast.show(opts.done);
      opts.onDone?.(r, v);
      await client.invalidateQueries();
    },
    onError: (e) => { opts.onError?.(e); if (!opts.quiet) toast.show(message(e), { bad: true }); },
  });
}
