# Guía para probar lo que falta del «Pendientes 7.0»

Fecha: 9 de diciembre de 2026. Sigue la sección 1 «POR PROBAR» del `Pendientes_TrazAgro_7.0.docx`.

## La idea clave: casi nada necesita desplegar

«Desplegar» (Railway + Neon, sección 3) solo es indispensable cuando las personas están **lejos** unas de otras. Para probar, tu **PC hace de servidor**. Hay tres montajes, de menos a más:

| Montaje | Qué necesitas | Sirve para |
|---|---|---|
| **A. Solo el celular** | El APK nuevo | QR (leer e imprimir), recordatorios, límite del plan, reproducción |
| **B. PC + celulares en la misma Wi-Fi** | APK nuevo + servidor en el PC | Respaldo automático, sesión, pasar animales, fotos en la nube, dos celulares, usuarios, VetConecta, pedidos, enlace de la ficha (dentro de la casa) |
| **C. PC visible desde internet (túnel)** | Lo de B + un túnel gratis | Probar con datos móviles, con alguien en otro pueblo, y el enlace de la ficha abierto por cualquiera |

El **SMS con Hablame** tampoco necesita despliegue: se prueba con el servidor del PC (ver punto 3).

---

## Preparación (una sola vez por ronda)

### P1. Encender el servidor en el PC

```powershell
pnpm --filter @trazagro/backend dev
```

- Sin `HABLAME_API_KEY`, el código de entrada no llega por SMS: sale en la terminal del servidor y en la pantalla de la app («Modo desarrollo: tu código es …»).
- Los datos quedan en `apps/backend/.data` (no se borran al apagar).
- Si Windows pregunta por el firewall para Node.js, permite **redes privadas**.

### P2. Saber la IP del PC

```powershell
ipconfig
```

Busca «Dirección IPv4» de la red Wi-Fi. Hoy el APK apunta a `http://20.20.3.154:4000` (`apps/mobile/eas.json`, perfil `preview`). Si tu IP es otra, cámbiala ahí **antes** de compilar.

Truco para que no cambie: en el router, reserva esa IP para tu PC (DHCP estático), o compila con la dirección del túnel (montaje C).

Comprueba desde el navegador **del celular** que abre `http://TU_IP:4000/health`: debe responder `{"status":"ok",…}`. Si no carga, revisa el firewall y que estén en la misma Wi-Fi.

### P3. Compilar el APK nuevo

```powershell
cd apps/mobile
```

```powershell
npx eas-cli@latest build --profile preview --platform android
```

Instálalo en **los dos celulares**. En la app: **Ajustes** → abajo dice `Servidor: http://…`. Verifica que sea la dirección correcta.

### P4. Dos cuentas y una finca real

- Celular 1 (dueño): entra con un número, crea una finca **real** en Módulos → Mis fincas → Registrar otra finca. La finca de ejemplo nunca sube a la nube.
- Celular 2: entra con otro número. Para pruebas «de la misma finca», el dueño lo agrega en Usuarios (punto 12).

### P5. (Solo montaje C) Túnel para que el servidor se vea desde internet

Sin cuenta y gratis, con Cloudflare:

```powershell
winget install --id Cloudflare.cloudflared
```

```powershell
cloudflared tunnel --url http://localhost:4000
```

Te da una dirección `https://algo-al-azar.trycloudflare.com`. Úsala así:

1. Apaga el servidor y préndelo otra vez con esa dirección como `PUBLIC_URL` (para que los enlaces de ficha salgan con ella):
   ```powershell
   $env:PUBLIC_URL="https://algo-al-azar.trycloudflare.com"; pnpm --filter @trazagro/backend dev
   ```
2. Pon esa dirección en `EXPO_PUBLIC_API_URL` de `apps/mobile/eas.json` y **vuelve a compilar** el APK (la dirección queda fija dentro del APK).

Ojo: la dirección `trycloudflare` **cambia cada vez** que abres el túnel, y cada cambio obliga a recompilar. Para no recompilar:
- Opción rápida: usar **Expo Go** en vez del APK (`$env:EXPO_PUBLIC_API_URL="https://…"; npx expo start --tunnel` en `apps/mobile`). Sirve para pase de animales, fotos, usuarios y enlaces; **no** para QR con cámara, recordatorios ni imprimir (esos necesitan el APK).
- Opción estable: crear cuenta gratis en ngrok, que da **un dominio fijo** (`ngrok http --url=tu-dominio.ngrok-free.app 4000`). Compilas una vez y sirve siempre que el PC esté prendido con el túnel abierto.

El PC debe quedar **prendido** con servidor y túnel mientras pruebas. Cuando quieras que funcione sin tu PC, eso ya es la sección 3 (Railway + Neon).

---

## Cada pendiente, paso a paso

### 1. Respaldo automático — montaje B
**Al guardar**
1. Celular 1, finca real, sesión iniciada.
2. Registra 3 vacunas seguidas sin volver a Inicio.
3. Espera ~4 s → Cuenta debe decir «Todo está respaldado».
4. En la terminal del servidor deberías ver una sola subida (no tres).

**Al volver a la app**
1. Celular 1 con la app abierta; mándala a segundo plano (botón de inicio).
2. En el celular 2 (misma finca) cambia algo, por ejemplo el peso de un animal.
3. Vuelve a la app en el celular 1 → el cambio aparece solo, sin deslizar para actualizar.

**Al volver la señal**
1. Modo avión en el celular 1 (esto también corta la Wi-Fi).
2. Anota algo → Inicio dice «Sin señal · 1».
3. Quita el modo avión y espera que la Wi-Fi conecte → en segundos sube solo y desaparece el aviso.

### 2. Sesión que se renueva sola — montaje B
1. Usa la app normal varios días: no debe volver a pedirte código.
2. Para ver el aviso «Sesión vencida» sin esperar 6 meses: apaga el servidor y préndelo con otra clave:
   ```powershell
   $env:JWT_SECRET="otra-clave-de-prueba"; pnpm --filter @trazagro/backend dev
   ```
   Así el servidor ya no reconoce la sesión del celular, como si hubiera vencido.
3. Anota algo en el celular → Inicio debe decir «Sesión vencida · Entrar»; Cuenta trae tu número ya escrito y una explicación; tus datos siguen en el celular.
4. Entra de nuevo con el código → todo sube.
5. Al terminar, apaga el servidor y préndelo **sin** esa variable (cierra la terminal o `Remove-Item Env:JWT_SECRET`), y vuelve a entrar.

### 3. SMS con Hablame — servidor en el PC, sin desplegar
1. Crea la cuenta en Hablame y compra el saldo mínimo ($50.000). Esto lo haces tú.
2. En su panel, copia la clave de la API (no la pegues en el chat).
3. Revisa en su documentación que la API v5 sea `POST https://www.hablame.co/api/sms/v5/send`, con el encabezado `X-Hablame-Key` y el cuerpo `{ priority, messages: [{ to, text }] }`. Si algo es distinto, avísame y lo ajusto en `apps/backend/src/auth.ts`.
4. Prende el servidor con la clave (solo en esa terminal):
   ```powershell
   $env:HABLAME_API_KEY="TU_CLAVE"; pnpm --filter @trazagro/backend dev
   ```
5. En la app pide el código con un número **Claro**, luego uno **Movistar** y uno **Tigo**. Debe llegar por SMS y la app ya **no** debe mostrar «Modo desarrollo».
6. Si no llega, la app muestra un error claro y la terminal del servidor dice por qué.

### 4. Te pasaron un animal y 5. Pasar un animal a otro usuario — montaje B (o C si están lejos)
Dos celulares, **dos cuentas distintas**, cada una con su finca real.
1. **Enviar** (celular 1): ficha del animal → Compartir → «A un usuario TrazAgro» → número del celular 2 y precio → «Pasar al comprador».
2. **Recibir** (celular 2): abre Inicio (desliza para actualizar) → sale la tarjeta «Te pasaron …» con «Aceptar» y «No es mío». Elige la finca y acepta.
3. Revisa que llegó con vacunas, pesajes, partos y la nota «Llegó de …».
4. **Vendido** (celular 1): el animal queda vendido con la baja «Vendido para cría o leche».
5. Repite con otro animal y toca «No es mío»: no debe llegar y el animal no queda vendido.
6. Intenta pasar un animal de la **finca de prueba** → debe avisar que no se puede.

### 6. Mis pedidos de la Tienda — montaje A o B
1. Tienda → agrega productos del catálogo → haz el pedido.
2. «MIS PEDIDOS» → «Me llegó».
3. Inventario: los productos del catálogo entraron con su cantidad.
4. Costos: aparece el gasto con el precio.
5. Un collar GPS **no** debe entrar al inventario (ya aprobado en 4.0, pero confírmalo).

### 7. Fotos en la nube — montaje B
1. Celular 1, finca real: toma una foto a un animal → «Guardar en la nube ahora».
2. Celular 2, misma finca: desliza para actualizar → la foto aparece en la ficha y en Fotos.
3. Prueba con más de 15 fotos: suben de a 15 por vez y terminan todas.

### 8. Recordatorios en el celular — montaje A
Necesita el APK, no el servidor. Para no esperar días, crea los datos con fechas cercanas:
1. **Permiso**: la primera vez la app lo pide. Prueba negarlo → no llegan; actívalo en Ajustes → interruptor de recordatorios (y en los ajustes de Android si hace falta).
2. **Cómo llegan**: revisa título, texto y el logo de TrazAgro.
3. **Palpar, parto y revacunar** (llegan el día anterior a las 6 p. m.): registra un servicio o una vacuna cuya fecha siguiente sea **mañana**. Esa tarde a las 6 debe llegar.
4. **Productos por vencer** (una semana antes, 7 a. m.): en Inventario pon un producto que venza en **8 días**; mañana a las 7 debe llegar.
5. **Fin de retiro** (el mismo día, 6:30 a. m.): registra un tratamiento con **1 día** de retiro; mañana a las 6:30 llega.
6. Truco para no esperar: cambia la hora del celular (Ajustes de Android → Fecha y hora → quitar «automática») a 5 minutos antes de la hora del aviso. Luego vuelve a ponerla automática.
7. iPhone: el APK no sirve en iPhone; esto se prueba cuando haya TestFlight (sección 3).

### 9. Leer QR con la cámara — montaje A
1. Imprime o muestra en otra pantalla el QR de un animal (punto 10).
2. Escanear → «Código QR» → apunta → debe abrir la ficha.
3. Hazlo en modo avión: debe funcionar igual.

### 10. Imprimir QR — montaje A
1. Ficha del animal → QR → «Etiqueta» y luego «Hoja».
2. Elige una impresora (o «Guardar como PDF» si no hay impresora) y revisa que el QR se vea nítido y se pueda leer con el punto 9.

### 11. Límite del plan — montaje A (mejor con finca real)
1. En plan Gratis, «Agregar varios» con más animales de los permitidos → avisa y muestra los planes.
2. «Subir Excel» con más filas de las permitidas → igual.
3. Crea fincas hasta la 4.ª → la 4.ª queda bloqueada.
4. Registra el animal número 21 → debe regalar 30 días de Esencial (revisa en Suscripción).

### 12. Cambios en dos celulares — montaje B
1. Los dos celulares en la misma finca y **en modo avión**.
2. Cambia el nombre del **mismo** animal en los dos (nombres distintos).
3. Quita el modo avión en los dos y toca «Guardar en la nube» en ambos.
4. En Cuenta sale «cambios en dos celulares». Prueba «Usar mi versión» en uno; repite el ejercicio y prueba «Dejar la otra».

### 13. Reproducción — montaje A
«Servicio o parto» → elige una hembra → servicio → guardar. No debe congelarse. Repite 3 o 4 veces seguidas.

### 14. Usuarios y permisos — montaje B
1. Celular 1 (dueño): Usuarios → agregar por número al celular 2 como **Vaquero**.
2. Celular 2: entra, elige la finca → no debe ver Costos ni alertas de inventario ni recibos.
3. Dueño cambia el rol a **Solo ver** → celular 2 actualiza → no puede cambiar nada.
4. Cambia a **Administrador** → ve casi todo.
5. Dueño lo **quita** → en el celular 2 la finca desaparece al actualizar.

### 15. VetConecta — montaje B
**Asistente** (necesita la clave de Claude, que cobra por pregunta):
1. Crea la clave en console.anthropic.com (lo haces tú; carga un saldo pequeño).
2. Prende el servidor con ella:
   ```powershell
   $env:ANTHROPIC_API_KEY="TU_CLAVE"; pnpm --filter @trazagro/backend dev
   ```
3. Haz 3 o 4 preguntas y mira en la consola de Anthropic cuánto costó cada una.

**Consulta por WhatsApp**: botón de consulta → debe abrir WhatsApp con el mensaje escrito.

**Directorio de veterinarios**:
1. Celular 2: regístrate como veterinario (nombre, tarjeta profesional, municipio).
2. Verifícalo a mano: apaga el servidor y en otra terminal:
   ```powershell
   cd apps/backend
   ```
   ```powershell
   node -e "import('@electric-sql/pglite').then(async ({PGlite}) => { const db = new PGlite('./.data'); const r = await db.query('UPDATE vets SET verified = true'); console.log('verificados:', r.affectedRows); await db.close(); })"
   ```
   (Verifica a todos los registrados: está bien para pruebas.)
3. Prende el servidor → en el celular 1 aparece en «Veterinarios cerca» y el botón abre WhatsApp con el mensaje.

### 16. Enlace de la ficha — montaje B (en casa) o C (para cualquiera)
1. Guarda la finca en la nube.
2. Ficha → Compartir → enlace.
3. Montaje B: ábrelo en un celular conectado a **tu Wi-Fi** → debe verse la ficha pública.
4. Montaje C (con `PUBLIC_URL` del túnel): mándalo por WhatsApp a alguien con datos móviles → debe abrirle.
5. Revisa que no muestre datos privados (costos, recibos, teléfonos).

---

## Lo que sí necesita desplegar de verdad (sección 3, queda para después)

- Que funcione **sin tu PC prendido** y entre personas lejanas todos los días → Railway + Neon con HTTPS.
- iPhone (TestFlight), Google Play, pagos con Wompi, Sentry, fotos en S3/R2.

Todo lo de la sección 1 se puede probar antes con los montajes A, B y C.

## Orden sugerido para una tarde de pruebas

1. Compilar el APK (P3) mientras tanto preparas el servidor (P1, P2).
2. Montaje A: 8 (dejar los recordatorios programados primero, porque tardan), 9, 10, 11, 13, 6.
3. Montaje B: 1, 7, 14, 12, 4-5, 15, 16, 2 (este al final, porque cambia la clave).
4. Cuando tengas la cuenta de Hablame: 3.
5. Si quieres probar lejos o con datos móviles: montaje C.
