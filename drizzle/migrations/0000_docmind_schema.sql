create extension if not exists vector with schema extensions;

-- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- documents
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null,
  category text not null default 'Other',
  file_path text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  expiry_date date,
  notes text,
  is_shared boolean not null default false,
  status text not null default 'pending',
  error text,
  page_count int,
  processed_pages int not null default 0,
  unreadable_pages int[] not null default '{}',
  suggested_category text,
  suggested_expiry date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_category_chk check (category in ('Passport','Identity','Insurance','Medical','Property','Finance','Farm/Agriculture','Other')),
  constraint documents_status_chk check (status in ('pending','processing','ready','failed'))
);
create index documents_owner_idx on public.documents(owner_id);
grant select, insert, update, delete on public.documents to authenticated;
grant all on public.documents to service_role;
alter table public.documents enable row level security;

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  member_email text not null,
  member_id uuid,
  status text not null default 'pending' check (status in ('pending','active')),
  invite_token uuid not null default gen_random_uuid() unique,
  invite_expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(),
  unique (owner_id, member_email)
);
create index family_member_idx on public.family_members(member_id);
grant select, insert, update, delete on public.family_members to authenticated;
grant all on public.family_members to service_role;
alter table public.family_members enable row level security;

create table public.category_shares (
  owner_id uuid not null,
  category text not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, category)
);
grant select, insert, delete on public.category_shares to authenticated;
grant all on public.category_shares to service_role;
alter table public.category_shares enable row level security;

create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  owner_id uuid not null,
  page int not null default 1,
  chunk_index int not null default 0,
  content text not null,
  embedding extensions.vector(3072) not null,
  tsv tsvector generated always as (to_tsvector('simple', content)) stored,
  created_at timestamptz not null default now()
);
create index chunks_doc_idx on public.document_chunks(document_id);
create index chunks_owner_idx on public.document_chunks(owner_id);
create index chunks_tsv_idx on public.document_chunks using gin(tsv);
create index chunks_embedding_idx on public.document_chunks using hnsw ((embedding::extensions.halfvec(3072)) extensions.halfvec_cosine_ops);
grant select on public.document_chunks to authenticated;
grant all on public.document_chunks to service_role;
alter table public.document_chunks enable row level security;

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  document_id uuid not null references public.documents(id) on delete cascade,
  remind_on date not null,
  note text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.reminders to authenticated;
grant all on public.reminders to service_role;
alter table public.reminders enable row level security;

create table public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chat_sessions_user_idx on public.chat_sessions(user_id, updated_at desc);
grant select, insert, update, delete on public.chat_sessions to authenticated;
grant all on public.chat_sessions to service_role;
alter table public.chat_sessions enable row level security;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions(id) on delete cascade,
  user_id uuid not null,
  ui_id text not null,
  role text not null,
  message jsonb not null,
  created_at timestamptz not null default now()
);
create index messages_session_idx on public.messages(session_id, created_at);
grant select, insert, delete on public.messages to authenticated;
grant all on public.messages to service_role;
alter table public.messages enable row level security;

-- access helpers
create or replace function public.can_access_document(_uid uuid, _doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.documents d
    where d.id = _doc and (
      d.owner_id = _uid or exists (
        select 1 from public.family_members fm
        where fm.owner_id = d.owner_id and fm.member_id = _uid and fm.status = 'active'
          and (d.is_shared or exists (select 1 from public.category_shares cs where cs.owner_id = d.owner_id and cs.category = d.category))
      )
    )
  )
$$;

create or replace function public.accessible_document_ids(_uid uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select d.id from public.documents d
  where d.owner_id = _uid or exists (
    select 1 from public.family_members fm
    where fm.owner_id = d.owner_id and fm.member_id = _uid and fm.status = 'active'
      and (d.is_shared or exists (select 1 from public.category_shares cs where cs.owner_id = d.owner_id and cs.category = d.category))
  )
$$;

create or replace function public.is_family_of(_uid uuid, _other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_members fm where fm.status='active' and
    ((fm.owner_id=_uid and fm.member_id=_other) or (fm.owner_id=_other and fm.member_id=_uid)))
$$;

revoke execute on function public.can_access_document(uuid,uuid) from anon, public;
revoke execute on function public.accessible_document_ids(uuid) from anon, public;
revoke execute on function public.is_family_of(uuid,uuid) from anon, public;
grant execute on function public.can_access_document(uuid,uuid) to authenticated;
grant execute on function public.accessible_document_ids(uuid) to authenticated;
grant execute on function public.is_family_of(uuid,uuid) to authenticated;

-- policies
create policy "profiles read self or family" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_family_of(auth.uid(), id));
create policy "profiles update self" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles insert self" on public.profiles for insert to authenticated with check (id = auth.uid());

create policy "documents read accessible" on public.documents for select to authenticated
  using (public.can_access_document(auth.uid(), id));
create policy "documents insert own" on public.documents for insert to authenticated with check (owner_id = auth.uid());
create policy "documents update own" on public.documents for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "documents delete own" on public.documents for delete to authenticated using (owner_id = auth.uid());

create policy "chunks read accessible" on public.document_chunks for select to authenticated
  using (public.can_access_document(auth.uid(), document_id));

create policy "family owner manage" on public.family_members for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "family member read self" on public.family_members for select to authenticated
  using (member_id = auth.uid());
create policy "family member leave" on public.family_members for delete to authenticated
  using (member_id = auth.uid());

create policy "category shares owner" on public.category_shares for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "category shares member read" on public.category_shares for select to authenticated
  using (public.is_family_of(auth.uid(), owner_id));

create policy "reminders own" on public.reminders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_access_document(auth.uid(), document_id));

create policy "sessions own" on public.chat_sessions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "messages own" on public.messages for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (select 1 from public.chat_sessions s where s.id = session_id and s.user_id = auth.uid()));

-- invite acceptance: only the signed-in user with the verified matching email
create or replace function public.accept_family_invite(_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _fm public.family_members;
  _email text;
  _confirmed timestamptz;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select email, email_confirmed_at into _email, _confirmed from auth.users where id = auth.uid();
  select * into _fm from public.family_members where invite_token = _token;
  if _fm.id is null then raise exception 'Invite not found'; end if;
  if _fm.status = 'active' then
    if _fm.member_id = auth.uid() then return _fm.owner_id; end if;
    raise exception 'Invite already used';
  end if;
  if _fm.invite_expires_at < now() then raise exception 'Invite expired'; end if;
  if _confirmed is null or lower(_email) <> lower(_fm.member_email) then
    raise exception 'This invite was sent to a different email address';
  end if;
  if _fm.owner_id = auth.uid() then raise exception 'You cannot join your own family'; end if;
  update public.family_members set member_id = auth.uid(), status = 'active' where id = _fm.id;
  return _fm.owner_id;
end $$;
revoke execute on function public.accept_family_invite(uuid) from anon, public;
grant execute on function public.accept_family_invite(uuid) to authenticated;

-- hybrid retrieval, access computed once up front
create or replace function public.match_chunks(
  query_embedding extensions.vector(3072),
  query_text text,
  match_count int default 8,
  filter_categories text[] default null
) returns table (id uuid, document_id uuid, document_name text, category text, page int, content text, similarity float)
language sql stable security definer set search_path = public, extensions as $$
  with allowed as (
    select d.id, d.name, d.category from public.documents d
    where d.id in (select public.accessible_document_ids(auth.uid()))
      and (filter_categories is null or d.category = any(filter_categories))
  ),
  vec as (
    select c.id, row_number() over (order by c.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)) as r,
           1 - (c.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)) as sim
    from public.document_chunks c join allowed a on a.id = c.document_id
    order by c.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)
    limit 40
  ),
  kw as (
    select c.id, row_number() over (order by ts_rank(c.tsv, websearch_to_tsquery('simple', query_text)) desc) as r
    from public.document_chunks c join allowed a on a.id = c.document_id
    where c.tsv @@ websearch_to_tsquery('simple', query_text)
    limit 40
  ),
  fused as (
    select coalesce(v.id, k.id) as id,
           coalesce(1.0/(60+v.r),0) + coalesce(1.0/(60+k.r),0) as score,
           coalesce(v.sim, 0) as sim
    from vec v full outer join kw k on k.id = v.id
  )
  select c.id, c.document_id, a.name, a.category, c.page, c.content, f.sim
  from fused f join public.document_chunks c on c.id = f.id join allowed a on a.id = c.document_id
  order by f.score desc
  limit match_count
$$;
revoke execute on function public.match_chunks(extensions.vector, text, int, text[]) from anon, public;
grant execute on function public.match_chunks(extensions.vector, text, int, text[]) to authenticated;

-- storage: path = owner_id/doc_id/filename
create policy "docs upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "docs read accessible" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.can_access_document(auth.uid(), ((storage.foldername(name))[2])::uuid)
  ));
create policy "docs delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);