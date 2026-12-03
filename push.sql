-- ===== ระบบแจ้งเตือน Web Push (รันหลัง schema.sql) =====
create table if not exists duty_push_subs (
  endpoint text primary key,
  personnel_id uuid references duty_personnel(id) on delete set null,
  subscription jsonb not null,
  updated_at timestamptz default now()
);
create table if not exists duty_push_config (
  id int primary key,
  public_key text not null,
  private_key text not null
);
-- เปิด RLS โดยไม่มี policy ให้ anon = อ่าน/เขียนได้เฉพาะ Edge Function (service role)
alter table duty_push_subs enable row level security;
alter table duty_push_config enable row level security;
alter table duty_messages add column if not exists pushed_at timestamptz;
