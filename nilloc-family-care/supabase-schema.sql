-- NILLOC Family Care schema
-- Run in Supabase SQL Editor using a project with Auth enabled.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  whatsapp text,
  role text not null default 'member' check (role in ('member','staff','admin')),
  membership_tier text not null default 'bronze' check (membership_tier in ('bronze','silver','gold')),
  member_code text unique,
  avatar_url text,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe additions when upgrading an earlier NILLOC Family Care profiles table.
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create table if not exists public.member_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now()
);

create table if not exists public.member_edit_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  requested_by uuid not null references public.profiles(id),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','approved','declined','completed')),
  member_response_at timestamptz,
  created_at timestamptz not null default now()
);

-- Clinical records are deliberately staff-only in this release.
create table if not exists public.medical_records (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles(id) on delete cascade,
  record_type text not null,
  record_date date not null default current_date,
  summary text,
  storage_path text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles p where p.id = auth.uid() and p.role in ('staff','admin')); $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'); $$;

create or replace function public.create_member_profile()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id, full_name, email, whatsapp, membership_tier, role, member_code)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.email, nullif(new.raw_user_meta_data->>'whatsapp',''), 'bronze', 'member', 'NFC-' || upper(substr(replace(new.id::text,'-',''),1,8)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_nilloc on auth.users;
create trigger on_auth_user_created_nilloc after insert on auth.users
for each row execute procedure public.create_member_profile();

alter table public.profiles enable row level security;
alter table public.member_documents enable row level security;
alter table public.member_edit_requests enable row level security;
alter table public.medical_records enable row level security;

-- Prevent a member from changing their own role, tier or membership code.
create or replace function public.protect_member_privileges()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() = old.id and not public.is_admin() then
    new.role := old.role;
    new.membership_tier := old.membership_tier;
    new.member_code := old.member_code;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists protect_member_privileges_trigger on public.profiles;
create trigger protect_member_privileges_trigger before update on public.profiles
for each row execute procedure public.protect_member_privileges();

-- Enforce individual member approval at database level before an admin changes name/WhatsApp.
create or replace function public.require_member_edit_approval()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if public.is_admin() and old.role = 'member' and (new.full_name is distinct from old.full_name or new.whatsapp is distinct from old.whatsapp) then
    if not exists (select 1 from public.member_edit_requests r where r.member_id = old.id and r.status = 'approved') then
      raise exception 'The member must approve an edit request before this profile can be changed.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists require_member_edit_approval_trigger on public.profiles;
create trigger require_member_edit_approval_trigger before update on public.profiles
for each row execute procedure public.require_member_edit_approval();

-- Members may read their own profile. Staff can view profiles. Only admins can alter role/tier.
drop policy if exists "profile select own or staff" on public.profiles;
create policy "profile select own or staff" on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
drop policy if exists "member update own basic profile" on public.profiles;
create policy "member update own basic profile" on public.profiles for update to authenticated using (id = auth.uid() and role = 'member') with check (id = auth.uid() and role = 'member');
drop policy if exists "admin update profiles" on public.profiles;
create policy "admin update profiles" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- A member sees and manages only their own uploaded documents; staff can view all.
drop policy if exists "documents select own or staff" on public.member_documents;
create policy "documents select own or staff" on public.member_documents for select to authenticated using (owner_id = auth.uid() or public.is_staff());
drop policy if exists "documents insert own" on public.member_documents;
create policy "documents insert own" on public.member_documents for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "documents update own" on public.member_documents;
create policy "documents update own" on public.member_documents for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "documents delete own or staff" on public.member_documents;
create policy "documents delete own or staff" on public.member_documents for delete to authenticated using (owner_id = auth.uid() or public.is_staff());

-- Member approves/declines requests; staff/admin can create requests and see their status.
drop policy if exists "edit requests select member or staff" on public.member_edit_requests;
create policy "edit requests select member or staff" on public.member_edit_requests for select to authenticated using (member_id = auth.uid() or public.is_staff());
drop policy if exists "staff create edit requests" on public.member_edit_requests;
create policy "staff create edit requests" on public.member_edit_requests for insert to authenticated with check (public.is_staff() and requested_by = auth.uid());
drop policy if exists "member respond to own request" on public.member_edit_requests;
create policy "member respond to own request" on public.member_edit_requests for update to authenticated using (member_id = auth.uid() and status = 'pending') with check (member_id = auth.uid() and status in ('approved','declined'));
drop policy if exists "staff update requests" on public.member_edit_requests;
create policy "staff update requests" on public.member_edit_requests for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- Clinical records: no member policy exists. Staff only.
drop policy if exists "staff access medical records" on public.medical_records;
create policy "staff access medical records" on public.medical_records for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Private storage buckets. Do not make documents public.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('member-avatars','member-avatars',false,5242880,array['image/jpeg','image/png','image/webp']),
 ('member-documents','member-documents',false,15728640,null),
 ('medical-records','medical-records',false,26214400,null)
on conflict (id) do update set public=false;

-- Private member avatar access: each member may upload/read their own folder; staff can read all.
drop policy if exists "avatar owner or staff read" on storage.objects;
create policy "avatar owner or staff read" on storage.objects for select to authenticated using (bucket_id='member-avatars' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_staff()));
drop policy if exists "avatar owner upload" on storage.objects;
create policy "avatar owner upload" on storage.objects for insert to authenticated with check (bucket_id='member-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "avatar owner update" on storage.objects;
create policy "avatar owner update" on storage.objects for update to authenticated using (bucket_id='member-avatars' and (storage.foldername(name))[1]=auth.uid()::text) with check (bucket_id='member-avatars' and (storage.foldername(name))[1]=auth.uid()::text);

-- Private documents: member owns first path segment; staff can access all documents.
drop policy if exists "member docs owner or staff read" on storage.objects;
create policy "member docs owner or staff read" on storage.objects for select to authenticated using (bucket_id='member-documents' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_staff()));
drop policy if exists "member docs owner upload" on storage.objects;
create policy "member docs owner upload" on storage.objects for insert to authenticated with check (bucket_id='member-documents' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "member docs owner delete" on storage.objects;
create policy "member docs owner delete" on storage.objects for delete to authenticated using (bucket_id='member-documents' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_staff()));

-- Medical-record storage is staff-only.
drop policy if exists "staff medical files all" on storage.objects;
create policy "staff medical files all" on storage.objects for all to authenticated using (bucket_id='medical-records' and public.is_staff()) with check (bucket_id='medical-records' and public.is_staff());

-- After creating your first account, promote it to admin in SQL Editor:
-- update public.profiles set role='admin' where id=(select id from auth.users where email='YOUR_ADMIN_EMAIL');
