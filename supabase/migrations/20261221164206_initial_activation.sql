-- Una invitación de propietario solo termina después de verificar el correo,
-- validar la clave inicial y guardar una contraseña distinta en Auth.
alter table private.owner_invitations
  add column initial_digest text check (initial_digest ~ '^[0-9a-f]{64}$'),
  add column activated_at timestamptz,
  add column attempts integer not null default 0 check (attempts between 0 and 8),
  add column window_start timestamptz,
  add column operation uuid,
  add column claimed_at timestamptz,
  add column password_changed boolean not null default false;
revoke all on private.owner_invitations from public,anon,authenticated,service_role;

-- Las cuentas existentes no se someten retroactivamente a una segunda alta.
-- Solo la nueva función puede conceder una autorización.
revoke all on function public.authorize_owner_invitation(text),
  private.authorize_owner_invitation(text) from public,anon,authenticated,service_role;

create function private.issue_owner_invitation(recipient text, key_digest text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(recipient));
  caller uuid := auth.uid();
  confirmed boolean;
  previous private.owner_invitations%rowtype;
begin
  if caller is null or not private.is_admin() or not private.has_confirmed_profile() then
    raise exception 'Administración requerida' using errcode='42501';
  end if;
  if address is null or length(address) > 254
    or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or key_digest is null or key_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'Datos inválidos' using errcode='22023';
  end if;
  perform 1 from private.admin_access where user_id=caller for update;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(address, 0));
  select * into previous from private.owner_invitations where email=address for update;
  select exists(select 1 from auth.users where lower(email)=address and email_confirmed_at is not null)
    into confirmed;
  if exists(select 1 from private.admin_access where email=address)
    or exists(select 1 from public.profiles where email=address)
    or previous.activated_at is not null
    or (confirmed and previous.initial_digest is null) then
    raise exception 'Correo reservado o existente' using errcode='23505';
  end if;
  if previous.issued_at > now()-interval '1 minute'
    or previous.claimed_at > now()-interval '1 minute'
    or (select count(*) from private.activity where actor=caller and entity='owner_invitations'
        and event='AUTHORIZED' and created_at > now()-interval '1 hour') >= 50 then
    return 'limited';
  end if;
  insert into private.owner_invitations(email,issued_by,initial_digest)
  values(address,caller,key_digest)
  on conflict(email) do update set issued_by=excluded.issued_by, issued_at=now(),
    initial_digest=excluded.initial_digest, attempts=0, window_start=null,
    operation=null, claimed_at=null, password_changed=false;
  insert into private.activity(actor,entity,entity_id,event)
    values (caller, 'owner_invitations', gen_random_uuid(), 'AUTHORIZED');
  return case when confirmed then 'renew' else 'invite' end;
end $$;

create function public.issue_owner_invitation(recipient text, key_digest text)
returns text language sql security invoker set search_path = '' as $$
  select private.issue_owner_invitation(recipient,key_digest)
$$;

-- No se concede un perfil de propietario al pulsar el enlace ni al modificar
-- metadatos o restablecer una contraseña. El primer administrador sigue reservado.
create or replace function private.sync_profile() returns trigger
language plpgsql security definer set search_path='' as $$
declare admin_account boolean;
begin
  if new.email is null or new.email_confirmed_at is null or new.is_anonymous is true then
    update public.profiles set is_admin=false where id=new.id;
    return new;
  end if;
  if exists (select 1 from private.owner_invitations where email=lower(new.email)
             and initial_digest is not null and activated_at is null) then
    return new;
  end if;
  update private.admin_access set user_id=new.id
    where email=lower(new.email) and (user_id is null or user_id=new.id);
  admin_account:=found;
  insert into public.profiles(id,name,email,is_admin)
    values(new.id,coalesce(nullif(left(btrim(new.raw_user_meta_data->>'name'),90),''),
            'Propietario'),lower(new.email),admin_account)
    on conflict (id) do update set email=excluded.email, is_admin=excluded.is_admin;
  return new;
end $$;

create function private.owner_activation_required()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join private.owner_invitations i on i.email=lower(u.email)
    where u.id=auth.uid() and i.initial_digest is not null and i.activated_at is null
  )
$$;
create function public.owner_activation_required()
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.owner_activation_required()
$$;

-- El JWT del enlace, aunque todavía no venza, no abre el portal después del cambio.
-- Auth revoca las sesiones al guardar la contraseña mediante su API administrativa.
create or replace function private.has_confirmed_profile()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    join public.profiles p on p.id=u.id and p.email=lower(u.email)
    left join private.owner_invitations i on i.email=p.email
    where u.id=(select auth.uid()) and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous,false) and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
      and i.initial_digest is null
      and (i.activated_at is null
           or (auth.jwt()->>'iat')::numeric > floor(extract(epoch from i.activated_at)))
  )
$$;
alter policy profile_read on public.profiles using (
  (select private.has_confirmed_profile())
  and (id=(select auth.uid()) or (select private.is_admin()))
);

-- La clave inicial aleatoria solo se almacena como resumen. La función Edge
-- obtiene la identidad de Auth. Nunca se toma el destino del formulario.
create function private.claim_owner_activation(account_id uuid,key_digest text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  ticket private.owner_invitations%rowtype;
  claim_id uuid := gen_random_uuid();
begin
  select i.* into ticket from auth.users u
    join private.owner_invitations i on i.email=lower(u.email)
    where u.id=account_id and u.invited_at is not null and u.email_confirmed_at is not null
      and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until<=now())
      and not exists(select 1 from private.admin_access a where a.email=i.email or a.user_id=u.id)
      and not exists(select 1 from public.profiles p where p.id=u.id)
      and i.activated_at is null and i.initial_digest is not null
    for update of i;
  if not found or ticket.issued_at <= now()-interval '24 hours'
    or ticket.claimed_at > now()-interval '1 minute' then return null; end if;
  if ticket.window_start is null or ticket.window_start <= now()-interval '15 minutes' then
    ticket.window_start := now();
    ticket.attempts := 0;
  end if;
  if ticket.attempts >= 8 then return null; end if;
  if key_digest is distinct from ticket.initial_digest then
    update private.owner_invitations set attempts=ticket.attempts+1,
      window_start=ticket.window_start where email=ticket.email;
    return null;
  end if;
  update private.owner_invitations set operation=claim_id, claimed_at=now(),
    password_changed=false where email=ticket.email;
  return claim_id;
end $$;

-- La confirmación de la contraseña proviene de Auth, no de datos del navegador.
create function private.record_activation_password() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update private.owner_invitations set password_changed=true
    where email=lower(new.email) and activated_at is null and operation is not null
      and claimed_at > now()-interval '1 minute';
  return new;
end $$;
create trigger portal_password_change after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password
                     and coalesce(new.encrypted_password,'') <> '')
  execute function private.record_activation_password();

create function private.finish_owner_activation(account_id uuid,operation_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  address text;
  holder text;
begin
  select lower(u.email),coalesce(nullif(left(btrim(u.raw_user_meta_data->>'name'),90),''),'Propietario')
    into address,holder from auth.users u
    where u.id=account_id and u.invited_at is not null and u.email_confirmed_at is not null
      and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until<=now())
      and not exists(select 1 from private.admin_access a where a.email=lower(u.email) or a.user_id=u.id)
    for share;
  if not found then return false; end if;
  update private.owner_invitations set activated_at=clock_timestamp(), initial_digest=null,
    operation=null, claimed_at=null, password_changed=false, attempts=0, window_start=null
    where email=address and operation=operation_id and password_changed and activated_at is null
      and initial_digest is not null and claimed_at > now()-interval '1 minute';
  if not found then return false; end if;
  insert into public.profiles(id,name,email,is_admin) values(account_id,holder,address,false);
  insert into private.activity(actor,entity,entity_id,event)
    values(account_id,'owner_invitations',account_id,'ACTIVATED');
  return true;
end $$;

create function public.claim_owner_activation(account_id uuid,key_digest text)
returns uuid language sql security invoker set search_path='' as $$
  select private.claim_owner_activation(account_id,key_digest)
$$;
create function public.finish_owner_activation(account_id uuid,operation_id uuid)
returns boolean language sql security invoker set search_path='' as $$
  select private.finish_owner_activation(account_id,operation_id)
$$;

revoke all on function private.issue_owner_invitation(text,text),public.issue_owner_invitation(text,text),
  private.owner_activation_required(),public.owner_activation_required(),
  private.record_activation_password(),private.claim_owner_activation(uuid,text),
  public.claim_owner_activation(uuid,text),private.finish_owner_activation(uuid,uuid),
  public.finish_owner_activation(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.issue_owner_invitation(text,text),public.issue_owner_invitation(text,text),
  private.owner_activation_required(),public.owner_activation_required() to authenticated;
grant execute on function private.claim_owner_activation(uuid,text),public.claim_owner_activation(uuid,text),
  private.finish_owner_activation(uuid,uuid),public.finish_owner_activation(uuid,uuid) to service_role;

-- El enlace estándar puede devolver una sesión en lugar de un TokenHash.
-- Solo una reserva verificada sin contraseña puede usar el alta administrativa.
create function private.reserved_admin_setup()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.users u join private.admin_access a on a.user_id=u.id
    where u.id=auth.uid() and a.email=lower(u.email) and u.email_confirmed_at is not null
      and u.invited_at is not null and coalesce(u.encrypted_password,'')=''
      and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until <= now())
  )
$$;
create function public.reserved_admin_setup()
returns boolean language sql stable security invoker set search_path='' as $$
  select private.reserved_admin_setup()
$$;
revoke all on function private.reserved_admin_setup(), public.reserved_admin_setup()
  from public, anon, authenticated, service_role;
grant execute on function private.reserved_admin_setup(), public.reserved_admin_setup() to authenticated;
