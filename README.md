# Cravo Sur Energía · La Castellana

Portal de propietarios en español de Colombia. Next.js 16, App Router, React 19, TypeScript, CSS Modules y Supabase Auth con PostgreSQL. La portada presenta la empresa y la urbanización. Solo después del inicio de sesión se consultan el perfil, los lotes, los pagos, las condiciones y los comunicados. Supabase controla las lecturas con políticas de acceso por fila (RLS). El portal no recibe transferencias.

## Despliegue en Vercel

Consulte [la guía de publicación](VERCEL.md) para revisar la integración con GitHub, configurar Supabase y verificar el dominio. Lea [la guía de acceso](ACCESOS.md) antes de enviar invitaciones. El acceso administrativo exige correo reservado, invitación y segundo factor.

## Desarrollo

Use Node 24 y npm. Ejecute `npm ci`, copie `.env.example` a `.env.local` y complete las dos variables con la URL y la clave **publishable** del proyecto. No use claves de servicio. Ejecute `npm run dev` y abra http://localhost:3000. Para pruebas de cuentas utilice una base aislada con datos ficticios.

- `npm test` ejecuta las pruebas de cálculo, interfaz, renovación de sesión, invitaciones y segundo factor.
- `npm run typecheck` comprueba TypeScript.
- `npm run build` compila la aplicación con renderizado en servidor. Use `npm start` para ejecutarla localmente. Los cambios en variables públicas requieren una nueva compilación.
- El archivo `tests/permissions.sql` verifica los permisos en una transacción con ROLLBACK. Ejecútelo como postgres en una base de pruebas con las migraciones aplicadas. La prueba puede avanzar la secuencia de auditoría.

## Portada y plano

La galería contiene imágenes ilustrativas. El esquema de `public/media/plano.svg` se basa en el plano urbanístico de abril de 2014 y omite las anotaciones y los identificadores de lotes. La vista satelital de Google Maps se centra en el sector aproximado. Antes de indicar un acceso o publicar coordenadas precisas, confirme el sistema de referencia y la entrada al predio.

Mantenga el DWG original, los datos personales y las condiciones económicas fuera de Git y de los archivos públicos. Revise también el contenido y los metadatos de los PDF, las imágenes y los enlaces anteriores al reemplazarlos.

## Presentación y consultas

- `/nosotros/` describe los servicios y enlaza a `/contacto/?tema=solar` y los demás temas admitidos. Solo se usan códigos públicos en los enlaces.
- El formulario de `/contacto/` recopila nombre, correo, tema, mensaje y autorización. La función de Supabase `recibir-consulta` comprueba la clave publicable del proyecto, el origen de producción y los campos. Utiliza la función SQL restringida `submit_contact_message`. La dirección IP no se almacena en el buzón. Los identificadores seudónimos para límites vencen a los 15 minutos y se purgan en el siguiente envío válido.
- En **Administración → Consultas**, una cuenta administradora con segundo factor puede recargar la lista, leer un mensaje, abrir su cliente de correo para responder y marcar la consulta como atendida o pendiente. El sitio no envía correos automáticos. El buzón comercial requiere un proveedor de correo y registros de recepción independientes de Vercel y Supabase.
- Revise el aviso de privacidad, el plazo de conservación, las solicitudes sobre datos personales y el canal de respuesta con el responsable de la empresa. Si cambia la autorización, versione el texto y el registro del consentimiento en la misma publicación.
- Las pruebas aisladas de `tests/contact_messages.sql` verifican roles, consentimiento, límites y duplicados con datos ficticios. Requieren una base de pruebas con el buzón vacío. Nunca las ejecute en producción.

## Base de datos y autenticación

El portal usa `@supabase/ssr` y cookies compartidas entre el navegador y el servidor. En Next.js 16, `proxy.ts` llama a `auth.getClaims()` y propaga las cookies renovadas a la página y a la respuesta del navegador. Las vistas privadas comparten la ruta raíz. El proxy cubre también las rutas públicas de la empresa. Si agrega páginas, amplíe el `matcher` del proxy para aplicar la política de seguridad de contenido. Los clientes de servidor se crean para cada solicitud. La portada sigue disponible para visitantes sin sesión.

Para una instalación independiente, aplique los archivos de `supabase/migrations` en orden cronológico en una base vacía. En una sesión privada de administración de la base, cree la única fila de `public.project_terms` con `id = 1`, `initial` e `installment` en pesos enteros y `installments` con el número de cuotas acordado. El portal requiere esta configuración y nunca usa importes predeterminados. Despliegue la función `invitar-propietario` con comprobación de JWT y configure correo, plantilla, confirmación obligatoria y TOTP según [ACCESOS.md](ACCESOS.md). Desactive el registro público. La recuperación de contraseña usa PKCE y requiere el mismo navegador en que se solicitó el enlace.

En una instalación independiente, antes de invitar al primer administrador, el operador debe reservar su correo verificado en un entorno privado. Ejemplo para una base nueva con una dirección ficticia.

```sql
insert into private.admin_access (email) values (lower('admin@example.invalid'));
```

El rol queda ligado al identificador de la cuenta al verificar el correo. La base comprueba el segundo factor y la autorización en cada operación administrativa. Las tablas privadas de administradores, autorizaciones de invitación y auditoría carecen intencionalmente de permisos directos para la aplicación.

## Uso

1. Administración valida al destinatario e invita al propietario en **Administración → Propietarios**. El propietario activa su cuenta con el enlace personal, crea su contraseña e inicia sesión. No ve abonos hasta tener lotes asignados.
2. Administración comprueba la identidad y la titularidad por un medio independiente. Vincula cada lote al perfil correcto. El código de lote es único y el nombre que declara la persona no acredita titularidad.
3. Administración registra fecha, valor entero en COP y referencia única del abono. El movimiento se crea en revisión. Se confirma únicamente al verificar el extracto. Para una corrección se anula el registro y se ingresa el dato correcto. La anulación es definitiva y queda auditada.
4. El propietario puede cambiar de lote, ver el historial filtrado e imprimir el estado de cuenta con todos los movimientos del lote seleccionado. El reparto entre inicial y cuotas es una estimación. No se calculan mora ni vencimientos.
5. Administración publica únicamente avances generales. La noticia más reciente determina la etapa mostrada. Los comunicados son comunes a las cuentas verificadas del portal. No incluya nombres, saldos o identificadores de propietarios.

El portal no sincroniza hojas de cálculo. Antes de invitar a los residentes, revise el envío de correos, el aviso de privacidad y los canales de atención.
