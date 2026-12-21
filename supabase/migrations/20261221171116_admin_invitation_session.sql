-- GoTrue escribe una contraseña aleatoria al consumir la invitación, antes de
-- confirmar el correo. Solo un cambio posterior cierra el alta administrativa.
alter table private.admin_access
  add column setup_closed boolean not null default false;

-- Las reservas ya vinculadas mantienen su acceso normal y pueden usar recuperación.
-- Ninguna sesión anterior a esta migración vuelve a abrir el alta.
update private.admin_access set setup_closed=true where user_id is not null;

create function private.close_admin_setup()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update private.admin_access set setup_closed=true where user_id=new.id and not setup_closed;
  return new;
end $$;
revoke all on function private.close_admin_setup() from public,anon,authenticated,service_role;
create trigger portal_close_admin_setup after update of encrypted_password on auth.users
  for each row when (old.email_confirmed_at is not null
                     and old.encrypted_password is distinct from new.encrypted_password
                     and coalesce(new.encrypted_password,'') <> '')
  execute function private.close_admin_setup();

-- Verificar el método y la hora de la sesión original contra los datos de Auth.
-- Mantener los permisos de la función pública y de la función privada existentes.
create or replace function private.reserved_admin_setup()
returns boolean language sql stable security definer set search_path='' as $$
  with token as (select auth.jwt() as claims)
  select exists (
    select 1 from auth.users u
    join private.admin_access a on a.user_id=u.id and a.email=lower(u.email)
    join auth.sessions s on s.user_id=u.id
    cross join token
    where u.id=auth.uid() and not a.setup_closed
      and u.invited_at is not null and u.invited_at <= u.email_confirmed_at
      and u.email_confirmed_at between now()-interval '1 hour' and now()
      and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified')
      and claims->>'aal'='aal1'
      and claims->>'session_id'=s.id::text
      and s.created_at between u.email_confirmed_at-interval '10 seconds'
                           and u.email_confirmed_at+interval '10 seconds'
      and claims #>> '{amr,0,method}'='otp' and claims #> '{amr,1}' is null
      and case when claims #>> '{amr,0,timestamp}' ~ '^[0-9]{1,12}$'
               then abs((claims #>> '{amr,0,timestamp}')::numeric
                        - extract(epoch from u.email_confirmed_at)) <= 10
               else false end
  )
$$;
