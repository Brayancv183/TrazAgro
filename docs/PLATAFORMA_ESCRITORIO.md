# Plataforma web para computador

Empezada el 15 dic 2026. Es **la misma app** (`apps/mobile`, Expo), corriendo en el navegador con una distribución para pantalla grande. Así comparte los datos, la sincronización, los permisos y los cálculos con el celular, y no hay que programar todo dos veces.

- Probar en tu equipo: vista previa `mobile-web` (puerto 8081) y abrir http://localhost:8081/ingresar. Para el código por SMS en desarrollo, prender también `backend` (puerto 4000): el código aparece en pantalla.
- La página de venta (carpeta aparte `TrazAgro Pagina`) tiene el botón **Ingresar** que lleva aquí.

## Hecho

- [x] **Pantalla de inicio de sesión** (`src/app/ingresar.tsx`). En computador: foto de un ganadero a la izquierda con el mensaje "Lo que registras en el potrero, aquí en tu computador", el QR y los botones de App Store y Google Play; a la derecha, número de celular → código por SMS → entra y baja los datos de la nube. En pantallas angostas se acomoda en una sola columna. Si ya hay sesión, entra directo.
- [x] Botones de tiendas y QR en `src/ui/web/StoreBadges.tsx` y `src/ui/web/qr.ts`.
- [x] **Distribución de computador** (`src/ui/web/DesktopShell.tsx` y `Sidebar.tsx`), solo en el navegador desde 960 px de ancho (`src/ui/web/desktop.ts`):
  - Menú lateral verde en lugar de la barra de abajo. Grupos: Inicio/Animales/Alertas/Agenda, Registrar, Mi negocio, Mi finca, Más. Costos y Métricas solo aparecen a quien puede ver la plata, como en el celular.
  - Selector de finca arriba del menú y, abajo, el usuario con acceso a Cuenta y respaldo.
  - "Escanear arete" no está en el menú: en computador el arete se busca en Animales.
  - Los paneles que suben desde abajo en el celular se abren como ventana centrada.
  - El botón flotante ("Anotar", "Nuevo") baja a la esquina porque no hay barra abajo.
  - La bienvenida (preguntas y autorización de datos) se ve como columna centrada.
- [x] **Sesión obligatoria en computador**: sin cuenta, cualquier dirección lleva a `/ingresar`. Al cerrar sesión (o si la sesión vence) vuelve a Ingresar. En el celular, y en ventanas angostas, la app sigue funcionando sin cuenta como antes.

## Qué va en el computador y qué no (propuesta)

| Módulo | Computador | Por qué |
|---|---|---|
| Animales | Sí, **mejor**: tabla grande con filtros, ordenar y editar varios a la vez | En pantalla grande se revisa el hato completo |
| Reportes e ICA, Métricas, Costos | Sí, **mejor**: imprimir, descargar Excel/PDF, gráficas grandes | Es trabajo de oficina |
| Inventario, Agenda, Alertas, Lotes, Equipo y permisos, Suscripción | Sí | Administración |
| Mapa y potreros | Sí, **mejor** | Se dibuja y se ve más fácil en pantalla grande |
| Salud, Reproducción, Leche, Pesajes | Sí | Para pasar lo que quedó en papel o revisar historiales |
| VetConecta, Tienda, Fotos | Sí | En computador las fotos se **suben** desde el equipo en vez de tomarlas |
| Escanear arete con la cámara | **No** | En su lugar: buscar por número, o un lector RFID USB que escribe el número como un teclado |
| "Ruta del día" del potrero | Cambia | En computador es un **resumen del día** en el inicio |
| Funcionar sin señal y avisos al celular | No es la promesa | El computador normalmente tiene internet; los avisos se ven en la campana |
| Nuevo, solo computador | Más adelante | Importar y exportar Excel en grande, ver varias fincas a la vez |

## Siguientes pasos

- [ ] Rehacer **Animales** como tabla para computador (columnas, ordenar, filtros y editar varios a la vez). Hoy se ve la lista del celular a lo ancho.
- [ ] **Inicio de computador**: resumen del día con tarjetas en varias columnas (hoy es la pantalla del celular estirada).
- [ ] Repasar pantalla por pantalla las que se ven muy estiradas (formularios a una columna de máximo ~720 px).
- [ ] En el perfil del animal, "Agregar foto" debe decir **subir foto** en computador.

## Pendientes antes de publicar

- [ ] **Enlaces de las tiendas** (`STORE_URLS` en `src/ui/web/StoreBadges.tsx`) cuando la app esté en App Store y Google Play. Hoy llevan a trazagro.com.
- [ ] **QR de descarga**: generar el QR con el enlace directo de descarga y pegar su trazo en `src/ui/web/qr.ts` (y el mismo en la página web y los folletos).
- [ ] **Dirección de la plataforma**: publicar la versión web (por ejemplo `app.trazagro.com`, con `npx expo export --platform web`) y poner esa dirección en el botón Ingresar de la página (`TrazAgro Pagina/sitio/index.html`, marcado CAMBIAR).
- [ ] **Servidor**: permitir que `app.trazagro.com` llame al backend (CORS) y que los SMS salgan de verdad (hoy en desarrollo el código se muestra en pantalla).
- [ ] En el navegador, los datos de una cuenta solo se abren en **una pestaña a la vez**; si hay dos abiertas, la segunda muestra "Cierra otras ventanas de TrazAgro". Decidir si se deja así o se maneja mejor.
