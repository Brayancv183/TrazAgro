# Pendientes de TrazAgro

Lista viva de lo que falta probar, decidir y construir. Actualizada el 17 dic 2026 (revisión general de seguridad; antes ronda 4.0; resumen en `Pendientes_TrazAgro_7.0.docx`, que se genera con `python scripts/generar_pendientes.py`).
Historial: `Cambios_que_faltan_TrazAgro.docx`, `Revision_cambios_TrazAgro.docx` y `Preguntas_y_respuestas_TrazAgro.docx` (primera ronda); `Revision_cambios_TrazAgro_2.0.docx` y `Preguntas_y_respuestas_TrazAgro_2.0.docx` (ronda 2.0); `Revision_cambios_TrazAgro_3.0.docx` y `Preguntas_y_respuestas_TrazAgro_3.0.docx` (ronda 3.0); `Pendientes_TrazAgro_4.0.docx`, `5.0` y `6.0` (este último con tus notas de lo probado el 9 dic).
Plataforma web para **computador** (la misma app en el navegador): ver `docs/PLATAFORMA_ESCRITORIO.md`.

## 1. POR PROBAR

Necesitan el **APK nuevo** (cámara, recordatorios, archivos, imprimir y compartir), **dos celulares** o el **servidor en internet**. Cada uno dice cómo probarlo.

- [x] **Probado (17 dic) · Respaldo automático (8 dic)** (APK nuevo, sesión iniciada, finca real):
  - [x] Al guardar: anota 3 vacunas seguidas sin pasar por Inicio; a los ~4 s suben juntas (en Cuenta, «Todo está respaldado»).
  - [x] Al volver a la app: déjala en segundo plano, cambia algo desde otro celular de la finca, vuelve: llega solo.
  - [x] Al volver la señal: modo avión, anota algo (Inicio dice «Sin señal · 1»), quita el modo avión: sube solo en unos segundos.
- [x] **Probado (17 dic) · Sesión que se renueva sola (8 dic):** quien usa la app no vuelve a recibir código; la sesión solo vence tras **6 meses sin sincronizar**. Si vence, Inicio dice «Sesión vencida · Entrar» (antes decía «Sin señal»), Cuenta trae el número escrito y explica; los datos siguen en el celular. Probado en la vista web; falta en el celular.
- [ ] **POR PROBAR · SMS con Hablame (8 dic):** crear la cuenta en Hablame, comprar el saldo mínimo ($50.000) y poner `HABLAME_API_KEY` en el servidor. Confirmar en su documentación que la API v5 sea `POST https://www.hablame.co/api/sms/v5/send` con el encabezado `X-Hablame-Key` y el cuerpo `{ priority, messages: [{ to, text }] }` (así está programado en `apps/backend/src/auth.ts`; su documentación no abrió desde aquí). Probar que el código llegue a Claro, Movistar y Tigo. El mensaje va sin tildes para que cuente como un solo SMS.
- [x] **Probado (17 dic) · Te pasaron un animal:** en Inicio sale la tarjeta «Te pasaron …» con «Aceptar» y «No es mío».
- [ ] **POR PROBAR OTRA VEZ (17 dic) · Pasar un animal a otro usuario**: ahora el precio se anota solo en Costos (gasto «Compra de animales» al que recibe, ingreso «Venta de animales» al que lo pasa) y el campo de precio lleva puntos de miles (dos celulares, dos cuentas, servidor encendido):
  - [ ] Enviar: Ficha → Compartir → «A un usuario TrazAgro» → celular del comprador y precio → «Pasar al comprador».
  - [ ] Recibir: el comprador entra con ese celular, elige la finca y acepta; el animal llega con vacunas, pesajes, partos y la nota «Llegó de …».
  - [ ] Vendido: en la finca del vendedor queda vendido con la baja «Vendido para cría o leche».
  - [ ] Con la finca de prueba avisa que no se puede pasar.
- [x] **Probado (17 dic) · Mis pedidos de la Tienda:** hacer un pedido → «MIS PEDIDOS» → «Me llegó» → lo del catálogo entra al inventario y su precio a Costos.
- [x] **Probado (17 dic) · Fotos en la nube:** con cuenta y finca real, tomar una foto → «Guardar en la nube ahora» → en otro celular de la finca aparece (hasta 15 por vez).
- [x] **Probado (17 dic) · Recordatorios en el celular** (Android **y** iPhone):
  - [ ] Ver cómo llegan: título, texto y **el logo de TrazAgro** en la notificación. (Con Expo Go sale el logo de Expo Go: es normal. El de TrazAgro solo se ve con el APK o TestFlight.)
  - [x] Palpar, parto y revacunar: el día anterior a las 6 p. m.
  - [x] Productos por vencer: una semana antes a las 7 a. m.
  - [x] Fin de retiro y otros: el mismo día a las 6:30 a. m.
  - [x] Permiso: la primera vez lo pide; si se niega, no llegan. Interruptor en Ajustes.
- [ ] **POR PROBAR OTRA VEZ (arreglado 17 dic) · Leer QR con la cámara:** al probarlo decía «No hay un animal activo con trazagro:animal:…» cuando el animal era de otra finca o no había llegado a ese celular. Ahora abre la ficha directo (y si es de otra finca tuya, se cambia sola); si el animal no está en el celular, explica por qué. Escanear → «Código QR» → apuntar al QR impreso → abre la ficha. (No depende de la nube: funciona sin internet, pero necesita el APK nuevo.)
- [x] **Probado (17 dic) · Imprimir QR** (etiqueta y hoja) desde el celular.
- [x] **Probado (17 dic) · Límite del plan:** «Agregar varios» y «Subir Excel» avisan y muestran los planes si te pasas; 4.ª finca bloqueada; animal 21 regala 30 días de Esencial.
- [x] **Probado (17 dic) · Cambios en dos celulares:** cambiar el nombre de un animal en dos celulares sin internet, guardar en la nube en los dos → en Cuenta sale «cambios en dos celulares»; probar «Usar mi versión» y «Dejar la otra».
- [x] **Probado (17 dic) · Reproducción:** «Servicio o parto» → hembra → servicio, sin congelarse en el celular.
- [x] **Probado (17 dic) · Usuarios y permisos:** el dueño agrega a alguien por celular; cada rol ve solo lo suyo (el vaquero no ve costos ni alertas de inventario, "Solo ver" no cambia nada); quitar y cambiar rol.
- [ ] **POR PROBAR · VetConecta:** asistente (necesita `ANTHROPIC_API_KEY`), consulta por WhatsApp, directorio de veterinarios (ahora se verifica desde el **panel de administrador** → Veterinarios, ya no a mano en la base).
- [ ] **POR PROBAR · Enlace de la ficha:** necesita el servidor publicado y la finca guardada en la nube. (En la casa basta el PC como servidor y un celular en la misma Wi-Fi; ver `docs/GUIA_PRUEBAS_7.0.md`.)
- [ ] **POR PROBAR · Cambios del 18 dic** (con Expo Go basta; ya revisados en el computador):
  - [ ] Avisos de plan como ventana flotante y amable («¡Uy, parece que estás creciendo!»), con el plan siguiente y su precio: al crear otra finca, al pasar el tope de animales y en Usuarios con plan Gratis.
  - [ ] Eliminar lote: Lotes → lápiz → «Eliminar este lote» → confirmar. Sus animales quedan sin lote; en el otro celular del equipo el lote también desaparece.
  - [ ] Eliminar finca (solo el dueño): Mis fincas → Editar → «Eliminar esta finca» → escribir ELIMINAR. Necesita internet si la finca ya está en la nube; desaparece también de los celulares del equipo y del otro celular del dueño.
  - [ ] Compartir varios: Animales → «Compartir», o el botón de compartir en cada lote. Elegir vacas o el lote entero → un PDF con resumen y la ficha de cada una, o «A un usuario» (precio por animal). El comprador ve «Recibir los N» y los recibe de un toque.
  - [ ] Enlace de ficha vencido o que no existe: página nueva con una vaquita animada (lupa si no existe, reloj de arena si venció).
- [ ] **POR PROBAR · Cambios del 17 dic** (con Expo Go basta):
  - [ ] Costos: al anotar un gasto o un ingreso sale «Notas (opcional)», de varias líneas.
  - [ ] Agenda: «+ Recordarme algo» → qué, día y hora → llega la notificación a esa hora (también sin internet). Sale en el calendario con punto morado y se puede quitar. Por ahora solo en ese celular.
  - [ ] Precios con puntos de miles: pasar un animal, venta en la baja, compra al registrar un animal, precio por litro en Leche e Inventario.
  - [ ] Plan Gratis trabaja solo: en Usuarios, un dueño en Gratis ve «El plan Gratis es para trabajar solo» y «Ver planes»; en la prueba gratis o en Esencial sí puede agregar personas.
  - [ ] Android: en la pantalla de entrar, con el teclado abierto, «FUNCIONA SIN INTERNET» ya no se monta sobre el botón.
  - [ ] Servidor en blanco (17 dic, la base de pruebas se dañó): al entrar de nuevo, el celular del **dueño** vuelve a subir sola su finca completa (antes la habría borrado del celular). Al equipo hay que agregarlo otra vez; para eso el dueño necesita un plan de pago o la prueba: ponérselo a mano en el panel de administrador → Clientes → Plan.
- [ ] **POR PROBAR · Panel de administrador (17 dic):** entrar con 300 000 0000 en desarrollo (código SMS en pantalla + app autenticadora), ver clientes, poner un plan a mano, verificar un veterinario, publicar una oferta y ver que llegue a la app. Pasos en `docs/PANEL_ADMIN.md`.
- [x] **Probado (17 dic) · iPhone con Expo Go:** la app en un iPhone sin compilar (Expo Go + `npx expo start`); permitir «Red local» la primera vez. Ver `docs/GUIA_PRUEBAS_7.0.md`.

## 2. Necesitan intervención tuya (datos, cuentas o decisiones)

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
- [ ] **Compilar el APK nuevo, cada ronda de cambios:** sin él no se puede probar la sección 1 ni la animación nueva. Última ronda pendiente: 8 dic (planes, Plan GPS, animación).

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

- [ ] **ICA:** guía de movilización y todo el registro ICA (falta asesoría; no se tocó `ica.tsx`).
- [ ] **Tienda ampliada:** más productos, fotos, pagos y seguimiento del pedido.
- [ ] **Lotes y ubicación:** mapa real (MapLibre), GPS LoRa, collares, cercas virtuales y alertas de robo.
- [ ] **Servicios** (antes drones): el módulo completo con fumigación, drones, asistencia técnica y otros aliados.
- [ ] **Cuestionario de entrada:** no se cambió porque depende del tribunal (¿datos para el CRM, opcional o después de ver la finca?).
- [ ] **Crecimiento y ventas:**
  - [ ] El veterinario como multiplicador: cuenta gratis para atender a sus clientes desde TrazAgro.
  - [ ] «Invita a un vecino»: invitación por WhatsApp; los dos ganan un mes gratis o descuento en aretes.
  - [ ] Sello «Animal con papeles TrazAgro» en el PDF y el QR, con «¿Quieres esto para tu finca?».
  - [ ] Programa de referidos con código propio.
  - [ ] Prueba gratis con contador de días y recordatorio amable de pago.
  - [ ] Tutoriales en video de un minuto, enlazados desde cada pantalla.
  - [ ] Video publicitario tipo tráiler (guion, tomas y prompts para Higgsfield).
- [ ] **Hacer después:**
  - [ ] Árbol genealógico (madre, padre, abuelos y crías).
  - [ ] Historial de dueños de cada animal.
  - [ ] Venta de lotes de ganado (el tribunal recomendó aplazarlo).
  - [ ] Mercado de animales con historia verificada.
  - [ ] Pedir foto del síntoma en el tratamiento.
  - [ ] Aviso de brote: 3 enfermos del mismo lote en una semana.
  - [ ] Leche por vaca: curva de lactancia y ranking.
  - [ ] Costo por kilo (el costo por litro ya está en Métricas).
  - [ ] Nómina sencilla: jornales, pagos y anticipos.
  - [ ] Cuentas por cobrar y por pagar.
  - [ ] Resumen anual para el contador o para pedir crédito.
  - [ ] Entrada por voz («vacuné la 127 contra aftosa»).
  - [ ] Widget de tareas del día en Android y iPhone.
  - [ ] Resumen semanal por WhatsApp para el dueño que no vive en la finca.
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
- [ ] **Borrar fotos en todos lados:** juzgada el 8 dic: no así; mejor una papelera compartida (ver «Ideas explicadas»).
- [ ] **Leer el número pintado del arete:** con la cámara (OCR). Explicada en «Ideas explicadas».
- [ ] **Avisos push desde el servidor.** Explicada en «Ideas explicadas».
- [ ] **Presupuesto** de la finca. Explicada en «Ideas explicadas».
- [ ] **Recordatorios de la agenda para todo el equipo:** hoy «Recordarme algo» queda solo en el celular donde se anota. Compartirlo con la finca necesita guardarlo en la nube (una tabla nueva que se sincronice).
- [ ] **Modo noche** (tema oscuro).
- [ ] **Báscula Bluetooth:** leer el peso directo en la app.
- [ ] **Peso por foto con IA:** solo como beta cuando se equivoque menos del 10 % frente a la báscula.
- [ ] **Envío directo al ICA** (cuando haya asesoría y convenio).
- [ ] **Traer animales más fácil:** foto de la libreta y que la IA lea los animales; dictar los animales por voz. (Ya están «Agregar varios», leer aretes seguidos con el lector y «Subir Excel».)
- [x] **Foto del recibo** (8 dic): ver «POR PROBAR · Foto del recibo en Costos».
- [ ] **Detección de celo:** con collar.
- [ ] **Comisión de veterinarios:** citas y pagos dentro de la app.

## Ideas explicadas (8 dic)

### Borrar fotos en todos lados — juicio: **no como estaba planteada; sí con papelera**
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

### Avisos push desde el servidor
- **Lo que hay hoy:** los recordatorios (vacuna pendiente, fin de retiro, palpación) los **programa el mismo celular** con sus datos. Funcionan sin internet, pero solo saben lo que pasa en ese celular.
- **Lo que falta:** cuando algo pasa **en otro celular o en el servidor**, hoy solo te enteras al abrir la app y entrar a Inicio. Ejemplos:
  - «Juan te pasó la vaca Miel: acéptala» (pase de animal).
  - «Te agregaron como administrador en Finca El Roble».
  - «El vaquero registró un tratamiento con días de retiro en Estrella: no vendas su leche hasta el 15».
  - «Tu sesión está por vencer» o «Llegó tu pedido de la Tienda».
- **Avisos push** = el servidor le manda la notificación a tu celular **aunque la app esté cerrada**, como WhatsApp.
- **Qué necesita:** el servidor en internet (sección 3), el servicio de avisos de Expo/Google (gratis), el permiso de notificaciones de cada persona y un ajuste para elegir qué avisos recibir, para no llenar de notificaciones.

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
