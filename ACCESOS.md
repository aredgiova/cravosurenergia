# Administración del acceso a La Castellana

Solo administración con segundo factor puede dar de alta a un propietario. Para activar su cuenta, la persona debe confirmar el correo, ingresar la clave inicial que recibe por separado y sustituirla por una contraseña personal. Hasta entonces, no aparece en el directorio ni puede consultar datos privados. Las cuentas que ya estaban activas conservan sus credenciales.

## Configuración inicial de Supabase

El despliegue de Next.js en Vercel no modifica Supabase Auth. En un proyecto nuevo ejecute las migraciones en orden, reserve el correo del primer administrador según [README.md](README.md) y despliegue las funciones `invitar-propietario` y `cambiar-clave-inicial` con `verify_jwt = true`. Supabase proporciona las credenciales privadas a las funciones. Manténgalas fuera del navegador y de Git.

1. En **Authentication → SMTP Settings**, configure un [proveedor de correo](https://supabase.com/docs/guides/auth/auth-smtp) con dirección verificada y nombre **Cravo Sur Energía**. Desactive el seguimiento de enlaces. El correo predeterminado limita los destinatarios a miembros del equipo y los [proyectos gratuitos nuevos necesitan SMTP propio para personalizar la plantilla](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier).
2. En **URL Configuration** configure `https://www.cravosurenergia.com/` en **Site URL** y en **Redirect URLs**. Elimine los destinos de pruebas que ya no use y evite comodines. Si cambia de dominio, actualice también la plantilla y las funciones.
3. En **Sign In / Providers** desactive **Allow new users to sign up** y las sesiones anónimas. Mantenga habilitados **Email** y **Confirm email**, configure al menos 12 caracteres por contraseña y habilite la inscripción y verificación **TOTP** en **Multi-Factor Authentication**. El archivo `supabase/config.toml` documenta los valores previstos. Verifique los ajustes en el panel. La base de datos también rechaza las altas sin invitación.
4. En **Email Templates → Invite user** use el asunto **Cravo Sur Energía · Confirme su ingreso a La Castellana** y pegue el [HTML completo](supabase/templates/invite.html) conservando la expresión `{{ .TokenHash }}`. Guarde el cambio antes de invitar a alguien.
5. En **Users → Add user → Send invitation** invite únicamente al primer administrador con el correo ya reservado. No cree la cuenta manualmente con contraseña ni marque el correo como confirmado. La reserva por sí sola no habilita el acceso.

## Activar al primer administrador

1. Abra la invitación del correo reservado, pulse **Confirmar mi ingreso** y confirme el correo en el portal. La primera cuenta administrativa se activa sin clave inicial. Cree una contraseña personal de al menos 12 caracteres e inicie sesión con ella.
2. Para abrir [Administración](https://www.cravosurenergia.com/#administracion), pulse **Vincular aplicación**, escanee el QR con su aplicación de autenticación y escriba el código de seis dígitos. No comparta capturas del QR ni códigos. Si pierde el dispositivo, el operador autorizado del proyecto deberá verificar su identidad antes de restablecer el factor.

## Invitar a un propietario

1. Compruebe la identidad, el correo y los documentos de titularidad. En **Administración → Propietarios → Invitar propietario**, ingrese el nombre y el correo. Marque la verificación, pulse **Revisar invitación**, compruebe el destinatario y elija **Enviar invitación**.
2. Supabase envía el enlace al correo del propietario. La aceptación del envío no acredita la entrega. El portal muestra a la administración una **clave inicial de un solo uso** de 20 caracteres en cinco grupos. Vence a las 24 horas de emitirse. El enlace del correo tiene su propio vencimiento.
3. Entregue la clave en persona o por otro canal que haya verificado con el propietario. Nunca la envíe al mismo correo que recibe el enlace. Una vez entregada, pulse **Ocultar y finalizar**. No la guarde en fichas, capturas ni registros de soporte.
4. El propietario abre **Confirmar mi ingreso** en el correo y confirma su dirección en el portal. Introduce la clave inicial, elige una contraseña personal distinta y la repite. Se requieren al menos 12 caracteres y se admiten hasta 72 bytes. La contraseña personal solo debe conocerla su titular.
5. Tras completar la activación, el propietario inicia sesión con su correo y su contraseña personal. Actualice el directorio de **Propietarios** para ver su cuenta.

## Si la persona no consigue ingresar

El [formulario de recuperación](https://www.cravosurenergia.com/#recuperar) sirve también para la primera cuenta administrativa si se confirmó el correo y se cerró la página antes de guardar la contraseña. Mantenga abierta esa pestaña. El correo se debe abrir en el mismo navegador y perfil que inició la solicitud. La clave aleatoria que Auth guarda al confirmar la invitación no acredita que el administrador haya creado su contraseña personal.

| Situación | Qué hacer |
| --- | --- |
| El enlace muestra `otp_expired` | El enlace ya se usó o venció. Si el correo ya fue confirmado, solicite recuperación. Evite volver a abrir la invitación anterior. |
| La recuperación abre `localhost:3000` y contiene `?code=` | Vuelva a la pestaña que solicitó la recuperación, abra **El enlace no abrió el portal** y pegue allí la dirección del retorno reciente. El portal verifica el código con Supabase desde el navegador de origen. Nunca entregue direcciones, códigos ni capturas a soporte. |
| No ha confirmado su correo y el enlace venció o se perdió | Verifique la dirección y repita el formulario de invitación. Entregue la nueva clave por separado. |
| Confirmó su correo y cerró la ventana antes de guardar su contraseña | Use **Olvidé mi contraseña** y abra el enlace en el mismo navegador y dispositivo. El portal volverá a pedir la clave inicial. |
| Confirmó el correo pero perdió la clave inicial o esta venció | Tras verificar su identidad, repita el formulario con el mismo correo. Solo se renueva la clave, sin enviar otra invitación. Si cerró la ventana, use **Olvidé mi contraseña** para continuar. |
| Ya activó la cuenta y olvidó su contraseña | Use **Olvidé mi contraseña**. El formulario de invitación impide emitir otra clave inicial para cuentas activas. |

Cada renovación invalida la clave anterior. Espere al menos un minuto entre solicitudes para el mismo correo. Si el propietario falla ocho veces al escribir la clave en un período de 15 minutos, debe esperar a que termine ese período para volver a intentarlo.

Si hay una sesión abierta de otra persona, ciérrela antes de abrir el enlace. Si el correo no llega, revise el remitente, la carpeta de spam, los límites de envío y los registros de Auth. Antes de invitar en volumen, pruebe la entrega, la activación y la recuperación con un destinatario autorizado.

Si aparece `localhost`, el operador debe revisar **Authentication → URL Configuration** en el proyecto de producción. Use `https://www.cravosurenergia.com/` en **Site URL** y en **Redirect URLs**. Guarde los cambios y genere un enlace nuevo. El archivo `supabase/config.toml` del repositorio y los despliegues de Vercel no aplican esos ajustes al servicio alojado.

## Gestionar lotes

- En **Lotes**, busque el código y elija **Asignar titular** o **Cambiar titular**. Verifique los documentos y el correo antes de confirmar. Para una venta, use la cuenta personal del comprador. Nunca ceda la cuenta o las credenciales del vendedor.
- La base de datos comprueba la titularidad en cada consulta. Al confirmar un cambio, el titular anterior pierde el acceso a ese lote y conserva sus demás lotes. Una pantalla ya abierta puede conservar información descargada hasta la próxima actualización. El portal vuelve a consultar al regresar a la pestaña y cada minuto mientras está visible.
- Solo administración con segundo factor puede consultar el historial de titulares. Si la ficha cambió desde que la abrió, actualícela y compruebe de nuevo ambas cuentas. Consulte el [procedimiento de registro y verificación de abonos](README.md#uso).

## Controles y comprobaciones

- `invitar-propietario` comprueba la sesión con Supabase Auth y pide autorización a PostgreSQL usando la identidad del solicitante. El acceso administrativo requiere un correo reservado y confirmado, una cuenta vigente y una sesión con segundo factor (`aal2`). El rol nunca se concede por el nombre o los metadatos de registro.
- `cambiar-clave-inicial` comprueba la cuenta de la sesión, la confirmación del correo y la clave de un solo uso antes de guardar la contraseña personal. La recuperación de contraseña de una cuenta pendiente también requiere la clave inicial.
- Las políticas por fila protegen perfiles, lotes, pagos, condiciones del proyecto y comunicados. Los datos se envían por la API tipada o como parámetros de funciones SQL. No construya consultas concatenando texto ingresado por usuarios. Las tablas privadas mantienen [RLS sin políticas de acceso directo](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) de forma deliberada.
- Ejecute `npm test`, `npm run typecheck`, `npm run build` y `npm audit --omit=dev`. Compruebe [los permisos](tests/permissions.sql), [la activación inicial](tests/initial_activation.sql) y [los traspasos y abonos históricos](tests/lot_ownership.sql) en una base aislada con todas las migraciones aplicadas. Las pruebas SQL crean cuentas ficticias dentro de una transacción que se revierte. Revise periódicamente los avisos de Supabase y la disponibilidad de [protección de contraseñas filtradas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Estas comprobaciones reducen riesgos y no garantizan seguridad absoluta.
