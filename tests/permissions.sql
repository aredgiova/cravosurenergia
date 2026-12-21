-- Prueba funcional posterior a las migraciones de supabase/migrations.
-- Ejecute todo el archivo como postgres en el editor SQL de un proyecto de prueba.
-- ROLLBACK descarta las filas. La secuencia de auditoría puede avanzar.
-- Un fallo interrumpe el bloque y revierte sus cambios. Si la sesión queda
-- en una transacción abortada, ejecute ROLLBACK antes de volver a intentarlo.
begin;

do $test$
declare
  admin_id uuid := gen_random_uuid();
  admin_email text := 'admin-' || admin_id || '@example.invalid';
  admin_claims jsonb := jsonb_build_object('sub', admin_id, 'role', 'authenticated');
  admin_mfa jsonb := admin_claims || '{"aal":"aal2"}'::jsonb;
  admin_basic jsonb := admin_claims || '{"aal":"aal1"}'::jsonb;
  owners uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  owner_emails text[] := array['a-' || owners[1] || '@example.invalid', 'b-' || owners[2] || '@example.invalid'];
  key_digests text[] := array[repeat('a', 64), repeat('b', 64)];
  activation_id uuid;
  unknown_email text := 'externo-' || admin_id || '@example.invalid';
  lot_ids uuid[] := array[]::uuid[];
  payment_ids uuid[] := array[]::uuid[];
  new_id uuid;
  notice_id uuid;
  prefix text := 'PR-' || upper(left(replace(admin_id::text, '-', ''), 20));
  literal_title text := $title$Avance de la calle D'Angelo y del sector "El Río"$title$;
  literal_body text := $body$Revisión de iluminación (A & B), 25 % de la vía. ¡Gracias!$body$;
  today date := (now() at time zone 'America/Bogota')::date;
  i int;
  other int;
  relation_name text;
begin
  -- El plan de prueba es ficticio. El ensayo tampoco reemplaza un plan ya cargado.
  insert into public.project_terms(id, initial, installment, installments)
    values (1, 36000, 7300, 3) on conflict (id) do nothing;
  begin
    insert into public.project_terms(id, initial, installment, installments)
      values (2, 10000, 1700, 5);
    raise exception 'Se permitió más de un plan para el proyecto';
  exception when check_violation then null;
  end;
  insert into public.project_updates(title, body, stage)
    values ('Aviso interno de prueba', literal_body, 0) returning id into notice_id;

  -- El alta pública falla aunque un cliente declare ser administrador.
  begin
    insert into auth.users (id, aud, role, email, raw_user_meta_data, is_anonymous)
    values (gen_random_uuid(), 'authenticated', 'authenticated', unknown_email, '{"is_admin":true}', false);
    raise exception 'Se admitió un correo sin autorización';
  exception when insufficient_privilege then null;
  end;

  -- La reserva tampoco basta. Una invitación debe estar completa al cerrar la transacción.
  insert into private.admin_access (email) values (admin_email);
  begin
    insert into auth.users (id, aud, role, email, raw_user_meta_data, is_anonymous)
    values (admin_id, 'authenticated', 'authenticated', admin_email, '{}', false);
    set constraints auth.portal_invitation_only immediate;
    raise exception 'La dirección reservada se pudo registrar sin invitación';
  exception when insufficient_privilege then null;
  end;

  -- Auth asigna invited_at en un segundo paso dentro de la misma transacción.
  insert into auth.users (id, aud, role, email, raw_user_meta_data, is_anonymous)
  values (admin_id, 'authenticated', 'authenticated', admin_email, '{}', false);
  update auth.users set invited_at = now() where id = admin_id;
  set constraints auth.portal_invitation_only immediate;
  set constraints auth.portal_invitation_only deferred;
  if exists (select 1 from private.admin_access where email = admin_email and user_id is not null)
     or exists (select 1 from public.profiles where id = admin_id) then
    raise exception 'Un correo administrativo sin verificar quedó vinculado';
  end if;

  -- La sesión se simula con los mismos roles SQL y datos de identidad que usa auth.uid().
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', admin_mfa::text, true);
  set local role authenticated;
  if auth.uid() is distinct from admin_id or private.is_admin()
     or exists (select 1 from public.project_terms)
     or exists (select 1 from public.project_updates) then
    raise exception 'Se esperaba una sesión sin privilegios antes de confirmar el correo';
  end if;
  begin
    perform public.issue_owner_invitation(unknown_email, key_digests[1]);
    raise exception 'Se autorizó una invitación desde una cuenta no confirmada';
  exception when insufficient_privilege then null;
  end;
  reset role;

  update auth.users set email_confirmed_at = now() where id = admin_id;
  if not exists (select 1 from private.admin_access where email = admin_email and user_id = admin_id)
     or not exists (select 1 from public.profiles where id = admin_id and is_admin) then
    raise exception 'No se crearon los permisos administrativos tras la verificación';
  end if;

  -- La confirmación por sí sola no permite leer datos si falta el perfil del titular.
  delete from public.profiles where id = admin_id;
  set local role authenticated;
  if exists (select 1 from public.project_terms) or exists (select 1 from public.project_updates) then
    raise exception 'Una cuenta confirmada sin perfil obtuvo información del proyecto';
  end if;
  reset role;
  update auth.users set email_confirmed_at = now() where id = admin_id;

  -- Sin segundo factor se conserva el perfil propio, pero no se permiten altas.
  perform set_config('request.jwt.claims', admin_claims::text, true);
  set local role authenticated;
  if private.is_admin() is not false then
    raise exception 'Se permitió acceso administrativo sin nivel de autenticación';
  end if;
  perform set_config('request.jwt.claims', admin_basic::text, true);
  if private.is_admin() is not false
     or not exists (select 1 from public.profiles where id = admin_id and is_admin) then
    raise exception 'La sesión de primer factor debe acceder solo a su perfil';
  end if;
  begin
    perform public.issue_owner_invitation(unknown_email, key_digests[1]);
    raise exception 'Se autorizó una invitación sin segundo factor';
  exception when insufficient_privilege then null;
  end;

  -- El administrador con segundo factor usa los permisos reales de authenticated.
  perform set_config('request.jwt.claims', admin_mfa::text, true);
  if not private.is_admin() then raise exception 'No se reconoció la cuenta administradora'; end if;
  if not exists (select 1 from public.project_terms where id = 1)
     or not exists (select 1 from public.project_updates where id = notice_id) then
    raise exception 'El administrador no puede leer la información del proyecto';
  end if;
  begin
    update public.project_terms set initial = 999 where id = 1;
    raise exception 'Se permitió al administrador modificar las condiciones desde el cliente';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.issue_owner_invitation(admin_email, key_digests[1]);
    raise exception 'Se pudo invitar a un administrador como propietario';
  exception when unique_violation then null;
  end;
  begin
    perform public.issue_owner_invitation('correo sin dominio', key_digests[1]);
    raise exception 'Se aceptó un destinatario sin dominio';
  exception when invalid_parameter_value then null;
  end;
  for i in 1..2 loop
    if public.issue_owner_invitation(upper(owner_emails[i]), key_digests[i]) is distinct from 'invite' then
      raise exception 'El administrador no pudo autorizar al propietario %', i;
    end if;
    if public.issue_owner_invitation(owner_emails[i], repeat('c', 64)) is distinct from 'limited' then
      raise exception 'Faltó limitar los reenvíos inmediatos';
    end if;
  end loop;
  reset role;
  if (select count(*) from private.activity where actor=admin_id and entity='owner_invitations'
      and event='AUTHORIZED') <> 2 then
    raise exception 'La auditoría no refleja las autorizaciones de invitación';
  end if;

  -- Una autorización caducada tampoco permite iniciar un alta.
  set local role authenticated;
  if public.issue_owner_invitation(unknown_email, repeat('d', 64)) is distinct from 'invite' then
    raise exception 'No se preparó la autorización de prueba';
  end if;
  reset role;
  update private.owner_invitations set issued_at = now() - interval '1 day' where email = unknown_email;
  begin
    insert into auth.users (id, aud, role, email, invited_at, raw_user_meta_data, is_anonymous)
    values (gen_random_uuid(), 'authenticated', 'authenticated', unknown_email, now(), '{}', false);
    raise exception 'Se admitió una autorización caducada';
  exception when insufficient_privilege then null;
  end;
  delete from private.owner_invitations where email = unknown_email;

  begin
    insert into auth.users (id, aud, role, email, raw_user_meta_data, is_anonymous)
    values (owners[1], 'authenticated', 'authenticated', owner_emails[1], '{}', false);
    set constraints auth.portal_invitation_only immediate;
    raise exception 'El propietario pudo crear su cuenta sin la invitación de Auth';
  exception when insufficient_privilege then null;
  end;
  for i in 1..2 loop
    insert into auth.users (id, aud, role, email, raw_user_meta_data, is_anonymous)
    values (owners[i], 'authenticated', 'authenticated', owner_emails[i], '{"is_admin":true}', false);
    update auth.users set invited_at = now() where id = owners[i];
  end loop;
  set constraints auth.portal_invitation_only immediate;
  if exists (select 1 from public.profiles where id = any(owners)) then
    raise exception 'Se habilitó el perfil antes de verificar al invitado';
  end if;
  update auth.users set email_confirmed_at = now() where id = any(owners);
  if exists (select 1 from public.profiles where id = any(owners)) then
    raise exception 'Confirmar el correo habilitó el perfil sin cambiar la clave inicial';
  end if;
  for i in 1..2 loop
    set local role service_role;
    activation_id := public.claim_owner_activation(owners[i], key_digests[i]);
    reset role;
    update auth.users set encrypted_password = gen_random_uuid()::text where id = owners[i];
    set local role service_role;
    if activation_id is null or public.finish_owner_activation(owners[i], activation_id) is not true then
      raise exception 'No se completó el cambio de clave del propietario %', i;
    end if;
    reset role;
  end loop;
  if (select count(*) from public.profiles where id = any(owners) and not is_admin) <> 2 then
    raise exception 'No se crearon los propietarios sin privilegios al activar';
  end if;
  set local role authenticated;
  if (select count(*) from public.profiles where id = any(owners)) <> 2 then
    raise exception 'El administrador no puede consultar a los propietarios';
  end if;
  begin
    perform public.issue_owner_invitation(owner_emails[1], repeat('c', 64));
    raise exception 'Se pudo volver a invitar a una cuenta ya activa';
  exception when unique_violation then null;
  end;
  for i in 1..2 loop
    insert into public.lots (code, owner_id) values (prefix || '-' || i, owners[i])
      returning id into new_id;
    lot_ids[i] := new_id;
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lot_ids[i], today, 7300, prefix || '-' || i)
      returning id into new_id;
    payment_ids[i] := new_id;
  end loop;
  if (select count(*) from public.payments where id = any(payment_ids) and status = 'pending') <> 2 then
    raise exception 'Los abonos deben comenzar en revisión';
  end if;
  -- Los caracteres de puntuación, comillas y signos se conservan como datos.
  insert into public.project_updates (title, body, stage)
    values (literal_title, literal_body, 0)
    returning id into notice_id;

  update public.payments set status = 'confirmed' where id = payment_ids[1];
  if not exists (select 1 from public.payments where id = payment_ids[1] and status = 'confirmed') then
    raise exception 'No se confirmó el primer abono';
  end if;
  begin
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lot_ids[2], today, 7300, lower(prefix) || '-1');
    raise exception 'Se aceptó la misma referencia activa en otro lote cambiando las mayúsculas';
  exception when unique_violation then null;
  end;
  begin
    insert into public.lots (code, owner_id) values (prefix || '-1', owners[2]);
    raise exception 'Se aceptó un código de lote duplicado';
  exception when unique_violation then null;
  end;
  reset role;

  -- Una sesión administrativa sin segundo factor no accede a datos de otros titulares.
  perform set_config('request.jwt.claims', admin_basic::text, true);
  set local role authenticated;
  if exists (select 1 from public.profiles where id = any(owners))
     or exists (select 1 from public.lots where id = any(lot_ids))
     or exists (select 1 from public.payments where id = any(payment_ids)) then
    raise exception 'Se obtuvo información privada de terceros sin segundo factor';
  end if;
  begin
    insert into public.lots (code, owner_id) values (prefix || '-MFA', owners[1]);
    raise exception 'Se asignó un lote sin segundo factor';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lot_ids[1], today, 7300, prefix || '-MFA');
    raise exception 'Se registró un abono sin segundo factor';
  exception when insufficient_privilege then null;
  end;
  update public.payments set status = 'confirmed' where id = payment_ids[2];
  if found then raise exception 'Se confirmó un abono sin segundo factor'; end if;
  begin
    insert into public.project_updates (title, body, stage) values (literal_title, literal_body, 1);
    raise exception 'Se publicó un avance sin segundo factor';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Cada propietario ve exclusivamente sus datos, con uno o dos factores.
  for i in 1..2 loop
    other := 3 - i;
    perform set_config('request.jwt.claim.sub', owners[i]::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object(
      'sub', owners[i], 'role', 'authenticated', 'aal', case when i = 1 then 'aal1' else 'aal2' end,
      'iat', extract(epoch from clock_timestamp())::bigint + 10
    )::text, true);
    set local role authenticated;
    if auth.uid() is distinct from owners[i] or private.is_admin()
       or not exists (select 1 from public.profiles where id = owners[i])
       or not exists (select 1 from public.lots where id = lot_ids[i])
       or not exists (select 1 from public.payments where id = payment_ids[i])
       or exists (select 1 from public.profiles where id in (admin_id, owners[other]))
       or exists (select 1 from public.lots where id = lot_ids[other])
       or exists (select 1 from public.payments where id = payment_ids[other]) then
      raise exception 'Aislamiento de lectura incorrecto para el propietario %', i;
    end if;
    if not exists (select 1 from public.project_terms where id = 1)
       or not exists (select 1 from public.project_updates
                      where id = notice_id and title = literal_title and body = literal_body) then
      raise exception 'El titular % no pudo consultar las condiciones o el comunicado literal', i;
    end if;
    if has_table_privilege(current_user, 'public.project_terms', 'INSERT, UPDATE, DELETE, TRUNCATE')
       or has_any_column_privilege(current_user, 'public.project_terms', 'INSERT, UPDATE') then
      raise exception 'El titular % recibió permisos para alterar las condiciones', i;
    end if;
    begin
      perform public.issue_owner_invitation(unknown_email, key_digests[1]);
      raise exception 'Un propietario pudo invitar a otra persona';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into private.owner_invitations (email, issued_by) values (unknown_email, owners[i]);
      raise exception 'Un propietario pudo escribir directamente en la lista de invitaciones';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.lots (code, owner_id) values (prefix || '-X', owners[i]);
      raise exception 'Un propietario pudo asignarse un lote';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.profiles set is_admin = true where id = owners[i];
      if found then raise exception 'Un propietario pudo cambiar su rol'; end if;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into private.admin_access (email, user_id)
        values ('titular-' || owners[i] || '@example.invalid', owners[i]);
      raise exception 'Un propietario pudo editar la lista de administradores';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.project_updates (title, body, stage)
        values ('Aviso sin permiso', 'Comunicado ficticio de prueba.', 1);
      raise exception 'Un propietario pudo publicar un avance';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.payments (lot_id, paid_on, amount, reference)
        values (lot_ids[i], today, 7300, prefix || '-PROPIO');
      raise exception 'Un propietario pudo registrar su propio abono';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.payments (lot_id, paid_on, amount, reference)
        values (lot_ids[other], today, 7300, prefix || '-X');
      raise exception 'Un propietario pudo registrar abonos para otro usuario';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.profiles set name = 'Nombre de prueba' where id = owners[other];
      if found then raise exception 'Un propietario pudo editar el perfil de otro usuario'; end if;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.payments set status = 'void' where id = any(payment_ids);
      if found then raise exception 'Un propietario pudo anular un abono propio o ajeno'; end if;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;

  -- Sin autenticación tampoco se pueden consultar los avisos ni las condiciones.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  if auth.uid() is not null then raise exception 'La sesión anónima conserva una identidad'; end if;
  begin
    perform public.issue_owner_invitation(unknown_email, key_digests[1]);
    raise exception 'Una sesión anónima pudo invitar a otra persona';
  exception when insufficient_privilege then null;
  end;
  foreach relation_name in array array['profiles','lots','payments','project_updates','project_terms'] loop
    begin
      execute format('select 1 from public.%I limit 0', relation_name);
      raise exception 'El rol anónimo obtuvo permisos de lectura en %', relation_name;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lot_ids[1], today, 7300, prefix || '-ANON');
    raise exception 'El rol anónimo pudo registrar un pago';
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', admin_mfa::text, true);
  set local role authenticated;
  if not exists (select 1 from public.payments where id = payment_ids[1] and status = 'confirmed')
     or not exists (select 1 from public.payments where id = payment_ids[2] and status = 'pending') then
    raise exception 'Una operación no autorizada alteró los pagos';
  end if;
  update public.payments set status = 'void' where id = payment_ids[1];
  begin
    update public.payments set status = 'confirmed' where id = payment_ids[1];
    if found then raise exception 'Se reabrió un pago anulado'; end if;
  exception when check_violation then null;
  end;
  if not exists (select 1 from public.payments where id = payment_ids[1] and status = 'void') then
    raise exception 'La anulación no quedó en firme';
  end if;
  reset role;

  if (select count(distinct event) from private.activity where actor = admin_id and entity = 'payments'
        and entity_id = payment_ids[1] and event in ('pending','confirmed','void')) <> 3 then
    raise exception 'La auditoría no refleja el ciclo del abono';
  end if;

  -- Tanto una cuenta de propietario como una administrativa conservan su correo autorizado.
  begin
    update auth.users set email = unknown_email where id = owners[1];
    raise exception 'Un propietario pudo sustituir su correo de acceso';
  exception when insufficient_privilege then null;
  end;
  begin
    update auth.users set email = unknown_email where id = admin_id;
    raise exception 'Una cuenta administradora pudo cambiar de correo';
  exception when insufficient_privilege then null;
  end;
  -- Una suspensión bloquea los privilegios incluso con segundo factor.
  update auth.users set banned_until = now() + interval '1 day' where id = admin_id;
  set local role authenticated;
  if private.is_admin() is not false or exists (select 1 from public.lots where id = any(lot_ids)) then
    raise exception 'Una cuenta suspendida conservó los permisos de administración';
  end if;
  if exists (select 1 from public.project_terms) or exists (select 1 from public.project_updates) then
    raise exception 'Una cuenta suspendida conservó el acceso a los datos comunes del proyecto';
  end if;
  reset role;
  update auth.users set banned_until = now() - interval '1 minute' where id = admin_id;
  set local role authenticated;
  if private.is_admin() is not true then raise exception 'La suspensión vencida sigue activa'; end if;
  reset role;
  -- La pérdida de la autorización se aplica incluso a una sesión previa.
  delete from private.admin_access where user_id = admin_id;
  set local role authenticated;
  if private.is_admin() or exists (select 1 from public.lots where id = any(lot_ids)) then
    raise exception 'La sesión conservó el acceso administrativo tras revocar el permiso';
  end if;
  reset role;
end;
$test$;

select 'Pruebas de permisos y recaudo superadas' as resultado;
rollback;
