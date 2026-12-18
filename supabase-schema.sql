-- Ejecuta este archivo en Supabase: SQL Editor > New query

create table if not exists public.machines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text,
  status text not null default 'available'
    check (status in ('available','under_repair','in_use')),
  created_at timestamptz not null default now()
);

alter table public.machines
  add column if not exists status text not null default 'available';

create table if not exists public.filter_changes (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid references public.machines(id) on delete set null,
  filter_name text not null,
  change_date date not null,
  cost numeric(12,2) not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.repairs (
  id uuid primary key default gen_random_uuid(),
  machine text not null,
  machine_id uuid references public.machines(id) on delete set null,
  description text not null,
  status text not null default 'pending' check (status in ('pending','completed')),
  cost numeric(12,2) not null default 0,
  repair_date date,
  created_at timestamptz not null default now()
);

alter table public.repairs
  add column if not exists machine_id uuid references public.machines(id) on delete set null;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location text,
  client text,
  contract_amount numeric(12,2) not null default 0,
  status text not null default 'activo',
  created_at timestamptz not null default now()
);

create table if not exists public.project_payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  concept text not null,
  amount numeric(12,2) not null default 0,
  payment_date date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('income','expense')),
  concept text not null,
  amount numeric(12,2) not null default 0,
  transaction_date date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null check (category in ('Filtro','Herramienta')),
  quantity numeric(12,2) not null default 0,
  unit text not null default 'pza',
  minimum numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.pending_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  priority text not null default 'normal' check (priority in ('urgent','normal')),
  status text not null default 'pending',
  due_date date,
  created_at timestamptz not null default now()
);

alter table public.machines enable row level security;
alter table public.filter_changes enable row level security;
alter table public.repairs enable row level security;
alter table public.projects enable row level security;
alter table public.project_payments enable row level security;
alter table public.transactions enable row level security;
alter table public.inventory enable row level security;
alter table public.pending_tasks enable row level security;

create policy "Authenticated access machines" on public.machines for all to authenticated using (true) with check (true);
create policy "Authenticated access filter_changes" on public.filter_changes for all to authenticated using (true) with check (true);
create policy "Authenticated access repairs" on public.repairs for all to authenticated using (true) with check (true);
create policy "Authenticated access projects" on public.projects for all to authenticated using (true) with check (true);
create policy "Authenticated access project_payments" on public.project_payments for all to authenticated using (true) with check (true);
create policy "Authenticated access transactions" on public.transactions for all to authenticated using (true) with check (true);
create policy "Authenticated access inventory" on public.inventory for all to authenticated using (true) with check (true);
create policy "Authenticated access pending_tasks" on public.pending_tasks for all to authenticated using (true) with check (true);
