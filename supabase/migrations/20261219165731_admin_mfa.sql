-- Las políticas de lectura, recaudo y altas utilizan esta misma comprobación.
-- El nivel proviene del JWT validado por Supabase, nunca de metadatos del usuario.
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (
      select 1
      from private.admin_access a
      join auth.users u on u.id = a.user_id
      where a.user_id = (select auth.uid())
        and lower(u.email) = a.email
        and u.email_confirmed_at is not null
        and not coalesce(u.is_anonymous, false)
        and u.deleted_at is null
        and (u.banned_until is null or u.banned_until <= now())
    )
$$;
