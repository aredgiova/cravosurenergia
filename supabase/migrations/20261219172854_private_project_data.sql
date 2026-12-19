-- Solo una cuenta verificada y vigente con perfil propio accede a los datos comunes.
create function private.has_confirmed_profile()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id and p.email = lower(u.email)
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false)
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
  )
$$;
revoke all on function private.has_confirmed_profile() from public, anon, authenticated;
grant execute on function private.has_confirmed_profile() to authenticated;

revoke all on public.project_updates from public, anon;
drop policy news_public on public.project_updates;
create policy news_member on public.project_updates for select to authenticated
  using ((select private.has_confirmed_profile()));
alter policy news_admin on public.project_updates
  with check ((select private.is_admin()) and (select private.has_confirmed_profile()));

-- El operador carga el único plan fuera del repositorio.
create table public.project_terms (
  id integer primary key default 1 check (id = 1),
  initial integer not null check (initial > 0),
  installment integer not null check (installment > 0),
  installments integer not null check (installments between 1 and 1200)
);
alter table public.project_terms enable row level security;
revoke all on public.project_terms from public, anon, authenticated;
grant select on public.project_terms to authenticated;
create policy terms_member on public.project_terms for select to authenticated
  using ((select private.has_confirmed_profile()));
