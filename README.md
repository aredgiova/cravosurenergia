# Cravo Sur Energía · La Castellana

Portal de propietarios en español de Colombia. Next.js 16, App Router, React 19, TypeScript, CSS Modules y Supabase Auth con PostgreSQL. Next.js renderiza los comunicados públicos en el servidor. El navegador consulta el perfil, los lotes y los pagos con la sesión del usuario y las políticas de acceso por fila (RLS) de Supabase. El portal no recibe transferencias.

## Despliegue en Vercel

Consulte [la guía de publicación](VERCEL.md) para revisar la integración con GitHub, configurar Supabase y verificar el dominio. El acceso administrativo requiere validar el correo reservado.

## Desarrollo

Use Node 24 y npm. Ejecute `npm ci`, copie `.env.example` a `.env.local` y complete las dos variables con la URL y la clave **publishable** del proyecto. No use claves de servicio. Ejecute `npm run dev` y abra http://localhost:3000. La aplicación incluye un ejemplo con datos ficticios en memoria.

- `npm test` ejecuta las pruebas de cálculo, interfaz y renovación de la sesión.
- `npm run typecheck` comprueba TypeScript.
- `npm run build` compila la aplicación con renderizado en servidor. Use `npm start` para ejecutarla localmente. Los cambios en variables públicas requieren una nueva compilación.
- El archivo `tests/permissions.sql` verifica los permisos en una transacción con ROLLBACK. Ejecútelo como postgres en una base de pruebas con la migración aplicada. La prueba puede avanzar la secuencia de auditoría.

## Base de datos y autenticación

El portal usa `@supabase/ssr` y cookies compartidas entre el navegador y el servidor. En Next.js 16, `proxy.ts` llama a `auth.getClaims()` y propaga las cookies renovadas a la página y a la respuesta del navegador. Todas las vistas usan la ruta raíz. Si agrega rutas con sesión, amplíe el `matcher` del proxy. Los clientes de servidor se crean para cada solicitud. La portada sigue disponible para visitantes sin sesión.

Para una instalación independiente, aplique el archivo de `supabase/migrations` en una base vacía. Habilite el registro por correo con confirmación obligatoria. Configure Site URL y Redirect URLs para el origen exacto del portal, incluida la barra final. Configure SMTP para destinatarios externos y pruebe confirmación, recuperación de contraseña y cierre de sesión. Abra los enlaces en el mismo navegador desde el que se solicitó el correo para completar PKCE.

En una instalación independiente, antes de registrar al primer administrador, el operador de la base debe reservar su correo con una instrucción parametrizada en un entorno privado. Sustituya el valor de ejemplo por el correo verificado de la empresa.

```sql
insert into private.admin_access (email) values (lower('admin@example.invalid'));
```

El rol queda ligado al identificador de la cuenta al verificar el correo. El registro solo recoge el nombre como dato de presentación. El rol se resuelve en la base de datos. La lista de administradores y la auditoría carecen intencionalmente de permisos directos para la aplicación.

## Uso

1. Un propietario se registra y verifica su correo. No ve abonos hasta tener lotes asignados.
2. Administración comprueba la identidad y la titularidad por un medio independiente. Vincula cada lote al perfil correcto. El código de lote es único y el nombre que declara la persona no acredita titularidad.
3. Administración registra fecha, valor entero en COP y referencia única del abono. El movimiento se crea en revisión. Se confirma únicamente al verificar el extracto. Para una corrección se anula el registro y se ingresa el dato correcto. La anulación es definitiva y queda auditada.
4. El propietario puede cambiar de lote, ver el historial filtrado e imprimir el estado de cuenta con todos los movimientos del lote seleccionado. El reparto entre inicial y cuotas es una estimación. No se calculan mora ni vencimientos.
5. Administración publica únicamente avances generales. La noticia más reciente determina la etapa mostrada. Los comunicados son públicos en Supabase. No incluya nombres, saldos o identificadores de propietarios.

El portal no sincroniza hojas de cálculo. Antes de invitar a los residentes, revise el envío de correos, el aviso de privacidad y los canales de atención.
