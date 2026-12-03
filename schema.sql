-- ===== ระบบรายงานเข้าปฏิบัติงาน + กอร.สั่งการ =====
-- วางใน Supabase > SQL Editor แล้วกด Run ครั้งเดียว

create table if not exists duty_points (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort int default 999,
  created_at timestamptz default now()
);

create table if not exists duty_personnel (
  id uuid primary key default gen_random_uuid(),
  rank text default '',
  name text not null,
  phone text default '',
  point_id uuid references duty_points(id) on delete set null,
  on_duty boolean not null default false,
  status_at timestamptz,
  created_at timestamptz default now()
);

-- ฟิลด์เพิ่มเติม (ตำแหน่ง / ระดับความสามารถ A-B-C / มีอุปกรณ์ขยายเสียง)
alter table duty_personnel add column if not exists position text default '';
alter table duty_personnel add column if not exists skill text default '';
alter table duty_personnel add column if not exists has_mic boolean default false;
alter table duty_personnel add column if not exists photo text default '';  -- path รูป เช่น photos/A1-1.jpg

-- ประวัติการกด on/off ทุกครั้ง (ไว้ตรวจย้อนหลัง)
create table if not exists duty_logs (
  id bigserial primary key,
  personnel_id uuid references duty_personnel(id) on delete cascade,
  on_duty boolean not null,
  created_at timestamptz default now()
);

create table if not exists duty_messages (
  id uuid primary key default gen_random_uuid(),
  sender text not null default 'จนท.สื่อสาร',
  body text not null,
  urgent boolean default false,
  created_at timestamptz default now()
);

create table if not exists duty_acks (
  message_id uuid references duty_messages(id) on delete cascade,
  personnel_id uuid references duty_personnel(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (message_id, personnel_id)
);

-- เปิด RLS + อนุญาต anon (ใช้ภายในหน่วย — ดูหมายเหตุความปลอดภัยใน README)
alter table duty_points    enable row level security;
alter table duty_personnel enable row level security;
alter table duty_logs      enable row level security;
alter table duty_messages  enable row level security;
alter table duty_acks      enable row level security;

do $$
declare t text;
begin
  foreach t in array array['duty_points','duty_personnel','duty_logs','duty_messages','duty_acks'] loop
    execute format('drop policy if exists "anon all" on %I', t);
    execute format('create policy "anon all" on %I for all to anon using (true) with check (true)', t);
  end loop;
end $$;

-- เปิด Realtime ให้ทุกตาราง (กดเข้างานแล้วหน้า กอร. เห็นทันที)
alter publication supabase_realtime add table duty_points, duty_personnel, duty_messages, duty_acks;
