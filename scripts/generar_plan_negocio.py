"""Genera docs/Plan_Lanzamiento_y_Negocio_TrazAgro.docx: auditoría, veredicto del tribunal, plan antes del
despliegue, Play Store y plan de negocio del año 1 (cifras de scripts/modelo_negocio.py).

Uso:  python scripts/generar_plan_negocio.py      (necesita python-docx)
"""
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor

sys.path.insert(0, str(Path(__file__).resolve().parent))
import modelo_negocio as M  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "docs" / "Plan_Lanzamiento_y_Negocio_TrazAgro.docx"
SELVA, LINE, TINT, MUTED = "1B5E20", "C9D3C2", "F1F6EE", "5F6B62"
FECHA = "15 de diciembre de 2026"


def pesos(v: float) -> str:
    s = f"{abs(round(v)):,}".replace(",", ".")
    return f"-${s}" if v < 0 else f"${s}"


def mill(v: float) -> str:
    return f"{'-' if v < 0 else ''}${abs(v) / 1e6:,.1f} M".replace(".", ",")


def runs(par, text, size=None, color=None, bold=False):
    for i, part in enumerate(re.split(r"\*\*", text)):
        if not part:
            continue
        r = par.add_run(part)
        r.bold = bold or i % 2 == 1
        if size:
            r.font.size = Pt(size)
        if color:
            r.font.color.rgb = RGBColor.from_string(color)


def shade(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    s = OxmlElement("w:shd")
    s.set(qn("w:val"), "clear")
    s.set(qn("w:color"), "auto")
    s.set(qn("w:fill"), fill)
    tcPr.append(s)


class Doc:
    def __init__(self):
        self.d = Document()
        st = self.d.styles["Normal"]
        st.font.name = "Calibri"
        st.font.size = Pt(10.5)
        for name, size in (("Heading 1", 16), ("Heading 2", 13), ("Heading 3", 11.5)):
            h = self.d.styles[name]
            h.font.color.rgb = RGBColor.from_string(SELVA)
            h.font.size = Pt(size)
            h.font.name = "Calibri"

    def h(self, text, level=1):
        self.d.add_heading(text, level)

    def p(self, text, size=None, color=None, italic=False):
        par = self.d.add_paragraph()
        runs(par, text, size, color)
        if italic:
            for r in par.runs:
                r.italic = True
        return par

    def bullets(self, items, style="List Bullet"):
        for it in items:
            runs(self.d.add_paragraph(style=style), it)

    def nums(self, items):
        self.bullets(items, "List Number")

    def table(self, header, rows, total=None, small=False):
        t = self.d.add_table(rows=1, cols=len(header))
        t.style = "Table Grid"
        size = 8.5 if small else 9.5
        for i, lab in enumerate(header):
            c = t.rows[0].cells[i]
            c.text = ""
            runs(c.paragraphs[0], lab, size, "FFFFFF", bold=True)
            shade(c, SELVA)
        for n, row in enumerate(rows + ([total] if total else [])):
            cells = t.add_row().cells
            for i, val in enumerate(row):
                cells[i].text = ""
                runs(cells[i].paragraphs[0], str(val), size, bold=total is not None and n == len(rows))
                if n % 2 == 1:
                    shade(cells[i], TINT)
        self.d.add_paragraph()
        return t

    def save(self):
        self.d.save(OUT)


def main():
    D = Doc()
    d = D.d

    # ---------- Portada ----------
    t = d.add_paragraph()
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    runs(t, "TRAZAGRO", 30, SELVA, bold=True)
    t = d.add_paragraph()
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    runs(t, "Revisión del proyecto, plan antes del lanzamiento y plan de negocio del primer año", 14, SELVA)
    t = d.add_paragraph()
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    runs(t, f"{FECHA} · cifras en pesos colombianos · las cifras del negocio son supuestos para planear, no promesas", 9, MUTED)

    D.h("Resumen en una página")
    normal, ag_n, eq_n = M.correr("Normal")
    malo, ag_m, _ = M.correr("Muy mal")
    bueno, ag_b, eq_b = M.correr("Positivo")
    D.bullets([
        "**El código está sano:** tipos sin errores en app, servidor y reglas; lint limpio; 26 pruebas del servidor y las de reglas compartidas pasan.",
        "**No se puede lanzar todavía:** hay 4 bloqueantes (la versión de producción apunta a «localhost», la app permite tráfico sin cifrar, "
        "falta «borrar mi cuenta» que Google exige, y el cobro de planes dentro de la app no cumple la política de pagos de Google Play).",
        "**Seguridad: base buena, 5 huecos altos:** los límites del plan solo se revisan en el celular, un vaquero puede pasar animales del dueño, "
        "VetConecta no tiene cupo y usa el modelo más caro, los SMS no tienen tope diario y las sesiones no se pueden cerrar desde el servidor.",
        "**Tribunal (abogado, crítico y juez):** seguir, pero recortado. Lanzar un núcleo de ~6 módulos; aplazar GPS/LoRa, drones, Tienda de hardware "
        "y VetConecta IA; averiguar con el ICA si una app privada puede alimentar SINIGAN antes de firmar metas con el Fondo.",
        "**Tiempo hasta la Play Store:** unas **10 semanas** de trabajo (≈ 245 horas tuyas + trámites en paralelo). Empezando el 4 de enero de 2027, "
        "la app estaría publicada a mediados de marzo de 2027.",
        f"**Dinero:** el Fondo (80 SMMLV ≈ {mill(M.FONDO)}) cubre el año 1 en los tres escenarios. Con el equipo propuesto el gasto es de ≈ "
        f"{mill(M.nomina_mes(12) + M.fijos_mes(12))} al mes. En el escenario **normal** terminas el año con ~{normal[11]['clientes']} clientes de pago "
        f"+ un convenio de 30 productores, vendes {mill(normal[11]['bruto'])} al mes y el Fondo se acaba en el **mes {ag_n}**; en **muy mal**, en el mes {ag_m}; "
        f"en **positivo** no se acaba y el negocio se paga solo desde el mes {eq_b}.",
        "**La conclusión honesta:** el primer año no deja utilidad; el Fondo paga la espera. En el escenario normal el negocio solo se paga solo cuando cierre un convenio grande (≈ 300 productores) o llegue a ≈ 280 clientes: el juez lo ve posible entre los meses 18 y 24; sin eso, a los 14 meses hay que recortar o conseguir más capital. "
        "La meta que comprometas con el Fondo debe ser la del escenario normal con margen (≈ 40 clientes de pago y ≈ $15 M de ventas), nunca la positiva.",
    ])

    # ---------- 1. Estado ----------
    D.h("1. Cómo está el proyecto hoy")
    D.h("1.1 Lo que se verificó", 2)
    D.table(["Revisión", "Resultado", "Detalle"], [
        ["Tipos (TypeScript)", "✔ Bien", "app, servidor y reglas compartidas sin errores"],
        ["Lint", "✔ Bien", "sin avisos"],
        ["Pruebas", "✔ Bien", "26 pruebas del servidor (login, sync, roles, fotos, pases, enlaces) + reglas compartidas"],
        ["Integración continua (GitHub)", "✔ Configurada", "tipos, lint y pruebas en cada cambio"],
        ["Trabajo sin guardar en git", "⚠ Riesgo", "73 archivos cambiados o nuevos sin commit (rondas 3.0 y 4.0). Si se daña el disco o OneDrive sincroniza mal, se pierde"],
        ["Pruebas en celular real", "⚠ Pendiente", "toda la sección 1 de PENDIENTES.md necesita el APK nuevo y dos celulares"],
    ])
    D.h("1.2 Lo que falta (además de la seguridad)", 2)
    D.bullets([
        "**Servidor en internet con HTTPS** (Railway + Neon): sin él no funcionan pases, enlaces, fotos en la nube ni el respaldo entre celulares.",
        "**Cobro de planes:** no hay cobro real ni registro de quién pagó en el servidor.",
        "**Borrar cuenta y datos** (requisito de Google y de la Ley 1581).",
        "**Política de privacidad y términos** publicados en una página web (los pide la Play Store).",
        "**Correo de soporte y enlace de descarga reales** (hoy son ejemplos en `apps/mobile/src/lib/support.ts`).",
        "**Panel de administrador mínimo:** hoy verificar un veterinario es un comando SQL a mano.",
        "**Avisos push desde el servidor** (pase de animal, te agregaron a una finca).",
        "**Fotos fuera de la base de datos** (R2/S3) antes de tener muchas fincas: hoy cada foto pesa hasta 3,5 MB dentro de Postgres.",
        "**Documentos desactualizados:** `PLAN.md` aún dice Prisma (el servidor usa pg/PGlite) y precios viejos ($149.000 Pro, $299.000 Gremio); "
        "los folletos de feria siguen con $39.900. Hay que alinearlos antes de presentar al Fondo.",
        "**Copias de seguridad y monitoreo** (Sentry y copias automáticas de la base).",
    ])

    # ---------- 2. Seguridad ----------
    D.h("2. Seguridad: dónde estamos")
    D.p("Calificación general: **base sólida, todavía no lista para producción.** Lo importante está bien hecho; lo que falta es de configuración "
        "de producción y de controles en el servidor.")
    D.h("2.1 Lo que ya está bien", 2)
    D.bullets([
        "Códigos SMS guardados con HMAC, comparación de tiempo constante, 5 intentos por código, vencen en 5 minutos, 1 por minuto por número.",
        "Toda la base usa consultas con parámetros: no hay inyección SQL.",
        "La ficha pública escapa el HTML: un nombre de animal malicioso no puede inyectar código.",
        "El servidor revisa el rol en cada cambio sincronizado; los movimientos de Costos y los recibos nunca le llegan al vaquero.",
        "La sesión se guarda en el almacén seguro del celular (Keychain/Keystore); los datos que llegan se validan con zod.",
        "En producción el servidor no arranca sin JWT_SECRET, base de datos ni proveedor de SMS.",
    ])
    D.h("2.2 Hallazgos a corregir (ordenados por gravedad)", 2)
    D.table(["#", "Gravedad", "Qué pasa", "Cómo se arregla", "Horas"], [
        ["1", "CRÍTICO", "La versión de producción (eas.json) no tiene EXPO_PUBLIC_API_URL y la app cae a http://localhost:4000 (api.ts:18): en la Play Store no conectaría con nada.",
         "Poner https://api.trazagro.co en el perfil production y fallar al compilar si falta.", "1"],
        ["2", "CRÍTICO", "usesCleartextTraffic: true (app.json) permite HTTP sin cifrar: en un Wi-Fi público se podría robar la sesión.",
         "Dejarlo solo en el perfil de pruebas; en producción, solo HTTPS.", "1"],
        ["3", "CRÍTICO", "Cobrar los planes con Wompi dentro de la app va contra la política de pagos de Google Play para servicios digitales: riesgo de rechazo o retiro.",
         "Suscripciones dentro de la app con Google Play Billing (15 %); Wompi para la Tienda física y para convenios/gremio facturados por fuera.", "30"],
        ["4", "CRÍTICO", "No existe «Borrar mi cuenta»: Google Play lo exige en la app y en una página web.",
         "Endpoint que borra usuario, membresías y datos de fincas donde es el único dueño + página web + botón en Cuenta.", "8"],
        ["5", "ALTO", "Los límites de cada plan (25 animales, 1 finca) solo se revisan en el celular: con la API o una app modificada se usa todo gratis.",
         "Tabla de suscripciones en el servidor y revisar el límite en /sync/push.", "10"],
        ["6", "ALTO", "Un vaquero (puede escribir animales) puede pasar animales del dueño a otra persona; el mismo animal se puede ofrecer a varios compradores.",
         "Solo dueño/administrador pasan animales; bloquear si el animal ya tiene un pase pendiente o está vendido.", "3"],
        ["7", "ALTO", "VetConecta no tiene cupo por usuario y usa el modelo más caro con hasta 16.000 tokens: cualquiera con cuenta puede generar costos sin tope.",
         "Cupo diario por plan, límite por minuto y tope de gasto; tú decides el modelo (ver 3.4). Mientras tanto, apagado.", "5"],
        ["8", "ALTO", "SMS: solo hay límite por IP (10 cada 15 min). Con muchas IPs alguien puede gastar todo el saldo de Hablame (bombeo de SMS).",
         "Tope diario por número (5), tope global diario con alerta y bloqueo temporal.", "4"],
        ["9", "ALTO", "La sesión dura 180 días y el servidor no puede cerrarla: un celular robado queda con acceso a la finca.",
         "Versión de sesión por usuario + «Cerrar sesión en todos los celulares»; el dueño quita al usuario de la finca (eso ya corta el acceso).", "6"],
        ["10", "MEDIO", "Fuera del login no hay límite de peticiones: se pueden subir fotos de 3,5 MB sin fin y llenar la base.",
         "@fastify/rate-limit general y cupo de fotos por finca según el plan.", "4"],
        ["11", "MEDIO", "Los datos sincronizados no se validan por tabla (payload libre): un miembro malintencionado podría mandar datos que cuelguen la app de los demás.",
         "Esquema zod por tabla en /sync/push.", "6"],
        ["12", "MEDIO", "Cualquier miembro (incluso «Solo ver») crea enlaces públicos de 30 días y no se pueden anular.",
         "Solo dueño/administrador; lista de enlaces con «Anular».", "4"],
        ["13", "MEDIO", "Sin copias automáticas ni monitoreo de errores; detrás de Railway, si TRUST_PROXY no se activa, todos comparten la misma IP en el límite de login.",
         "Copias diarias (Neon), Sentry, TRUST_PROXY=1.", "4"],
        ["14", "BAJO", "CORS abierto a cualquier origen; el permiso RECORD_AUDIO está declarado y no se usa (Google pregunta por él).",
         "Limitar CORS al dominio web; quitar RECORD_AUDIO.", "1"],
        ["15", "BAJO", "JWT_SECRET sin largo mínimo; los registros del servidor guardan las URL de enlaces compartidos.",
         "Exigir ≥ 32 caracteres; ocultar el token en los registros.", "1"],
    ], total=["", "", "", "Total de horas para dejar la seguridad lista", "88"], small=True)

    # ---------- 3. Tribunal ----------
    D.h("3. El tribunal: qué añadir, qué quitar")
    D.p("Se puso la idea a juicio con tres agentes: un **abogado** que armó el mejor caso a favor, un **crítico** que armó el mejor caso en contra y un "
        "**juez** que pesó los dos. Veredicto: **SEGUIR CON CONDICIONES** (seguir, pero recortado).")
    D.h("3.1 Por qué", 2)
    D.p("El crítico gana en lo que más importa: la Resolución 219 obliga a ponerle **arete ICA** al ganado, no a usar una app privada, y TrazAgro hoy no es "
        "proveedor autorizado de aretes; además, para un hato de 120 cabezas el plan Pro cuesta el doble que Control Ganadero. Pero el abogado acierta en "
        "que el producto **ya está construido**, funciona **sin señal** y tiene cosas que la competencia casi no tiene (días de retiro con bloqueo de venta, "
        "pase de animales con historial y QR, roles para el vaquero). Seguir cuesta poco; el riesgo está en el tamaño del plan, no en la idea.")
    D.h("3.2 Quitar o aplazar en el año 1", 2)
    D.bullets([
        "**GPS, LoRa, gateways, Meshtastic y drones:** inmovilizan plata en inventario ($1,1 M por gateway, $153.000 por collar), traen garantías, instalación y robos. Es otro negocio.",
        "**Tienda de aretes y hardware:** hasta tener autorización del ICA o un convenio escrito con un proveedor autorizado. Vender aretes que no sirven para la norma daña la reputación.",
        "**VetConecta IA:** riesgo si aconseja mal un tratamiento o días de retiro, y costo que crece con cada usuario. Dejar el **directorio de veterinarios**.",
        "**Plan Empresarial:** venderlo «a la medida» cuando alguien lo pida.",
        "**Comisión del 20 % a veterinarios:** hasta tener ingresos.",
    ])
    D.h("3.3 Mantener (el núcleo de ~6 módulos)", 2)
    D.bullets([
        "Animales y fichas sin señal · sanidad con días de retiro y alertas · reproducción · leche y pesajes · pase de animales con QR · roles dueño/vaquero/veterinario · reportes PDF y Excel.",
        "Los demás módulos se quedan en la app pero **no se promocionan ni reciben soporte prioritario** en el año 1.",
    ])
    D.h("3.4 Añadir antes o justo después del lanzamiento", 2)
    D.bullets([
        "**Exportar en el formato que pida el ICA/SINIGAN** (es la razón legal para pagar). Primero preguntar al ICA qué aceptan.",
        "**Pago con Nequi y PSE** (para convenios y Tienda; dentro de la app, Google Play Billing).",
        "**10 fincas piloto** con videos de testimonio antes de la primera feria.",
        "**Un convenio gremial piloto** a no menos de $20.000 por productor al mes.",
        "**Reporte para bancos y FINAGRO** (inventario, sanidad, valor del hato) como función del plan Pro.",
        "**Precios** (pendiente que tú decidiste dejar para el final): el tribunal sugiere nunca cobrar más que Control Ganadero por el mismo tamaño de hato "
        "(su idea: Gratis 30 animales, Esencial ≈ $35.000 hasta 150, Pro ≈ $69.900 sin límite). Se revisa en el paso «AL FINAL DE TODO» de PENDIENTES.md.",
        "**Si dejas VetConecta IA**, costo estimado por pregunta (≈ 1.500 tokens de entrada y ≈ 1.500 de salida con razonamiento): Opus 5.5 ≈ $144, "
        "Sonnet 5.5 ≈ $72, Haiku 5.5 ≈ $4 pesos. Con cupo de 20 preguntas al mes por finca es barato con cualquiera; la decisión del modelo es tuya.",
    ])
    D.h("3.5 Lo que casi cambia el veredicto", 2)
    D.p("Si el ICA no permite que una app privada alimente SINIGAN **y** ningún proveedor autorizado de aretes quiere aliarse, TrazAgro no tiene un motivo "
        "obligatorio para que paguen y compite solo por precio. **Averígualo con el ICA (Neiva) y con 2 proveedores antes de firmar las metas del Fondo.**")

    # ---------- 4. Plan antes del despliegue ----------
    D.h("4. Plan de trabajo antes del despliegue final")
    D.p("Supuesto: tú trabajas ~25-30 horas a la semana en esto (con la universidad) y empiezas el **lunes 4 de enero de 2027**. Las fases de trámites corren en paralelo.")
    D.table(["Fase", "Semanas", "Qué se hace", "Horas", "Quién"], [
        ["0. Guardar el trabajo", "Sem 1 (día 1)", "Commit de los 73 archivos en git y subirlos a GitHub; borrar los ~$ de Word de docs/", "1", "Tú + Claude"],
        ["1. Bloqueantes y seguridad", "Sem 1-3", "Los 15 hallazgos de la sección 2 (críticos y altos primero) con pruebas automáticas de cada uno", "88", "Tú + Claude"],
        ["2. Recortes del tribunal", "Sem 3", "Esconder GPS, drones, Tienda de hardware y VetConecta IA detrás de un interruptor (no borrar código)", "8", "Tú + Claude"],
        ["3. Servidor en internet", "Sem 3-4", "Railway + Neon + dominio trazagro.co + HTTPS + R2 para fotos + Sentry + copias diarias + variables (JWT, Hablame, TRUST_PROXY)", "20", "Tú + Claude"],
        ["4. Cobros y planes", "Sem 4-6", "Google Play Billing (o RevenueCat) para suscripciones, el servidor como dueño del plan, Wompi para convenios y Tienda", "45", "Tú + Claude"],
        ["5. Empresa y legal", "Sem 1-6 (paralelo)", "SAS, RUT, cuenta bancaria, marca en la SIC, política de privacidad, términos, autorización de datos (Ley 1581), contrato del asesor", "15 + trámites", "Tú + abogado + contador"],
        ["6. Página web mínima", "Sem 5", "Privacidad, términos, borrar cuenta, soporte y enlace de descarga (en la carpeta «TrazAgro Pagina»)", "8", "Tú + Claude"],
        ["7. Pruebas en celulares reales", "Sem 5-7", "Toda la sección 1 de PENDIENTES.md con el APK nuevo, dos celulares y el servidor publicado", "25", "Tú"],
        ["8. Piloto 10 fincas", "Sem 6-9", "Instalar, capacitar, recoger errores y videos; estas personas son también los testers de Google", "20 + visitas", "Tú (+ asesor si ya entró)"],
        ["9. Play Store", "Sem 6-10", "Cuenta, ficha de la tienda, capturas, prueba cerrada 14 días, producción y revisión de Google (1-7 días)", "15", "Tú"],
        ["10. Lanzamiento", "Sem 10-11", "Evento con el Comité de Ganaderos, feria, publicidad y soporte por WhatsApp", "—", "Tú + asesor"],
    ], total=["Total", "≈ 10-11 semanas", "Publicada a mediados de marzo de 2027", "≈ 245", ""], small=True)
    D.h("4.1 Después del lanzamiento (meses 3 a 6)", 2)
    D.bullets([
        "Panel de administrador mínimo: verificar veterinarios, ver suscripciones y convenios, publicar ofertas (≈ 25 h).",
        "Avisos push desde el servidor (≈ 15 h). Exportación ICA/SINIGAN cuando el ICA diga el formato (≈ 20 h).",
        "Versión de iPhone en la App Store (≈ 15 h + revisión de Apple) cuando haya 30+ clientes de pago Android.",
        "Precios definitivos («AL FINAL DE TODO»), con lo que digan las 15-20 entrevistas de precio y el piloto.",
    ])

    # ---------- 5. Play Store ----------
    D.h("5. Qué se necesita para la Play Store")
    D.table(["Requisito", "Detalle", "Costo / tiempo"], [
        ["Cuenta de desarrollador", "Personal (a tu nombre) o de organización (a nombre de la SAS). La de organización necesita número D-U-N-S (gratis, hasta 30 días) y no exige la prueba cerrada de 14 días.", "USD 25 una vez (~$100.000)"],
        ["Prueba cerrada (solo cuenta personal)", "Mínimo 12 testers inscritos de forma continua durante 14 días antes de pedir producción. Si uno se sale, el conteo puede reiniciar: usa 15-20 (fincas piloto, familia, compañeros).", "14 días o más"],
        ["App firmada en formato AAB", "Perfil production de EAS (ya existe, falta la URL del servidor) y versión que suba sola.", "Incluido en EAS"],
        ["Nivel de API reciente", "Expo SDK 58 ya compila con el nivel que exige Google; revisar en cada versión.", "—"],
        ["Política de privacidad", "Página pública: qué datos se recogen (celular, nombre, fincas, fotos, ubicación del lote), para qué, con quién se comparten y cómo borrarlos.", "Abogado (en el presupuesto)"],
        ["Borrar cuenta", "Botón en la app y página web para pedirlo sin instalar la app.", "8 h"],
        ["Formulario de seguridad de datos", "Declarar celular, nombre, fotos y datos de la finca; cifrado en tránsito (HTTPS) y opción de borrar.", "1-2 h"],
        ["Acceso para el revisor de Google", "Como se entra con SMS, dar un número de prueba con código fijo que solo sirva para una finca demo (cuidar que no abra nada más).", "2 h"],
        ["Permisos", "Cámara (QR y fotos) y notificaciones; quitar RECORD_AUDIO. Si se usan alarmas exactas, declararlas.", "1 h"],
        ["Cobros", "Suscripciones dentro de la app con Google Play Billing (Google se queda con el 15 % en suscripciones). La Tienda de cosas físicas puede usar Wompi.", "Ver fase 4"],
        ["Ficha de la tienda", "Ícono 512×512, imagen destacada 1024×500, 4-8 capturas, descripción corta y larga, categoría, correo de soporte, clasificación de contenido y público objetivo (adultos).", "1-2 días"],
        ["Revisión de Google", "Normalmente de horas a 7 días; la primera vez puede tardar más.", "1-7 días"],
        ["iPhone (después)", "Apple Developer USD 99/año, iPhone de prueba, también exige borrar cuenta; revisión más estricta.", "~$400.000/año"],
    ], small=True)

    # ---------- 6. Negocio ----------
    D.h("6. Plan de negocio del primer año (2027)")
    D.h("6.1 Supuestos (todo se puede cambiar en scripts/modelo_negocio.py)", 2)
    D.bullets([
        f"**Fondo Emprender:** 80 SMMLV de 2026 = {pesos(M.FONDO)}. El reglamento vigente (Acuerdo 3 de 2026) condona el dinero si cumples los indicadores del plan, "
        "sobre todo los **empleos formales** comprometidos. Fuentes secundarias dicen que 80 SMMLV va con hasta 3 empleos: **verifícalo en los términos de la convocatoria** que apliques.",
        f"**Salario mínimo 2027:** aún no está decretado; se supone un alza del 7 % → {pesos(M.SMMLV)} y auxilio de transporte {pesos(M.AUX)}.",
        "**Carga del empleador ≈ 38,4 %** sobre el salario (pensión, ARL, caja, cesantías, intereses, prima y vacaciones). Una SAS con empleados de menos de 10 SMMLV no paga salud, SENA ni ICBF del empleador. Más auxilio de transporte y dotación.",
        "**Lanzamiento en el mes 3 (marzo).** Enero y febrero son de arreglos, trámites y piloto gratis.",
        f"**Cobros:** el {round(M.DENTRO_APP * 100)} % de las suscripciones se paga dentro de la app (Google cobra 15 %); el resto y los convenios por Wompi (≈ 3,3 %).",
        "**Impuestos:** Régimen SIMPLE estimado en 5,9 % de las ventas (incluye ICA municipal). Las suscripciones de software en la nube podrían estar excluidas de IVA; **confírmalo con el contador**.",
        "**Sin ventas de hardware** en ninguno de los escenarios (recomendación del tribunal). Si se cierra el convenio con un proveedor de aretes, es ingreso adicional.",
        f"**Dólar a {pesos(M.TRM)}** para los servicios que se cobran en dólares.",
    ])

    D.h("6.2 El equipo: quién hace qué", 2)
    D.table(["Cargo", "Entra", "Salario", "Costo real para la empresa/mes", "De qué se encarga"], [
        [M.EQUIPO[0][0], "Mes 1", pesos(M.EQUIPO[0][1]), pesos(M.costo_empleado(M.EQUIPO[0][1])),
         "Producto y código (con IA), servidor y seguridad, alianzas (Comité de Ganaderos, ICA, proveedor de aretes), informes al Fondo, finanzas y precios, ventas grandes (convenios)."],
        [M.EQUIPO[1][0], "Mes 3", pesos(M.EQUIPO[1][1]) + " + $20.000 por cliente nuevo", pesos(M.costo_empleado(M.EQUIPO[1][1])),
         "Visitar fincas (3-4 por día), instalar la app en el celular del ganadero y del vaquero, capacitar, ferias y remates, soporte por WhatsApp (primer nivel), cobrar y renovar, recoger testimonios y errores. Perfil ideal: técnico o tecnólogo agropecuario del SENA, con moto."],
        ["Contador (externo)", "Mes 1", "Honorarios $500.000", "$500.000", "Nómina y PILA, impuestos (SIMPLE), facturación electrónica, informes financieros para el Fondo."],
        ["Diseño y contenido (freelance)", "Mes 2", "Por piezas ≈ $400.000/mes", "$400.000", "Videos de 1 minuto, folletos, publicaciones, capturas de la tienda."],
        ["Abogado (por servicio)", "Mes 1", "Una vez ≈ $1.500.000", "—", "Política de privacidad, términos, contrato laboral, contrato de convenio gremial."],
    ], small=True)
    D.p(f"Nómina total del equipo formal desde el mes 3: **{pesos(M.nomina_mes(3))} al mes** (2 empleos formales, como pidió el tribunal).")

    D.h("6.3 Cuándo contratar más gente", 2)
    D.table(["Contratación", "Señal para hacerlo (la primera que pase)", "Positivo", "Normal", "Muy mal"], [
        ["Segundo asesor de soporte y capacitación", "Más de 120 clientes de pago, más de 40 conversaciones de soporte a la semana, o un segundo convenio gremial", "Mes 8", "Mes 18-20", "No"],
        ["Aprendiz SENA de mercadeo digital (contrato de aprendizaje)", "Cuando la publicidad y las redes le quiten más de 8 horas a la semana al fundador", "Mes 5", "Mes 9", "No"],
        ["Desarrollador(a) junior", "Ventas de más de $12 M al mes durante 2 meses, o al empezar iPhone + versión web al tiempo", "Mes 13", "Año 3", "No"],
        ["Asesor comercial en otro departamento", "Un convenio firmado fuera del Huila con más de 100 productores", "Mes 10-12", "Año 2", "No"],
    ], small=True)
    D.p("Regla de oro: **contratar solo cuando la venta ya existe**, no esperándola. Cada persona formal cuesta ≈ $3 M al mes y, si la comprometes con el Fondo, debes sostenerla.")

    D.h("6.4 Gastos fijos de cada mes (incluidos los gastos hormiga)", 2)
    rows, grupo_tot = [], {}
    for g, c, v, desde, expl in M.FIJOS:
        rows.append([g, c, pesos(v), f"Mes {desde}", expl])
        grupo_tot[g] = grupo_tot.get(g, 0) + v
    D.table(["Grupo", "Concepto", "Valor/mes", "Desde", "Por qué"], rows,
            total=["", "Total gastos fijos (mes completo)", pesos(sum(grupo_tot.values())), "", ""], small=True)
    D.p("Por grupo: " + " · ".join(f"**{g}** {pesos(v)}" for g, v in grupo_tot.items()) + ".")
    D.p("**Los gastos hormiga** son los que nadie anota y al final del año suman: "
        f"{pesos(grupo_tot['Gastos hormiga'])} al mes ≈ {mill(grupo_tot['Gastos hormiga'] * 12)} al año. Para controlarlos: una tarjeta débito solo de la empresa, "
        "foto de cada recibo (en la propia app, módulo Costos) y revisión cada viernes.")

    D.h("6.5 Gastos de una sola vez", 2)
    D.table(["Concepto", "Valor", "Mes", "Para qué"], [[c, pesos(v), f"Mes {m}", e] for c, v, m, e in M.UNA_VEZ],
            total=["Total", pesos(sum(v for _, v, _, _ in M.UNA_VEZ)), "", ""], small=True)

    D.h("6.6 En qué se gasta el dinero del Fondo (12 meses)", 2)
    nomina12 = sum(M.nomina_mes(m) for m in range(1, 13))
    fijos12 = {g: 0 for g in grupo_tot}
    for g, _, v, desde, _ in M.FIJOS:
        fijos12[g] += v * (12 - desde + 1)
    unavez = sum(v for _, v, _, _ in M.UNA_VEZ)
    comisiones12 = sum(n * M.COMISION_CLIENTE for n in M.ESCENARIOS["Normal"]["nuevos"])
    total12 = nomina12 + sum(fijos12.values()) + unavez + comisiones12
    rubros = [["Nómina (2 empleos formales con prestaciones)", nomina12], ["Comisiones de ventas (escenario normal)", comisiones12]]
    rubros += [[f"Gastos fijos · {g}", v] for g, v in fijos12.items()]
    rubros += [["Equipos, trámites, marca, legal, piloto y videos (una vez)", unavez]]
    D.table(["Rubro", "12 meses", "% del gasto"], [[r, pesos(v), f"{v / total12 * 100:.0f} %"] for r, v in rubros],
            total=["Total gasto del año 1", pesos(total12), "100 %"], small=True)
    diferencia = M.FONDO - total12
    D.p(f"El año 1 cuesta **{mill(total12)}** y el Fondo trae **{mill(M.FONDO)}** "
        + (f"(sobran ≈ {mill(diferencia)} antes de contar ventas). " if diferencia >= 0 else f"(faltan ≈ {mill(-diferencia)} que ponen las ventas). ")
        + "O sea: **el Fondo alcanza justo para el año 1 y lo que se venda es lo que deja colchón** para los meses 13 y 14. "
        "Si la convocatoria permite pedir menos o exige gastar todo en 12 meses, lo que se ajusta es publicidad, ferias y la versión de iPhone, nunca la nómina comprometida.")

    D.h("6.7 Los tres escenarios, mes a mes", 2)
    desc = {
        "Positivo": "El Comité firma un convenio de 200 productores en el mes 7, la publicidad funciona y casi nadie se va (3,5 % al mes).",
        "Normal": "Crecimiento lento por voz a voz y visitas; un convenio pequeño de 30 productores en el mes 9; se va el 5 % al mes.",
        "Muy mal": "El ganadero prefiere el cuaderno o la app gratis de la competencia; no hay convenio; se va el 8 % al mes.",
    }
    resumen = []
    for nombre in ("Positivo", "Normal", "Muy mal"):
        filas, agotado, equilibrio = M.correr(nombre)
        y1 = filas[:12]
        D.h(f"Escenario {nombre.lower()}", 3)
        D.p(desc[nombre], italic=True)
        D.table(["Mes", "Clientes de pago", "Productores convenio", "Ingreso bruto", "Comisiones e impuestos", "Gastos", "Resultado del mes", "Queda del Fondo"],
                [[f"{M.MESES[r['mes'] - 1]} (m{r['mes']})", r["clientes"], r["gremio"] or "—", pesos(r["bruto"]), pesos(r["comisiones"] + r["impuesto"]),
                  pesos(r["costos"]), pesos(r["neto"]), pesos(r["saldo"])] for r in y1],
                total=["Año 1", y1[-1]["clientes"], y1[-1]["gremio"] or "—", pesos(sum(r["bruto"] for r in y1)),
                       pesos(sum(r["comisiones"] + r["impuesto"] for r in y1)), pesos(sum(r["costos"] for r in y1)),
                       pesos(sum(r["neto"] for r in y1)), pesos(y1[-1]["saldo"])], small=True)
        bruto = sum(r["bruto"] for r in y1)
        neto_ventas = sum(r["bruto"] - r["comisiones"] - r["impuesto"] for r in y1)
        resumen.append([nombre, y1[-1]["clientes"] + y1[-1]["gremio"], pesos(y1[-1]["bruto"]), mill(bruto), mill(neto_ventas),
                        mill(sum(r["neto"] for r in y1)), f"Mes {agotado}" if agotado else "No se acaba (24 meses)",
                        f"Mes {equilibrio}" if equilibrio else "Después del mes 24"])

    D.h("6.8 Resumen: ingreso bruto, neto y cuánto dura el Fondo", 2)
    D.table(["Escenario", "Clientes al mes 12 (directos + convenio)", "Ventas del mes 12", "Ingreso bruto año 1", "Ingreso neto de ventas año 1",
             "Resultado año 1 (sin contar el Fondo)", "El Fondo se acaba en", "Se paga solo desde"], resumen, small=True)
    D.bullets([
        "**Ingreso bruto** = todo lo que pagan los clientes. **Ingreso neto de ventas** = bruto menos comisiones de Google/Wompi e impuesto SIMPLE.",
        "**Resultado del año** = neto de ventas menos todos los gastos (nómina incluida). Es negativo en los tres escenarios: **es normal en el primer año de una app**; lo cubre el Fondo.",
        f"**Para que el negocio se pague solo** sin el Fondo hacen falta ≈ {mill((M.nomina_mes(12) + M.fijos_mes(12)) / (1 - 0.06 - 0.6 * 0.15 - 0.4 * 0.033))} "
        f"de ventas al mes: unos {round((M.nomina_mes(12) + M.fijos_mes(12)) / 0.85 / 48_000)} clientes de $48.000, o 150 clientes + un convenio de 300 productores.",
        f"**Lo que te queda a ti:** tu salario de {pesos(M.EQUIPO[0][1])} (≈ $2.300.000 después de tu 4 % de salud y 4 % de pensión), más prima y cesantías. "
        "Utilidades para repartir no hay en el año 1 en ningún escenario.",
    ])
    D.h("6.9 Qué hacer si va mal (plan B por meses)", 2)
    D.bullets([
        "**Mes 6 con menos de 15 clientes de pago:** parar publicidad pagada, concentrar al asesor en 2 municipios y en veterinarios, y hablar con el Comité.",
        "**Mes 9 sin convenio y menos de 25 clientes:** pasar el asesor a medio tiempo o a comisión (si el Fondo lo permite; revisa el empleo comprometido), y probar la versión «gremio» con una asociación de lecheros.",
        "**Mes 12 en «muy mal»:** al Fondo le quedan ≈ $3 M. Decidir entre un pivote (vender TrazAgro como herramienta a veterinarios, cooperativas o plantas de leche que pagan por productor) o cerrar ordenadamente cumpliendo lo comprometido.",
        "**Si va bien (positivo):** no gastar el sobrante en hardware; primero el segundo asesor y la versión de iPhone.",
    ])
    D.h("6.10 Metas para comprometer con el Fondo Emprender", 2)
    D.table(["Indicador", "Meta recomendada", "Por qué"], [
        ["Empleos formales", "2 (fundador y asesor de campo)", "Lo que el negocio puede sostener; verificar cuántos exige el monto que pidas"],
        ["Clientes de pago al mes 12", "40", "Escenario normal menos un margen"],
        ["Ventas del año 1", "≈ $15 M (solo software y servicios)", "Escenario normal; el hardware no se compromete"],
        ["Fincas piloto con resultados", "10", "Prueba de uso real para el Fondo y para la tienda"],
        ["Convenios gremiales", "1 piloto", "El mejor canal; tarda meses en cerrarse"],
        ["Ejecución del presupuesto", "100 % en campo, servidor, tiendas y equipo; 0 % en inventario de GPS", "Gasto que genera ventas"],
    ], small=True)

    D.h("6.11 Antes de presentar el plan: verificar", 2)
    D.nums([
        "Términos de la convocatoria vigente: monto, empleos exigidos, rubros que sí y no se financian (por ejemplo, si se puede pagar el salario del fundador) y plazo de ejecución.",
        "Con el ICA: texto oficial de la Resolución 219 de 2026, cronograma por edad y si aceptan datos de apps privadas para SINIGAN.",
        "Con 2 proveedores autorizados de aretes: convenio de referidos o distribución.",
        "Con el contador: IVA de las suscripciones (posible exclusión de servicios en la nube) y tarifa real del Régimen SIMPLE.",
        "15-20 entrevistas de precio a ganaderos y la carta de intención del Comité de Ganaderos.",
        "Precios de Railway, Neon, EAS y Wompi en sus páginas el día que se contraten (aquí están redondeados).",
    ])

    D.h("Fuentes consultadas (15 dic 2026)")
    D.bullets([
        "Google Play, requisito de prueba cerrada para cuentas personales: support.google.com/googleplay/android-developer/answer/14151465",
        "Salario mínimo 2026 ($1.750.905) y auxilio ($249.095): Decreto 1470 de 2025 y notas de La República y El Tiempo.",
        "Fondo Emprender: Acuerdo SENA 3 de 2026 (condonación por indicadores, empleo); convocatorias 2026 (El Espectador, Infobae, fondoemprender.com).",
        "Resolución 219 de 2026 (MinAgricultura): normograma y CONtexto Ganadero; cronograma DIN en proyectos de resolución del ICA.",
        "Wompi: tarifa publicada por Bancolombia 2,65 % + $700 + IVA en tarjeta; PSE y Nequi sin tarifa oficial encontrada.",
        "Railway: docs.railway.com/pricing (Pro USD 20 con USD 20 de uso incluido).",
        "Costos de Claude: tabla de precios de la API de Anthropic (Opus 5.5 USD 4/20, Sonnet 5.5 USD 2/10, Haiku 5.5 USD 0,10/0,50 por millón de tokens).",
        "Competencia (Identigan, Control Ganadero): investigación del 8 dic 2026 en docs/PENDIENTES.md.",
    ])
    D.save()
    print("Listo:", OUT)


if __name__ == "__main__":
    main()
