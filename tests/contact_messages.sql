-- Solo en una base local de pruebas con las migraciones aplicadas y el buzón vacío.
-- Todas las identidades y consultas son ficticias. No se envían correos.
begin;

do $test$
declare
  administrator uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  admin_email text := administrator || '@example.invalid';
  owner_email text := owner_id || '@example.invalid';
  activation_id uuid;
  initial_digest text := repeat('c', 64);
  contact_id uuid;
  sender text := $name$Andrea D'Ávila$name$;
  body text := $message$¿Me cuentan sobre el plan "Luz & Sol"?$message$;
  origin_hash text := repeat('a',64);
  another_hash text := repeat('b',64);
  topic_name text;
  idx int;
  result text;
  sample record;
begin
  if exists (select 1 from public.contact_messages) or exists (select 1 from private.contact_limits) then
    raise exception 'Use una base de pruebas con el buzón vacío';
  end if;

  set local role service_role;
  for sample in select * from (values
    ('A',owner_email,'otro',body,true,origin_hash),
    (repeat('n',101),owner_email,'otro',body,true,origin_hash),
    (sender,'sin dominio','otro',body,true,origin_hash),
    (sender,repeat('e',250) || '@example.invalid','otro',body,true,origin_hash),
    (sender,owner_email,'desconocido',body,true,origin_hash),
    (sender,owner_email,'otro','breve',true,origin_hash),
    (sender,owner_email,'otro',repeat('a',2001),true,origin_hash),
    (sender,owner_email,'otro',body,null,origin_hash),
    (sender,owner_email,'otro',body,false,origin_hash),
    (sender,owner_email,'otro',body,true,'origen sin resumir'),
    (sender,owner_email,'otro',body,true,null)
  ) as samples(n,e,t,m,c,s) loop
    if public.submit_contact_message(sample.n,sample.e,sample.t,sample.m,sample.c,sample.s)
       is distinct from 'invalid' then
      raise exception 'Se aceptaron datos de contacto inválidos';
    end if;
  end loop;
  if public.submit_contact_message(sender, upper(owner_email), 'solar', body, true, origin_hash)
      is distinct from 'ok' then
    raise exception 'Se rechazó la consulta válida';
  end if;
  if public.submit_contact_message(sender, owner_email, 'solar', body, true, another_hash)
      is distinct from 'limited' then
    raise exception 'Se duplicó la consulta en menos de un minuto';
  end if;
  if has_table_privilege(current_user, 'public.contact_messages', 'INSERT, UPDATE, DELETE, SELECT') then
    raise exception 'El servicio obtuvo acceso directo al buzón';
  end if;
  reset role;

  select id into strict contact_id from public.contact_messages
    where name = sender and email = owner_email and message = body and topic = 'solar'
      and handled is false and consent_version = '1' and consented_at = created_at;
  if (select count(*) from private.contact_limits) <> 1
     or (select count(*) from public.contact_messages) <> 1 then
    raise exception 'Se guardó o contabilizó un envío rechazado';
  end if;

  -- Un visitante no ve el buzón ni puede saltarse la función de servidor.
  set local role anon;
  begin
    perform 1 from public.contact_messages;
    raise exception 'Una visita anónima leyó el buzón';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.submit_contact_message(sender, owner_email, 'otro', body, true, origin_hash);
    raise exception 'Una visita anónima invocó directamente la RPC';
  exception when insufficient_privilege then null;
  end;
  reset role;

  insert into private.admin_access(email) values (admin_email);
  insert into auth.users(id, aud, role, email, invited_at, email_confirmed_at, is_anonymous)
    values (administrator,'authenticated','authenticated',admin_email,now(),now(),false);
  perform set_config('request.jwt.claim.sub', administrator::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',administrator,'role','authenticated','aal','aal2')::text,true);
  set local role authenticated;
  if public.issue_owner_invitation(owner_email, initial_digest) is distinct from 'invite' then
    raise exception 'Falló la invitación';
  end if;
  if not exists (select 1 from public.contact_messages where id = contact_id) then
    raise exception 'El administrador con segundo factor no ve el buzón';
  end if;
  update public.contact_messages set handled = true where id = contact_id;
  if not found then raise exception 'No se pudo marcar como atendido'; end if;
  begin
    update public.contact_messages set message = 'Otro contenido' where id = contact_id;
    raise exception 'El administrador modificó el contenido original';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege(current_user, 'public.contact_messages', 'INSERT, DELETE, TRUNCATE')
     or has_any_column_privilege(current_user, 'public.contact_messages', 'INSERT')
     or has_table_privilege(current_user, 'private.contact_limits', 'SELECT') then
    raise exception 'Permisos de escritura o lectura privada no previstos';
  end if;
  begin
    perform public.submit_contact_message(sender, owner_email, 'otro', body, true, origin_hash);
    raise exception 'Un administrador invocó directamente la RPC';
  exception when insufficient_privilege then null;
  end;
  reset role;

  insert into auth.users(id, aud, role, email, invited_at, email_confirmed_at, is_anonymous)
    values (owner_id,'authenticated','authenticated',owner_email,now(),now(),false);
  set constraints auth.portal_invitation_only immediate;
  set local role service_role;
  activation_id := public.claim_owner_activation(owner_id, initial_digest);
  reset role;
  update auth.users set encrypted_password = gen_random_uuid()::text where id = owner_id;
  set local role service_role;
  if activation_id is null or public.finish_owner_activation(owner_id, activation_id) is not true then
    raise exception 'Falló la activación de la cuenta';
  end if;
  reset role;
  -- AAL1 de administrador y AAL2 de titular no pueden ni leer ni marcar mensajes.
  for sample in select * from (values (administrator,'aal1'), (owner_id,'aal2')) as accounts(uid,aal) loop
    perform set_config('request.jwt.claim.sub', sample.uid::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object(
      'sub', sample.uid, 'role', 'authenticated', 'aal', sample.aal,
      'iat', extract(epoch from clock_timestamp())::bigint + 10
    )::text, true);
    set local role authenticated;
    if not exists (select 1 from public.profiles where id = sample.uid) then
      raise exception 'Se esperaba una cuenta activa al probar el aislamiento del buzón';
    end if;
    if exists (select 1 from public.contact_messages) then raise exception 'Lectura sin autorización'; end if;
    update public.contact_messages set handled = false where id = contact_id;
    if found then raise exception 'Cambio de estado sin autorización'; end if;
    reset role;
  end loop;
  if not exists (select 1 from public.contact_messages where id=contact_id and handled and message=body) then
    raise exception 'Se alteró la consulta original';
  end if;

  -- Una vez pasado el minuto se permite la misma consulta hasta tres envíos por correo.
  update public.contact_messages set created_at = now() - interval '2 minutes' where id = contact_id;
  set local role service_role;
  if public.submit_contact_message(sender, owner_email,'solar',body,true,another_hash) is distinct from 'ok'
     or public.submit_contact_message(sender, owner_email,'baja',body,true,another_hash) is distinct from 'ok' then
    raise exception 'Se impidió el segundo o tercer envío válido';
  end if;
  if public.submit_contact_message(sender, upper(owner_email),'media',body,true,origin_hash)
      is distinct from 'limited' then
    raise exception 'Falló el límite por correo';
  end if;
  reset role;

  -- Se simula el vencimiento sin esperas ni cambios de configuración.
  update public.contact_messages set created_at = now() - interval '16 minutes' where email=owner_email;
  update private.contact_limits set expires_at = now() - interval '1 minute';
  set local role service_role;
  if public.submit_contact_message(sender, owner_email,'media',body,true,origin_hash) is distinct from 'ok' then
    raise exception 'El correo no se liberó al vencer la ventana';
  end if;
  reset role;
  if (select count(*) from private.contact_limits) <> 1 then raise exception 'No se purgaron los límites vencidos'; end if;
  set local role service_role;
  for idx in 2..9 loop
    topic_name := (array['solar','baja','media','alumbrado','castellana','empresa','otro'])[(idx-2)%7+1];
    result := public.submit_contact_message(sender, idx || '@example.invalid', topic_name, body, true, origin_hash);
    if result is distinct from (case when idx <= 8 then 'ok' else 'limited' end) then
      raise exception 'Falló el límite por origen en el envío %', idx;
    end if;
  end loop;
  -- Ya hay 11 consultas aceptadas en esta hora.
  for idx in 12..121 loop
    result := public.submit_contact_message(sender, idx || '@example.invalid', 'otro', body, true, lpad(to_hex(idx),64,'0'));
    if result is distinct from (case when idx <= 120 then 'ok' else 'limited' end) then
      raise exception 'Falló el límite global en el envío %', idx;
    end if;
  end loop;
  reset role;
  if (select count(*) from public.contact_messages) <> 120 then raise exception 'Recuento de envíos incorrecto'; end if;
  update public.contact_messages set created_at = now() - interval '61 minutes' where id = contact_id;
  set local role service_role;
  if public.submit_contact_message(sender, 'ultimo@example.invalid','otro',body,true,another_hash) is distinct from 'ok' then
    raise exception 'No venció el límite global';
  end if;
  reset role;
end;
$test$;
select 'Pruebas de consultas, privacidad y límites superadas' as resultado;
rollback;
