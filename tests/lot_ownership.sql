-- En una base de pruebas, con todas las migraciones aplicadas.
-- Los datos son ficticios y el bloque final revierte también los cambios de titular.
begin;

do $test$
declare
  admin_id uuid := gen_random_uuid();
  admin_email text := admin_id || '@example.invalid';
  mfa jsonb := jsonb_build_object('sub', admin_id, 'role', 'authenticated', 'aal', 'aal2');
  owners uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  key_digests text[] := array[repeat('a', 64), repeat('b', 64), repeat('c', 64)];
  activation_id uuid;
  lots_ids uuid[] := array[]::uuid[];
  payment_ids uuid[] := array[]::uuid[];
  prefix text := 'LT-' || upper(left(replace(admin_id::text, '-', ''), 18));
  today date := (now() at time zone 'America/Bogota')::date;
  candidate uuid;
  new_id uuid;
  i integer;
begin
  insert into private.admin_access (email) values (admin_email);
  insert into auth.users (id, aud, role, email, invited_at, email_confirmed_at, is_anonymous)
    values (admin_id, 'authenticated', 'authenticated', admin_email, now(), now(), false);
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', mfa::text, true);
  set local role authenticated;
  for i in 1..3 loop
    if public.issue_owner_invitation(owners[i] || '@example.invalid', key_digests[i]) is distinct from 'invite' then
      raise exception 'No se pudo preparar la invitación ficticia';
    end if;
  end loop;
  reset role;
  for i in 1..3 loop
    insert into auth.users (id, aud, role, email, invited_at, email_confirmed_at, is_anonymous)
      values (owners[i], 'authenticated', 'authenticated', owners[i] || '@example.invalid',
              now(), case when i <> 3 then now() end, false);
  end loop;
  set constraints auth.portal_invitation_only immediate;
  -- La tercera cuenta no ha confirmado el correo y no puede ser titular.
  for i in 1..2 loop
    set local role service_role;
    activation_id := public.claim_owner_activation(owners[i], key_digests[i]);
    reset role;
    update auth.users set encrypted_password = gen_random_uuid()::text where id = owners[i];
    set local role service_role;
    if activation_id is null or public.finish_owner_activation(owners[i], activation_id) is not true then
      raise exception 'Falló la activación del titular %', i;
    end if;
    reset role;
  end loop;

  -- A y B pertenecen al primer titular, C al segundo. D inicia sin titular.
  set local role authenticated;
  for i in 1..3 loop
    insert into public.lots(code, owner_id)
      values (prefix || '-' || i, case when i <= 2 then owners[1] else owners[2] end)
      returning id into new_id;
    lots_ids[i] := new_id;
  end loop;
  insert into public.lots(code) values (prefix || '-4') returning id into new_id;
  lots_ids[4] := new_id;
  if (select count(*) from public.lot_ownership_history
      where lot_id = any(lots_ids) and version = 0 and changed_by = admin_id
        and previous_owner_id is null) <> 4
     or not exists (select 1 from public.lots where id=lots_ids[4] and owner_id is null)
     or not exists (select 1 from public.lot_ownership_history
                     where lot_id=lots_ids[4] and owner_id is null) then
    raise exception 'No se conservó la titularidad inicial';
  end if;
  begin
    insert into public.lots(code) values (prefix || '-4');
    raise exception 'Se admitió un lote duplicado';
  exception when unique_violation then null;
  end;
  begin
    update public.lots set code = prefix || '-OTRO' where id = lots_ids[1];
    raise exception 'Se permitió cambiar el código';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.lots set owner_id = owners[2] where id = lots_ids[1];
    raise exception 'Se permitió un traslado directo';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege(current_user, 'public.lot_ownership_history', 'INSERT,UPDATE,DELETE,TRUNCATE')
     or has_any_column_privilege(current_user, 'public.lot_ownership_history', 'INSERT,UPDATE') then
    raise exception 'Se otorgó escritura sobre el historial al cliente';
  end if;
  if has_column_privilege(current_user, 'public.payments', 'reference_private', 'INSERT,UPDATE')
     or has_column_privilege(current_user, 'public.payments', 'ownership_version', 'INSERT,UPDATE') then
    raise exception 'El cliente puede alterar la privacidad de una referencia';
  end if;

  foreach candidate in array array[admin_id, owners[3], gen_random_uuid()] loop
    begin
      insert into public.lots(code, owner_id) values (prefix || '-N', candidate);
      raise exception 'Se creó un lote a nombre de una cuenta no válida';
    exception when invalid_parameter_value then null;
    end;
    begin
      perform public.assign_lot_owner(lots_ids[1], candidate, 0);
      raise exception 'Se asignó un titular no válido';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.assign_lot_owner(lots_ids[1], null, 0);
    raise exception 'Se retiró al titular sin reemplazo';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.assign_lot_owner(lots_ids[1], owners[1], 0);
    raise exception 'Se reasignó al mismo titular';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.assign_lot_owner(gen_random_uuid(), owners[1], 0);
    raise exception 'Se asignó un lote inexistente';
  exception when no_data_found then null;
  end;

  -- Se registran abonos en los cuatro lotes, incluido D antes de asignarse.
  for i in 1..4 loop
    insert into public.payments (lot_id, paid_on, amount, reference)
      values (lots_ids[i], today - 3, 3100 + i, prefix || '-V0-' || i)
      returning id into new_id;
    payment_ids[i] := new_id;
  end loop;
  update public.payments set status='confirmed' where id=payment_ids[1];
  if (select count(*) from public.payments where id = any(payment_ids) and ownership_version = 0) <> 4 then
    raise exception 'No quedaron asociados los abonos iniciales a su versión';
  end if;
  reset role;

  update auth.users set banned_until = now()+interval '1 day' where id=owners[2];
  set local role authenticated;
  begin
    perform public.assign_lot_owner(lots_ids[1], owners[2], 0);
    raise exception 'Se realizó un traslado a una cuenta suspendida';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into public.lots(code, owner_id) values (prefix || '-N', owners[2]);
    raise exception 'Se permitió el alta con titular suspendido';
  exception when invalid_parameter_value then null;
  end;
  reset role;
  perform set_config('request.jwt.claim.sub', owners[2]::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', owners[2], 'role', 'authenticated', 'aal', 'aal1',
    'iat', extract(epoch from clock_timestamp())::bigint + 10
  )::text, true);
  set local role authenticated;
  if exists (select 1 from public.lots where id = any(lots_ids))
     or exists (select 1 from public.payments where lot_id = any(lots_ids))
     or exists (select 1 from public.lot_payments() where lot_id = any(lots_ids)) then
    raise exception 'La cuenta suspendida conservó el acceso a sus movimientos';
  end if;
  reset role;
  update auth.users set banned_until = null where id=owners[2];

  -- Traslado A y primera asignación D. Una segunda decisión sobre la versión inicial es obsoleta.
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', mfa::text, true);
  set local role authenticated;
  foreach i in array array[1,4] loop
    if public.assign_lot_owner(lots_ids[i], owners[2], 0) is distinct from lots_ids[i] then
      raise exception 'La asignación no devolvió el identificador del lote';
    end if;
    if not exists (select 1 from public.lots where id = lots_ids[i] and code = prefix || '-' || i
        and owner_id = owners[2] and ownership_version = 1) then
      raise exception 'El traslado alteró el código o no actualizó la versión';
    end if;
  end loop;
  begin
    perform public.assign_lot_owner(lots_ids[1], owners[1], 0);
    raise exception 'Se aceptó una versión obsoleta';
  exception when serialization_failure then null;
  end;
  if not exists (select 1 from public.lot_ownership_history where lot_id=lots_ids[4] and version=1
      and previous_owner_id is null and owner_id=owners[2] and changed_by=admin_id) then
    raise exception 'No se registró la primera asignación';
  end if;

  -- Fijar solo en este ensayo una venta ayer a las 23:30 de Bogotá (hoy en UTC).
  -- Los tres abonos de A se digitan hoy, pero corresponden a tres días distintos.
  reset role;
  update public.lot_ownership_history
    set changed_at = (today - 1 + time '23:30') at time zone 'America/Bogota'
    where lot_id=lots_ids[1] and version=1;
  set local role authenticated;
  insert into public.payments(lot_id, paid_on, amount, reference)
    values(lots_ids[1], today, 4500, prefix || '-V1') returning id into new_id;
  payment_ids[5] := new_id;
  insert into public.payments(lot_id, paid_on, amount, reference)
    values(lots_ids[1], today - 1, 1400, prefix || '-DIA') returning id into new_id;
  payment_ids[6] := new_id;
  insert into public.payments(lot_id, paid_on, amount, reference)
    values(lots_ids[1], today - 2, 900, prefix || '-ANTES') returning id into new_id;
  payment_ids[7] := new_id;
  update public.payments set status='confirmed' where id=payment_ids[7];
  -- Primera asignación de D, sin cambio entre personas. No se enmascara por fecha.
  insert into public.payments(lot_id, paid_on, amount, reference)
    values(lots_ids[4], today - 2, 2300, prefix || '-INICIAL') returning id into new_id;
  payment_ids[8] := new_id;
  if (select count(*) from public.payments where id=any(payment_ids[5:8]) and ownership_version=1) <> 4
     or (select count(*) from public.payments where id=any(payment_ids[6:7]) and reference_private) <> 2
     or exists(select 1 from public.payments where id in (payment_ids[5],payment_ids[8]) and reference_private)
     or not exists(select 1 from public.payments where id=payment_ids[7] and reference=prefix || '-ANTES') then
    raise exception 'Versión o privacidad de los abonos registrados manualmente incorrecta';
  end if;
  -- La revisión posterior de un pago anterior no cambia su versión ni su referencia.
  update public.payments set status='confirmed' where id=payment_ids[4];
  if not exists (select 1 from public.payments where id=payment_ids[4] and ownership_version=0
      and status='confirmed' and reference=prefix || '-V0-4') then
    raise exception 'Se alteró la procedencia del abono al confirmarlo';
  end if;

  -- Los dos titulares y la sesión de administrador sin MFA no pueden transferir ni leer historial.
  for i in 1..3 loop
    candidate := case when i=3 then admin_id else owners[i] end;
    perform set_config('request.jwt.claim.sub',candidate::text,true);
    perform set_config('request.jwt.claims', jsonb_build_object(
      'sub', candidate, 'role', 'authenticated', 'aal', 'aal1',
      'iat', extract(epoch from clock_timestamp())::bigint + 10
    )::text, true);
    begin
      perform public.assign_lot_owner(lots_ids[1],owners[1],1);
      raise exception 'Se autorizó un traslado fuera de administración con MFA';
    exception when insufficient_privilege then null;
    end;
    if exists(select 1 from public.lot_ownership_history where lot_id=any(lots_ids)) then
      raise exception 'Se expuso el historial de titulares';
    end if;
    if i=1 then
      if (select count(*) from public.lots where id=any(lots_ids)) <> 1
         or not exists(select 1 from public.lots where id=lots_ids[2])
         or (select count(*) from public.payments where id=any(payment_ids)) <> 1
         or not exists(select 1 from public.payments where id=payment_ids[2])
         or (select count(*) from public.lot_payments() where id=any(payment_ids)) <> 1
         or not exists(select 1 from public.lot_payments() where id=payment_ids[2]) then
        raise exception 'El titular anterior conservó acceso al lote A o perdió su lote B';
      end if;
    elsif i=2 then
      if (select count(*) from public.lots where id=any(lots_ids)) <> 3
         or (select count(*) from public.payments where id=any(payment_ids)) <> 3
         or exists(select 1 from public.payments where id in (payment_ids[1],payment_ids[2],payment_ids[4],payment_ids[6],payment_ids[7]))
         or (select count(*) from public.lot_payments() where id=any(payment_ids)) <> 7
         or exists(select 1 from public.lot_payments() where id=payment_ids[2])
         or (select count(*) from public.lot_payments() where id in (payment_ids[1],payment_ids[4])
             and reference is null and status='confirmed') <> 2
         or not exists(select 1 from public.lot_payments() where id=payment_ids[5] and reference=prefix || '-V1')
         or not exists(select 1 from public.lot_payments() where id=payment_ids[6] and reference is null
                       and paid_on=today-1 and amount=1400 and status='pending')
         or not exists(select 1 from public.lot_payments() where id=payment_ids[7] and reference is null
                       and paid_on=today-2 and amount=900 and status='confirmed')
         or not exists(select 1 from public.lot_payments() where id=payment_ids[8] and reference=prefix || '-INICIAL')
         or (select sum(amount) from public.lot_payments() where lot_id=lots_ids[1]) <> 9901 then
        raise exception 'Historial económico o privacidad de referencias incorrectos';
      end if;
    elsif exists(select 1 from public.lot_payments() where lot_id=any(lots_ids)) then
      raise exception 'Se mostraron pagos de terceros sin segundo factor';
    end if;
  end loop;

  -- Si el titular original recupera el lote, la separación se conserva por versión.
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',mfa::text,true);
  perform public.assign_lot_owner(lots_ids[1],owners[1],1);
  if (select count(*) from public.lot_ownership_history where lot_id=lots_ids[1]) <> 3
     or not exists(select 1 from public.lot_ownership_history where lot_id=lots_ids[1] and version=1
                   and previous_owner_id=owners[1] and owner_id=owners[2] and changed_by=admin_id)
     or not exists(select 1 from public.lot_ownership_history where lot_id=lots_ids[1] and version=2
                   and previous_owner_id=owners[2] and owner_id=owners[1] and changed_by=admin_id)
     or (select count(*) from public.lot_payments() where id=any(payment_ids)
         and reference like prefix || '-%') <> 8 then
    raise exception 'Historial de titularidad incompleto o pérdida de referencias administrativas';
  end if;
  perform set_config('request.jwt.claim.sub',owners[1]::text,true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', owners[1], 'role', 'authenticated', 'aal', 'aal1',
    'iat', extract(epoch from clock_timestamp())::bigint + 10
  )::text, true);
  if exists(select 1 from public.payments where lot_id=lots_ids[1])
     or (select count(*) from public.lot_payments() where lot_id=lots_ids[1] and reference is null) <> 4 then
    raise exception 'Se revelaron referencias de versiones anteriores al volver a asignar';
  end if;
  reset role;

  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  set local role anon;
  begin
    perform 1 from public.lot_payments();
    raise exception 'Un visitante consultó movimientos';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assign_lot_owner(lots_ids[1],owners[2],2);
    raise exception 'Un visitante pudo cambiar la titularidad';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.lot_ownership_history;
    raise exception 'Un visitante consultó el historial';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$test$;
select 'Pruebas de titularidad y privacidad de abonos superadas' as resultado;
rollback;
