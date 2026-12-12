-- Price Split — Initial Postgres 17 Schema, RLS Policies, Realtime & Atomic RPCs

-- ============================================================================
-- 1. Extensions & Private Schema
-- ============================================================================
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ============================================================================
-- 2. Core Tables
-- ============================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Guest' check (char_length(trim(display_name)) between 1 and 60),
  avatar_color text not null default '#10b981',
  is_anonymous boolean not null default false,
  venmo_handle text,
  zelle_handle text,
  cashapp_handle text,
  default_tip_bps integer not null default 1800 check (default_tip_bps >= 0 and default_tip_bps <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.split_sessions (
  id uuid primary key default gen_random_uuid(),
  join_code text not null unique check (join_code ~ '^[A-Z0-9]{6}$'),
  host_id uuid not null references public.profiles(id) on delete restrict,
  title text not null default 'Dinner Split' check (char_length(trim(title)) between 1 and 120),
  currency text not null default 'USD' check (char_length(currency) = 3),
  split_mode text not null default 'itemized' check (split_mode in ('itemized', 'equal', 'custom')),
  custom_mode text not null default 'amount' check (custom_mode in ('amount', 'percent')),
  status text not null default 'live' check (status in ('draft', 'live', 'locked', 'cancelled')),
  subtotal_cents integer not null default 0 check (subtotal_cents >= 0),
  tax_cents integer not null default 0 check (tax_cents >= 0),
  tip_cents integer not null default 0 check (tip_cents >= 0),
  tip_split_mode text not null default 'proportional' check (tip_split_mode in ('proportional', 'equal')),
  fee_cents integer not null default 0 check (fee_cents >= 0),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  receipt_total_cents integer check (receipt_total_cents is null or receipt_total_cents >= 0),
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  display_name text not null check (char_length(trim(display_name)) between 1 and 60),
  avatar_color text not null default '#10b981',
  role text not null default 'member' check (role in ('host', 'member', 'placeholder')),
  paid_cents integer not null default 0 check (paid_cents >= 0),
  is_included_equal boolean not null default true,
  custom_amount_cents integer not null default 0 check (custom_amount_cents >= 0),
  custom_share_bps integer not null default 0 check (custom_share_bps >= 0 and custom_share_bps <= 10000),
  is_ready boolean not null default false,
  claim_token text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  joined_at timestamptz not null default now()
);

create unique index session_participants_session_profile_uidx
  on public.session_participants (session_id, profile_id)
  where profile_id is not null;

create table public.session_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 140),
  quantity integer not null default 1 check (quantity >= 1),
  total_price_cents integer not null check (total_price_cents >= 0),
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.item_claims (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  item_id uuid not null references public.session_items(id) on delete cascade,
  participant_id uuid not null references public.session_participants(id) on delete cascade,
  shares integer not null default 1 check (shares >= 1),
  created_at timestamptz not null default now(),
  unique (item_id, participant_id)
);

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.split_sessions(id) on delete cascade,
  debtor_participant_id uuid not null references public.session_participants(id) on delete cascade,
  creditor_participant_id uuid not null references public.session_participants(id) on delete cascade,
  debtor_profile_id uuid references public.profiles(id) on delete set null,
  creditor_profile_id uuid references public.profiles(id) on delete set null,
  amount_cents integer not null check (amount_cents > 0),
  is_voided boolean not null default false,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  check (debtor_participant_id <> creditor_participant_id)
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  from_profile_id uuid not null references public.profiles(id) on delete cascade,
  to_profile_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  method text not null default 'venmo' check (method in ('venmo', 'zelle', 'cashapp', 'cash', 'other')),
  note text check (note is null or char_length(note) <= 240),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  initiated_by uuid not null references public.profiles(id) on delete cascade,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  check (from_profile_id <> to_profile_id)
);

-- ============================================================================
-- 3. Foreign Key & Query Performance Indexes
-- ============================================================================
create index split_sessions_host_id_idx on public.split_sessions (host_id);
create index split_sessions_status_created_idx on public.split_sessions (status, created_at desc);

create index session_participants_session_id_idx on public.session_participants (session_id);
create index session_participants_profile_id_idx on public.session_participants (profile_id);

create index session_items_session_sort_idx on public.session_items (session_id, sort_order, created_at);
create index session_items_created_by_idx on public.session_items (created_by);

create index item_claims_session_id_idx on public.item_claims (session_id);
create index item_claims_item_id_idx on public.item_claims (item_id);
create index item_claims_participant_id_idx on public.item_claims (participant_id);

create index ledger_entries_session_id_idx on public.ledger_entries (session_id);
create index ledger_entries_debtor_participant_idx on public.ledger_entries (debtor_participant_id);
create index ledger_entries_creditor_participant_idx on public.ledger_entries (creditor_participant_id);
create index ledger_entries_debtor_profile_active_idx
  on public.ledger_entries (debtor_profile_id)
  where is_voided = false and debtor_profile_id is not null;
create index ledger_entries_creditor_profile_active_idx
  on public.ledger_entries (creditor_profile_id)
  where is_voided = false and creditor_profile_id is not null;

create index settlements_from_profile_idx on public.settlements (from_profile_id, status);
create index settlements_to_profile_idx on public.settlements (to_profile_id, status);
create index settlements_initiated_by_idx on public.settlements (initiated_by);

-- ============================================================================
-- 4. Updated-At & Integrity Triggers
-- ============================================================================
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();

create trigger split_sessions_touch_updated_at
  before update on public.split_sessions
  for each row execute function private.touch_updated_at();

-- Auto-create / sync profile when a user signs up (including anonymous sign-ins) or upgrades
create or replace function private.handle_auth_user_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colors text[] := array['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#f97316', '#6366f1'];
  v_color text;
  v_name text;
begin
  v_color := v_colors[1 + (abs(hashtext(new.id::text)) % array_length(v_colors, 1))];
  v_name := nullif(trim(coalesce(
    new.raw_user_meta_data->>'display_name',
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(coalesce(new.email, ''), '@', 1)
  )), '');

  insert into public.profiles (id, display_name, avatar_color, is_anonymous)
  values (
    new.id,
    coalesce(v_name, 'Guest'),
    v_color,
    coalesce(new.is_anonymous, false)
  )
  on conflict (id) do update
    set is_anonymous = coalesce(new.is_anonymous, false),
        display_name = case
          when public.profiles.display_name = 'Guest' and v_name is not null then v_name
          else public.profiles.display_name
        end,
        updated_at = now();

  return new;
end;
$$;

create trigger on_auth_user_created_or_updated
  after insert or update of email, is_anonymous, raw_user_meta_data on auth.users
  for each row execute function private.handle_auth_user_sync();

-- Ensure item_claims references belong to the exact same session_id
create or replace function private.validate_item_claim_session()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_item_session uuid;
  v_part_session uuid;
begin
  select session_id into v_item_session from public.session_items where id = new.item_id;
  select session_id into v_part_session from public.session_participants where id = new.participant_id;

  if v_item_session is null or v_part_session is null then
    raise exception 'Invalid item or participant reference';
  end if;

  if v_item_session <> v_part_session or v_item_session <> new.session_id then
    raise exception 'Item, participant, and claim session_id must match';
  end if;

  return new;
end;
$$;

create trigger item_claims_validate_session
  before insert or update on public.item_claims
  for each row execute function private.validate_item_claim_session();

-- Prevent non-host participants from altering role, paid_cents, session_id, profile_id, or claim_token
create or replace function private.guard_participant_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_host_id uuid;
  v_uid uuid := (select auth.uid());
begin
  -- Allow privileged RPCs/triggers running as postgres/service_role without user session
  if v_uid is null then
    return new;
  end if;

  select host_id into v_host_id from public.split_sessions where id = old.session_id;

  if v_host_id <> v_uid then
    if new.session_id is distinct from old.session_id
      or new.profile_id is distinct from old.profile_id
      or new.role is distinct from old.role
      or new.paid_cents is distinct from old.paid_cents
      or new.claim_token is distinct from old.claim_token
    then
      raise exception 'Only the session host can modify role or payment fields';
    end if;
  end if;

  return new;
end;
$$;

create trigger session_participants_guard_update
  before update on public.session_participants
  for each row execute function private.guard_participant_update();

-- ============================================================================
-- 5. Private RLS Helper Functions (Non-exposed Schema)
-- ============================================================================
create or replace function private.is_session_participant(p_session_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.session_participants sp
    where sp.session_id = p_session_id
      and sp.profile_id = (select auth.uid())
  );
$$;

create or replace function private.is_session_host(p_session_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.split_sessions s
    where s.id = p_session_id
      and s.host_id = (select auth.uid())
  );
$$;

create or replace function private.is_session_live(p_session_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.split_sessions s
    where s.id = p_session_id
      and s.status = 'live'
  );
$$;

create or replace function private.can_view_profile(p_profile_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select
    p_profile_id = (select auth.uid())
    or exists (
      select 1
      from public.session_participants sp_me
      join public.session_participants sp_other
        on sp_other.session_id = sp_me.session_id
      where sp_me.profile_id = (select auth.uid())
        and sp_other.profile_id = p_profile_id
    )
    or exists (
      select 1
      from public.ledger_entries le
      where (le.debtor_profile_id = (select auth.uid()) and le.creditor_profile_id = p_profile_id)
         or (le.creditor_profile_id = (select auth.uid()) and le.debtor_profile_id = p_profile_id)
    )
    or exists (
      select 1
      from public.settlements st
      where (st.from_profile_id = (select auth.uid()) and st.to_profile_id = p_profile_id)
         or (st.to_profile_id = (select auth.uid()) and st.from_profile_id = p_profile_id)
    );
$$;

revoke all on function private.is_session_participant(uuid) from public, anon;
revoke all on function private.is_session_host(uuid) from public, anon;
revoke all on function private.is_session_live(uuid) from public, anon;
revoke all on function private.can_view_profile(uuid) from public, anon;

grant execute on function private.is_session_participant(uuid) to authenticated;
grant execute on function private.is_session_host(uuid) to authenticated;
grant execute on function private.is_session_live(uuid) to authenticated;
grant execute on function private.can_view_profile(uuid) to authenticated;

-- ============================================================================
-- 6. Row Level Security Policies
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.split_sessions enable row level security;
alter table public.session_participants enable row level security;
alter table public.session_items enable row level security;
alter table public.item_claims enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.settlements enable row level security;

-- profiles
create policy "profiles_select_visible"
  on public.profiles for select
  to authenticated
  using ((select private.can_view_profile(id)));

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- split_sessions
create policy "sessions_select_member_or_host"
  on public.split_sessions for select
  to authenticated
  using (
    host_id = (select auth.uid())
    or (select private.is_session_participant(id))
  );

create policy "sessions_insert_host"
  on public.split_sessions for insert
  to authenticated
  with check (host_id = (select auth.uid()));

create policy "sessions_update_host"
  on public.split_sessions for update
  to authenticated
  using (host_id = (select auth.uid()))
  with check (host_id = (select auth.uid()));

create policy "sessions_delete_host_draft"
  on public.split_sessions for delete
  to authenticated
  using (host_id = (select auth.uid()) and status in ('draft', 'cancelled'));

-- session_participants
create policy "participants_select_session_member"
  on public.session_participants for select
  to authenticated
  using (
    (select private.is_session_participant(session_id))
    or (select private.is_session_host(session_id))
  );

create policy "participants_insert_host_placeholder"
  on public.session_participants for insert
  to authenticated
  with check (
    (select private.is_session_host(session_id))
    and (select private.is_session_live(session_id))
    and role = 'placeholder'
    and profile_id is null
  );

create policy "participants_update_self_or_host"
  on public.session_participants for update
  to authenticated
  using (
    (select private.is_session_live(session_id))
    and (
      profile_id = (select auth.uid())
      or (select private.is_session_host(session_id))
    )
  )
  with check (
    (select private.is_session_live(session_id))
    and (
      profile_id = (select auth.uid())
      or (select private.is_session_host(session_id))
    )
  );

create policy "participants_delete_host_placeholder"
  on public.session_participants for delete
  to authenticated
  using (
    (select private.is_session_host(session_id))
    and (select private.is_session_live(session_id))
    and role = 'placeholder'
  );

-- session_items
create policy "items_select_session_member"
  on public.session_items for select
  to authenticated
  using (
    (select private.is_session_participant(session_id))
    or (select private.is_session_host(session_id))
  );

create policy "items_insert_host_live"
  on public.session_items for insert
  to authenticated
  with check (
    (select private.is_session_host(session_id))
    and (select private.is_session_live(session_id))
  );

create policy "items_update_host_live"
  on public.session_items for update
  to authenticated
  using (
    (select private.is_session_host(session_id))
    and (select private.is_session_live(session_id))
  )
  with check (
    (select private.is_session_host(session_id))
    and (select private.is_session_live(session_id))
  );

create policy "items_delete_host_live"
  on public.session_items for delete
  to authenticated
  using (
    (select private.is_session_host(session_id))
    and (select private.is_session_live(session_id))
  );

-- item_claims
create policy "claims_select_session_member"
  on public.item_claims for select
  to authenticated
  using (
    (select private.is_session_participant(session_id))
    or (select private.is_session_host(session_id))
  );

create policy "claims_insert_self_or_host_live"
  on public.item_claims for insert
  to authenticated
  with check (
    (select private.is_session_live(session_id))
    and (
      (select private.is_session_host(session_id))
      or exists (
        select 1
        from public.session_participants sp
        where sp.id = participant_id
          and sp.session_id = item_claims.session_id
          and sp.profile_id = (select auth.uid())
      )
    )
  );

create policy "claims_update_self_or_host_live"
  on public.item_claims for update
  to authenticated
  using (
    (select private.is_session_live(session_id))
    and (
      (select private.is_session_host(session_id))
      or exists (
        select 1
        from public.session_participants sp
        where sp.id = participant_id
          and sp.session_id = item_claims.session_id
          and sp.profile_id = (select auth.uid())
      )
    )
  )
  with check (
    (select private.is_session_live(session_id))
    and (
      (select private.is_session_host(session_id))
      or exists (
        select 1
        from public.session_participants sp
        where sp.id = participant_id
          and sp.session_id = item_claims.session_id
          and sp.profile_id = (select auth.uid())
      )
    )
  );

create policy "claims_delete_self_or_host_live"
  on public.item_claims for delete
  to authenticated
  using (
    (select private.is_session_live(session_id))
    and (
      (select private.is_session_host(session_id))
      or exists (
        select 1
        from public.session_participants sp
        where sp.id = participant_id
          and sp.session_id = item_claims.session_id
          and sp.profile_id = (select auth.uid())
      )
    )
  );

-- ledger_entries (read-only via RLS; writes only via RPCs)
create policy "ledger_select_involved"
  on public.ledger_entries for select
  to authenticated
  using (
    debtor_profile_id = (select auth.uid())
    or creditor_profile_id = (select auth.uid())
    or (select private.is_session_participant(session_id))
    or (select private.is_session_host(session_id))
  );

-- settlements
create policy "settlements_select_involved"
  on public.settlements for select
  to authenticated
  using (
    from_profile_id = (select auth.uid())
    or to_profile_id = (select auth.uid())
  );

create policy "settlements_insert_involved"
  on public.settlements for insert
  to authenticated
  with check (
    initiated_by = (select auth.uid())
    and (
      (from_profile_id = (select auth.uid()) and status = 'pending' and confirmed_at is null)
      or (to_profile_id = (select auth.uid()) and status = 'confirmed')
    )
  );

create policy "settlements_update_creditor_confirm"
  on public.settlements for update
  to authenticated
  using (
    to_profile_id = (select auth.uid())
    and status = 'pending'
  )
  with check (
    to_profile_id = (select auth.uid())
    and status in ('confirmed', 'rejected')
  );

create policy "settlements_delete_initiator_pending"
  on public.settlements for delete
  to authenticated
  using (
    initiated_by = (select auth.uid())
    and status = 'pending'
  );

-- ============================================================================
-- 7. Helper & Atomic RPC Functions
-- ============================================================================

-- Generate a 6-character collision-free uppercase code (excludes 0/O/1/I)
create or replace function private.generate_join_code()
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_i integer;
  v_bytes bytea;
  v_attempt integer := 0;
begin
  loop
    v_attempt := v_attempt + 1;
    if v_attempt > 20 then
      raise exception 'Could not generate unique join code';
    end if;

    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    for v_i in 0..5 loop
      v_code := v_code || substr(v_alphabet, 1 + (get_byte(v_bytes, v_i) % length(v_alphabet)), 1);
    end loop;

    if not exists (select 1 from public.split_sessions where join_code = v_code) then
      return v_code;
    end if;
  end loop;
end;
$$;

-- Create a live split session atomically with host participant and optional initial items
create or replace function public.create_split_session(
  p_title text default 'Dinner Split',
  p_split_mode text default 'itemized',
  p_items jsonb default '[]'::jsonb,
  p_subtotal_cents integer default 0,
  p_tax_cents integer default 0,
  p_tip_cents integer default 0,
  p_fee_cents integer default 0,
  p_discount_cents integer default 0,
  p_receipt_total_cents integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile record;
  v_join_code text;
  v_session_id uuid;
  v_items_subtotal integer := 0;
  v_effective_subtotal integer;
  v_bill_total integer;
  v_item jsonb;
  v_idx integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_split_mode not in ('itemized', 'equal', 'custom') then
    raise exception 'Invalid split_mode';
  end if;

  select id, display_name, avatar_color into v_profile
  from public.profiles
  where id = v_uid;

  if v_profile.id is null then
    insert into public.profiles (id, display_name, avatar_color, is_anonymous)
    values (v_uid, 'Host', '#10b981', false)
    returning id, display_name, avatar_color into v_profile;
  end if;

  if p_items is not null and jsonb_typeof(p_items) = 'array' and jsonb_array_length(p_items) > 0 then
    select coalesce(sum(greatest(0, coalesce((elem->>'total_price_cents')::integer, 0))), 0)
    into v_items_subtotal
    from jsonb_array_elements(p_items) as elem;
  end if;

  v_effective_subtotal := case
    when v_items_subtotal > 0 then v_items_subtotal
    else greatest(0, coalesce(p_subtotal_cents, 0))
  end;

  v_bill_total := greatest(
    0,
    v_effective_subtotal
      + greatest(0, coalesce(p_tax_cents, 0))
      + greatest(0, coalesce(p_tip_cents, 0))
      + greatest(0, coalesce(p_fee_cents, 0))
      - greatest(0, coalesce(p_discount_cents, 0))
  );

  v_join_code := private.generate_join_code();

  insert into public.split_sessions (
    join_code,
    host_id,
    title,
    split_mode,
    status,
    subtotal_cents,
    tax_cents,
    tip_cents,
    fee_cents,
    discount_cents,
    receipt_total_cents
  )
  values (
    v_join_code,
    v_uid,
    coalesce(nullif(trim(p_title), ''), 'Dinner Split'),
    p_split_mode,
    'live',
    v_effective_subtotal,
    greatest(0, coalesce(p_tax_cents, 0)),
    greatest(0, coalesce(p_tip_cents, 0)),
    greatest(0, coalesce(p_fee_cents, 0)),
    greatest(0, coalesce(p_discount_cents, 0)),
    p_receipt_total_cents
  )
  returning id into v_session_id;

  insert into public.session_participants (
    session_id,
    profile_id,
    display_name,
    avatar_color,
    role,
    paid_cents
  )
  values (
    v_session_id,
    v_uid,
    v_profile.display_name,
    v_profile.avatar_color,
    'host',
    v_bill_total
  );

  if p_items is not null and jsonb_typeof(p_items) = 'array' then
    for v_item in select value from jsonb_array_elements(p_items)
    loop
      if nullif(trim(coalesce(v_item->>'name', '')), '') is not null then
        insert into public.session_items (
          session_id,
          name,
          quantity,
          total_price_cents,
          sort_order,
          created_by
        )
        values (
          v_session_id,
          left(trim(v_item->>'name'), 140),
          greatest(1, coalesce((v_item->>'quantity')::integer, 1)),
          greatest(0, coalesce((v_item->>'total_price_cents')::integer, 0)),
          v_idx,
          v_uid
        );
        v_idx := v_idx + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'session_id', v_session_id,
    'join_code', v_join_code
  );
end;
$$;

-- Safe preview for QR landing page (/j/[code]) before signing in
create or replace function public.get_session_preview_by_code(p_join_code text)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_code text := upper(trim(coalesce(p_join_code, '')));
  v_uid uuid := (select auth.uid());
  v_session record;
  v_host_name text;
  v_participant_count integer;
  v_already_joined boolean := false;
  v_placeholders jsonb;
begin
  select id, join_code, title, status, split_mode, host_id
  into v_session
  from public.split_sessions
  where join_code = v_code;

  if v_session.id is null then
    return null;
  end if;

  select display_name into v_host_name
  from public.profiles
  where id = v_session.host_id;

  select count(*) into v_participant_count
  from public.session_participants
  where session_id = v_session.id;

  if v_uid is not null then
    select exists (
      select 1
      from public.session_participants
      where session_id = v_session.id
        and profile_id = v_uid
    ) into v_already_joined;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', sp.id,
        'display_name', sp.display_name,
        'avatar_color', sp.avatar_color
      ) order by sp.joined_at
    ),
    '[]'::jsonb
  )
  into v_placeholders
  from public.session_participants sp
  where sp.session_id = v_session.id
    and sp.role = 'placeholder'
    and sp.profile_id is null;

  return jsonb_build_object(
    'session_id', v_session.id,
    'join_code', v_session.join_code,
    'title', v_session.title,
    'status', v_session.status,
    'split_mode', v_session.split_mode,
    'host_name', coalesce(v_host_name, 'Host'),
    'participant_count', v_participant_count,
    'already_joined', v_already_joined,
    'placeholders', v_placeholders
  );
end;
$$;

-- Join a live session via 6-char code (or claim an open offline placeholder slot)
create or replace function public.join_session_by_code(
  p_join_code text,
  p_display_name text default null,
  p_avatar_color text default null,
  p_claim_placeholder_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(trim(coalesce(p_join_code, '')));
  v_session record;
  v_existing_id uuid;
  v_profile record;
  v_final_name text;
  v_final_color text;
  v_participant_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select id, join_code, status into v_session
  from public.split_sessions
  where join_code = v_code;

  if v_session.id is null then
    raise exception 'Session not found for code %', v_code;
  end if;

  -- Already a participant? Return immediately even if locked so they can view summary.
  select id into v_existing_id
  from public.session_participants
  where session_id = v_session.id
    and profile_id = v_uid;

  if v_existing_id is not null then
    return jsonb_build_object(
      'session_id', v_session.id,
      'join_code', v_session.join_code,
      'participant_id', v_existing_id
    );
  end if;

  if v_session.status <> 'live' then
    raise exception 'This split session is no longer open for joining';
  end if;

  select id, display_name, avatar_color into v_profile
  from public.profiles
  where id = v_uid;

  v_final_name := coalesce(nullif(trim(p_display_name), ''), v_profile.display_name, 'Guest');
  v_final_color := coalesce(nullif(trim(p_avatar_color), ''), v_profile.avatar_color, '#10b981');

  -- Keep profile display_name updated if user picked a fresh name during QR onboarding
  if nullif(trim(p_display_name), '') is not null then
    update public.profiles
    set display_name = left(trim(p_display_name), 60),
        avatar_color = v_final_color
    where id = v_uid;
  end if;

  -- Claim an existing placeholder spot if requested
  if p_claim_placeholder_id is not null then
    update public.session_participants
    set profile_id = v_uid,
        role = 'member',
        display_name = left(v_final_name, 60),
        avatar_color = v_final_color
    where id = p_claim_placeholder_id
      and session_id = v_session.id
      and role = 'placeholder'
      and profile_id is null
    returning id into v_participant_id;
  end if;

  if v_participant_id is null then
    insert into public.session_participants (
      session_id,
      profile_id,
      display_name,
      avatar_color,
      role
    )
    values (
      v_session.id,
      v_uid,
      left(v_final_name, 60),
      v_final_color,
      'member'
    )
    returning id into v_participant_id;
  end if;

  return jsonb_build_object(
    'session_id', v_session.id,
    'join_code', v_session.join_code,
    'participant_id', v_participant_id
  );
end;
$$;

-- Deterministic Hamilton Largest Remainder allocator helper (returns cents per participant id)
create or replace function private.allocate_proportional(
  p_amount_cents integer,
  p_ids uuid[],
  p_weights numeric[]
)
returns table (participant_id uuid, allocated_cents integer)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_count integer := coalesce(array_length(p_ids, 1), 0);
  v_total_weight numeric := 0;
  v_sum_floor integer := 0;
  v_remainder integer;
  v_i integer;
begin
  if v_count = 0 or p_amount_cents = 0 then
    for v_i in 1..v_count loop
      participant_id := p_ids[v_i];
      allocated_cents := 0;
      return next;
    end loop;
    return;
  end if;

  for v_i in 1..v_count loop
    v_total_weight := v_total_weight + greatest(0::numeric, coalesce(p_weights[v_i], 0::numeric));
  end loop;

  -- Fallback to equal weights if all weights are zero
  if v_total_weight <= 0 then
    v_total_weight := v_count::numeric;
    for v_i in 1..v_count loop
      p_weights[v_i] := 1::numeric;
    end loop;
  end if;

  return query
  with raw_alloc as (
    select
      u.ord,
      p_ids[u.ord] as pid,
      (p_amount_cents::numeric * greatest(0::numeric, coalesce(p_weights[u.ord], 0::numeric))) / v_total_weight as exact_val
    from generate_subscripts(p_ids, 1) as u(ord)
  ),
  floored as (
    select
      ord,
      pid,
      floor(exact_val)::integer as base_cents,
      (exact_val - floor(exact_val)) as frac
    from raw_alloc
  ),
  ranked as (
    select
      pid,
      base_cents,
      row_number() over (order by frac desc, ord asc) as rn,
      p_amount_cents - sum(base_cents) over () as rem
    from floored
  )
  select
    pid as participant_id,
    (base_cents + case when rn <= rem then 1 else 0 end)::integer as allocated_cents
  from ranked;
end;
$$;

-- Atomic session finalization: computes exact cent breakdown & writes immutable ledger_entries
create or replace function public.finalize_session(
  p_session_id uuid,
  p_split_unclaimed_evenly boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session record;
  v_part_ids uuid[];
  v_part_profiles uuid[];
  v_part_paid integer[];
  v_part_included boolean[];
  v_part_custom_amt integer[];
  v_part_custom_bps integer[];
  v_part_count integer;
  v_unclaimed_count integer;
  v_items_subtotal integer;
  v_effective_subtotal integer;
  v_bill_total integer;
  v_total_paid integer;
  v_base_weights numeric[];
  v_tip_weights numeric[];
  v_base_cents integer[];
  v_tax_alloc integer[];
  v_fee_alloc integer[];
  v_disc_alloc integer[];
  v_tip_alloc integer[];
  v_owed_cents integer[];
  v_net integer[];
  v_debtor_idx integer[];
  v_debtor_amt integer[];
  v_creditor_idx integer[];
  v_creditor_amt integer[];
  v_d integer := 1;
  v_c integer := 1;
  v_transfer integer;
  v_ledger_count integer := 0;
  v_i integer;
  v_item record;
  v_rec record;
  v_claim_pids uuid[];
  v_claim_weights numeric[];
  v_idx_map integer;
  v_custom_sum integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_session
  from public.split_sessions
  where id = p_session_id
  for update;

  if v_session.id is null then
    raise exception 'Session not found';
  end if;

  if v_session.host_id <> v_uid then
    raise exception 'Only the session host can finalize this split';
  end if;

  if v_session.status <> 'live' then
    raise exception 'Session is already %', v_session.status;
  end if;

  -- Load participants in deterministic join order
  select
    array_agg(id order by joined_at, id),
    array_agg(profile_id order by joined_at, id),
    array_agg(paid_cents order by joined_at, id),
    array_agg(is_included_equal order by joined_at, id),
    array_agg(custom_amount_cents order by joined_at, id),
    array_agg(custom_share_bps order by joined_at, id)
  into
    v_part_ids,
    v_part_profiles,
    v_part_paid,
    v_part_included,
    v_part_custom_amt,
    v_part_custom_bps
  from public.session_participants
  where session_id = p_session_id;

  v_part_count := coalesce(array_length(v_part_ids, 1), 0);
  if v_part_count = 0 then
    raise exception 'Session must have at least one participant';
  end if;

  -- Initialize per-participant arrays
  v_base_cents := array_fill(0, array[v_part_count]);
  v_tax_alloc := array_fill(0, array[v_part_count]);
  v_fee_alloc := array_fill(0, array[v_part_count]);
  v_disc_alloc := array_fill(0, array[v_part_count]);
  v_tip_alloc := array_fill(0, array[v_part_count]);
  v_owed_cents := array_fill(0, array[v_part_count]);

  if v_session.split_mode = 'itemized' then
    -- Optionally assign all unclaimed items evenly across every participant
    if p_split_unclaimed_evenly then
      insert into public.item_claims (session_id, item_id, participant_id, shares)
      select p_session_id, si.id, sp.id, 1
      from public.session_items si
      cross join public.session_participants sp
      where si.session_id = p_session_id
        and sp.session_id = p_session_id
        and si.total_price_cents > 0
        and not exists (
          select 1 from public.item_claims ic where ic.item_id = si.id
        )
      on conflict (item_id, participant_id) do nothing;
    end if;

    select count(*) into v_unclaimed_count
    from public.session_items si
    where si.session_id = p_session_id
      and si.total_price_cents > 0
      and not exists (
        select 1 from public.item_claims ic where ic.item_id = si.id
      );

    if v_unclaimed_count > 0 then
      raise exception 'There are % unclaimed items remaining', v_unclaimed_count;
    end if;

    select coalesce(sum(total_price_cents), 0) into v_items_subtotal
    from public.session_items
    where session_id = p_session_id;

    v_effective_subtotal := v_items_subtotal;

    -- Allocate each item proportionally to claim shares
    for v_item in
      select id, total_price_cents
      from public.session_items
      where session_id = p_session_id and total_price_cents > 0
      order by sort_order, created_at, id
    loop
      select
        array_agg(ic.participant_id order by sp.joined_at, sp.id),
        array_agg(ic.shares::numeric order by sp.joined_at, sp.id)
      into v_claim_pids, v_claim_weights
      from public.item_claims ic
      join public.session_participants sp on sp.id = ic.participant_id
      where ic.item_id = v_item.id;

      for v_rec in
        select * from private.allocate_proportional(v_item.total_price_cents, v_claim_pids, v_claim_weights)
      loop
        v_idx_map := array_position(v_part_ids, v_rec.participant_id);
        v_base_cents[v_idx_map] := v_base_cents[v_idx_map] + v_rec.allocated_cents;
      end loop;
    end loop;

    -- Persist computed subtotal on session
    update public.split_sessions
    set subtotal_cents = v_effective_subtotal
    where id = p_session_id;

  elsif v_session.split_mode = 'equal' then
    v_effective_subtotal := case
      when v_session.subtotal_cents > 0 then v_session.subtotal_cents
      else coalesce((select sum(total_price_cents) from public.session_items where session_id = p_session_id), 0)
    end;
    v_base_weights := array_fill(0::numeric, array[v_part_count]);
    for v_i in 1..v_part_count loop
      v_base_weights[v_i] := case when v_part_included[v_i] then 1::numeric else 0::numeric end;
    end loop;

    for v_rec in
      select * from private.allocate_proportional(v_effective_subtotal, v_part_ids, v_base_weights)
    loop
      v_idx_map := array_position(v_part_ids, v_rec.participant_id);
      v_base_cents[v_idx_map] := v_rec.allocated_cents;
    end loop;

  else
    -- Custom mode (exact amounts or basis-point percentages)
    v_effective_subtotal := case
      when v_session.subtotal_cents > 0 then v_session.subtotal_cents
      else coalesce((select sum(total_price_cents) from public.session_items where session_id = p_session_id), 0)
    end;
    if v_session.custom_mode = 'amount' then
      v_custom_sum := 0;
      for v_i in 1..v_part_count loop
        v_base_cents[v_i] := v_part_custom_amt[v_i];
        v_custom_sum := v_custom_sum + v_part_custom_amt[v_i];
      end loop;
      if v_custom_sum <> v_effective_subtotal then
        raise exception 'Custom amounts (%) do not equal subtotal (%)', v_custom_sum, v_effective_subtotal;
      end if;
    else
      v_custom_sum := 0;
      v_base_weights := array_fill(0::numeric, array[v_part_count]);
      for v_i in 1..v_part_count loop
        v_base_weights[v_i] := v_part_custom_bps[v_i]::numeric;
        v_custom_sum := v_custom_sum + v_part_custom_bps[v_i];
      end loop;
      if v_custom_sum <> 10000 then
        raise exception 'Custom percentages must total 100%% (got % bps)', v_custom_sum;
      end if;
      for v_rec in
        select * from private.allocate_proportional(v_effective_subtotal, v_part_ids, v_base_weights)
      loop
        v_idx_map := array_position(v_part_ids, v_rec.participant_id);
        v_base_cents[v_idx_map] := v_rec.allocated_cents;
      end loop;
    end if;
  end if;

  -- Build proportional weights from base_cents
  v_base_weights := array_fill(0::numeric, array[v_part_count]);
  v_tip_weights := array_fill(0::numeric, array[v_part_count]);
  for v_i in 1..v_part_count loop
    v_base_weights[v_i] := v_base_cents[v_i]::numeric;
    if v_session.tip_split_mode = 'equal' then
      v_tip_weights[v_i] := case when v_base_cents[v_i] > 0 or v_effective_subtotal = 0 then 1::numeric else 0::numeric end;
    else
      v_tip_weights[v_i] := v_base_cents[v_i]::numeric;
    end if;
  end loop;

  -- Allocate tax, fee, discount, and tip with Largest Remainder Method
  for v_rec in select * from private.allocate_proportional(v_session.tax_cents, v_part_ids, v_base_weights) loop
    v_tax_alloc[array_position(v_part_ids, v_rec.participant_id)] := v_rec.allocated_cents;
  end loop;

  for v_rec in select * from private.allocate_proportional(v_session.fee_cents, v_part_ids, v_base_weights) loop
    v_fee_alloc[array_position(v_part_ids, v_rec.participant_id)] := v_rec.allocated_cents;
  end loop;

  for v_rec in select * from private.allocate_proportional(v_session.discount_cents, v_part_ids, v_base_weights) loop
    v_disc_alloc[array_position(v_part_ids, v_rec.participant_id)] := v_rec.allocated_cents;
  end loop;

  for v_rec in select * from private.allocate_proportional(v_session.tip_cents, v_part_ids, v_tip_weights) loop
    v_tip_alloc[array_position(v_part_ids, v_rec.participant_id)] := v_rec.allocated_cents;
  end loop;

  v_bill_total := 0;
  for v_i in 1..v_part_count loop
    v_owed_cents[v_i] := greatest(
      0,
      v_base_cents[v_i] + v_tax_alloc[v_i] + v_fee_alloc[v_i] + v_tip_alloc[v_i] - v_disc_alloc[v_i]
    );
    v_bill_total := v_bill_total + v_owed_cents[v_i];
  end loop;

  -- Check total paid; if no payer was explicitly edited to match bill_total, default full bill to host (or single payer)
  v_total_paid := 0;
  for v_i in 1..v_part_count loop
    v_total_paid := v_total_paid + v_part_paid[v_i];
  end loop;

  if v_total_paid <> v_bill_total then
    -- If exactly one participant has paid_cents > 0, sync them to exact v_bill_total; otherwise assign to host
    declare
      v_payer_count integer := 0;
      v_single_payer_idx integer := 1;
    begin
      for v_i in 1..v_part_count loop
        if v_part_paid[v_i] > 0 then
          v_payer_count := v_payer_count + 1;
          v_single_payer_idx := v_i;
        end if;
      end loop;

      if v_payer_count = 1 then
        v_part_paid := array_fill(0, array[v_part_count]);
        v_part_paid[v_single_payer_idx] := v_bill_total;
        update public.session_participants
        set paid_cents = case when id = v_part_ids[v_single_payer_idx] then v_bill_total else 0 end
        where session_id = p_session_id;
      elsif v_payer_count = 0 then
        -- Assign full bill to host participant
        for v_i in 1..v_part_count loop
          if v_part_profiles[v_i] = v_session.host_id then
            v_single_payer_idx := v_i;
          end if;
        end loop;
        v_part_paid := array_fill(0, array[v_part_count]);
        v_part_paid[v_single_payer_idx] := v_bill_total;
        update public.session_participants
        set paid_cents = case when id = v_part_ids[v_single_payer_idx] then v_bill_total else 0 end
        where session_id = p_session_id;
      else
        raise exception 'Total paid (%) does not equal bill total (%) across multiple payers', v_total_paid, v_bill_total;
      end if;
    end;
  end if;

  -- Build debtors and creditors from net = paid - owed
  v_debtor_idx := array[]::integer[];
  v_debtor_amt := array[]::integer[];
  v_creditor_idx := array[]::integer[];
  v_creditor_amt := array[]::integer[];

  for v_i in 1..v_part_count loop
    if v_part_paid[v_i] - v_owed_cents[v_i] < 0 then
      v_debtor_idx := array_append(v_debtor_idx, v_i);
      v_debtor_amt := array_append(v_debtor_amt, v_owed_cents[v_i] - v_part_paid[v_i]);
    elsif v_part_paid[v_i] - v_owed_cents[v_i] > 0 then
      v_creditor_idx := array_append(v_creditor_idx, v_i);
      v_creditor_amt := array_append(v_creditor_amt, v_part_paid[v_i] - v_owed_cents[v_i]);
    end if;
  end loop;

  -- Void any prior active ledger rows just in case, then insert fresh immutable transfers
  update public.ledger_entries
  set is_voided = true
  where session_id = p_session_id and is_voided = false;

  while v_d <= coalesce(array_length(v_debtor_idx, 1), 0)
    and v_c <= coalesce(array_length(v_creditor_idx, 1), 0)
  loop
    v_transfer := least(v_debtor_amt[v_d], v_creditor_amt[v_c]);
    if v_transfer > 0 then
      insert into public.ledger_entries (
        session_id,
        debtor_participant_id,
        creditor_participant_id,
        debtor_profile_id,
        creditor_profile_id,
        amount_cents
      )
      values (
        p_session_id,
        v_part_ids[v_debtor_idx[v_d]],
        v_part_ids[v_creditor_idx[v_c]],
        v_part_profiles[v_debtor_idx[v_d]],
        v_part_profiles[v_creditor_idx[v_c]],
        v_transfer
      );
      v_ledger_count := v_ledger_count + 1;
    end if;

    v_debtor_amt[v_d] := v_debtor_amt[v_d] - v_transfer;
    v_creditor_amt[v_c] := v_creditor_amt[v_c] - v_transfer;
    if v_debtor_amt[v_d] = 0 then v_d := v_d + 1; end if;
    if v_creditor_amt[v_c] = 0 then v_c := v_c + 1; end if;
  end loop;

  update public.split_sessions
  set status = 'locked',
      locked_at = now()
  where id = p_session_id;

  return jsonb_build_object(
    'session_id', p_session_id,
    'total_cents', v_bill_total,
    'ledger_count', v_ledger_count
  );
end;
$$;

-- Host reopen: voids prior ledger snapshot and unlocks session for edits
create or replace function public.reopen_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_host_id uuid;
  v_status text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select host_id, status into v_host_id, v_status
  from public.split_sessions
  where id = p_session_id
  for update;

  if v_host_id is null then
    raise exception 'Session not found';
  end if;

  if v_host_id <> v_uid then
    raise exception 'Only the host can reopen a session';
  end if;

  if v_status <> 'locked' then
    raise exception 'Only locked sessions can be reopened';
  end if;

  update public.ledger_entries
  set is_voided = true
  where session_id = p_session_id and is_voided = false;

  update public.split_sessions
  set status = 'live',
      locked_at = null
  where id = p_session_id;

  return jsonb_build_object('session_id', p_session_id, 'status', 'live');
end;
$$;

-- Shareable summary for offline placeholder diners (/p/[token])
create or replace function public.get_placeholder_summary(p_claim_token text)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_part record;
  v_session record;
  v_host record;
  v_items jsonb;
  v_owed_entries jsonb;
begin
  select * into v_part
  from public.session_participants
  where claim_token = trim(coalesce(p_claim_token, ''));

  if v_part.id is null then
    return null;
  end if;

  select * into v_session
  from public.split_sessions
  where id = v_part.session_id;

  select id, display_name, avatar_color, venmo_handle, zelle_handle, cashapp_handle
  into v_host
  from public.profiles
  where id = v_session.host_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', si.name,
        'total_price_cents', si.total_price_cents,
        'your_shares', ic.shares,
        'total_shares', (select sum(ic2.shares) from public.item_claims ic2 where ic2.item_id = si.id)
      ) order by si.sort_order, si.created_at
    ),
    '[]'::jsonb
  )
  into v_items
  from public.item_claims ic
  join public.session_items si on si.id = ic.item_id
  where ic.participant_id = v_part.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', le.id,
        'amount_cents', le.amount_cents,
        'creditor_name', cp.display_name,
        'creditor_venmo', cprof.venmo_handle,
        'creditor_zelle', cprof.zelle_handle,
        'creditor_cashapp', cprof.cashapp_handle
      )
    ),
    '[]'::jsonb
  )
  into v_owed_entries
  from public.ledger_entries le
  join public.session_participants cp on cp.id = le.creditor_participant_id
  left join public.profiles cprof on cprof.id = le.creditor_profile_id
  where le.debtor_participant_id = v_part.id
    and le.is_voided = false
    and le.settled_at is null;

  return jsonb_build_object(
    'participant_id', v_part.id,
    'display_name', v_part.display_name,
    'avatar_color', v_part.avatar_color,
    'is_claimed', v_part.profile_id is not null,
    'session_id', v_session.id,
    'join_code', v_session.join_code,
    'title', v_session.title,
    'status', v_session.status,
    'created_at', v_session.created_at,
    'host', jsonb_build_object(
      'display_name', v_host.display_name,
      'venmo_handle', v_host.venmo_handle,
      'zelle_handle', v_host.zelle_handle,
      'cashapp_handle', v_host.cashapp_handle
    ),
    'claimed_items', v_items,
    'owed_entries', v_owed_entries
  );
end;
$$;

-- Bind an offline placeholder participant + ledger entries to the signed-in user
create or replace function public.claim_placeholder_by_token(p_claim_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_part record;
  v_session_code text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_part
  from public.session_participants
  where claim_token = trim(coalesce(p_claim_token, ''))
  for update;

  if v_part.id is null then
    raise exception 'Invalid claim link';
  end if;

  if v_part.profile_id is not null and v_part.profile_id <> v_uid then
    raise exception 'This spot has already been claimed by another user';
  end if;

  if exists (
    select 1 from public.session_participants
    where session_id = v_part.session_id
      and profile_id = v_uid
      and id <> v_part.id
  ) then
    raise exception 'You are already a participant in this session';
  end if;

  update public.session_participants
  set profile_id = v_uid,
      role = 'member'
  where id = v_part.id;

  update public.ledger_entries
  set debtor_profile_id = v_uid
  where debtor_participant_id = v_part.id;

  update public.ledger_entries
  set creditor_profile_id = v_uid
  where creditor_participant_id = v_part.id;

  select join_code into v_session_code
  from public.split_sessions
  where id = v_part.session_id;

  return jsonb_build_object(
    'session_id', v_part.session_id,
    'join_code', v_session_code,
    'participant_id', v_part.id
  );
end;
$$;

-- Pairwise net balances for the currently authenticated user (registered counterparties + pending placeholders)
create or replace function public.get_user_balances()
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_counterparties jsonb;
  v_placeholders jsonb;
  v_pending_confirmations jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Registered / anonymous-profile counterparties
  with obligation_flows as (
    select
      case
        when le.creditor_profile_id = v_uid then le.debtor_profile_id
        else le.creditor_profile_id
      end as other_id,
      case
        when le.creditor_profile_id = v_uid then le.amount_cents
        else -le.amount_cents
      end as signed_cents,
      le.session_id,
      le.created_at
    from public.ledger_entries le
    where le.is_voided = false
      and le.settled_at is null
      and le.debtor_profile_id is not null
      and le.creditor_profile_id is not null
      and (le.creditor_profile_id = v_uid or le.debtor_profile_id = v_uid)
  ),
  settlement_flows as (
    select
      case
        when s.to_profile_id = v_uid then s.from_profile_id
        else s.to_profile_id
      end as other_id,
      case
        when s.to_profile_id = v_uid then -s.amount_cents
        else s.amount_cents
      end as signed_cents,
      s.created_at
    from public.settlements s
    where s.status = 'confirmed'
      and (s.from_profile_id = v_uid or s.to_profile_id = v_uid)
  ),
  pending_counts as (
    select
      case
        when s.to_profile_id = v_uid then s.from_profile_id
        else s.to_profile_id
      end as other_id,
      count(*) filter (where s.to_profile_id = v_uid) as incoming_pending_count,
      count(*) filter (where s.from_profile_id = v_uid) as outgoing_pending_count,
      coalesce(sum(s.amount_cents) filter (where s.to_profile_id = v_uid), 0) as incoming_pending_cents,
      coalesce(sum(s.amount_cents) filter (where s.from_profile_id = v_uid), 0) as outgoing_pending_cents
    from public.settlements s
    where s.status = 'pending'
      and (s.from_profile_id = v_uid or s.to_profile_id = v_uid)
    group by 1
  ),
  combined as (
    select other_id, signed_cents, session_id, created_at from obligation_flows
    union all
    select other_id, signed_cents, null::uuid as session_id, created_at from settlement_flows
  ),
  agg as (
    select
      c.other_id,
      sum(c.signed_cents)::integer as net_cents,
      count(distinct c.session_id)::integer as session_count,
      max(c.created_at) as last_activity_at
    from combined c
    where c.other_id <> v_uid
    group by c.other_id
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'profile_id', p.id,
        'display_name', p.display_name,
        'avatar_color', p.avatar_color,
        'is_anonymous', p.is_anonymous,
        'venmo_handle', p.venmo_handle,
        'zelle_handle', p.zelle_handle,
        'cashapp_handle', p.cashapp_handle,
        'net_cents', a.net_cents,
        'session_count', a.session_count,
        'last_activity_at', a.last_activity_at,
        'incoming_pending_count', coalesce(pc.incoming_pending_count, 0),
        'outgoing_pending_count', coalesce(pc.outgoing_pending_count, 0),
        'incoming_pending_cents', coalesce(pc.incoming_pending_cents, 0),
        'outgoing_pending_cents', coalesce(pc.outgoing_pending_cents, 0)
      ) order by abs(a.net_cents) desc, a.last_activity_at desc
    ),
    '[]'::jsonb
  )
  into v_counterparties
  from agg a
  join public.profiles p on p.id = a.other_id
  left join pending_counts pc on pc.other_id = a.other_id;

  -- Unclaimed offline placeholders who owe or are owed by this user
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'ledger_entry_id', le.id,
        'session_id', le.session_id,
        'join_code', ss.join_code,
        'session_title', ss.title,
        'participant_id', sp.id,
        'display_name', sp.display_name,
        'avatar_color', sp.avatar_color,
        'claim_token', sp.claim_token,
        'signed_cents', case when le.creditor_profile_id = v_uid then le.amount_cents else -le.amount_cents end,
        'created_at', le.created_at
      ) order by le.created_at desc
    ),
    '[]'::jsonb
  )
  into v_placeholders
  from public.ledger_entries le
  join public.split_sessions ss on ss.id = le.session_id
  join public.session_participants sp
    on sp.id = case when le.creditor_profile_id = v_uid then le.debtor_participant_id else le.creditor_participant_id end
  where le.is_voided = false
    and le.settled_at is null
    and (
      (le.creditor_profile_id = v_uid and le.debtor_profile_id is null)
      or (le.debtor_profile_id = v_uid and le.creditor_profile_id is null)
    );

  -- Incoming pending settlement confirmations awaiting caller's action
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'from_profile_id', s.from_profile_id,
        'from_display_name', p.display_name,
        'from_avatar_color', p.avatar_color,
        'amount_cents', s.amount_cents,
        'method', s.method,
        'note', s.note,
        'created_at', s.created_at
      ) order by s.created_at desc
    ),
    '[]'::jsonb
  )
  into v_pending_confirmations
  from public.settlements s
  join public.profiles p on p.id = s.from_profile_id
  where s.to_profile_id = v_uid
    and s.status = 'pending';

  return jsonb_build_object(
    'counterparties', v_counterparties,
    'placeholders', v_placeholders,
    'pending_confirmations', v_pending_confirmations
  );
end;
$$;

-- Mark an unclaimed offline placeholder ledger entry as settled directly by the creditor/host
create or replace function public.mark_placeholder_entry_settled(p_ledger_entry_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_entry record;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_entry
  from public.ledger_entries
  where id = p_ledger_entry_id
  for update;

  if v_entry.id is null then
    raise exception 'Ledger entry not found';
  end if;

  if v_entry.creditor_profile_id is distinct from v_uid and v_entry.debtor_profile_id is distinct from v_uid then
    raise exception 'Not authorized to settle this entry';
  end if;

  if v_entry.debtor_profile_id is not null and v_entry.creditor_profile_id is not null then
    raise exception 'Use standard settlement flow for registered users';
  end if;

  update public.ledger_entries
  set settled_at = now()
  where id = p_ledger_entry_id;

  return jsonb_build_object('id', p_ledger_entry_id, 'settled', true);
end;
$$;

-- Full pairwise timeline between current user and a specific counterparty
create or replace function public.get_counterparty_ledger(p_counterparty_profile_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile jsonb;
  v_entries jsonb;
  v_settlements jsonb;
  v_net_cents integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_counterparty_profile_id = v_uid then
    raise exception 'Cannot query ledger with yourself';
  end if;

  if not (select private.can_view_profile(p_counterparty_profile_id)) then
    return null;
  end if;

  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'avatar_color', p.avatar_color,
    'is_anonymous', p.is_anonymous,
    'venmo_handle', p.venmo_handle,
    'zelle_handle', p.zelle_handle,
    'cashapp_handle', p.cashapp_handle
  )
  into v_profile
  from public.profiles p
  where p.id = p_counterparty_profile_id;

  if v_profile is null then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', le.id,
        'session_id', le.session_id,
        'join_code', ss.join_code,
        'session_title', ss.title,
        'signed_cents', case when le.creditor_profile_id = v_uid then le.amount_cents else -le.amount_cents end,
        'created_at', le.created_at
      ) order by le.created_at desc
    ),
    '[]'::jsonb
  )
  into v_entries
  from public.ledger_entries le
  join public.split_sessions ss on ss.id = le.session_id
  where le.is_voided = false
    and le.settled_at is null
    and (
      (le.creditor_profile_id = v_uid and le.debtor_profile_id = p_counterparty_profile_id)
      or (le.debtor_profile_id = v_uid and le.creditor_profile_id = p_counterparty_profile_id)
    );

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'from_profile_id', s.from_profile_id,
        'to_profile_id', s.to_profile_id,
        'amount_cents', s.amount_cents,
        'method', s.method,
        'note', s.note,
        'status', s.status,
        'initiated_by', s.initiated_by,
        'confirmed_at', s.confirmed_at,
        'created_at', s.created_at
      ) order by s.created_at desc
    ),
    '[]'::jsonb
  )
  into v_settlements
  from public.settlements s
  where (s.from_profile_id = v_uid and s.to_profile_id = p_counterparty_profile_id)
     or (s.to_profile_id = v_uid and s.from_profile_id = p_counterparty_profile_id);

  select
    coalesce((
      select sum(case when le.creditor_profile_id = v_uid then le.amount_cents else -le.amount_cents end)
      from public.ledger_entries le
      where le.is_voided = false
        and le.settled_at is null
        and (
          (le.creditor_profile_id = v_uid and le.debtor_profile_id = p_counterparty_profile_id)
          or (le.debtor_profile_id = v_uid and le.creditor_profile_id = p_counterparty_profile_id)
        )
    ), 0)
    + coalesce((
      select sum(case when s.to_profile_id = v_uid then -s.amount_cents else s.amount_cents end)
      from public.settlements s
      where s.status = 'confirmed'
        and (
          (s.from_profile_id = v_uid and s.to_profile_id = p_counterparty_profile_id)
          or (s.to_profile_id = v_uid and s.from_profile_id = p_counterparty_profile_id)
        )
    ), 0)
  into v_net_cents;

  return jsonb_build_object(
    'counterparty', v_profile,
    'net_cents', v_net_cents,
    'entries', v_entries,
    'settlements', v_settlements
  );
end;
$$;

-- Explicit Data API table grants (paired with strict RLS above)
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.split_sessions to authenticated;
grant select, insert, update, delete on public.session_participants to authenticated;
grant select, insert, update, delete on public.session_items to authenticated;
grant select, insert, update, delete on public.item_claims to authenticated;
grant select on public.ledger_entries to authenticated;
grant select, insert, update, delete on public.settlements to authenticated;

-- Revoke broad PUBLIC execute permissions and grant strictly to intended roles
revoke all on function public.create_split_session(text, text, jsonb, integer, integer, integer, integer, integer, integer) from public, anon;
revoke all on function public.get_session_preview_by_code(text) from public;
revoke all on function public.join_session_by_code(text, text, text, uuid) from public, anon;
revoke all on function public.finalize_session(uuid, boolean) from public, anon;
revoke all on function public.reopen_session(uuid) from public, anon;
revoke all on function public.get_placeholder_summary(text) from public;
revoke all on function public.claim_placeholder_by_token(text) from public, anon;
revoke all on function public.get_user_balances() from public, anon;
revoke all on function public.mark_placeholder_entry_settled(uuid) from public, anon;
revoke all on function public.get_counterparty_ledger(uuid) from public, anon;

grant execute on function public.create_split_session(text, text, jsonb, integer, integer, integer, integer, integer, integer) to authenticated;
grant execute on function public.get_session_preview_by_code(text) to anon, authenticated;
grant execute on function public.join_session_by_code(text, text, text, uuid) to authenticated;
grant execute on function public.finalize_session(uuid, boolean) to authenticated;
grant execute on function public.reopen_session(uuid) to authenticated;
grant execute on function public.get_placeholder_summary(text) to anon, authenticated;
grant execute on function public.claim_placeholder_by_token(text) to authenticated;
grant execute on function public.get_user_balances() to authenticated;
grant execute on function public.mark_placeholder_entry_settled(uuid) to authenticated;
grant execute on function public.get_counterparty_ledger(uuid) to authenticated;

-- ============================================================================
-- 8. Realtime Publication Configuration
-- ============================================================================
alter table public.session_items replica identity full;
alter table public.item_claims replica identity full;
alter table public.session_participants replica identity full;

alter publication supabase_realtime add table public.split_sessions;
alter publication supabase_realtime add table public.session_participants;
alter publication supabase_realtime add table public.session_items;
alter publication supabase_realtime add table public.item_claims;
