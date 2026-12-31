# SD Tech Systems App

Panel de SD Tech Systems para llevar clientes, catálogo de precios y, en las próximas etapas, cotizaciones, proyectos, cobros, reuniones y el portal de seguimiento para clientes.

| Dirección | Para qué |
| --- | --- |
| `https://panel.sdtechsystems.dev` | Panel de Juan (y colaboradores). Protegido con Cloudflare Access. |
| `https://clientes.sdtechsystems.dev` | Portal de clientes. Por ahora es una página temporal. |

Diseño: [`docs/superpowers/specs/2026-11-25-sdtech-systems-app-design.md`](docs/superpowers/specs/2026-11-25-sdtech-systems-app-design.md).

## Cómo está hecho

- **Panel:** React + Vite + Tailwind + shadcn/ui (`src/`). Instalable como app en el celular (PWA). Abre desde la copia guardada en el equipo; cuando hay una versión nueva sale un aviso con el botón «Actualizar» (`src/lib/app-update.ts`), sin recargar solo.
- **Servidor:** un Cloudflare Worker (`worker/`) que sirve el panel, su API (`/api/admin/*`) y el portal de clientes según el dominio.
- **Datos:** Cloudflare D1 (base SQLite). Es la única fuente, así que celular y computador ven lo mismo. El Worker crea y actualiza las tablas solo, al primer uso (`worker/db/migrations.ts`).
- **Login:** Cloudflare Access pide el correo. El Worker verifica el token de Access y el rol del usuario (dueño o colaborador).
- **Código compartido:** dinero, teléfonos y búsqueda (`shared/`).
- **Marca:** kit oficial SD Tech Systems v1.1: logos SVG en `public/brand/` y DejaVu Sans en `public/fonts/` (licencia incluida).

## Apps de clientes

La sección **Apps** (`/apps`) lleva las apps instaladas a clientes (EasyDrink, SD Tech Imports):

- estado del enlace (el cron lo revisa cada hora), versión de cada dispositivo y fecha de la última copia en la nube;
- licencia de actualizaciones: plan, valor, hasta cuándo y botón para renovar un año más (desde el vencimiento, o desde hoy si ya venció);
- copia en la nube: "Sin vencimiento" (apps propias) o con fecha "hasta". Las apps nuevas traen 3 meses; botones para activar o renovar por años y para desactivar. Vencida, la app deja de subir copias pero puede descargarlas 60 días; después se cierra. Los datos del teléfono no se tocan;
- alertas: app caída, sin copia en la nube hace 3 días (solo si tiene la nube activa), nube por vencer o vencida, licencias vencidas o por vencer en 30 días, dispositivos con versión anterior;
- **Novedades** (`/apps/novedades`): lo que publicas aparece como ventana emergente en las apps con actualizaciones vigentes.

Cada app tiene una clave. Al publicar la app del cliente en Cloudflare se agregan dos variables de compilación, que se copian desde la ficha de la app:

| Variable | Valor |
| --- | --- |
| `VITE_PANEL_URL` | `https://clientes.sdtechsystems.dev/api/apps/checkin` |
| `VITE_PANEL_KEY` | La clave de la app (`app_…`) |

La app se reporta en `POST /api/apps/checkin` (dominio público `clientes.`, con límite de peticiones) y solo envía dispositivo, versión, nombre de la tienda y fechas de copia. Cuando vence la licencia, la app sigue funcionando: solo deja de ver las novedades nuevas y muestra el aviso para renovar. La respuesta también trae `cloud` (estado de la copia en la nube, `canUpload`, `canDownload`), que la app respeta. El Worker de copias de cada app consulta lo mismo en `GET /api/apps/cloud` (con la clave de la app) antes de guardar o entregar una copia.

### Códigos para verificadores de AuditorTech

**Apps › Códigos** (`/apps/codigos`, en el menú de la izquierda debajo de Apps, solo el dueño) crea códigos que abren **todos los módulos y el logo propio, nunca Pro**. En AuditorTech se escriben en Ajustes › Ayuda y soporte › «Tengo un código».

- **Cupo:** cada código sirve en los teléfonos que se diga. Lo cuenta el panel, no la app. Lo recomendado es un código por persona.
- **Amarrado al teléfono:** la app canjea el código en `POST https://clientes.sdtechsystems.dev/api/apps/code` y recibe un acceso firmado para ese teléfono; copiado a otro no sirve.
- **Se puede apagar:** la app renueva cada día. Apagado el código, el acceso se cierra la próxima vez que se conecte; sin internet, a los 14 días como mucho.
- **Quitar un teléfono** libera su lugar (cambió de teléfono o reinstaló la app). Quien tenga el código puede volver a entrar: para cerrarle el acceso se apaga el código.
- **Lo que ningún código evita:** quien modifique la app en su teléfono puede quitarle los candados, con código o sin él. Lo que Pro hace en la nube lo tiene que comprobar un servidor.

Se guarda el nombre que escribes, un número al azar por teléfono, la versión de la app y las fechas.

**Llave.** El acceso se firma con el secreto `CODES_PRIVATE_KEY` (ECDSA P-256, PKCS8 en base64). Es solo para los códigos, distinta de la de las compras: la app no le acepta Pro. La pública va en `clientes/auditortech-play/cliente.json` de `sdtech-modules-base` (`opciones.codigos.llave`). El par se crea allá con `node scripts/llave-derechos.ts`. Si se cambia la llave hay que publicar una versión nueva de la app.

## Correr en el computador

Node 22 y npm.

```sh
npm ci
cp .dev.vars.example .dev.vars   # pon tu correo
npm run build                    # corre dos compilaciones de Vite: el panel y dist/pdf/portal.js
npx wrangler dev --local         # http://localhost:8787, entra sin login con DEV_AUTH_EMAIL
```

Pruebas y revisiones:

```sh
npm test
npm run typecheck
npm run lint
```

## Puesta en marcha (una sola vez)

### 1. Conectar el repositorio a Cloudflare

En el panel de Cloudflare: **Workers & Pages → Crear → Importar un repositorio**.

- **Repositorio:** `SDTechSystems/sdtech-systems-app`, rama `main`.
- **Comando de compilación:** `npm run build`.
- **Comando de despliegue:** `npx wrangler deploy`.

En el primer despliegue Cloudflare crea solo:
- la base D1 `sdtech-systems`;
- los dominios `panel.sdtechsystems.dev` y `clientes.sdtechsystems.dev`.

La base D1 `sdtech-systems` ya existe y su `database_id` está en `wrangler.jsonc`.

### 2. Proteger el panel con Cloudflare Access

**Zero Trust → Access → Aplicaciones → Agregar → Self-hosted:**

- **Nombre:** SD Tech Systems Panel.
- **Dominio:** `panel.sdtechsystems.dev`. Solo el panel; `clientes.` queda público.
- **Política:** «Permitir», con *Emails* igual a tu correo.
- **Al guardar, copia dos datos:**
  - el **Application Audience (AUD) Tag**, de la pestaña de la aplicación;
  - tu **team domain**, en **Zero Trust → Configuración → Personalización**. Tiene la forma `<equipo>.cloudflareaccess.com`.

Si Zero Trust te pide escoger un plan, el **Free** basta (hasta 50 usuarios). Puede pedir una tarjeta aunque no cobre.

Cuando la sesión de Access vence (dura 730 horas, unos 30 días), el panel lleva solo al login por `/api/login` y vuelve a la misma página. No basta con recargar: el service worker contesta las páginas desde el equipo, menos las rutas de `shared/sw-routes.ts` (`/api/` y `/cdn-cgi/`, donde Access termina el login).

### 3. Pegar los secretos en el Worker

**Workers & Pages → sdtech-systems-app → Configuración → Variables y secretos → Agregar**. Usa el tipo **Secreto** en los tres:

| Nombre | Valor |
| --- | --- |
| `OWNER_EMAIL` | Tu correo (el mismo de la política de Access) |
| `ACCESS_TEAM_DOMAIN` | `<equipo>.cloudflareaccess.com` |
| `ACCESS_AUD` | El AUD Tag del paso 2 |

Se usan secretos porque las variables de texto que no están en `wrangler.jsonc` se borran en cada despliegue.

### 4. Agregar a un socio (cuando haga falta)

1. Agrega su correo a la política de Access del paso 2.
2. En el panel, **Ajustes → Usuarios → Agregar**.

Las dos cosas son necesarias: Access lo deja entrar y el panel le da el rol de colaborador. Un colaborador no ve precios, pagos, catálogo ni ajustes.

### 5. Google Drive, NIT y medios de pago (cuentas de cobro, recibos y archivos)

1. **Google Cloud** (el mismo proyecto de Calendar):
   - activar la **Google Drive API**;
   - en la pantalla de consentimiento, agregar el permiso `https://www.googleapis.com/auth/drive.file`.
2. En el panel, **Ajustes → Google → Reconectar**, y aceptar Calendar y Drive.
3. **Ajustes → Empresa:** NIT y leyenda fiscal.
4. **Ajustes → Medios de pago:** número de Nequi y revisar la lista.

## Licencia

Código bajo licencia MIT (ver `LICENSE`). Los logos de SD Tech Systems son de la marca y no se incluyen en esa licencia. Tipografía DejaVu: ver `public/fonts/LICENCIA_DejaVu.txt`.
