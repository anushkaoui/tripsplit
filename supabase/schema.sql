-- TripSplit schema. Run in Supabase SQL editor. Money is stored in minor units (paise).
create extension if not exists pgcrypto;

create table trips (
  id uuid primary key default gen_random_uuid(),
  name text not null, origin text not null, destination text not null,
  start_date date not null, end_date date not null,
  currency text not null default 'INR',
  join_code text unique not null default upper(substr(md5(random()::text),1,6)),
  status text not null default 'open' check (status in ('open','closed')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  display_name text not null,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  unique (trip_id, user_id)
);

create table stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  position double precision not null,          -- fractional index: insert between = average of neighbours
  name text not null, arrive_at timestamptz, depart_at timestamptz,
  stay_hours int, notes text,
  lat double precision, lng double precision
);

create table legs (                             -- journey from a stop to the next
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  from_stop uuid not null references stops(id) on delete cascade,
  to_stop uuid not null references stops(id) on delete cascade,
  mode text not null default 'car' check (mode in ('car','bus','train','flight','bike','walk')),
  unique (from_stop, to_stop)
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  title text not null, amount bigint not null check (amount > 0),
  category text not null check (category in ('stay','food','transport','activities','shopping','other')),
  spent_at timestamptz not null default now(),
  paid_by uuid not null references members(id),
  split_type text not null default 'equal' check (split_type in ('equal','exact')),
  is_fixed boolean default false,
  version int not null default 1                -- optimistic locking for concurrent edits
);

create table expense_splits (                   -- computed by deterministic code, sums to expense.amount
  expense_id uuid not null references expenses(id) on delete cascade,
  member_id uuid not null references members(id),
  share bigint not null,
  forced boolean default false,                 -- admin explicitly included an ineligible member
  primary key (expense_id, member_id)
);

create table photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  uploaded_by uuid not null references members(id),
  path text not null, caption text, created_at timestamptz default now()
);

create table pool_posts (                       -- "I'm going here, anyone want to join?" + cab/train sharing
  id uuid primary key default gen_random_uuid(),
  author uuid not null references auth.users(id),
  author_name text not null,
  kind text not null check (kind in ('cab','train','bus','flight','company','other')),
  from_place text not null, to_place text not null,
  departs_at timestamptz not null, seats int, note text,
  contact text, college text,
  created_at timestamptz default now()
);

create table pool_joins (
  post_id uuid references pool_posts(id) on delete cascade,
  user_id uuid references auth.users(id),
  user_name text, primary key (post_id, user_id)
);

-- RLS
create or replace function is_member(t uuid) returns boolean language sql security definer stable as
$$ select exists(select 1 from members where trip_id = t and user_id = auth.uid()) $$;
create or replace function is_admin(t uuid) returns boolean language sql security definer stable as
$$ select exists(select 1 from members where trip_id = t and user_id = auth.uid() and role='admin') $$;

alter table trips enable row level security;
alter table members enable row level security;
alter table stops enable row level security;
alter table legs enable row level security;
alter table expenses enable row level security;
alter table expense_splits enable row level security;
alter table photos enable row level security;
alter table pool_posts enable row level security;
alter table pool_joins enable row level security;

create policy trips_read on trips for select using (is_member(id) or created_by = auth.uid());
create policy trips_ins on trips for insert with check (created_by = auth.uid());
create policy trips_upd on trips for update using (is_admin(id));

create policy members_read on members for select using (is_member(trip_id));
create policy members_upd on members for update using (is_admin(trip_id));

create policy stops_all on stops for all using (is_member(trip_id)) with check (is_member(trip_id));
create policy legs_all on legs for all using (is_member(trip_id)) with check (is_member(trip_id));
create policy exp_all on expenses for all using (is_member(trip_id)) with check (is_member(trip_id));
create policy spl_all on expense_splits for all
  using (is_member((select trip_id from expenses e where e.id = expense_id)))
  with check (is_member((select trip_id from expenses e where e.id = expense_id)));
create policy photos_all on photos for all using (is_member(trip_id)) with check (is_member(trip_id));

create policy pool_read on pool_posts for select using (auth.uid() is not null);
create policy pool_ins on pool_posts for insert with check (author = auth.uid());
create policy pool_del on pool_posts for delete using (author = auth.uid());
create policy pj_read on pool_joins for select using (auth.uid() is not null);
create policy pj_ins on pool_joins for insert with check (user_id = auth.uid());
create policy pj_del on pool_joins for delete using (user_id = auth.uid());

-- Join by code: creates the member row (records joined_at) and first member becomes admin
create or replace function join_trip(code text, name text) returns uuid
language plpgsql security definer as $$
declare t uuid;
begin
  select id into t from trips where join_code = upper(code);
  if t is null then raise exception 'Invalid join code'; end if;
  insert into members(trip_id, user_id, display_name, role)
  values (t, auth.uid(), name,
          case when exists(select 1 from trips where id=t and created_by=auth.uid()) then 'admin' else 'member' end)
  on conflict (trip_id, user_id) do nothing;
  return t;
end $$;

-- Realtime
alter publication supabase_realtime add table stops, legs, expenses, expense_splits, members, photos, pool_posts;

-- Storage: create a PRIVATE bucket named "trip-photos" in the dashboard.
