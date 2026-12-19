# Administración del acceso a La Castellana

La administración verifica la identidad y la titularidad antes de invitar. El propietario elige su propia contraseña y solo accede a sus lotes y pagos. La consulta del plan y de los comunicados del proyecto requiere una cuenta verificada y vigente con perfil en el portal.

## Configuración inicial de Supabase

El despliegue de Next.js en Vercel no modifica Supabase Auth. En un proyecto nuevo ejecute las migraciones en orden, reserve el correo del primer administrador según [README.md](README.md) y despliegue la función `invitar-propietario` con verificación de JWT. El servicio de Supabase proporciona las credenciales de la función. No las coloque en el navegador ni en Git.

1. En **Authentication → SMTP Settings**, configure un [proveedor de correo](https://supabase.com/docs/guides/auth/auth-smtp) con dirección verificada y nombre **Cravo Sur Energía**. Desactive el seguimiento de enlaces. El correo predeterminado limita los destinatarios a miembros del equipo y los [proyectos gratuitos nuevos necesitan SMTP propio para personalizar la plantilla](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier).
2. En **URL Configuration** configure `https://www.cravosurenergia.com/` en **Site URL** y en **Redirect URLs**. Elimine los destinos de pruebas que ya no use y evite comodines. Si cambia de dominio, actualice también la plantilla y la función.
3. En **Sign In / Providers** desactive **Allow new users to sign up** y las sesiones anónimas. Mantenga habilitados **Email** y **Confirm email**, configure al menos 12 caracteres por contraseña y habilite la inscripción y verificación **TOTP** en **Multi-Factor Authentication**. El archivo `supabase/config.toml` documenta los valores previstos. Verifique los ajustes en el panel. La base de datos también rechaza las altas sin invitación.
4. En **Email Templates → Invite user** use el asunto **Cravo Sur Energía · Confirme su ingreso a La Castellana** y pegue el [HTML completo](supabase/templates/invite.html) conservando la expresión `{{ .TokenHash }}`. Guarde el cambio antes de invitar a alguien.
5. En **Users → Add user → Send invitation** invite únicamente al primer administrador con el correo ya reservado. No cree la cuenta manualmente con contraseña ni marque el correo como confirmado. La reserva por sí sola no habilita el acceso.

## Activar y operar

- Abra el correo, pulse **Confirmar mi ingreso** y elija una contraseña única de al menos 12 caracteres. Al ver **Ingreso confirmado**, inicie sesión con su correo y contraseña. El portal elimina el identificador de la barra de direcciones y solo usa la invitación al confirmar el formulario.
- Para abrir [Administración](https://www.cravosurenergia.com/#administracion), pulse **Vincular aplicación**, escanee el QR con su aplicación de autenticación y escriba el código de seis dígitos. No reenvíe la invitación ni comparta contraseñas, capturas del QR o códigos. Si pierde el dispositivo, el operador autorizado del proyecto deberá verificar su identidad antes de restablecer el factor.
- Para cada propietario, compruebe nombre, correo y titularidad. Use **Administración → Propietarios → Invitar propietario**. Revise el destinatario antes de enviar. La función solicita el envío a Supabase y el propietario recibe el enlace personal. La aceptación del envío no acredita la entrega.
- Tras la activación, actualice el directorio. Verifique otra vez el correo antes de vincular el lote. Cada abono requiere comprobación independiente del extracto. Nunca use un nombre como única prueba de titularidad.
- Si caducó la invitación de una cuenta pendiente, verifique el correo y vuelva a invitar desde Administración. Para una cuenta confirmada use **Olvidé mi contraseña** y abra el enlace de recuperación en el mismo navegador y dispositivo. Si hay una sesión abierta de otra persona, ciérrela antes de abrir la invitación.
- Antes de invitar en volumen, pruebe la entrega a un destinatario autorizado, compruebe el dominio, el acceso y la recuperación. Revise remitente, carpeta de spam, límites y registros de Auth si el correo no llega. No copie enlaces ni códigos en registros de soporte.

## Controles y comprobaciones

- La función comprueba la sesión con Supabase Auth y pide autorización a PostgreSQL usando la identidad del solicitante. El acceso administrativo requiere un correo reservado y confirmado, una cuenta vigente y una sesión con segundo factor (`aal2`). El rol nunca se concede por el nombre o los metadatos de registro.
- El servidor exige una autorización reciente para crear un nuevo propietario y una invitación emitida por Auth. Los correos de acceso quedan vinculados a la cuenta. Las cuentas previamente confirmadas conservan sus datos.
- Las políticas por fila protegen perfiles, lotes, pagos, condiciones del proyecto y comunicados. Los datos se envían por la API tipada o como parámetros de funciones SQL. No construya consultas concatenando texto ingresado por usuarios. Las tres tablas privadas mantienen [RLS sin políticas de acceso directo](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) de forma deliberada.
- Ejecute `npm test`, `npm run typecheck`, `npm run build` y `npm audit --omit=dev`. Compruebe [los permisos](tests/permissions.sql) en una base aislada. Revise periódicamente los avisos de Supabase y la disponibilidad de [protección de contraseñas filtradas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Estas comprobaciones reducen riesgos y no garantizan seguridad absoluta.
