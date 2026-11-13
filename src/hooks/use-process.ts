import { useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { processDocument } from "@/lib/ingest.functions";

/** Drives resumable processing: one small batch per call until done or failed. */
export function useProcessDocument() {
  const run = useServerFn(processDocument);
  const qc = useQueryClient();
  return useCallback(
    async (documentId: string, onProgress?: (p: { processed: number; total: number | null }) => void) => {
      for (let i = 0; i < 30; i++) {
        const r = await run({ data: { documentId } });
        onProgress?.({ processed: r.processed, total: r.total ?? null });
        qc.invalidateQueries({ queryKey: ["documents"] });
        qc.invalidateQueries({ queryKey: ["document", documentId] });
        if (r.status !== "processing") return r;
      }
      return { status: "processing" as const };
    },
    [run, qc],
  );
}
