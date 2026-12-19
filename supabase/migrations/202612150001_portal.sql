begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Lista restringida al operador de base de datos. Nunca se toma un rol de los datos de registro.
create table private.admin_access(
 email text primary key check(email=lower(btrim(email))),
 user_id uuid unique references auth.users(id)
);
alter table private.admin_access enable row level security;
revoke all on private.admin_access from public, anon, authenticated;
create table public.profiles(
 id uuid primary key references auth.users(id) on delete restrict,
 name text not null check(char_length(name) between 1 and 90),
 email text not null unique,
 is_admin boolean not null default false
);
create table public.lots(
 id uuid primary key default gen_random_uuid(),
 code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{0,31}$'),
 owner_id uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index lots_owner_idx on public.lots(owner_id);
create table public.payments(
 id uuid primary key default gen_random_uuid(),
 lot_id uuid not null references public.lots(id) on delete restrict,
 paid_on date not null check (paid_on <= (now() at time zone 'America/Bogota')::date),
 amount integer not null check(amount>0),
 reference text not null check(length(btrim(reference)) between 1 and 60 and reference=btrim(reference)),
 status text not null default 'pending' check(status in ('pending','confirmed','void')),
 created_at timestamptz not null default now()
);
create unique index payments_ref_idx on public.payments(lower(reference)) where status <> 'void';
create index payments_lot_idx on public.payments(lot_id,paid_on desc);
create table public.project_updates(
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(btrim(title)) between 5 and 110),
 body text not null check(length(btrim(body)) between 12 and 1600),
 stage smallint not null check(stage between 0 and 4),
 created_at timestamptz not null default clock_timestamp()
);
create table private.activity(
 id bigint generated always as identity primary key,
 actor uuid, created_at timestamptz default clock_timestamp(),
 entity text not null, entity_id uuid not null, event text not null
);
alter table private.activity enable row level security;
revoke all on private.activity from public, anon, authenticated;

create function private.sync_profile() returns trigger language plpgsql security definer set search_path='' as $$
declare is_owner boolean:=false;
begin
 if new.email is null or new.email_confirmed_at is null or new.is_anonymous is true then
    update public.profiles set is_admin=false where id=new.id;
    return new;
 end if;
 update private.admin_access set user_id=new.id
   where email=lower(new.email) and (user_id is null or user_id=new.id);
 is_owner:=found;
 insert into public.profiles(id,name,email,is_admin)
 values(new.id, coalesce(nullif(left(btrim(new.raw_user_meta_data->>'name'),90),''),'Propietario'),lower(new.email),is_owner)
 on conflict (id) do update set email=excluded.email, is_admin=excluded.is_admin;
 return new;
end $$;
create trigger portal_sync_profile after insert or update of email, email_confirmed_at on auth.users
 for each row execute function private.sync_profile();

create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists (select 1 from private.admin_access a join auth.users u on u.id=a.user_id
 where a.user_id=(select auth.uid()) and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and lower(u.email)=a.email and u.deleted_at is null)
$$;
create function private.record_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.status='void' or new.status=old.status or new.status='pending' then
  raise exception 'Cambio de estado inválido' using errcode='23514';
  end if;
 end if;
 insert into private.activity(actor,entity,entity_id,event) values
 ((select auth.uid()),tg_table_name,new.id,case when tg_table_name='payments' then to_jsonb(new)->>'status' else tg_op end);
 return new;
end $$;
create trigger payments_audit after insert or update on public.payments for each row execute function private.record_change();
create trigger lots_audit after insert on public.lots for each row execute function private.record_change();
create trigger news_audit after insert on public.project_updates for each row execute function private.record_change();
revoke all on function private.sync_profile(),private.is_admin(),private.record_change() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.lots enable row level security;
alter table public.payments enable row level security;
alter table public.project_updates enable row level security;
revoke all on public.profiles,public.lots,public.payments,public.project_updates from public,anon,authenticated;
grant select on public.profiles,public.lots,public.payments,public.project_updates to authenticated;
grant select on public.project_updates to anon;
grant insert(code,owner_id) on public.lots to authenticated;
grant insert(lot_id,paid_on,amount,reference),update(status) on public.payments to authenticated;
grant insert(title,body,stage) on public.project_updates to authenticated;
create policy profile_read on public.profiles for select to authenticated
 using (id=(select auth.uid()) or (select private.is_admin()));
create policy lot_read on public.lots for select to authenticated
 using (owner_id=(select auth.uid()) or (select private.is_admin()));
create policy payments_read on public.payments for select to authenticated
 using ((select private.is_admin()) or lot_id in (select id from public.lots where owner_id=(select auth.uid())));
create policy news_public on public.project_updates for select to anon,authenticated using (true);
create policy lot_admin on public.lots for insert to authenticated with check ((select private.is_admin()));
create policy payments_admin on public.payments for insert to authenticated with check ((select private.is_admin()) and status='pending');
create policy status_admin on public.payments for update to authenticated
 using ((select private.is_admin()) and status <> 'void')
 with check ((select private.is_admin()) and status in ('confirmed','void'));
create policy news_admin on public.project_updates for insert to authenticated with check ((select private.is_admin()));
commit;
