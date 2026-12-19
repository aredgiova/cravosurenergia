-- Prueba funcional posterior a la migración 202612150001_portal.sql.
-- Ejecute todo el archivo como postgres en el editor SQL de un proyecto de prueba.
-- ROLLBACK descarta las filas. La secuencia de auditoría puede avanzar.
-- Un fallo interrumpe el bloque y revierte sus cambios. Si la sesión queda
-- en una transacción abortada, ejecute ROLLBACK antes de volver a intentarlo.
begin;

do $test$
declare
  admin_id uuid := gen_random_uuid();
  admin_email text := 'admin-' || admin_id || '@example.invalid';
  owners uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  lot_ids uuid[] := array[]::uuid[];
  payment_ids uuid[] := array[]::uuid[];
  new_id uuid;
  notice_id uuid;
  prefix text := 'PR-' || upper(left(replace(admin_id::text, '-', ''), 20));
  today date := (now() at time zone 'America/Bogota')::date;
  i int;
  other int;
  relation_name text;
begin
  -- Ningún correo sin verificar puede crear un perfil o activar el acceso administrativo.
  insert into private.admin_access (email) values (admin_email);
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_user_meta_data, is_anonymous)
  values
    (admin_id, 'authenticated', 'authenticated', admin_email, null, '{}', false),
    (owners[1], 'authenticated', 'authenticated', 'a-' || owners[1] || '@example.invalid', null, '{}', false),
    (owners[2], 'authenticated', 'authenticated', 'b-' || owners[2] || '@example.invalid', now(), '{}', false);

  if exists (select 1 from private.admin_access where email = admin_email and user_id is not null)
     or exists (select 1 from public.profiles where id in (admin_id, owners[1])) then
    raise exception 'Un correo sin verificar quedó vinculado';
  end if;

  -- La sesión se simula con los mismos roles SQL y datos de identidad que usa auth.uid().
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if auth.uid() is distinct from admin_id or private.is_admin() then
    raise exception 'Se esperaba una sesión sin privilegios antes de confirmar el correo';
  end if;
  reset role;

  update auth.users set email_confirmed_at = now() where id in (admin_id, owners[1]);
  if not exists (select 1 from private.admin_access where email = admin_email and user_id = admin_id)
     or not exists (select 1 from public.profiles where id = admin_id and email = admin_email and is_admin)
     or (select count(*) from public.profiles where id = any(owners) and not is_admin) <> 2 then
    raise exception 'No se crearon los perfiles y permisos esperados tras la verificación';
  end if;

  -- El administrador usa los permisos reales de authenticated, sin privilegios de postgres.
  set local role authenticated;
  if not private.is_admin() or (select count(*) from public.profiles where id = any(owners)) <> 2 then
    raise exception 'El administrador no puede consultar a los propietarios';
  end if;
  for i in 1..2 loop
    insert into public.lots (code, owner_id) values (prefix || '-' || i, owners[i])
      returning id into new_id;
    lot_ids[i] := new_id;
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lot_ids[i], today, 700000, prefix || '-' || i)
      returning id into new_id;
    payment_ids[i] := new_id;
  end loop;
  if (select count(*) from public.payments where id = any(payment_ids) and status = 'pending') <> 2 then
    raise exception 'Los abonos deben comenzar en revisión';
  end if;
  insert into public.project_updates (title, body, stage)
    values ('Aviso de prueba', 'Contenido de prueba para el portal.', 0)
    returning id into notice_id;

  update public.payments set status = 'confirmed' where id = payment_ids[1];
  if not exists (select 1 from public.payments where id = payment_ids[1] and status = 'confirmed') then
    raise exception 'No se confirmó el primer abono';
  end if;
  begin
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lot_ids[2], today, 700000, lower(prefix) || '-1');
    raise exception 'Se aceptó la misma referencia activa en otro lote cambiando las mayúsculas';
  exception when unique_violation then null;
  end;
  begin
    insert into public.lots (code, owner_id) values (prefix || '-1', owners[2]);
    raise exception 'Se aceptó un código de lote duplicado';
  exception when unique_violation then null;
  end;
  reset role;

  -- Cada propietario ve exclusivamente sus datos entre los dos casos de prueba.
  for i in 1..2 loop
    other := 3 - i;
    perform set_config('request.jwt.claim.sub', owners[i]::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', owners[i], 'role', 'authenticated')::text, true);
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
    begin
      insert into public.lots (code, owner_id) values (prefix || '-X', owners[i]);
      raise exception 'Un propietario pudo asignarse un lote';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.payments (lot_id, paid_on, amount, reference)
        values (lot_ids[other], today, 700000, prefix || '-X');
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

  -- Anon puede leer novedades públicas. Los registros privados no deben ser accesibles.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  if auth.uid() is not null or not exists (select 1 from public.project_updates where id = notice_id) then
    raise exception 'La sesión anónima no puede consultar la novedad pública';
  end if;
  foreach relation_name in array array['profiles','lots','payments'] loop
    begin
      execute format('select 1 from public.%I limit 0', relation_name);
      raise exception 'El rol anónimo obtuvo permisos de lectura en %', relation_name;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lot_ids[1], today, 700000, prefix || '-ANON');
    raise exception 'El rol anónimo pudo registrar un pago';
  exception when insufficient_privilege then null;
  end;
  reset role;

  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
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

  -- Si la cuenta pierde el correo autorizado, también pierde el permiso administrativo.
  update auth.users set email = 'cambio-' || admin_id || '@example.invalid' where id = admin_id;
  set local role authenticated;
  if private.is_admin() or exists (select 1 from public.lots where id = any(lot_ids)) then
    raise exception 'La sesión conservó el acceso administrativo tras el cambio de correo';
  end if;
  reset role;
end;
$test$;

select 'Pruebas de permisos y recaudo superadas' as resultado;
rollback;
