-- Ejecutar solo en una base de pruebas con todas las migraciones aplicadas.
-- Se simulan los cambios de Auth con identificadores ficticios y sin enviar correos.
begin;

do $test$
declare
  administrator uuid := gen_random_uuid();
  recipient_id uuid := gen_random_uuid();
  admin_email text := administrator || '@example.invalid';
  recipient_email text := recipient_id || '@example.invalid';
  admin_claims jsonb := jsonb_build_object('sub', administrator, 'role', 'authenticated', 'aal', 'aal2');
  invite_session uuid := gen_random_uuid();
  factor_id uuid := gen_random_uuid();
  invite_claims jsonb := jsonb_build_object(
    'sub', administrator, 'role', 'authenticated', 'aal', 'aal1', 'session_id', invite_session,
    'amr', jsonb_build_array(jsonb_build_object('method', 'otp', 'timestamp', floor(extract(epoch from now()))))
  );
  owner_claims jsonb := jsonb_build_object('sub', recipient_id, 'role', 'authenticated', 'aal', 'aal1');
  old_claims jsonb := owner_claims || jsonb_build_object('iat', extract(epoch from now())::bigint - 60);
  first_digest text := repeat('a', 64);
  second_digest text := repeat('b', 64);
  final_digest text := repeat('c', 64);
  attempt uuid;
  expired_attempt uuid;
  idx integer;
  function_name text;
  test_claims jsonb;
  news_id uuid;
  plot_id uuid;
  plot_code text := 'TEST-' || upper(left(recipient_id::text, 8));
begin
  -- Ningún cliente, ni siquiera el panel administrativo, completa la activación por RPC.
  foreach function_name in array array[
    'public.claim_owner_activation(uuid,text)', 'public.finish_owner_activation(uuid,uuid)'
  ] loop
    if has_function_privilege('anon', function_name, 'EXECUTE')
       or has_function_privilege('authenticated', function_name, 'EXECUTE')
       or not has_function_privilege('service_role', function_name, 'EXECUTE') then
      raise exception 'Permisos incorrectos para %', function_name;
    end if;
  end loop;
  foreach function_name in array array[
    'private.authorize_owner_invitation(text)', 'public.authorize_owner_invitation(text)'
  ] loop
    if coalesce(has_function_privilege('authenticated', to_regprocedure(function_name), 'EXECUTE'), false)
       or coalesce(has_function_privilege('anon', to_regprocedure(function_name), 'EXECUTE'), false) then
      raise exception 'Quedó habilitada la autorización sin clave inicial';
    end if;
  end loop;
  if has_function_privilege('anon', 'public.issue_owner_invitation(text,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.reserved_admin_setup()', 'EXECUTE')
     or has_function_privilege('authenticated', 'private.close_admin_setup()', 'EXECUTE')
     or has_any_column_privilege('authenticated', 'private.admin_access', 'SELECT, INSERT, UPDATE')
     or has_function_privilege('anon', 'public.owner_activation_required()', 'EXECUTE')
     or has_any_column_privilege('authenticated', 'private.owner_invitations', 'SELECT, INSERT, UPDATE') then
    raise exception 'Permisos excesivos sobre invitaciones o claves de activación';
  end if;

  insert into public.project_terms(id, initial, installment, installments)
    values (1, 3000, 600, 2) on conflict (id) do nothing;
  insert into public.project_updates(title, body, stage)
    values ('Aviso de prueba', 'Aviso exclusivo de las cuentas activadas.', 1) returning id into news_id;
  insert into private.admin_access(email) values (admin_email);
  insert into auth.users(id, aud, role, email, invited_at, is_anonymous)
    values (administrator, 'authenticated', 'authenticated', admin_email, now()-interval '2 hours', false);
  -- El servicio asigna una contraseña aleatoria antes de confirmar la invitación.
  update auth.users set encrypted_password=gen_random_uuid()::text where id=administrator;
  perform set_config('request.jwt.claim.sub', administrator::text, true);
  perform set_config('request.jwt.claims', invite_claims::text, true);
  set local role authenticated;
  if public.reserved_admin_setup() then raise exception 'Se aceptó un correo sin confirmar'; end if;
  reset role;
  update auth.users set email_confirmed_at=now() where id=administrator;
  set local role authenticated;
  if public.reserved_admin_setup() then raise exception 'Se aceptó una sesión inexistente'; end if;
  reset role;
  insert into auth.sessions(id,user_id,created_at,updated_at)
    values (invite_session,administrator,now(),now());
  set local role authenticated;
  if public.owner_activation_required() or private.is_admin() or not public.reserved_admin_setup() then
    raise exception 'La sesión de invitación debe permitir elegir contraseña sin permisos de administración';
  end if;
  foreach test_claims in array array[
    invite_claims - 'amr',
    invite_claims || '{"aal":"aal2"}',
    invite_claims || jsonb_build_object('session_id',gen_random_uuid()),
    jsonb_set(invite_claims,'{amr,0,method}','"password"'),
    jsonb_set(invite_claims,'{amr,0,method}','"recovery"'),
    jsonb_set(invite_claims,'{amr,0,timestamp}',to_jsonb(extract(epoch from now())::bigint+20)),
    jsonb_set(invite_claims,'{amr,0,timestamp}','"inválido"'),
    jsonb_set(invite_claims,'{amr,1}','{"method":"totp"}')
  ] loop
    perform set_config('request.jwt.claims',test_claims::text,true);
    if public.reserved_admin_setup() then raise exception 'Se aceptó una sesión ajena a la invitación'; end if;
  end loop;
  perform set_config('request.jwt.claims',invite_claims::text,true);
  reset role;
  insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
    values (factor_id,administrator,'totp','verified',now(),now());
  set local role authenticated;
  if public.reserved_admin_setup() then raise exception 'Se aceptó una cuenta con MFA verificado'; end if;
  reset role;
  delete from auth.mfa_factors where id=factor_id;
  update auth.sessions set created_at=now()+interval '1 minute' where id=invite_session;
  set local role authenticated;
  if public.reserved_admin_setup() then raise exception 'Se aceptó una sesión posterior a la invitación'; end if;
  reset role;
  update auth.sessions set created_at=now()-interval '90 minutes' where id=invite_session;
  update auth.users set email_confirmed_at=now()-interval '90 minutes' where id=administrator;
  perform set_config('request.jwt.claims',jsonb_set(invite_claims,'{amr,0,timestamp}',
    to_jsonb(extract(epoch from now()-interval '90 minutes')::bigint))::text,true);
  set local role authenticated;
  if public.reserved_admin_setup() then raise exception 'Se aceptó una sesión de invitación vencida'; end if;
  reset role;
  update auth.sessions set created_at=now() where id=invite_session;
  update auth.users set email_confirmed_at=now() where id=administrator;
  perform set_config('request.jwt.claims',invite_claims::text,true);
  set local role authenticated;
  if not public.reserved_admin_setup() then raise exception 'Se cerró prematuramente el alta'; end if;
  reset role;
  update auth.users set encrypted_password='valor_ficticio' where id=administrator;
  set local role authenticated;
  if public.reserved_admin_setup() then raise exception 'Se repitió el alta de administración'; end if;
  perform set_config('request.jwt.claims', admin_claims::text, true);
  if not private.is_admin() then raise exception 'El administrador con MFA perdió sus permisos'; end if;
  begin
    perform public.issue_owner_invitation(recipient_email, 'formato inválido');
    raise exception 'Se aceptó un resumen de clave inválido';
  exception when invalid_parameter_value then null;
  end;
  if public.issue_owner_invitation(recipient_email, first_digest) is distinct from 'invite' then
    raise exception 'Falló la emisión de la clave inicial';
  end if;
  insert into public.lots(code) values (plot_code) returning id into plot_id;
  insert into public.payments(lot_id, paid_on, amount, reference)
    values (plot_id, (now() at time zone 'America/Bogota')::date, 200, plot_code);
  reset role;

  insert into auth.users(id, aud, role, email, raw_user_meta_data, is_anonymous)
    values (recipient_id, 'authenticated', 'authenticated', recipient_email, '{"name":"Titular de prueba"}', false);
  update auth.users set invited_at = now() where id = recipient_id;
  set constraints auth.portal_invitation_only immediate;
  set local role service_role;
  if public.claim_owner_activation(recipient_id, first_digest) is not null
     or public.claim_owner_activation(administrator, first_digest) is not null then
    raise exception 'Se aceptó una clave sin correo confirmado o de otra cuenta';
  end if;
  reset role;
  update auth.users set email_confirmed_at = now() where id = recipient_id;
  -- Un cambio de contraseña por recuperación y metadatos editables no sustituyen la activación.
  update auth.users
    set encrypted_password = gen_random_uuid()::text, email_confirmed_at = now(),
        raw_user_meta_data = '{"name":"Titular de prueba","is_admin":true,"activated":true}'
    where id = recipient_id;
  if exists (select 1 from public.profiles where id = recipient_id) then
    raise exception 'Se creó el perfil antes de validar la clave inicial';
  end if;
  set local role authenticated;
  begin
    perform public.assign_lot_owner(plot_id, recipient_id, 0);
    raise exception 'Se asignó un lote a una cuenta pendiente';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claim.sub', recipient_id::text, true);
  perform set_config('request.jwt.claims', old_claims::text, true);
  if public.owner_activation_required() is not true or private.is_admin() or private.has_confirmed_profile()
     or exists (select 1 from public.project_terms) or exists (select 1 from public.project_updates)
     or exists (select 1 from public.lot_payments()) then
    raise exception 'La sesión de confirmación obtuvo acceso antes de cambiar de clave';
  end if;
  begin
    perform public.issue_owner_invitation(recipient_email, second_digest);
    raise exception 'El invitado pudo cambiar su propia clave inicial';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Una renovación solo puede hacerla administración. La clave anterior queda inservible.
  perform set_config('request.jwt.claim.sub', administrator::text, true);
  perform set_config('request.jwt.claims', admin_claims::text, true);
  set local role authenticated;
  if public.issue_owner_invitation(recipient_email, second_digest) is distinct from 'limited' then
    raise exception 'Se renovó la clave antes de un minuto';
  end if;
  reset role;
  update private.owner_invitations set issued_at = now() - interval '2 minutes' where email = recipient_email;
  set local role authenticated;
  if public.issue_owner_invitation(recipient_email, second_digest) is distinct from 'renew' then
    raise exception 'Se intentó volver a invitar a una cuenta ya confirmada';
  end if;
  set local role service_role;
  if public.claim_owner_activation(recipient_id, first_digest) is not null then
    raise exception 'Se aceptó la clave inicial que ya había sido reemplazada';
  end if;
  reset role;
  update private.owner_invitations set issued_at = now() - interval '25 hours' where email = recipient_email;
  set local role service_role;
  if public.claim_owner_activation(recipient_id, second_digest) is not null then
    raise exception 'Se aceptó una clave caducada';
  end if;
  set local role authenticated;
  if public.issue_owner_invitation(recipient_email, final_digest) is distinct from 'renew' then
    raise exception 'No se pudo renovar una clave caducada';
  end if;
  reset role;

  -- La reserva solo sirve a la operación que la obtuvo y requiere un cambio real en Auth.
  update auth.users set banned_until = now() + interval '1 hour' where id = recipient_id;
  set local role service_role;
  if public.claim_owner_activation(recipient_id, final_digest) is not null then
    raise exception 'Se aceptó la clave de una cuenta suspendida';
  end if;
  reset role;
  update auth.users set banned_until = null where id = recipient_id;
  set local role service_role;
  for idx in 1..8 loop
    if public.claim_owner_activation(recipient_id, repeat('d', 64)) is not null then
      raise exception 'Se aceptó una clave incorrecta';
    end if;
  end loop;
  if public.claim_owner_activation(recipient_id, final_digest) is not null then
    raise exception 'No se respetó el bloqueo temporal tras ocho intentos fallidos';
  end if;
  reset role;
  update private.owner_invitations set window_start = now() - interval '16 minutes' where email = recipient_email;
  set local role service_role;
  expired_attempt := public.claim_owner_activation(recipient_id, final_digest);
  if expired_attempt is null then
    raise exception 'No terminó el bloqueo al vencer la ventana de intentos';
  end if;
  reset role;
  update auth.users set encrypted_password = gen_random_uuid()::text where id = recipient_id;
  update private.owner_invitations set claimed_at = now() - interval '2 minutes' where email = recipient_email;
  set local role service_role;
  if public.finish_owner_activation(recipient_id, expired_attempt) is true then
    raise exception 'Se aceptó una operación caducada';
  end if;
  attempt := public.claim_owner_activation(recipient_id, final_digest);
  if attempt is null or public.claim_owner_activation(recipient_id, final_digest) is not null then
    raise exception 'No se respetó la exclusividad de la operación de activación';
  end if;
  if public.finish_owner_activation(recipient_id, attempt) is true then
    raise exception 'Se completó la activación sin cambiar la contraseña en Auth';
  end if;
  reset role;
  update auth.users set encrypted_password = gen_random_uuid()::text where id = recipient_id;
  set local role service_role;
  if public.finish_owner_activation(recipient_id, gen_random_uuid()) is true
     or public.finish_owner_activation(recipient_id, expired_attempt) is true
     or public.finish_owner_activation(administrator, attempt) is true then
    raise exception 'Se activó una cuenta con la operación equivocada';
  end if;
  if public.finish_owner_activation(recipient_id, attempt) is not true then
    raise exception 'La cuenta no se activó tras guardar la contraseña personal';
  end if;
  if public.finish_owner_activation(recipient_id, attempt) is true
     or public.claim_owner_activation(recipient_id, final_digest) is not null then
    raise exception 'Se reutilizó la operación o la clave inicial';
  end if;
  reset role;
  if not exists (select 1 from private.owner_invitations
      where email = recipient_email and activated_at is not null and initial_digest is null
        and operation is null and claimed_at is null)
     or (select count(*) from private.activity where actor = recipient_id
        and entity = 'owner_invitations' and event = 'ACTIVATED') <> 1 then
    raise exception 'Faltó invalidar la clave o registrar una sola activación';
  end if;

  set local role authenticated;
  if not exists (select 1 from public.profiles where id = recipient_id and not is_admin) then
    raise exception 'Falta el propietario activado en el directorio de administración';
  end if;
  perform public.assign_lot_owner(plot_id, recipient_id, 0);
  begin
    perform public.issue_owner_invitation(recipient_email, first_digest);
    raise exception 'Se intentó reemplazar la clave de una cuenta activa';
  exception when unique_violation then null;
  end;

  -- Ni la sesión temporal ni una sesión sin fecha de emisión adquieren acceso retroactivo.
  perform set_config('request.jwt.claim.sub', recipient_id::text, true);
  foreach test_claims in array array[old_claims, owner_claims] loop
    perform set_config('request.jwt.claims', test_claims::text, true);
    if private.has_confirmed_profile() or exists (select 1 from public.profiles)
       or exists (select 1 from public.lots) or exists (select 1 from public.lot_payments())
       or exists (select 1 from public.project_terms) or exists (select 1 from public.project_updates) then
      raise exception 'Una sesión previa al cambio o sin fecha de emisión accedió a datos privados';
    end if;
  end loop;
  perform set_config('request.jwt.claims', (owner_claims || jsonb_build_object(
    'iat', extract(epoch from clock_timestamp())::bigint + 10
  ))::text, true);
  if public.owner_activation_required() is not false or private.is_admin()
     or not exists (select 1 from public.profiles where id = recipient_id)
     or not exists (select 1 from public.lots where id = plot_id)
     or not exists (select 1 from public.lot_payments() where lot_id = plot_id)
     or not exists (select 1 from public.project_terms where id = 1)
     or not exists (select 1 from public.project_updates where id = news_id) then
    raise exception 'La nueva sesión del titular no obtuvo el acceso esperado';
  end if;
  reset role;
end;
$test$;
select 'Pruebas de activación y primer ingreso superadas' as resultado;
rollback;
