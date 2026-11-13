revoke execute on function public.can_access_document(uuid,uuid) from public, anon;
revoke execute on function public.accessible_document_ids(uuid) from public, anon;
revoke execute on function public.is_family_of(uuid,uuid) from public, anon;
revoke execute on function public.accept_family_invite(uuid) from public, anon;
revoke execute on function public.match_chunks(extensions.vector, text, int, text[]) from public, anon;
grant execute on function public.can_access_document(uuid,uuid) to authenticated, service_role;
grant execute on function public.accessible_document_ids(uuid) to authenticated, service_role;
grant execute on function public.is_family_of(uuid,uuid) to authenticated, service_role;
grant execute on function public.accept_family_invite(uuid) to authenticated;
grant execute on function public.match_chunks(extensions.vector, text, int, text[]) to authenticated;

drop policy if exists "messages own" on public.messages;
create policy "messages read own" on public.messages for select to authenticated using (user_id = auth.uid());
create policy "messages insert own" on public.messages for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.chat_sessions s where s.id = session_id and s.user_id = auth.uid()));
create policy "messages delete own" on public.messages for delete to authenticated using (user_id = auth.uid());
revoke update on public.messages from authenticated;

create index if not exists messages_citations_gin on public.messages using gin ((message->'metadata'->'citations') jsonb_path_ops);