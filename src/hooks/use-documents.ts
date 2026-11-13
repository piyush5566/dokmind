import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type DocRow = {
  id: string; owner_id: string; name: string; category: string; file_path: string; mime_type: string; size_bytes: number;
  expiry_date: string | null; notes: string | null; is_shared: boolean; status: string; error: string | null;
  page_count: number | null; processed_pages: number; unreadable_pages: number[]; suggested_category: string | null;
  suggested_expiry: string | null; created_at: string;
};

export function useDocuments() {
  return useQuery({
    queryKey: ["documents"],
    queryFn: async () => {
      const { data, error } = await supabase.from("documents").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data as DocRow[];
    },
    refetchInterval: (q) => ((q.state.data as DocRow[] | undefined)?.some((d) => d.status === "processing" || d.status === "pending") ? 4000 : false),
  });
}

export function useProfiles() {
  return useQuery({
    queryKey: ["profiles"],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id,full_name,email");
      return Object.fromEntries((data ?? []).map((p) => [p.id, p.full_name ?? p.email ?? "Family member"]));
    },
  });
}
