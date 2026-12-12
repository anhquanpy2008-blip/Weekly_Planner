-- WeekFlow Cloud Sync Schema (Supabase + Row Level Security)
-- Chạy đoạn SQL này trong Supabase SQL Editor để bật đồng bộ nhiều thiết bị an toàn.

create table if not exists public.weekflow_backups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  schema_version integer not null default 1,
  payload jsonb not null check (octet_length(payload::text) <= 5242880),
  updated_at timestamptz not null default now()
);

-- Bắt buộc bật Row Level Security (RLS) để mỗi người dùng chỉ truy cập dữ liệu của chính mình
alter table public.weekflow_backups enable row level security;

drop policy if exists "Users can read own weekflow backup" on public.weekflow_backups;
create policy "Users can read own weekflow backup"
  on public.weekflow_backups
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own weekflow backup" on public.weekflow_backups;
create policy "Users can insert own weekflow backup"
  on public.weekflow_backups
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own weekflow backup" on public.weekflow_backups;
create policy "Users can update own weekflow backup"
  on public.weekflow_backups
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own weekflow backup" on public.weekflow_backups;
create policy "Users can delete own weekflow backup"
  on public.weekflow_backups
  for delete
  using (auth.uid() = user_id);
