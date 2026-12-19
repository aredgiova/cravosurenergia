-- El buzón se consulta desde el panel administrativo con segundo factor.
create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  email text not null check (char_length(email) <= 254 and email = lower(btrim(email))),
  topic text not null check (topic in ('solar','baja','media','alumbrado','castellana','empresa','otro')),
  message text not null check (char_length(message) between 10 and 2000),
  created_at timestamptz not null default now(),
  handled boolean not null default false,
  consent_version text not null check (consent_version = '1'),
  consented_at timestamptz not null
);
create index contact_messages_created_at_idx on public.contact_messages (created_at desc);
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from public, anon, authenticated, service_role;
grant select, update (handled) on public.contact_messages to authenticated;
create policy contact_read_admin on public.contact_messages for select to authenticated
  using ((select private.is_admin()) and (select private.has_confirmed_profile()));
create policy contact_handle_admin on public.contact_messages for update to authenticated
  using ((select private.is_admin()) and (select private.has_confirmed_profile()))
  with check ((select private.is_admin()) and (select private.has_confirmed_profile()));

-- Sin IP, correo, contenido ni identificador del mensaje en la tabla de límites.
create table private.contact_limits (
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
alter table private.contact_limits enable row level security;
revoke all on private.contact_limits from public, anon, authenticated, service_role;

create function private.submit_contact_message(
  p_name text, p_email text, p_topic text, p_message text, p_consent boolean, p_source text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  sender_name text := btrim(coalesce(p_name, ''), E' \t\n\r');
  address text := lower(btrim(coalesce(p_email, '')));
  body text := btrim(coalesce(p_message, ''), E' \t\n\r');
  origin_hash text := lower(coalesce(p_source, ''));
  submitted_at timestamptz;
begin
  if p_consent is not true
     or char_length(sender_name) not between 2 and 100 or sender_name ~ '[[:cntrl:]]'
     or char_length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     or p_topic is null or p_topic not in ('solar','baja','media','alumbrado','castellana','empresa','otro')
     or char_length(body) not between 10 and 2000
     or origin_hash !~ '^[0-9a-f]{64}$' then
    return 'invalid';
  end if;

  -- Serializar la comprobación y el alta, incluso entre orígenes distintos.
  lock table private.contact_limits in exclusive mode;
  submitted_at := clock_timestamp();
  delete from private.contact_limits where expires_at <= submitted_at;
  if (select count(*) from private.contact_limits where source_hash = origin_hash) >= 8
     or (select count(*) from public.contact_messages
         where created_at > submitted_at - interval '15 minutes' and email = address) >= 3
     or (select count(*) from public.contact_messages
         where created_at > submitted_at - interval '1 hour') >= 120
     or exists (select 1 from public.contact_messages
                where created_at > submitted_at - interval '1 minute'
                  and email = address and name = sender_name and topic = p_topic and message = body) then
    return 'limited';
  end if;

  insert into private.contact_limits (source_hash, expires_at)
    values (origin_hash, submitted_at + interval '15 minutes');
  insert into public.contact_messages (name, email, topic, message, created_at, consent_version, consented_at)
    values (sender_name, address, p_topic, body, submitted_at, '1', submitted_at);
  return 'ok';
end $$;

-- La función pública se ejecuta con los permisos de quien la llama.
create function public.submit_contact_message(
  p_name text, p_email text, p_topic text, p_message text, p_consent boolean, p_source text
) returns text language sql security invoker set search_path = '' as $$
  select private.submit_contact_message(p_name, p_email, p_topic, p_message, p_consent, p_source)
$$;
revoke all on function private.submit_contact_message(text,text,text,text,boolean,text),
  public.submit_contact_message(text,text,text,text,boolean,text) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.submit_contact_message(text,text,text,text,boolean,text),
  public.submit_contact_message(text,text,text,text,boolean,text) to service_role;
