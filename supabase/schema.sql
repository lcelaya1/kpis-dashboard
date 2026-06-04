-- LEINN KPI Tracker — Supabase Schema
-- Run this in the Supabase SQL editor

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  lab text not null check (lab in ('Barcelona', 'Madrid', 'Málaga')),
  spreadsheet_id text,
  data_mode text not null default 'manual' check (data_mode in ('auto', 'mapping', 'manual')),
  sheet_config jsonb,
  color text default '#6366f1',
  active boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists laners (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  name text not null,
  sheet_row_identifier text,
  active boolean not null default true
);

create table if not exists kpi_snapshots (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  snapshot_label text not null,
  snapshot_date date,
  company_kpis jsonb,
  laners_kpis jsonb,
  source_mode text,
  created_at timestamptz default now(),
  unique (company_id, snapshot_label)
);

create table if not exists audits (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  audit_type text not null check (audit_type in ('financiera', 'legal', 'tecnologica')),
  result text not null default 'pendiente' check (result in ('apto', 'no_apto', 'pendiente')),
  notes text,
  updated_at timestamptz default now()
);

create table if not exists manual_kpi_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  laner_id uuid references laners(id),
  entry_date date not null,
  facturacion numeric,
  facturacion_target numeric,
  beneficio numeric,
  beneficio_target numeric,
  lps integer,
  lps_target integer,
  bps integer,
  bps_target integer,
  obvs integer,
  obvs_target integer,
  created_at timestamptz default now()
);

-- Enable RLS (Row Level Security)
alter table companies enable row level security;
alter table laners enable row level security;
alter table kpi_snapshots enable row level security;
alter table audits enable row level security;
alter table manual_kpi_entries enable row level security;

-- Allow anon read+write for all tables (adjust as needed)
create policy "anon all" on companies for all to anon using (true) with check (true);
create policy "anon all" on laners for all to anon using (true) with check (true);
create policy "anon all" on kpi_snapshots for all to anon using (true) with check (true);
create policy "anon all" on audits for all to anon using (true) with check (true);
create policy "anon all" on manual_kpi_entries for all to anon using (true) with check (true);
