# Publicar Cravo Sur Energía en Vercel

## Destino y configuración

El repositorio [aredgiova/cravosurenergia](https://github.com/aredgiova/cravosurenergia) está conectado al proyecto `cravosurenergia` en Vercel. El dominio principal es `www.cravosurenergia.com`. El dominio sin `www` redirige al principal.

| Ajuste | Valor |
| --- | --- |
| Carpeta de trabajo | La que contiene `package.json` y `vercel.json` |
| Framework | Next.js |
| Node.js | 24.x |
| Instalación | `npm ci` |
| Compilación | `npm run build` |
| Output Directory | Conservar el valor automático de Next.js. El portal requiere ejecución en servidor. |

Las variables `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` ya están en el proyecto de Vercel. Ambas se incorporan al navegador al compilar. Utilice solo la clave publicable de Supabase. Nunca guarde claves privadas, de servicio o SMTP en variables `NEXT_PUBLIC_*`. Si cambia las variables, vuelva a desplegar.

**Desarrollo, vista previa y producción usan la misma base de Supabase.** Las acciones de administración afectan a los registros reales. Para probar el portal con datos ficticios, configure una base de pruebas aparte y cambie las variables del entorno correspondiente. Aplique las migraciones y configure el plan desde un entorno privado según [README.md](README.md) antes de publicar la aplicación.

## 1. Preparar el equipo local

Con Node.js 24 y npm, ejecute los siguientes comandos en la carpeta que contiene `package.json`. Para una prueba local con Supabase, copie `.env.example` a `.env.local` y complete las variables públicas. Mantenga los archivos locales de entorno fuera del repositorio.

```sh
npm ci
npm test
npm run typecheck
npm run build
npm start
```

## 2. Preparar los correos de acceso

Siga [la guía de acceso](ACCESOS.md) para configurar Supabase Auth, el proveedor SMTP, la plantilla de invitación y el segundo factor. El despliegue de Vercel solo publica la aplicación. Aplique primero las migraciones pendientes en Supabase, incluida `initial_activation`. Despliegue las funciones `invitar-propietario` y `cambiar-clave-inicial` con `verify_jwt = true`. Ambas admiten solicitudes del navegador desde el dominio principal.

En **Authentication → Email Templates → Invite user**, guarde la [plantilla de invitación](supabase/templates/invite.html) conservando `#activar={{ .TokenHash }}`. La clave inicial se entrega por un canal separado. Nunca la agregue a la plantilla ni a la URL.

### Preparar el formulario de contacto

Aplique la migración `private_contact_messages` y publique la función `recibir-consulta` junto con sus archivos `handler.ts` y `contact.ts`. El sitio llama a esta función con la clave publicable, sin sesión de usuario. La función verifica la clave con `SUPABASE_PUBLISHABLE_KEYS` y usa la credencial de servicio únicamente dentro de Supabase. Respete el ajuste específico de JWT de cada función en `supabase/config.toml`. El formulario admite el origen `https://www.cravosurenergia.com`. Para desarrollo, simule las respuestas o despliegue en un proyecto aislado con su propio origen.

Antes de anunciar el correo comercial como canal de recepción, compruebe su configuración MX y pruebe la entrega con autorización. El formulario guarda las consultas en el portal, independientemente del correo comercial.

## 3. Desplegar desde GitHub

1. Suba los cambios a una rama de trabajo y abra una solicitud de integración hacia `main`.
2. Revise el estado de Vercel en la solicitud y abra la vista previa con una cuenta autorizada. Compruebe el identificador de la revisión y evite las operaciones administrativas de prueba sobre datos reales.
3. Tras aprobar la publicación, integre en `main` la versión de `vercel.json` que permite el despliegue de producción. Vercel generará la versión del dominio a partir de esa rama. Verifique en **Deployments** que el identificador del commit coincida con el de GitHub.

## 4. Verificar antes de invitar a los propietarios

- Confirme que Vercel indique **Ready** y que el dominio sin `www` lleve al portal en HTTPS con `www`.
- En un celular sin sesión, compruebe el recorrido del plano, el enlace al sector y los dos PDF. Verifique que ni la portada ni los documentos divulguen condiciones económicas o avances y que las rutas retiradas devuelvan HTTP 404.
- Revise **Site URL** y active la cuenta administradora reservada mediante invitación. Verifique el acceso a [Administración](https://www.cravosurenergia.com/#administracion) con una aplicación de autenticación.
- En una base de pruebas, ejecute [la prueba de activación](tests/initial_activation.sql). Con un destinatario autorizado, valide la entrega del enlace y la clave inicial por canales separados. Compruebe que confirmar el correo no dé acceso a los datos hasta crear una contraseña personal y volver a iniciar sesión. La clave inicial debe dejar de funcionar al terminar la activación.
- Verifique la recuperación de contraseña y el cierre de sesión. Compruebe que el propietario no tenga permisos administrativos ni vea lotes ajenos.
- Revise el aviso de privacidad y los canales de atención antes de comunicar el enlace. Consulte [README.md](README.md) para vincular lotes y confirmar abonos.
