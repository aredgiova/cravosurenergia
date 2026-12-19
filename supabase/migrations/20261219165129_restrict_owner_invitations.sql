-- Únicamente la administración verificada autoriza destinatarios.
create table private.owner_invitations (
  email text primary key check (email = lower(btrim(email))),
  issued_by uuid not null references auth.users(id),
  issued_at timestamptz not null default now()
);
alter table private.owner_invitations enable row level security;
revoke all on private.owner_invitations from public, anon, authenticated;

create function private.authorize_owner_invitation(recipient text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(recipient));
  caller uuid := auth.uid();
begin
  if caller is null or not private.is_admin() then
    raise exception 'Administración requerida' using errcode='42501';
  end if;
  if address is null or length(address) > 254
    or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Correo inválido' using errcode='22023';
  end if;
  perform 1 from private.admin_access where user_id = caller for update;
  if exists (select 1 from private.admin_access where email = address)
    or exists (select 1 from auth.users where lower(email) = address and email_confirmed_at is not null) then
    raise exception 'Correo reservado o existente' using errcode='23505';
  end if;
  if exists (select 1 from private.owner_invitations where email = address and issued_at > now()-interval '1 minute')
    or (select count(*) from private.owner_invitations where issued_by=caller and issued_at > now()-interval '1 hour') >= 50 then
    return false;
  end if;
  insert into private.owner_invitations(email,issued_by) values(address,caller)
    on conflict(email) do update set issued_by=excluded.issued_by, issued_at=now();
  insert into private.activity(actor,entity,entity_id,event)
    values (caller, 'owner_invitations', gen_random_uuid(), 'AUTHORIZED');
  return true;
end $$;
create function public.authorize_owner_invitation(recipient text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.authorize_owner_invitation(recipient)
$$;
revoke all on function private.authorize_owner_invitation(text),
  public.authorize_owner_invitation(text) from public, anon, authenticated;
grant execute on function private.authorize_owner_invitation(text),
  public.authorize_owner_invitation(text) to authenticated;

-- Rechazar antes de crear una cuenta o enviar correos a destinatarios no autorizados.
-- Una dirección asociada con lotes o permisos no se puede sustituir desde el cliente.
create function private.require_authorized_address()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if lower(old.email) is distinct from lower(new.email) and new.deleted_at is null then
      raise exception 'El correo de acceso no se puede modificar' using errcode='42501';
    end if;
    if old.email_confirmed_at is not null or new.email_confirmed_at is null then return new; end if;
    if old.invited_at is null and new.invited_at is null then
      raise exception 'Se necesita una invitación' using errcode='42501';
    end if;
    return new;
  end if;
  if new.email is null or new.is_anonymous is true or
    not (exists (select 1 from private.admin_access where email = lower(new.email) and user_id is null)
      or exists (select 1 from private.owner_invitations where email=lower(new.email)
          and issued_at >= now() - interval '5 minutes')) then
    raise exception 'Se necesita una invitación' using errcode='42501';
  end if;
  return new;
end $$;

-- Auth graba invited_at después del INSERT en la misma transacción de invitación.
-- Al finalizar, un alta directa también queda bloqueada aunque el correo esté autorizado.
create function private.require_auth_invite()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from auth.users where id=new.id and invited_at is not null) then
    raise exception 'Alta exclusiva por invitación' using errcode='42501';
  end if;
  return null;
end $$;
revoke all on function private.require_authorized_address(), private.require_auth_invite()
  from public, anon, authenticated;
create trigger portal_restrict_signup before insert or update of email, email_confirmed_at on auth.users
  for each row execute function private.require_authorized_address();
create constraint trigger portal_invitation_only after insert on auth.users
  deferrable initially deferred for each row execute function private.require_auth_invite();
