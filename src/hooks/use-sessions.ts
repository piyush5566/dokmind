import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function useSessions() {
  return useQuery({
    queryKey: ["sessions"],
    queryFn: async () => (await supabase.from("chat_sessions").select("*").order("updated_at", { ascending: false }).limit(100)).data ?? [],
  });
}

export function useNewSession() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return async (q?: string) => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { data, error } = await supabase.from("chat_sessions").insert({ user_id: u.user.id }).select("id").single();
    if (error || !data) { toast.error("Could not start a conversation"); return; }
    qc.invalidateQueries({ queryKey: ["sessions"] });
    navigate({ to: "/chat/$sessionId", params: { sessionId: data.id }, search: { q } });
  };
}
