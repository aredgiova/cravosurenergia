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

**Desarrollo, vista previa y producción usan la misma base de Supabase.** Las acciones de administración afectan a los registros reales. Para revisar la interfaz, use «Explorar una cuenta de ejemplo». Para probar operaciones de escritura con datos ficticios, configure una base de pruebas aparte y cambie las variables del entorno correspondiente. La migración ya está aplicada en la base actual.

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

1. En el panel de Supabase, abra **Authentication → URL Configuration** y agregue `https://www.cravosurenergia.com/` a **Redirect URLs**. Mantenga las direcciones anteriores que sigan en uso. Cuando el dominio esté activo, use esa misma dirección como **Site URL**.
2. Mantenga activas la autenticación por correo y la confirmación de correo obligatoria. Configure SMTP en **Authentication** con un remitente verificado. El envío predeterminado de Supabase se limita a miembros autorizados del equipo. Consulte la [guía de envío](https://supabase.com/docs/guides/auth/auth-smtp).
3. El alta y la recuperación vuelven al origen que inició la solicitud. Abra el enlace en el mismo navegador y dispositivo. Si se prueba el acceso en una vista previa, autorice únicamente la URL exacta con barra final y retírela después. Evite comodines para dominios compartidos.

## 3. Desplegar desde GitHub

1. Suba los cambios a una rama de trabajo y abra una solicitud de integración hacia `main`.
2. Revise el estado de Vercel en la solicitud y abra la vista previa con una cuenta autorizada. Compruebe el identificador de la revisión y evite las operaciones administrativas de prueba sobre datos reales.
3. Tras aprobar la publicación, integre en `main` la versión de `vercel.json` que permite el despliegue de producción. Vercel generará la versión del dominio a partir de esa rama. Verifique en **Deployments** que el identificador del commit coincida con el de GitHub.

## 4. Verificar antes de invitar a los propietarios

- Confirme que Vercel indique **Ready** y que el dominio sin `www` lleve al portal en HTTPS con `www`.
- Compruebe la portada, la cuenta de ejemplo, las 14 cuotas y la descarga de los tres documentos en un celular.
- Revise **Site URL**. Pruebe el [registro](https://www.cravosurenergia.com/#registro) de la cuenta administradora reservada. Verifique el correo y el acceso a Administración. No comparta la contraseña.
- Con una cuenta externa autorizada, valide el registro, la recuperación de contraseña y el cierre de sesión. Compruebe que la cuenta no tenga permisos administrativos ni vea lotes ajenos.
- Revise el aviso de privacidad y los canales de atención antes de comunicar el enlace. Consulte [README.md](README.md) para vincular lotes y confirmar abonos.
