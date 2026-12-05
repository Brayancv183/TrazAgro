# Pendientes de TrazAgro

Lista viva de lo que falta probar, decidir y construir. Actualizada el 2 dic 2026 (ronda 2.0).
Historial: `Cambios_que_faltan_TrazAgro.docx`, `Revision_cambios_TrazAgro.docx` y `Preguntas_y_respuestas_TrazAgro.docx` (primera ronda); `Revision_cambios_TrazAgro_2.0.docx` y `Preguntas_y_respuestas_TrazAgro_2.0.docx` (esta ronda).

## 1. Probar en un celular real (con el APK nuevo)

Hay módulos nativos nuevos (cámara, recordatorios, archivos, imprimir y compartir): **hay que compilar un APK nuevo** antes de probar.

- [ ] **Usuarios y permisos** (Módulos → Usuarios):
  - [ ] El dueño agrega a alguien por celular y la persona entra con su número.
  - [ ] Cada rol ve solo lo suyo: el vaquero **no** ve costos ni alertas de inventario, "Solo ver" no cambia nada, el técnico ve salud y pesajes.
  - [ ] Quitar a una persona y cambiarle el rol.
- [ ] **VetConecta:** asistente (necesita `ANTHROPIC_API_KEY`), consulta por WhatsApp, directorio de veterinarios (verificación a mano: `UPDATE vets SET verified = true`).
- [ ] **Teclado:** en todas las ventanas flotantes y formularios el campo queda visible.
- [ ] **PDF y Excel (.xlsx):** cada reporte, la ficha, «Todo en Excel», la plantilla y «Subir Excel».
- [ ] **Recordatorios en el celular:** permiso, horas (6 p. m. del día anterior, 7 a. m. una semana antes, 6:30 a. m. del día) y el interruptor de Ajustes.
- [ ] **Leer QR con la cámara** en Escanear e **imprimir QR** (etiqueta y hoja).
- [ ] **Reproducción:** «Servicio o parto» → hembra → servicio, sin congelarse.
- [ ] **Fotos en la nube:** foto en un celular → aparece en otro de la misma finca.
- [ ] **Pasar un animal** a otro usuario y aceptarlo (dos celulares, dos cuentas).
- [ ] **Cambios en dos celulares:** editar lo mismo sin señal y elegir versión en Cuenta.
- [ ] **Límites del plan:** 4.ª finca bloqueada; animal 21 regala 30 días de Esencial; «Agregar varios» y «Subir Excel» respetan el límite.
- [ ] **Enlace de la ficha:** necesita el servidor publicado y la finca guardada en la nube.

## 2. Necesitan intervención tuya (datos, cuentas o decisiones)

- [ ] **WhatsApp y correo de soporte** reales: `apps/mobile/src/lib/support.ts`.
- [ ] **Enlace para descargar la app** (QR al final de cada PDF): hoy es el ejemplo `https://trazagro.com/app` en `apps/mobile/src/lib/support.ts` (`APP_URL`).
- [ ] WhatsApp del **pendón y el tríptico**: `docs/feria/generar.mjs`.
- [ ] Verificar la **Resolución 219 de 2026** (aretes DIN) antes de venderlos como "DIN".
- [ ] Decidir los **precios y límites de los planes** («18. Planes y límites»; veredicto del tribunal del 20 nov). Se cambian en `packages/shared/src/plans.ts`.
- [ ] Confirmar precios de la competencia (Identigan, Control Ganadero).
- [ ] **Subir el repositorio a GitHub** para que corra la integración continua (`.github/workflows/ci.yml`, pestaña Actions).
- [ ] **Compilar el APK nuevo** y probar la sección 1.
- [ ] Confirmar si la «animación al deslizar hacia abajo» es lo que querías (se hizo como deslizar para actualizar con la órbita de la marca).

## 3. Salir a producción (excluido en esta ronda: necesita cuentas tuyas)

- [ ] **SMS real** para el código de entrada (hoy sale en la consola del servidor).
- [ ] **Servidor en internet con HTTPS** (Railway + Neon u otro). Sin esto no funcionan entre personas lejanas: enlaces, pase de animales ni fotos en la nube.
- [ ] **Pagos** con Wompi (PSE, Nequi, tarjeta) para planes y Tienda.
- [ ] **Monitoreo de errores** (Sentry) y **copias de seguridad** de la base.
- [ ] **Clave de Claude** (`ANTHROPIC_API_KEY`) en el servidor para VetConecta.
- [ ] **Versiones de tienda:** Google Play y TestFlight / App Store (cuenta Apple Developer).
- [ ] **Fotos en almacenamiento de archivos** (S3 o R2) cuando haya muchas fincas; hoy van en la base de datos.

## 4. Excluido a propósito en esta ronda (para después)

- **ICA:** guía de movilización y todo el registro ICA (falta asesoría; no se tocó `ica.tsx`).
- **Tienda ampliada:** más productos, fotos, pagos y seguimiento del pedido.
- **Lotes y ubicación:** mapa real (MapLibre), GPS LoRa, cercas virtuales.
- **Servicios** (antes drones): el módulo completo.
- **Crecimiento y ventas:** veterinario multiplicador, «Invita a un vecino», sello «Animal con papeles», referidos, prueba con contador, tutoriales, video con Higgsfield.
- **Hacer después:** árbol genealógico, historial de dueños, venta de lotes, mercado, foto de síntoma, aviso de brote, leche por vaca, costo por kilo, nómina, cuentas, resumen anual, entrada por voz, widget, resumen por WhatsApp, iPhone y web.
- **Antes de entregar** (sección 10 del documento de cambios que faltan).
- **Tribunal:** idea de negocio, cuestionario CRM, NFC. El **cuestionario de entrada** no se cambió porque depende del tribunal.
- **Decisiones tuyas** (sección 12) y **más adelante** (sección 13).

## 5. Ideas que quedaron anotadas en esta ronda

- [ ] **Panel de administrador** para publicar las ofertas de cada módulo (hoy están en `apps/mobile/src/ui/cuenta/catalog.ts`), verificar veterinarios, atender consultas y gestionar planes.
- [ ] Borrar una foto en un celular que también la borre en la nube y en los otros celulares.
- [ ] Leer con la cámara el **número pintado del arete** (OCR) para traer animales más rápido.
- [ ] Enviar alertas por **WhatsApp automático** (API de WhatsApp Business); hoy se comparten a mano.
- [ ] Avisos **push** desde el servidor (que te agregaron a una finca, que te pasaron un animal). Hoy los recordatorios son locales y el pase se ve al abrir Inicio.
- [ ] Presupuesto de la finca; modo noche; báscula Bluetooth; peso por foto con IA (solo cuando esté validado).

## 6. Hecho en la ronda 2.0 (para revisar con «Revisión de cambios 2.0»)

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
