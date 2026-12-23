# Panel de administrador de TrazAgro

El panel es la herramienta interna del equipo para manejar el negocio: clientes, prospectos, planes, ofertas, veterinarios y soporte.

- Es una página web aparte (`apps/admin`). No está dentro de la app ni tiene enlace desde la página principal.
- En producción va en su propia dirección, por ejemplo `admin.trazagro.com`, y se guarda en favoritos.
- Usa el mismo servidor de la app (`apps/backend`), por las rutas `/admin/...` (`apps/backend/src/admin.ts`).

## Qué tiene

| Sección | Para qué |
|---|---|
| **Resumen** | Cuentas, cuántos usaron la app en 7 y 30 días, ingreso mensual, fincas y animales en la nube, registros por semana y planes. También lo pendiente: a quién contactar, casos abiertos y veterinarios por revisar. |
| **Seguimiento** | Clientes y prospectos con fecha de próximo contacto vencida o en los próximos 7 días, con botón de WhatsApp. |
| **Clientes** (CRM) | Todas las cuentas: buscar, filtrar por etapa o plan y descargar en CSV para Excel. La ficha de cada cliente trae: fincas (solo cuántos animales y personas), etapa, origen, próximo contacto, etiquetas, historial de notas y llamadas, cambio de plan a mano y "Cerrar sus sesiones" si perdió el celular. |
| **Prospectos** (CRM) | Ganaderos sin cuenta: de la feria, referidos y comités. Se agregan uno por uno o pegando la lista de la feria (nombre, celular, municipio). Cuando uno crea su cuenta con ese celular, el panel lo enlaza con su ficha de cliente. |
| **Soporte** | Casos abiertos desde la ficha de un cliente o prospecto. Quedan abiertos hasta marcarlos resueltos. |
| **Pedidos** | Los pedidos de la Tienda: qué piden, para qué finca y el celular. Se pasan de nuevo a cotizado, entregado o cancelado, con una nota que el ganadero ve en la app. |
| **Planes** | Precios y límites que aplican la app y el servidor, con cuántas cuentas hay en cada plan. |
| **Ofertas** | Las ofertas que la app muestra en Inicio, la Tienda y cada módulo: crear, editar, pausar, ordenar y borrar. La app las toma al abrirse con señal; sin señal usa la última copia que guardó. |
| **Veterinarios** | Los registrados en «Veterinarios cerca». Se verifica la tarjeta profesional (COMVEZCOL) antes de aprobarlos: solo los verificados les aparecen a los ganaderos. También se pueden rechazar con el motivo. |
| **Registro** | Quién hizo o miró qué y cuándo. No se puede borrar desde el panel. |

**Etapas del CRM:** Prospecto → Contactado → Nuevo → En prueba → Pagando → En riesgo → Perdido.

Si nadie le pone etapa a una cuenta, el panel la calcula sola:
- **En prueba** si tiene la prueba gratis activa.
- **Pagando** si tiene un plan de pago vigente.
- **En riesgo** si paga o está en prueba pero lleva más de 14 días sin abrir la app.
- **Nuevo** en los demás casos.

El botón "Etapa automática" vuelve a ese cálculo.

## Roles

El rol va pegado al número en `ADMIN_PHONES`: `3001112233` (administrador), `3001112233:ventas` o `3001112233:soporte`. El servidor lo revisa en cada petición, no solo la pantalla. Un rol mal escrito no entra.

| Rol | Qué ve |
|---|---|
| **Administrador** | Todo |
| **Ventas** | Resumen, clientes, seguimiento, prospectos, pedidos y ofertas |
| **Soporte** | Resumen, clientes, seguimiento, soporte, veterinarios y cerrar sesiones |

Solo el administrador cambia planes, descarga el CSV y ve el registro.

## Seguridad

- **Solo entran los números de `ADMIN_PHONES`** (variable del servidor, separados por comas). Sin esa variable el panel queda cerrado. Si se quita un número, esa persona queda por fuera al instante.
- **Se entra en dos pasos:**
  1. El código por SMS, el mismo de la app.
  2. El código de una app autenticadora (Google Authenticator o Microsoft Authenticator). La primera vez el panel muestra un QR para agregar TrazAgro a esa app. Un código de la app autenticadora no sirve dos veces.
- **Sesiones separadas.** La sesión del panel no sirve en la app, y la de la app no sirve en el panel.
- **Duración de la sesión.** Dura 8 horas y vive solo en esa pestaña: al cerrarla se sale. Tras 30 minutos sin tocar nada, el panel se cierra solo. "Salir en todos los computadores" cierra todas tus sesiones del panel.
- **La clave de la app autenticadora se guarda cifrada.** Se cifra con una llave que sale de `JWT_SECRET`, así que una copia de la base de datos sola no sirve para sacar códigos.
- **Se registra quién mira qué** (Ley 1581): la lista de clientes, la ficha de cada uno, los prospectos, los veterinarios y cada cambio.
- **Datos mínimos.** El panel muestra datos de contacto, plan y conteos. Nunca muestra los animales, los eventos ni el dinero de una finca.
- **Borrar la cuenta borra también el CRM.** Cuando un ganadero borra su cuenta, se van su ficha (etapa y notas) y su tarjeta de prospecto con el mismo celular.
- **El CSV no ejecuta fórmulas.** Las celdas que empiezan por `=`, `+`, `-` o `@` se escriben como texto, para que Excel no las tome como fórmula.

### Si se pierde el celular con la app autenticadora

Hay que borrar la clave de ese administrador en la base de datos. Al entrar de nuevo, el panel le muestra un QR nuevo:

```sql
UPDATE admin_users SET totp_on = false, totp_secret = NULL, token_version = token_version + 1 WHERE phone = '+57XXXXXXXXXX';
```

## Usarlo en desarrollo

1. Arranca el servidor: `pnpm --filter @trazagro/backend dev`. En desarrollo, sin `ADMIN_PHONES`, entra el número de prueba **300 000 0000**.
2. Arranca el panel: `pnpm --filter @trazagro/admin dev` y abre http://localhost:5174.
3. Escribe `300 000 0000`. El código SMS aparece en pantalla, porque en desarrollo no se envía.
4. Escanea el QR con tu app autenticadora y escribe el código que te muestra.

## Publicarlo

1. **El panel.** Compila con la dirección del servidor:
   ```
   VITE_API_URL=https://api.trazagro.com pnpm --filter @trazagro/admin build
   ```
   Sube la carpeta `apps/admin/dist` a un alojamiento de páginas estáticas (Netlify, Vercel o Cloudflare Pages) en `admin.trazagro.com`.
2. **El servidor.** Configura estas variables:
   - `ADMIN_PHONES=+573XXXXXXXXX`: tu número, y los de quien más vaya a entrar.
   - `CORS_ORIGINS`: agrega `https://admin.trazagro.com`, junto a la página web.
3. **Opcional:** cabeceras del alojamiento para que el panel no se pueda meter dentro de otra página: `X-Frame-Options: DENY` y `Content-Security-Policy: frame-ancestors 'none'`.

## Pendiente

- [ ] **Cobros automáticos:** cuando estén los pagos por Google Play (RevenueCat), el plan debe cambiar solo. Hoy se pone a mano en la ficha del cliente.
- [ ] **Precios:** siguen fijos en `packages/shared/src/plans.ts`, porque son provisionales y se definen al final. Si se quieren cambiar desde el panel, la app tendría que leerlos del servidor.
- [x] **Roles dentro del panel** (23 dic): ver «Roles».
- [ ] **Mensajes a muchos clientes** (por ejemplo, a todos los que están en prueba): con la API oficial de WhatsApp Business, igual que las alertas automáticas.
- [x] **Escala** (23 dic): clientes, prospectos, casos, veterinarios y pedidos se buscan en el servidor y llegan de 50 en 50.
