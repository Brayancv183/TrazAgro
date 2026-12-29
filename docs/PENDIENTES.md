# Pendientes de TrazAgro

Lista viva de lo que falta probar, decidir y construir. Actualizada el 29 dic 2026 (con lo que probaste y marcaste «ya» en la 9.1 y la 9.2; antes: arreglos 1 a 21 de la revisión completa, widget de Android, las mejoras de lo que ya existe y lo demás de esa revisión; resumen en `Pendientes_TrazAgro_9.3.docx`, que se genera con `python scripts/generar_pendientes.py 9.3`).
Historial: `Cambios_que_faltan_TrazAgro.docx`, `Revision_cambios_TrazAgro.docx` y `Preguntas_y_respuestas_TrazAgro.docx` (primera ronda); `Revision_cambios_TrazAgro_2.0.docx` y `Preguntas_y_respuestas_TrazAgro_2.0.docx` (ronda 2.0); `Revision_cambios_TrazAgro_3.0.docx` y `Preguntas_y_respuestas_TrazAgro_3.0.docx` (ronda 3.0); `Pendientes_TrazAgro_4.0.docx`, `5.0` y `6.0` (este último con tus notas de lo probado el 9 dic).
Plataforma web para **computador** (la misma app en el navegador): ver `docs/PLATAFORMA_ESCRITORIO.md`.

## 1. POR PROBAR

Necesitan el **APK nuevo** (cámara, recordatorios, archivos, imprimir y compartir), **dos celulares** o el **servidor en internet**. Cada uno dice cómo probarlo.

- [x] **Probado (17 dic) · Respaldo automático (8 dic)** (APK nuevo, sesión iniciada, finca real):
  - [x] Al guardar: anota 3 vacunas seguidas sin pasar por Inicio; a los ~4 s suben juntas (en Cuenta, «Todo está respaldado»).
  - [x] Al volver a la app: déjala en segundo plano, cambia algo desde otro celular de la finca, vuelve: llega solo.
  - [x] Al volver la señal: modo avión, anota algo (Inicio dice «Sin señal · 1»), quita el modo avión: sube solo en unos segundos.
- [x] **Probado (17 dic) · Sesión que se renueva sola (8 dic):** quien usa la app no vuelve a recibir código; la sesión solo vence tras **6 meses sin sincronizar**. Si vence, Inicio dice «Sesión vencida · Entrar» (antes decía «Sin señal»), Cuenta trae el número escrito y explica; los datos siguen en el celular. Probado en la vista web; falta en el celular.
- [ ] **POR PROBAR · Arreglos del 23 dic** (los reviso el computador con pruebas; falta verlos en tu celular). Haz primero esta prueba, porque son los de salud, plata y pérdida de datos:
  - [x] **Actualizar sin perder nada:** instala la versión nueva encima de la que tienes, sin borrar la app. Deben seguir tus animales, fotos, precio de la leche y venta automática.
  - [x] **Leche en retiro:** trata una vaca con un producto que tenga retiro de leche y ve a Leche → Anotar. Debe salir en rojo con la fecha. Con «Total del tanque» no deja guardar hasta confirmar que esa leche no va ahí. En la venta, esos litros aparecen aparte y no cuentan.
  - [x] **Corregir una vacuna o un pesaje:** ficha del animal → Trazabilidad → toca el registro. Cambia la dosis, la fecha o los kilos. Si se anotó igual en varios animales, pregunta si corriges uno o todos. Revisa que el inventario se ajuste.
  - [x] **Corregir un gasto o un ingreso:** Costos → toca la categoría → toca el movimiento → «Corregir o borrar». Los que salen del ordeño se corrigen en Leche.
  - [x] **Venta automática con dos celulares:** actívala en el del dueño, anota un ordeño en el del vaquero y sincroniza los dos. Debe sumar en Costos del dueño. Corrige y borra el ordeño: el ingreso cambia solo. El vaquero no debe ver el precio.
  - [x] **Pasar un animal a otro usuario:** con un animal en retiro, la otra persona debe ver el nombre del medicamento y los días que faltan.
  - [x] **Pasar un animal entre tus fincas:** en la finca nueva debe estar todo su historial.
  - [x] **Cambiar el retiro de un producto:** Inventario → edita los días. Pregunta si vale de ahora en adelante o también para lo ya aplicado.
  - [x] **Dos compras sin señal:** en dos celulares en modo avión agrega el mismo producto y luego conéctalos. Deben sumar las dos.
  - [ ] **Fotos sin señal** (APK nuevo): toma fotos en modo avión, cierra la app, borra la caché de TrazAgro en los ajustes de Android y vuelve a abrir. Deben seguir y subir al conectarte.
  - [ ] **VetConecta** (necesita `ANTHROPIC_API_KEY`): haz más de 11 preguntas seguidas, sal y vuelve a entrar. La conversación sigue. «Nueva conversación» la borra. Al cerrar sesión también se borra.
  - [ ] **Plan pagado durante la prueba:** desde el panel pon Pro a alguien que esté en la prueba de Esencial. La app debe mostrar Pro.
  - [x] **Mes gratis guardado:** si el que invita tiene un plan sin fecha final, «Invita a un vecino» dice que los 30 días quedan guardados. Se suman cuando le pongas fecha en el panel.
- [ ] **POR PROBAR · Mejoras del 23 dic** (las revisó el computador con pruebas; falta verlas en tu celular):
  - [x] **Actualizar primero el servidor** y después instalar el APK nuevo. La app vieja sigue funcionando con el servidor nuevo.
  - [x] **Quién anotó:** pon tu nombre en Cuenta → «Tus datos». Con dos personas en la finca, lo que anota una le sale a la otra con su nombre en Trazabilidad, Leche, Costos y Agenda. Lo anotado antes de esta versión no trae nombre.
  - [x] **Vacunar sin inventario:** Registrar → Vacuna → producto → «No lo tengo en inventario». Escribe nombre y días de retiro. El animal debe quedar en retiro y el inventario igual.
  - [x] **Producto vencido:** elige uno vencido. Debe pedir que confirmes.
  - [x] **Aborto:** Reproducción → toca una preñada → «Aborto: perdió la cría». Vuelve a quedar vacía.
  - [x] **Padre y mellizos:** anota un servicio con un toro del hato y luego la cría; el padre sale sugerido. Con «Mellizos (2)» pide la segunda cría y cuenta un solo parto.
  - [x] **Parto atrasado:** la alerta sigue hasta que anotes parto, aborto o que no estaba preñada.
  - [x] **Ordeño repetido:** anota dos veces la misma jornada. Pregunta si lo suma o lo reemplaza.
  - [x] **Leche para terneros o casa:** no debe sumar en la venta. Prueba también vender leche con otra fecha.
  - [x] **Lotes:** busca y usa «Elegir todos» al mover animales. Pon hectáreas y cuántos animales le caben; al pasarte sale el aviso.
  - [x] **Reportes:** el sanitario trae lote, retiro y quién lo aplicó. En Excel, suma la columna de plata.
  - [x] **Pedido de la Tienda:** envía uno. Se abre tu WhatsApp de ventas y aparece en el panel, en «Pedidos». Cambia el estado y mira que le llegue a la app. Sin señal queda esperando y sale después.
  - [x] **Invitar:** la persona ya no entra sola. Le sale una tarjeta en Inicio y debe aceptar. Mientras tanto la ves en «Invitaciones sin aceptar».
  - [x] **Salir de una finca:** entra con el celular del vaquero → Equipo → «Salir de esta finca». Lo que anotó se queda en la finca.
  - [x] **Pasar la finca a otro dueño:** hazlo con una finca de prueba. Los dos ponen un código por SMS. Quien la entrega queda como administrador.
  - [x] **Recordatorios de la agenda:** los tuyos deben verse en tus otros celulares. Con «Para todo el equipo» los ven todos.
  - [x] **Computador:** en Animales ordena por columna, marca varios y prueba Registrar, Mover de lote y Compartir. Inicio sale en tres columnas.
  - [ ] **Roles del panel:** pon un número como `:ventas` y otro como `:soporte` en `ADMIN_PHONES` y mira qué secciones ve cada uno.
- [ ] **POR PROBAR · Widget de Android (23 dic)** (necesita **APK nuevo**; no sale en Expo Go). Deja el dedo en un espacio vacío de la pantalla de inicio → Widgets → TrazAgro:
  - [ ] **Hoy en la finca (4×2):** muestra tareas, notas de hoy y animales en retiro. Marca y desmarca un círculo, cambia de finca con las flechas y toca «+ Registrar». Tocar el fondo abre la Agenda de esa finca.
  - [ ] **Qué significa marcar:** solo dice «ya lo hice», en ese celular. No anota la vacuna ni el pesaje. En la Agenda sale «Marcada como hecha», con «Registrar» y «desmarcar».
  - [ ] **Cuánto falta (2×2):** el anillo se llena al marcar. Al terminar todo sale la vaquita.
  - [ ] **Leche de hoy (2×2):** +5 y −5 cambian el total del tanque de hoy y se ven en Leche. No quita lo anotado vaca por vaca. Si hay una vaca en retiro, lo avisa.
  - [ ] **Con la app cerrada:** ciérrala del todo y toca +5 y un círculo. Mira si responde y cuánto tarda.
  - [ ] **Tamaños, noche y roles:** estíralo y encógelo; después de las 6 p. m. sale la luna. Con el rol «Solo ver» no salen los botones de leche.
  - [ ] **Actualizar la app:** tras instalar una versión nueva puede decir «Abre TrazAgro una vez». Al abrirla vuelve solo.
- [ ] **POR PROBAR · Lo que nunca se ha probado:** en un celular real, cámara, notificaciones, un día sin señal y velocidad con muchos animales; respuestas reales de VetConecta; SMS reales; base Postgres en la nube.
- [ ] **POR PROBAR · SMS con Hablame (8 dic):** crear la cuenta en Hablame, comprar el saldo mínimo ($50.000) y poner `HABLAME_API_KEY` en el servidor. Confirmar en su documentación que la API v5 sea `POST https://www.hablame.co/api/sms/v5/send` con el encabezado `X-Hablame-Key` y el cuerpo `{ priority, messages: [{ to, text }] }` (así está programado en `apps/backend/src/auth.ts`; su documentación no abrió desde aquí). Probar que el código llegue a Claro, Movistar y Tigo. El mensaje va sin tildes para que cuente como un solo SMS.
- [x] **Probado (17 dic) · Te pasaron un animal:** en Inicio sale la tarjeta «Te pasaron …» con «Aceptar» y «No es mío».
- [x] **Probado (18 dic) · Pasar un animal a otro usuario**: ahora el precio se anota solo en Costos (gasto «Compra de animales» al que recibe, ingreso «Venta de animales» al que lo pasa) y el campo de precio lleva puntos de miles (dos celulares, dos cuentas, servidor encendido):
  - [x] Enviar: Ficha → Compartir → «A un usuario TrazAgro» → celular del comprador y precio → «Pasar al comprador».
  - [x] Recibir: el comprador entra con ese celular, elige la finca y acepta; el animal llega con vacunas, pesajes, partos y la nota «Llegó de …».
  - [x] Vendido: en la finca del vendedor queda vendido con la baja «Vendido para cría o leche».
  - [x] Con la finca de prueba avisa que no se puede pasar.
- [x] **Probado (17 dic) · Mis pedidos de la Tienda:** hacer un pedido → «MIS PEDIDOS» → «Me llegó» → lo del catálogo entra al inventario y su precio a Costos.
- [x] **Probado (17 dic) · Fotos en la nube:** con cuenta y finca real, tomar una foto → «Guardar en la nube ahora» → en otro celular de la finca aparece (hasta 15 por vez).
- [x] **Probado (17 dic) · Recordatorios en el celular** (Android **y** iPhone):
  - [ ] Ver cómo llegan: título, texto y **el logo de TrazAgro** en la notificación. (Con Expo Go sale el logo de Expo Go: es normal. El de TrazAgro solo se ve con el APK o TestFlight.)
  - [x] Palpar, parto y revacunar: el día anterior a las 6 p. m.
  - [x] Productos por vencer: una semana antes a las 7 a. m.
  - [x] Fin de retiro y otros: el mismo día a las 6:30 a. m.
  - [x] Permiso: la primera vez lo pide; si se niega, no llegan. Interruptor en Ajustes.
- [x] **Probado (18 dic) · Leer QR con la cámara:** al probarlo decía «No hay un animal activo con trazagro:animal:…» cuando el animal era de otra finca o no había llegado a ese celular. Ahora abre la ficha directo (y si es de otra finca tuya, se cambia sola); si el animal no está en el celular, explica por qué. Escanear → «Código QR» → apuntar al QR impreso → abre la ficha. (No depende de la nube: funciona sin internet, pero necesita el APK nuevo.)
- [x] **Probado (17 dic) · Imprimir QR** (etiqueta y hoja) desde el celular.
- [x] **Probado (17 dic) · Límite del plan:** «Agregar varios» y «Subir Excel» avisan y muestran los planes si te pasas; 4.ª finca bloqueada; animal 21 regala 30 días de Esencial.
- [x] **Probado (17 dic) · Cambios en dos celulares:** cambiar el nombre de un animal en dos celulares sin internet, guardar en la nube en los dos → en Cuenta sale «cambios en dos celulares»; probar «Usar mi versión» y «Dejar la otra».
- [x] **Probado (17 dic) · Reproducción:** «Servicio o parto» → hembra → servicio, sin congelarse en el celular.
- [x] **Probado (17 dic) · Usuarios y permisos:** el dueño agrega a alguien por celular; cada rol ve solo lo suyo (el vaquero no ve costos ni alertas de inventario, "Solo ver" no cambia nada); quitar y cambiar rol.
- [ ] **POR PROBAR · VetConecta:** asistente (necesita `ANTHROPIC_API_KEY`), consulta por WhatsApp, directorio de veterinarios (ahora se verifica desde el **panel de administrador** → Veterinarios, ya no a mano en la base).
- [ ] **POR PROBAR · Enlace de la ficha:** necesita el servidor publicado y la finca guardada en la nube. (En la casa basta el PC como servidor y un celular en la misma Wi-Fi; ver `docs/GUIA_PRUEBAS_7.0.md`.)
- [x] **Probado (29 dic) · Ideas nuevas del 18 dic (tarde)** (con Expo Go basta, salvo lo que dice APK; el servidor debe estar encendido para referidos y enlaces):
  - [x] **Foto de perfil en los PDF y el enlace:** una vaca con foto → Compartir → PDF: sale su foto arriba. «Compartir varios» → PDF: la foto en la ficha de cada una y una miniatura en la tabla del resumen (si ninguna tiene foto, no sale esa columna). El enlace de la ficha también la muestra, si la foto ya subió a la nube. Sin foto sale el número del arete, como antes.
  - [x] **Aviso de brote:** Registrar → Tratamiento → en Detalles sale «¿Por qué lo tratas?» (diarrea, tos o moco, fiebre, cojera, mastitis, herida, aborto, otro; es opcional). Trata a 3 animales del mismo lote por lo mismo en una semana → en Alertas sale arriba, en rojo, «Posible brote: diarrea en <lote>» con los nombres y «Separa a los enfermos y llama al veterinario»; al tocarla abre Salud. Con 2 animales, con «Otro» o con motivos distintos no sale. Se puede apagar en Alertas → configurar. El motivo también sale en el historial del animal y en la ficha en PDF.
  - [x] **Contador de la prueba gratis:** con una cuenta en la prueba (pasa de 25 animales en Gratis, o dásela en el panel → Clientes → Plan), Inicio muestra «Te quedan N días de prueba del plan Esencial»; en los últimos 3 días se pone amarilla. Al tocarla abre Suscripción, que también dice los días. Recordatorios en el celular a las 9 a. m.: 7, 3 y 1 día antes y el último día (necesita APK o Expo Go con permiso de notificaciones).
  - [x] **PDF como recibo en Costos:** al anotar un gasto o un ingreso, y al tocar uno ya guardado, sale el botón «PDF» junto a Cámara y Galería. Elegir una factura en PDF (máximo 3,5 MB) → queda con un ícono «PDF»; al tocarlo se abre con el lector de PDF del celular. Se respalda en la nube y llega al otro celular de la finca; el vaquero no lo ve, igual que los recibos en foto.
  - [x] **Invita a un vecino:** Módulos → «Invita a un vecino» → sale tu código de 6 letras y «Invitar por WhatsApp». En un segundo celular con una cuenta nueva: «¿Te invitó alguien?» → escribir el código → «¡Listo!». Cuando esa cuenta tenga 10 animales en la nube, los dos ganan 30 días (en Gratis, un mes de Esencial que no gasta la prueba de los 25; si ya pagan, el plan dura 30 días más). Reglas contra trampas (18 dic): **cada celular pone un código una sola vez**, aunque borre la cuenta y la vuelva a crear; **cada persona gana un solo mes gratis en total**, sea como invitado o invitando, aunque invite a muchos (el vecino sí gana el suyo). Probar: borrar la cuenta del invitado y volver a entrar con el mismo número → ya no puede poner código; invitar a un segundo vecino → él gana su mes, tú no otro; en «Invita a un vecino» sale «Ya ganaste tu mes gratis». También: código equivocado, tu propio código y una cuenta de más de 30 días.
  - [x] **Sello «Animal con papeles TrazAgro» y «¿Quieres esto para tu finca?»:** con sesión iniciada, el PDF de una o varias vacas y el enlace de la ficha llevan el sello junto al nombre y, al final, una franja verde con tu código y el enlace; el QR de «Descarga TrazAgro» ya lleva tu código. La finca de prueba y una cuenta sin sesión no llevan código.
- [x] **Probado (29 dic) · Certificado de pureza y papelera de fotos (18 dic, noche)** (con Expo Go basta; el servidor encendido para el respaldo):
  - [x] **Certificado de pureza en la ficha:** ficha del animal → sección «Documentos» → «Agregar certificado o documento» → elegir «Certificado de pureza», «Registro genealógico» u «Otro documento», nota opcional (ej. asociación y número) → «Tomarle foto al papel», «Elegir de la galería» o «Subir un PDF» (máx. 3,5 MB). Al tocarlo se abre (el PDF con el lector del celular). No sale como foto de perfil ni en «Cómo ha crecido». El PDF de la ficha (una o varias vacas) y el enlace lo nombran junto al sello: «Certificado de pureza · 10 dic 2026»; el archivo no se publica en el enlace. Se respalda y llega al otro celular de la finca.
  - [x] **Papelera de fotos:** al borrar una foto (en la ficha o en Fotos) o un documento, sale «Enviar a la papelera»: deja de verse en ese celular y, tras sincronizar, en los demás de la finca. Ya no vuelve a aparecer sola. En Fotos sale arriba «Papelera: N fotos» → pantalla con cada foto, cuántos días le quedan y «Restaurar» (vuelve en todos los celulares). «Vaciar la papelera» solo la ven el dueño y el administrador, pide confirmar y borra para siempre en todos lados. A los 30 días se borra sola. Probar con dos celulares: borrar en uno → desaparece en el otro; restaurar en el otro → vuelve en el primero.
- [x] **Probado (29 dic) · Cambios del 18 dic** (con Expo Go basta; ya revisados en el computador):
  - [x] Avisos de plan como ventana flotante y amable («¡Uy, parece que estás creciendo!»), con el plan siguiente y su precio: al crear otra finca, al pasar el tope de animales y en Usuarios con plan Gratis.
  - [x] Eliminar lote: Lotes → lápiz → «Eliminar este lote» → confirmar. Sus animales quedan sin lote; en el otro celular del equipo el lote también desaparece.
  - [x] Eliminar finca (solo el dueño): Mis fincas → Editar → «Eliminar esta finca» → escribir ELIMINAR. Necesita internet si la finca ya está en la nube; desaparece también de los celulares del equipo y del otro celular del dueño.
  - [x] Compartir varios: Animales → «Compartir», o el botón de compartir en cada lote. Elegir vacas o el lote entero → un PDF con resumen y la ficha de cada una, o «A un usuario» (precio por animal). El comprador ve «Recibir los N» y los recibe de un toque.
  - [x] Enlace de ficha vencido o que no existe: página nueva con una vaquita animada (lupa si no existe, reloj de arena si venció).
- [x] **Probado (29 dic) · Cambios del 17 dic** (con Expo Go basta; probado el 18 dic menos «Servidor en blanco»):
  - [x] Costos: al anotar un gasto o un ingreso sale «Notas (opcional)», de varias líneas.
  - [x] Agenda: «+ Recordarme algo» → qué, día y hora → llega la notificación a esa hora (también sin internet). Sale en el calendario con punto morado y se puede quitar. Por ahora solo en ese celular.
  - [x] Precios con puntos de miles: pasar un animal, venta en la baja, compra al registrar un animal, precio por litro en Leche e Inventario.
  - [x] Plan Gratis trabaja solo: en Usuarios, un dueño en Gratis ve «El plan Gratis es para trabajar solo» y «Ver planes»; en la prueba gratis o en Esencial sí puede agregar personas.
  - [x] Android: en la pantalla de entrar, con el teclado abierto, «FUNCIONA SIN INTERNET» ya no se monta sobre el botón.
  - [x] Servidor en blanco (17 dic, la base de pruebas se dañó): al entrar de nuevo, el celular del **dueño** vuelve a subir sola su finca completa (antes la habría borrado del celular). Al equipo hay que agregarlo otra vez; para eso el dueño necesita un plan de pago o la prueba: ponérselo a mano en el panel de administrador → Clientes → Plan.
- [ ] **POR PROBAR · Panel de administrador (17 dic):** entrar con 300 000 0000 en desarrollo (código SMS en pantalla + app autenticadora), ver clientes, poner un plan a mano, verificar un veterinario, publicar una oferta y ver que llegue a la app. Pasos en `docs/PANEL_ADMIN.md`.
- [x] **Probado (17 dic) · iPhone con Expo Go:** la app en un iPhone sin compilar (Expo Go + `npx expo start`); permitir «Red local» la primera vez. Ver `docs/GUIA_PRUEBAS_7.0.md`.

## 2. Necesitan intervención tuya (datos, cuentas o decisiones)

- [ ] **Mejoras del 23 dic · Lo que falta de tu parte:**
  - [ ] **Número de ventas:** los pedidos van al 324 827 6377, el que ya estaba en la app. Confirma que sea ese (`apps/mobile/src/lib/support.ts`).
  - [ ] **Almacenamiento de fotos:** crear una cuenta en Cloudflare R2 o S3 y poner en el servidor `PHOTOS_S3_ENDPOINT`, `PHOTOS_S3_BUCKET`, `PHOTOS_S3_KEY`, `PHOTOS_S3_SECRET` y `PHOTOS_S3_REGION`. Sin eso las fotos siguen en la base y todo funciona igual. Para pasar las que ya hay: `pnpm --filter @trazagro/backend fotos:mover`. Nunca se ha probado con una cuenta real.
  - [ ] **Quién entra al panel:** `ADMIN_PHONES` acepta `numero`, `numero:ventas` y `numero:soporte`.
- [x] **WhatsApp de soporte:** 324 827 6377, el mismo de la feria (8 dic).
- [ ] **Correo de soporte** real: hoy `soporte@trazagro.com` en `apps/mobile/src/lib/support.ts` (falta el dominio o un correo del equipo).
- [ ] **Enlace para descargar la app** (QR al final de cada PDF): hoy es el ejemplo `https://trazagro.com/app` en `apps/mobile/src/lib/support.ts` (`APP_URL`).
- [x] WhatsApp del **pendón y el tríptico**: 324 827 6377 en `docs/feria/generar.mjs` (confirmado el 8 dic).
- [ ] **Resolución 219 de 2026 (MinAgricultura):** lo encontrado en internet (8 dic, solo fuentes secundarias, sobre todo Identigan): el DIN es obligatorio en todo el país con cronograma por edad; lo paga el dueño y se compra a **proveedores autorizados por el ICA**; el arete botón RFID debe tener certificación **Full ICAR** y estar en el listado de icar.org. Falta: leer el texto oficial (ICA o MinAgricultura) y el listado de proveedores autorizados. Mientras tanto, en la app y la Tienda decir «arete con chip», no «DIN».
- [x] **Precios y límites de los planes** (8 dic, tabla intermedia): Gratis 25 animales y 1 finca · Esencial $49.900 hasta 100 · Pro $99.900 hasta 400 · Empresarial $199.900 ilimitado · Gremio desde $15.000 por productor (convenio) · anual = 10 meses. **Plan GPS aparte: $10.000 por collar al mes**, se vende en la Tienda o directo. En `packages/shared/src/plans.ts`.
- [ ] **AL FINAL DE TODO · Precios, beneficios y ganancias** (decidido el 9 dic): los precios de hoy no están definidos del todo. Cuando la app esté lista: revisar los beneficios de cada plan, ponerles precio, calcular ganancias y **cambiar los precios** en `packages/shared/src/plans.ts`. Para comparar, lo investigado de la competencia el 8 dic: **Identigan** gratis hasta 50 animales y 1 finca; 500 animales $70.000, 1.000 $110.000, 2.500 $180.000 al mes; anual = 10 meses. **Control Ganadero** gratis 30 animales; $50.000 al mes (+IVA), 6 meses $250.000, año $450.000, animales ilimitados y 5 usuarios (falta confirmarlos dentro de las apps).
- [x] **Material de feria (17 dic):** se deja «Hecho en el Huila» (dice de dónde viene la empresa; la app es para todo el país). Imágenes y PDF regenerados con `node docs/feria/generar.mjs pendon=1 folleto=6`.
- [ ] **Revisar la integración continua en GitHub** (pestaña Actions), **cada vez que se suba un cambio** (última revisión: 9 dic, bien). Para verla desde aquí hace falta `gh auth login`.
- [ ] **Dirección del servidor en Ajustes** (17 dic): hoy va fija dentro del APK (`EXPO_PUBLIC_API_URL` en `eas.json`), y por eso los celulares dicen «Sin conexión» cuando el PC cambia de red o de IP (pasó el 12 dic: el APK busca 20.20.3.154 y el PC estaba en 192.168.0.15). Propuesta: un campo para cambiarla en Ajustes, solo en el APK de prueba (nunca en el de tienda). Decidir si se hace.
- [x] **Decidido (17 dic) · El plan Gratis no tiene equipo:** en Gratis el dueño trabaja solo y no puede agregar personas; en la prueba gratis y desde Esencial sí. Así varias cuentas gratis ya no pueden compartirse fincas para tener fincas sin límite. Quien ya estaba en una finca no se saca.
- [ ] **Widget en iPhone y pantalla bloqueada** (23 dic): los tres de Android ya están hechos y se prueban en la sección 1. Los de iPhone necesitan cuenta de Apple Developer y otro desarrollo. Decide si los quieres para el lanzamiento.
- [ ] **Página web y el código de invitación** (18 dic): el enlace para invitar es `https://trazagro.com/app?ref=CÓDIGO`. La página de descarga (carpeta «TrazAgro Pagina», fuera del repo) debería mostrar «Te invitó un vecino: usa el código …» cuando trae `?ref=`. Hasta entonces el vecino escribe el código a mano en la app.
- [ ] **Compilar el APK nuevo, cada ronda de cambios:** sin él no se puede probar la sección 1 ni la animación nueva. Última ronda pendiente: 8 dic (planes, Plan GPS, animación).

- [ ] **Revisión del 23 dic · Falta corregir en la app** (puntos 22 a 26; 1 a 11 y 13 a 21 ya quedaron, ver sección 7.3; el 12 era guardar en git):
  - [ ] **22. Fechas después de las 7 p. m.:** los reportes al ICA y algunas fechas del servidor quedan en el día siguiente.
  - [ ] **23. Animal robado:** se reporta como muerte. Necesita su propia novedad.
  - [ ] **24. Fotos de la cuenta anterior:** al cerrar sesión, los archivos quedan en el celular.
  - [ ] **25. Título «Animales»:** se parte en dos renglones en celular.
  - [ ] **26. Cuatro ofertas vencen el 31 de diciembre de 2026:** renovarlas o quitarlas (`packages/shared/src/catalog.ts`). **Urgente.**
- [ ] **Revisión del 23 dic · Página web:**
  - [ ] Quitar o cambiar lo que la app aún no cumple: collares GPS y mapa, asistente «con el historial a la mano» y reportes «para entregar al ICA».
  - [ ] Poner responsable, NIT, correo y fechas en privacidad y términos.
  - [ ] Dejar un solo correo: la web usa `soporte@trazagro.com` y Ajustes muestra `datos@trazagro.co`.
  - [ ] Publicar las direcciones de Descargar e Ingresar.
  - [ ] Encender la medición de visitas y acortar la página en celular.
  - [ ] Cambiar los folletos de feria: siguen con $39.900.
- [ ] **Revisión del 23 dic · Antes de lanzar:**
  - [ ] No vender como listos el GPS, la geocerca ni la báscula Bluetooth.
  - [ ] Revisar el sello «Animal con papeles TrazAgro», que parece oficial.
  - [ ] Probar una restauración completa de la copia de seguridad.
  - [ ] VetConecta: poner un tope de gasto y probar un modelo más barato.
  - [ ] Agregar una pantalla de «algo falló» y actualizaciones sin pasar por la tienda.
  - [ ] Actualizar librerías: 57 avisos de seguridad, 4 críticos (uno en la que firma las sesiones).
  - [ ] Ajustar el límite de SMS por conexión para las ferias.
  - [ ] Play Console, pagos, DIAN e IVA. Los precios van al final, como decidiste.
- [ ] **Revisión del 23 dic · Calidad y orden:**
  - [ ] Correr las pruebas de pantalla y la compilación del panel en GitHub.
  - [ ] Guardar en el proyecto las pruebas de la base del celular, y probar con un Postgres real.
  - [ ] Activar la revisión de estilo en servidor, panel y reglas compartidas.
  - [ ] Actualizar el README.
  - [ ] Dividir las pantallas de más de 600 líneas.
  - [ ] Sacar el proyecto de OneDrive y las imágenes de imprenta del repositorio.

## 3. Salir a producción (excluido en esta ronda: necesita cuentas tuyas)

> **Revisión del 15 dic:** los 15 hallazgos de seguridad, el veredicto del tribunal, el plan de 10 semanas hasta la Play Store y el plan de negocio del año 1 están en `Plan_Lanzamiento_y_Negocio_TrazAgro.docx` (se genera con `python scripts/generar_plan_negocio.py`; los supuestos viven en `scripts/modelo_negocio.py`).
>
> **Aplazado (8 dic):** el resto de esta sección queda para después. Al retomarla, **revisar una por una las vulnerabilidades de cada punto** (servidor, pagos, monitoreo, clave de Claude, tiendas y fotos) antes de darla por hecha.

- [x] **SMS real** (8 dic): conectado con **Hablame** (≈ $6 por SMS, el más barato que llega a cualquier celular). Falta tu cuenta y la clave: ver «POR PROBAR · SMS con Hablame». Sin la clave, en producción el servidor no arranca para no dejar a nadie sin poder entrar.
- [ ] **Para el 5.0 · Otras formas de entrar:** código por WhatsApp (≈ $3, cuando la empresa esté verificada en Meta), código por correo como respaldo gratis (Resend o Brevo), «Continuar con Google» ($0, exige proyecto en Google Cloud y, en iPhone, también «Iniciar sesión con Apple»).
- [ ] **Servidor en internet con HTTPS:** Railway + Neon u otro. Sin esto no funcionan entre personas lejanas: enlaces, pase de animales ni fotos en la nube.
- [ ] **Pagos con Wompi:** PSE, Nequi y tarjeta para planes y Tienda; facturación electrónica DIAN.
- [ ] **Monitoreo y copias:** Sentry para errores en el celular y copias automáticas de la base.
- [ ] **Clave de Claude:** `ANTHROPIC_API_KEY` en el servidor para VetConecta, midiendo el costo por pregunta.
- [ ] **Versiones de tienda:** Google Play y TestFlight / App Store (cuenta Apple Developer).
- [ ] **Fotos en almacenamiento de archivos:** S3 o R2 cuando haya muchas fincas; hoy van en la base de datos.
- [ ] **Copias de la base antes de cualquier cambio grande del servidor:** el 17 dic la base de pruebas se dañó (estaba dentro de OneDrive, que sincroniza los archivos mientras el servidor escribe). Ya se movió a `~/.trazagro/pglite`, fuera de OneDrive. En producción (Neon) esto se cubre con las copias automáticas y probando restaurar una.
- [ ] **Revisión general del 17 dic — lo que queda para producción** (lo demás quedó corregido, ver sección 7.1):
  - [ ] **`JWT_SECRET` no se cambia nunca** una vez publicado: cierra todas las sesiones de la app y deja sin servir las apps autenticadoras del panel (hay que reiniciarlas, ver `docs/PANEL_ADMIN.md`). Guardarlo en el gestor de claves de Railway y en un lugar seguro aparte.
  - [ ] **Costo de VetConecta:** hoy usa el modelo más capaz de Claude con respuestas largas. Medir el costo real de 20 preguntas, poner un **tope de gasto mensual** en la consola de Anthropic y decidir si conviene un modelo más barato.
  - [ ] **Límites de intentos en memoria:** sirven con un solo servidor. Si algún día hay dos o más, pasarlos a la base o a Redis (si no, cada servidor cuenta por su lado).
  - [ ] **Copias de la base:** además de activarlas en Neon, **probar una restauración** una vez antes de lanzar.
  - [ ] **Política de datos publicada:** la app enlaza `privacidad.html` de la página web; debe estar publicada antes de la Play Store (la piden) y decir qué datos se guardan, para qué, por cuánto tiempo y cómo borrar la cuenta.
  - [ ] **Registro de bases de datos ante la SIC (RNBD):** revisar con un abogado si aplica a TrazAgro (depende del tamaño de la empresa).
  - [ ] **Panel en su propio dominio** con `X-Frame-Options: DENY` y `CORS_ORIGINS` solo con el panel y la página web (pasos en `docs/PANEL_ADMIN.md`).

## 4. Excluido a propósito en esta ronda (para después)

- [ ] **Pagar el plan por el dueño** (29 dic): que un administrador pueda pagar y el plan se active en la cuenta del dueño. Se diseña junto con los cobros: quién cancela, que no paguen dos veces y que el servidor revise para quién es cada compra.
- [ ] **ICA:** guía de movilización y todo el registro ICA (falta asesoría; no se tocó `ica.tsx`).
- [ ] **Tienda ampliada:** más productos, fotos, pagos y seguimiento del pedido.
- [ ] **Lotes y ubicación:** mapa real (MapLibre), GPS LoRa, collares, cercas virtuales y alertas de robo.
- [ ] **Servicios** (antes drones): el módulo completo con fumigación, drones, asistencia técnica y otros aliados.
- [ ] **Cuestionario de entrada:** no se cambió porque depende del tribunal (¿datos para el CRM, opcional o después de ver la finca?).
- [ ] **Crecimiento y ventas:**
  - [ ] El veterinario como multiplicador: cuenta gratis para atender a sus clientes desde TrazAgro.
  - [x] «Invita a un vecino» y programa de referidos (juntos, 18 dic): código propio por WhatsApp; los dos ganan un mes gratis cuando el vecino registra 10 animales. Sin descuento en aretes.
  - [x] Sello «Animal con papeles TrazAgro» en el PDF y el enlace, con «¿Quieres esto para tu finca?» y el código de quien comparte (18 dic).
  - [x] Prueba gratis con contador de días y recordatorio amable (18 dic).
  - [ ] Tutoriales en video de un minuto, enlazados desde cada pantalla.
  - [ ] Video publicitario tipo tráiler (guion, tomas y prompts para Higgsfield).
- [ ] **Hacer después:**
  - [ ] Árbol genealógico (madre, padre, abuelos y crías).
  - [ ] Historial de dueños de cada animal.
  - [ ] Venta de lotes de ganado (el tribunal recomendó aplazarlo).
  - [ ] Mercado de animales con historia verificada.
  - [ ] Pedir foto del síntoma en el tratamiento.
  - [x] Aviso de brote: 3 enfermos del mismo lote en una semana (18 dic). Solo dentro de la finca: sin versión regional entre fincas y sin avisos del ICA, decidido el 18 dic.
  - [ ] Leche por vaca: curva de lactancia y ranking.
  - [ ] Costo por kilo (el costo por litro ya está en Métricas).
  - [x] Nómina sencilla: descartada el 18 dic. Los pagos a trabajadores se anotan en Costos con foto o PDF del recibo.
  - [ ] Cuentas por cobrar y por pagar.
  - [ ] Resumen anual para el contador o para pedir crédito.
  - [x] Entrada por voz: descartada el 18 dic (ruido, acentos, sin internet y errores en registros de salud; el micrófono del teclado ya sirve para dictar).
  - [x] Resumen semanal por WhatsApp: descartado por ahora (18 dic). La API de WhatsApp cobra por mensaje y pide empresa verificada en Meta; si vuelve, empezar por un aviso gratis en la app o por correo.
  - [ ] Versión web para usarla en el computador (y iPhone en tienda, ver sección 3).
- [ ] **Antes de entregar el proyecto:**
  - [ ] Carta de intención del Comité de Ganaderos y piloto en 2 o 3 fincas.
  - [ ] Entrevistas de precio a 15 o 20 ganaderos.
  - [ ] Cuentas conservadoras: precio por animal, retiro del 30 % y 30 fincas el primer año.
- [ ] **Para el tribunal:**
  - [ ] La idea de negocio completa: viabilidad, debilidades y mejoras.
  - [ ] Cuestionario para el CRM: si conviene y cómo pedirlo sin frenar la entrada.
  - [ ] NFC en vez de RFID: qué implica con el ICA, la Tienda y los lectores.

## 5. Ideas que quedaron anotadas en esta ronda

- [x] **Rediseñar las ventanas de ofertas** (8 dic): ver «POR PROBAR · Ofertas que hablan de tu finca».
- [ ] **Alertas automáticas por WhatsApp:** con la API oficial de WhatsApp Business (Meta): necesita el servidor publicado, empresa verificada en Meta, número propio, plantillas aprobadas y el permiso de cada ganadero; se cobra por mensaje. Idea: resumen diario solo en planes de pago. No usar robots no oficiales (riesgo de bloqueo del número).
- [x] **Contenido por envase** (8 dic): ver «POR PROBAR · Contenido por envase».

- [x] **Panel de administrador** (17 dic): web aparte en `apps/admin`, con CRM de clientes y prospectos, seguimiento, soporte, planes a mano, ofertas publicadas desde el servidor, verificación de veterinarios y registro de acciones. Entrada con SMS y app autenticadora. Ver `docs/PANEL_ADMIN.md` (cómo publicarlo y lo que falta).
- [x] **Borrar fotos en todos lados** (18 dic): hecha como papelera compartida; ver «POR PROBAR · Certificado de pureza y papelera de fotos».
- [ ] **Leer el número pintado del arete:** con la cámara (OCR). Explicada en «Ideas explicadas».
- [ ] **Avisos push desde el servidor.** Explicada en «Ideas explicadas».
- [ ] **Presupuesto** de la finca. Explicada en «Ideas explicadas».
- [x] **Recordatorios de la agenda para todo el equipo** (23 dic): ver «POR PROBAR · Mejoras del 23 dic».
- [ ] **Modo noche** (tema oscuro).
- [ ] **Báscula Bluetooth:** leer el peso directo en la app.
- [ ] **Peso por foto con IA:** solo como beta cuando se equivoque menos del 10 % frente a la báscula.
- [ ] **Envío directo al ICA** (cuando haya asesoría y convenio).
- [ ] **Traer animales más fácil:** foto de la libreta y que la IA lea los animales; dictar los animales por voz. (Ya están «Agregar varios», leer aretes seguidos con el lector y «Subir Excel».)
- [x] **Foto del recibo** (8 dic): ver «POR PROBAR · Foto del recibo en Costos».
- [ ] **Detección de celo:** con collar.
- [ ] **Comisión de veterinarios:** citas y pagos dentro de la app.

- [x] **Revisión del 23 dic · Mejorar lo que ya existe** (hecho el 23 dic, ver sección 7.4): leche, lotes, reportes, tienda, equipo, registros, reproducción, computador, nube y panel.
- [ ] **Revisión del 23 dic · Qué agregar primero:**
  - [ ] Plan de vacunas con refuerzos por producto.
  - [ ] Cuentas por cobrar y por pagar.
  - [ ] Costo por kilo y por litro, por lote y por animal.
  - [ ] VetConecta con edad, peso, tratamientos y retiros del animal, y con fotos.
  - [ ] Avisos cuando otro miembro del equipo registre algo importante.
  - [ ] Historial de cambios y restauración de una copia.
- [ ] **Revisión del 23 dic · Qué agregar después:**
  - [ ] Lector RFID.
  - [ ] Árbol genealógico, consanguinidad y pajillas.
  - [ ] Curva de lactancia y calidad de leche.
  - [ ] Aforo, lluvias, alimentación y condición corporal.
  - [ ] Resumen anual, proyección de ventas y tutoriales.
  - [ ] Acceso temporal para el veterinario; luego mapa y GPS reales.

## Ideas explicadas (8 dic)

### Borrar fotos en todos lados — juicio: **no como estaba planteada; sí con papelera** (hecha el 18 dic)
- **Tienes razón en lo principal.** Si borrar en un celular borrara al instante en la nube y en todos los celulares, un error (o un trabajador molesto) se llevaría las fotos para siempre, y el respaldo dejaría de servir justo cuando más se necesita.
- **Pero hoy hay un problema real:** al borrar una foto solo se borra en ese celular, y como la nube la sigue teniendo, **vuelve a aparecer en la siguiente sincronización**. O sea, hoy no se puede borrar de verdad una foto mal tomada o repetida.
- **Propuesta: papelera compartida.**
  - Borrar manda la foto a una **Papelera** en todos los celulares de la finca; deja de verse en la ficha y en Fotos.
  - La nube **la guarda 30 días**; desde la Papelera cualquiera con permiso la puede **restaurar**.
  - Pasados 30 días se borra sola, o antes si el **dueño** vacía la papelera. Solo dueño y administrador pueden vaciarla.
  - Los recibos de Costos y las fotos de una venta no se borran del todo antes de 30 días.
- **Veredicto:** hacer la papelera, no el borrado directo.

### Leer el número pintado del arete (OCR)
- **Qué es:** apuntar la cámara al arete plástico de color (el que tiene el número grande impreso o escrito con marcador, ej. «0452») y la app **lee el número sola**, sin escribirlo.
- **Para qué sirve:**
  - **Buscar un animal:** en el corral apuntas al arete y se abre su ficha.
  - **Registrar muchos animales rápido:** en «Agregar varios», cada foto de arete llena el número y pasas al siguiente.
  - **Anotar en serie:** vacunar 40 animales apuntando a cada arete, sin teclear.
- **Cómo funciona:** el reconocimiento de texto corre **dentro del celular** (por ejemplo ML Kit de Google), sin internet y sin costo por uso.
- **Límites:** aretes sucios, gastados, mal escritos a mano o muy lejos se pueden leer mal; por eso la app siempre muestra lo que leyó para confirmar. Necesita APK nuevo.
- **Frente al lector de chips:** el lector RFID es más seguro y rápido, pero exige arete con chip y comprar el lector. El OCR sirve con los aretes que ya tienen todos los ganaderos.
- **Cómo se identifica hoy un animal en la app (18 dic):** «Escanear» ya tiene tres formas: **chip del arete con lector RFID Bluetooth** (los lectores que escriben el número como un teclado, por ejemplo los de bastón), **código QR** con la cámara (el que imprime la app) y **manual**. El OCR sería la cuarta: leer el número pintado con la cámara.
- **¿Y NFC?** No hace falta como algo aparte, y ojo: el NFC del celular **no lee los chips de los aretes del ICA**. Esos chips son RFID de baja frecuencia (134,2 kHz, norma ISO 11784/11785) y el NFC del celular trabaja en otra (13,56 MHz). Para leerlos siempre se necesita el lector Bluetooth. NFC solo serviría con aretes o stickers NFC propios, que no son los oficiales.
- **Lectores Bluetooth que no escriben como teclado:** algunos lectores solo mandan el número por su propio canal Bluetooth; conectarlos necesita código nativo y APK. Vale la pena cuando sepamos qué lectores compran los clientes.

### Avisos push desde el servidor
- **Lo que hay hoy:** los recordatorios (vacuna pendiente, fin de retiro, palpación) los **programa el mismo celular** con sus datos. Funcionan sin internet, pero solo saben lo que pasa en ese celular.
- **Lo que falta:** cuando algo pasa **en otro celular o en el servidor**, hoy solo te enteras al abrir la app y entrar a Inicio. Ejemplos:
  - «Juan te pasó la vaca Miel: acéptala» (pase de animal).
  - «Te agregaron como administrador en Finca El Roble».
  - «El vaquero registró un tratamiento con días de retiro en Estrella: no vendas su leche hasta el 15».
  - «Tu sesión está por vencer» o «Llegó tu pedido de la Tienda».
- **Avisos push** = el servidor le manda la notificación a tu celular **aunque la app esté cerrada**, como WhatsApp.
- **Qué necesita:** el servidor en internet (sección 3), el servicio de avisos de Expo/Google (gratis), el permiso de notificaciones de cada persona y un ajuste para elegir qué avisos recibir, para no llenar de notificaciones.
- **¿Ya lo tenemos? (18 dic): no, es distinto.** Lo que hay son **recordatorios locales**: el mismo celular se programa avisos con lo que sabe (vacunas, retiros, palpaciones, la prueba gratis). Los avisos push los manda **el servidor** cuando algo pasa en otro celular. Se hace cuando el servidor esté publicado; la app ya tiene la librería de notificaciones, falta guardar el «token» de cada celular en el servidor y mandar los avisos.

### Presupuesto de la finca
- **Qué es:** decir **cuánto planeas gastar y ganar** por mes en cada categoría de Costos (ej. Sanidad $500.000, Sal y alimento $800.000, Jornales $1.200.000; leche $4.000.000) y que la app compare lo real contra lo planeado.
- **Cómo se vería:**
  - En Costos, cada categoría con una barra «$650.000 de $800.000 (81 %)».
  - Avisos como «Vas en el 90 % del presupuesto de sal y va la mitad del mes».
  - Al cierre del mes: «Gastaste $300.000 menos de lo planeado en sanidad».
- **Para qué sirve:** controlar la plata antes de que se acabe, no solo ver después en qué se fue. Ayuda a pedir crédito (el banco pide un plan) y a comparar meses.
- **Esfuerzo:** medio; las categorías y los gastos ya existen en Costos, falta guardar el plan y las comparaciones.

## 6. Probado y aprobado en la ronda 6.0 (9 dic, anotado en «Pendientes 6.0»)

- [x] Ofertas que hablan de tu finca: Salud, Animales, Inventario, Leche, Reproducción y la «x»: bien. Se terminan de mejorar desde tu panel de administrador.
- [x] Contenido por envase: todo bien.
- [x] Foto del recibo en Costos: bien (recibo en cada gasto, respaldo y vaquero sin recibos).
- [x] Animación al deslizar hacia abajo: bien.
- [x] Teclado en ventanas flotantes y formularios: bien.
- [x] PDF y Excel en el celular: bien.
- [x] Integración continua en GitHub: revisada, bien (se sigue revisando con cada cambio).

## 6.1 Probado y aprobado en la ronda 9.1 (29 dic, marcado con «ya» en «Pendientes 9.1»)

- [x] Leche en retiro: sale en rojo y no cuenta en la venta.
- [x] Corregir una vacuna o un pesaje: uno o todos, y el inventario se ajusta.
- [x] Corregir un gasto o un ingreso: desde Costos.
- [x] Pasar un animal entre tus fincas: llega con todo su historial.
- [x] Cambiar el retiro de un producto: de ahora en adelante o también lo ya aplicado.
- [x] Actualizar primero el servidor: la app vieja sigue funcionando.
- [x] Foto de perfil en los PDF y el enlace.
- [x] Aviso de brote: tres animales del lote con lo mismo en una semana.
- [x] PDF como recibo en Costos.
- [x] Sello «Animal con papeles TrazAgro» y franja con tu código.
- [x] Certificado de pureza en la ficha.
- [x] Papelera de fotos.
- [x] Avisos de plan como ventana flotante.
- [x] Eliminar lote.
- [x] Eliminar finca (solo el dueño).
- [x] Compartir varios: PDF o a un usuario.
- [x] Enlace de ficha vencido o que no existe.
- [x] Servidor en blanco: el celular del dueño vuelve a subir su finca.

## 6.2 Probado y aprobado en la ronda 9.2 (29 dic, marcado con «ya» en «Pendientes 9.2»)

- [x] Actualizar sin perder nada: la versión nueva encima de la vieja conserva animales, fotos y precios.
- [x] Venta automática con dos celulares: el ordeño del vaquero suma en Costos del dueño.
- [x] Pasar un animal a otro usuario: llega con el medicamento y los días de retiro que faltan.
- [x] Dos compras sin señal: al conectarse suman las dos.
- [x] Mes gratis guardado: los 30 días quedan guardados si el plan no tiene fecha final.
- [x] Quién anotó: el nombre sale en Trazabilidad, Leche, Costos y Agenda.
- [x] Vacunar sin inventario: el animal queda en retiro y el inventario igual.
- [x] Producto vencido: pide confirmar.
- [x] Aborto: la vaca vuelve a quedar vacía.
- [x] Padre y mellizos: sugiere el padre y cuenta un solo parto.
- [x] Parto atrasado: la alerta sigue hasta anotar qué pasó.
- [x] Ordeño repetido: pregunta si lo suma o lo reemplaza.
- [x] Leche para terneros o casa: no suma en la venta.
- [x] Lotes: «Elegir todos», hectáreas y aviso de cupo.
- [x] Reportes: sanitario con lote, retiro y quién lo aplicó; Excel suma la plata.
- [x] Pedido de la Tienda: llega al panel y el estado vuelve a la app.
- [x] Invitar: la persona debe aceptar en Inicio antes de entrar.
- [x] Salir de una finca: lo anotado se queda en la finca.
- [x] Pasar la finca a otro dueño: con código por SMS de los dos.
- [x] Recordatorios de la agenda: en tus otros celulares o para todo el equipo.
- [x] Computador: ordenar, marcar varios e Inicio en tres columnas.
- [x] Contador de la prueba gratis: los días que quedan salen en Inicio.
- [x] Invita a un vecino: con el código, los dos ganan el mes gratis.

## 7. Hecho en la ronda 4.0 (8 dic; se prueba con la sección 1)

- [x] WhatsApp de soporte real (324 827 6377) en la app y en el material de feria.
- [x] Planes con la tabla intermedia (Gratis, Esencial, Pro, Empresarial y Gremio), anual = 10 meses y «1 finca» en singular.
- [x] Plan GPS aparte: $10.000 por collar al mes, en Suscripción, la Tienda y el Mapa; no entra al inventario al recibir el pedido.
- [x] La app es para todo el país: la finca nueva y el directorio de veterinarios ya no traen el Huila por defecto; folletos dicen «fincas de todo el país».
- [x] Resolución 219 y precios de la competencia investigados (sección 2).
- [x] Animación al deslizar hacia abajo rehecha, arriba en la zona verde (arete en órbita y péndulo).
- [x] SMS con Hablame, mensaje sin tildes y error claro si no se envía.
- [x] Sesión que se renueva sola (vence tras 6 meses sin sincronizar) y aviso «Sesión vencida · Entrar».
- [x] Respaldo automático: al guardar, al volver a la app y al volver la señal.
- [x] Ofertas rediseñadas: salen solo con una necesidad real de la finca y llevan a la Tienda con el carrito listo.
- [x] Contenido por envase en Inventario (frascos, bultos, cajas…).
- [x] Foto del recibo en Costos, respaldada en la nube y escondida para el vaquero.
- [x] Explicadas y juzgadas: borrar fotos en todos lados, leer el arete con la cámara, avisos push y presupuesto.

## 7.1 Revisión general del 17 dic (seguridad y calidad)

Revisado: entrada por SMS, sesiones, panel de administrador (SMS + app autenticadora, registro de acciones), sincronización y permisos por rol, pase de animales, fotos y recibos, enlaces de ficha, VetConecta, veterinarios, borrar la cuenta y búsqueda de claves subidas por error al repositorio (ninguna). Tipos, lint, 47 pruebas del servidor y 43 de reglas: todo bien.

- [x] Un administrador ya no puede nombrar administradores: al invitar ya estaba bloqueado, pero al **cambiar el rol** de alguien sí se podía. Ahora solo el dueño los nombra. Con prueba.
- [x] Aceptar un animal dos veces a la vez: dos toques seguidos en «Aceptar» (o dos celulares) podían meter el animal dos veces. Ahora el pase se aparta primero y el segundo recibe «ya fue recibido». Con prueba.
- [x] Enlace de la ficha protegido: Google no lo indexa, la clave del enlace no se pasa a otras páginas y no se puede mostrar dentro de otra página. Con prueba.
- [x] Panel: aviso claro si cambia `JWT_SECRET` (antes daba un error interno al entrar; ahora explica que hay que reiniciar la app autenticadora).

## 7.2 Hecho el 18 dic: ideas excluidas de la 8.0 (se prueba con la sección 1)

- [x] Foto de perfil de cada animal en el PDF de varias vacas (ficha y miniatura en el resumen) y en el enlace de la ficha. El PDF de una vaca ya la llevaba.
- [x] Aviso de brote dentro de la finca: motivo del tratamiento («¿Por qué lo tratas?») y alerta roja con 3 animales del mismo lote por lo mismo en 7 días. No diagnostica; no avisa a otras fincas.
- [x] Contador de la prueba gratis en Inicio y Suscripción, y recordatorios a 7, 3 y 1 día y el último día.
- [x] PDF como recibo en gastos e ingresos (máx. 3,5 MB), respaldado en la nube; el servidor solo acepta PDF para recibos.
- [x] «Invita a un vecino»: código de 6 letras, invitación por WhatsApp, un mes gratis para los dos al llegar a 10 animales, máximo 12 al año, solo en el primer mes de la cuenta y sin invitarse entre los dos. Se borra con la cuenta.
- [x] Sello «Animal con papeles TrazAgro» y franja «¿Quieres esto para tu finca?» con el código en los PDF y el enlace.
- [x] Mockup del widget «Tareas de hoy» para Android y iPhone.
- [x] Descartadas: nómina, entrada por voz y resumen semanal por WhatsApp (por ahora).
- [x] Invitaciones blindadas: un código por celular para siempre y un solo mes gratis por persona, guardado con una marca cifrada del número que sobrevive a borrar la cuenta (no se guarda el número). La página de borrar la cuenta lo explica.
- [x] Documentos del animal: certificado de pureza, registro genealógico u otro, en foto o PDF; respaldados y nombrados en la ficha en PDF y en el enlace.
- [x] Papelera compartida de fotos y documentos: borrar en un celular la manda a la papelera de todos; restaurar 30 días; vaciar solo dueño o administrador; se borra sola a los 30 días.
- [x] Mockup 2 del widget, interactivo (día y noche, alerta de retiro, todo listo, leche).
- [x] Pruebas: 60 del servidor y 52 de reglas, todas bien; tipos y lint sin errores en la app, el servidor y el panel.

## 7.3 Hecho el 23 dic: arreglos de la revisión completa y widget (se prueba con la sección 1)

- [x] Leche en retiro: avisa al anotar, al guardar y al vender; esos litros no cuentan para la venta.
- [x] Animal vendido: conserva el nombre del medicamento y los días de retiro, también si se trató después de ofrecerlo.
- [x] Animal entre tus fincas: lleva todo su historial.
- [x] Días de retiro de un producto: cada aplicación guarda los suyos; al editar se pregunta desde cuándo valen.
- [x] Brucelosis: ya no pide otra dosis a los 6 meses.
- [x] Corregir y borrar: vacunas, tratamientos, desparasitaciones, pesajes, notas, servicios, palpaciones, secados, gastos e ingresos.
- [x] Sincronización: ya no se salta cambios si dos personas suben a la vez.
- [x] Actualización interrumpida: la base del celular retoma donde iba.
- [x] Fotos: se copian a la carpeta de la app al tomarlas.
- [x] Inventario: compras y descuentos se guardan uno por uno, así dos celulares sin señal suman bien.
- [x] Servidor: un corte con la base ya no lo tumba.
- [x] VetConecta: respuestas y conversaciones largas, chat guardado y «Nueva conversación».
- [x] Venta automática de leche: es de la finca, suma lo del vaquero y se corrige con el ordeño.
- [x] Copia completa: divide entre los meses con registros.
- [x] Kit de aretes: un solo precio en toda la Tienda.
- [x] Planes: vale el mayor entre el pagado y la prueba; el mes gratis sin fecha final queda guardado.
- [x] Gemelos: cuentan como un solo parto.
- [x] Widget de Android: tres tamaños, de día y de noche.
- [x] Pruebas: 67 del servidor, 61 de reglas y las de pantalla, todas bien; panel, app y paquete de Android compilan. El widget no se ha visto en un celular.

## 7.4 Hecho el 23 dic: mejoras de lo que ya existe (se prueba con la sección 1)

- [x] **Registros:** quién anotó cada cosa (lo firma el servidor), vacunar sin inventario y aviso de producto vencido.
- [x] **Reproducción:** aborto, padre del hato o pajilla, mellizos como un solo parto y partos atrasados que no desaparecen.
- [x] **Leche:** aviso de ordeño repetido, fecha de venta y leche para terneros o casa, que no se vende.
- [x] **Lotes:** buscador, «Elegir todos», hectáreas, capacidad y aviso de sobrecarga.
- [x] **Reportes:** sanitario con lote, retiro y responsable; plata como número en Excel.
- [x] **Tienda:** el pedido abre el WhatsApp de ventas y queda en el panel con estado. Lo recibido entra una sola vez al inventario.
- [x] **Equipo:** invitación que se acepta, salir de una finca y pasar la finca a otro dueño con código SMS de los dos. El aviso va por WhatsApp y lo manda el dueño: no hay SMS automático de invitación.
- [x] **Computador:** tabla de animales con orden y casillas, Inicio en columnas y formularios con ancho cómodo.
- [x] **Nube:** recordatorios, pedidos y alertas leídas entre celulares; fotos listas para salir de la base.
- [x] **Panel:** roles de administrador, ventas y soporte revisados en el servidor, sección Pedidos y listas de 50 en 50.

## 7.5 Hecho el 29 dic: el plan de la finca es del dueño (probado con Playwright)

- [x] Solo el dueño compra el plan de la finca: quien trabaja en ella ve quién lo maneja y «Avisarle al dueño» por WhatsApp.
- [x] Planes para mis fincas: el mayordomo o el administrador puede comprar para sus propias fincas, con el aviso de que no cuenta para la finca donde trabaja.
- [x] Límites con el plan del dueño: el celular del empleado ya no regala la prueba ni bloquea por su propio plan, y la finca del patrón no le ocupa su finca gratis.
- [x] Fin de la prueba: al administrador le sale en Inicio para avisarle al dueño.

## 8. Hecho en la ronda 3.0 (revisar con «Revisión de cambios 3.0»)

- [x] Fotos: calendario para elegir un día o un rango (sin botones).
- [x] Dosis: solo el número, con la unidad del producto fija al lado, en vacuna, tratamiento y desparasitar; ya no quita 200 frascos por «200 ml» y no deja guardar si no alcanza.
- [x] Dosis en ml o en dosis: «¿Cuántos ml es 1 dosis?» en Inventario y selector «dosis | ml» al registrar, con conversión exacta.
- [x] Excel con marca: línea TRAZAGRO arriba en cada hoja, marca de agua de fondo y encabezado y pie al imprimir, en reportes, «Todo en Excel» y la plantilla.

## 9. Hecho en la ronda 2.0 (para revisar con «Revisión de cambios 2.0»)

- [x] Palabras sencillas (sin tocar ICA).
- [x] Anillo de aftosa por ciclo y brucelosis en Salud.
- [x] Recordatorios en el celular (sin internet).
- [x] Peso con cinta métrica.
- [x] Leche: no vender de más y venta automática por ordeño.
- [x] PDF profesional (ficha y reportes con gráficas) y Excel .xlsx con formato.
- [x] Buscador en Módulos y en Fotos (palabras y fechas); tocar cualquier foto para verla en grande.
- [x] Producto desde el inventario y dosis rápidas en Registrar; unidades enteras en Inventario.
- [x] Ofertas ligadas a cada módulo, que se pueden esconder.
- [x] Leer QR con la cámara.
- [x] «Agregar varios» animales y «Subir Excel».
- [x] Deslizar para actualizar con animación de la marca.
- [x] Alertas: configurar, filtrar por rol y enviar por WhatsApp.
- [x] Pedidos de la Tienda: «Me llegó» los agrega al inventario.
- [x] Reproducción ya no se congela.
- [x] Fotos en la nube, pasar un animal a otro usuario y aviso de cambios en dos celulares.
- [x] Integración continua y `repo.ts` dividido por temas.
