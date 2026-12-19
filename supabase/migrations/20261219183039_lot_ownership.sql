-- El código identifica al inmueble. Cada cambio de titular inicia una versión nueva.
alter table public.lots
  alter column owner_id drop not null,
  add column ownership_version integer not null default 0 check (ownership_version >= 0);

create table public.lot_ownership_history (
  lot_id uuid not null references public.lots(id) on delete restrict,
  version integer not null check (version >= 0),
  previous_owner_id uuid references public.profiles(id) on delete restrict,
  owner_id uuid references public.profiles(id) on delete restrict,
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid references auth.users(id) on delete restrict,
  primary key (lot_id, version),
  check ((version = 0 and previous_owner_id is null)
      or (version > 0 and owner_id is not null and previous_owner_id is distinct from owner_id))
);
create index lot_history_previous_idx on public.lot_ownership_history(previous_owner_id);
create index lot_history_owner_idx on public.lot_ownership_history(owner_id);
create index lot_history_actor_idx on public.lot_ownership_history(changed_by);
alter table public.lot_ownership_history enable row level security;
revoke all on public.lot_ownership_history from public, anon, authenticated, service_role;
grant select on public.lot_ownership_history to authenticated;
create policy ownership_history_admin on public.lot_ownership_history for select to authenticated
  using ((select private.is_admin()) and (select private.has_confirmed_profile()));

-- Para lotes previos se conserva la fecha original y se deja el actor desconocido.
insert into public.lot_ownership_history (lot_id, version, owner_id, changed_at)
  select id, 0, owner_id, created_at from public.lots;

alter table public.payments
  add column ownership_version integer not null default 0,
  add column reference_private boolean not null default false,
  add constraint payments_ownership_fk foreign key (lot_id, ownership_version)
    references public.lot_ownership_history(lot_id, version) on delete restrict;
create index payments_ownership_idx on public.payments(lot_id, ownership_version);

-- No hay permisos de cambio directo. Solo la función de traslado escribe el titular.
revoke update, delete, truncate on public.lots from public, anon, authenticated, service_role;
create function private.validate_lot_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() or not private.has_confirmed_profile() then
    raise exception 'Se requiere administración con segundo factor' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new.ownership_version := 0;
  else
    if new.id is distinct from old.id or new.code is distinct from old.code
       or new.created_at is distinct from old.created_at then
      raise exception 'La identificación del lote es permanente' using errcode = '22023';
    end if;
    if new.owner_id is null or new.owner_id is not distinct from old.owner_id then
      raise exception 'Seleccione un titular distinto' using errcode = '22023';
    end if;
    new.ownership_version := old.ownership_version + 1;
  end if;

  if new.owner_id is not null then
    perform 1 from public.profiles p
      join auth.users u on u.id = p.id and lower(u.email) = p.email
      where p.id = new.owner_id and not p.is_admin
        and u.email_confirmed_at is not null and u.deleted_at is null
        and not coalesce(u.is_anonymous, false)
        and (u.banned_until is null or u.banned_until <= now())
        and not exists (
          select 1 from private.admin_access a where a.user_id = p.id or a.email = p.email
        )
      for share of p, u;
    if not found then
      raise exception 'Seleccione un propietario verificado y activo' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

create function private.record_lot_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.lot_ownership_history
    (lot_id, version, previous_owner_id, owner_id, changed_at, changed_by)
  values
    (new.id, new.ownership_version, case when tg_op = 'UPDATE' then old.owner_id end,
     new.owner_id, case when tg_op = 'UPDATE' then clock_timestamp() else new.created_at end, auth.uid());
  return new;
end $$;
create trigger lot_owner_check before insert or update on public.lots
  for each row execute function private.validate_lot_owner();
create trigger lot_owner_audit after insert or update on public.lots
  for each row execute function private.record_lot_owner();

create function private.assign_lot_owner(p_lot_id uuid, p_owner_id uuid, p_expected_version integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  current_version integer;
begin
  if not private.is_admin() or not private.has_confirmed_profile() then
    raise exception 'Se requiere administración con segundo factor' using errcode = '42501';
  end if;
  select ownership_version into current_version
    from public.lots where id = p_lot_id for update;
  if not found then
    raise exception 'No se encontró el lote' using errcode = 'P0002';
  end if;
  if p_expected_version is distinct from current_version then
    raise exception 'La titularidad cambió. Actualice los datos del lote' using errcode = '40001';
  end if;
  update public.lots set owner_id = p_owner_id where id = p_lot_id;
  return p_lot_id;
end $$;

create function public.assign_lot_owner(p_lot_id uuid, p_owner_id uuid, p_expected_version integer)
returns uuid language sql security invoker set search_path = '' as $$
  select private.assign_lot_owner(p_lot_id, p_owner_id, p_expected_version)
$$;

-- El bloqueo compartido impide que se intercale un traslado durante el alta del abono.
create function private.set_payment_ownership()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() or not private.has_confirmed_profile() then
    raise exception 'Se requiere administración con segundo factor' using errcode = '42501';
  end if;
  select ownership_version into new.ownership_version
    from public.lots where id = new.lot_id for share;
  if not found then
    raise exception 'No se encontró el lote' using errcode = 'P0002';
  end if;

  -- La carga manual puede ocurrir mucho después del pago. La versión identifica
  -- quién era titular al registrar el abono, no quién realizó la operación.
  -- Como el extracto solo indica el día, se protege también el día del traslado.
  select h.previous_owner_id is not null
         and new.paid_on <= (h.changed_at at time zone 'America/Bogota')::date
    into strict new.reference_private
    from public.lot_ownership_history h
    where h.lot_id = new.lot_id and h.version = new.ownership_version;
  return new;
end $$;
create trigger payment_ownership before insert on public.payments
  for each row execute function private.set_payment_ownership();

alter policy lot_read on public.lots using (
  (select private.has_confirmed_profile())
  and ((select private.is_admin()) or owner_id = (select auth.uid()))
);
alter policy payments_read on public.payments using (
  (select private.has_confirmed_profile())
  and ((select private.is_admin()) or (not payments.reference_private and exists (
    select 1 from public.lots l
    where l.id = payments.lot_id and l.owner_id = (select auth.uid())
      and l.ownership_version = payments.ownership_version
  )))
);

-- El historial económico sigue al inmueble. Las referencias privadas siguen a cada versión.
create function private.lot_payments()
returns table (id uuid, lot_id uuid, paid_on date, amount integer, reference text, status text)
language sql stable security definer set search_path = '' as $$
  with viewer as materialized (
    select auth.uid() as uid, private.is_admin() as admin
    where private.has_confirmed_profile()
  )
  select p.id, p.lot_id, p.paid_on, p.amount,
         case when v.admin or (not p.reference_private and p.ownership_version = l.ownership_version)
              then p.reference end,
         p.status
    from viewer v
    join public.lots l on v.admin or l.owner_id = v.uid
    join public.payments p on p.lot_id = l.id
$$;
create function public.lot_payments()
returns table (id uuid, lot_id uuid, paid_on date, amount integer, reference text, status text)
language sql stable security invoker set search_path = '' as $$
  select * from private.lot_payments()
$$;

revoke all on function private.validate_lot_owner(), private.record_lot_owner(),
  private.set_payment_ownership(), private.assign_lot_owner(uuid,uuid,integer),
  public.assign_lot_owner(uuid,uuid,integer), private.lot_payments(), public.lot_payments()
  from public, anon, authenticated, service_role;
grant execute on function private.assign_lot_owner(uuid,uuid,integer),
  public.assign_lot_owner(uuid,uuid,integer), private.lot_payments(), public.lot_payments()
  to authenticated;
