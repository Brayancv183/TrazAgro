"""Modelo financiero del año 1 de TrazAgro (lo usa generar_plan_negocio.py).

Todas las cifras en pesos colombianos (COP). Son SUPUESTOS para planear, no datos de mercado:
cámbialos aquí y vuelve a generar el documento con  python scripts/generar_plan_negocio.py
"""

SMMLV_2026 = 1_750_905
AUX_2026 = 249_095
ALZA_2027 = 0.07  # supuesto: el mínimo de 2027 aún no está decretado
SMMLV = round(SMMLV_2026 * (1 + ALZA_2027))
AUX = round(AUX_2026 * (1 + ALZA_2027))
FONDO = 80 * SMMLV_2026  # 80 SMMLV del año de la convocatoria
TRM = 4_000  # pesos por dólar, redondeado hacia arriba para no quedarse corto
MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]

# Carga del empleador con salario < 10 SMMLV en una SAS (exonerada de salud 8,5 %, SENA e ICBF):
# pensión 12 + ARL riesgo I 0,522 + caja 4 + cesantías 8,33 + intereses 1 + prima 8,33 + vacaciones 4,17.
CARGA = 0.12 + 0.00522 + 0.04 + 0.0833 + 0.01 + 0.0833 + 0.0417
DOTACION_MES = 37_500  # 3 entregas al año para quien gana hasta 2 SMMLV


def costo_empleado(salario: int) -> int:
    aux = AUX if salario <= 2 * SMMLV else 0
    # El auxilio de transporte entra en la base de prima, cesantías e intereses.
    return round(salario * (1 + CARGA) + aux * (1 + 0.0833 + 0.0833 + 0.01) + (DOTACION_MES if aux else 0))


# Equipo del plan base (veredicto del tribunal: 2 empleos formales, nómina pequeña).
EQUIPO = [
    # (cargo, salario, mes de entrada 1-12)
    ("Fundador · gerente y producto", 2_500_000, 1),
    ("Asesor(a) de campo · ventas y soporte", 2_000_000, 3),
]
COMISION_CLIENTE = 20_000  # al asesor por cada cliente nuevo que paga su primer mes

# Gastos fijos mensuales: (grupo, concepto, valor, desde mes, explicación)
FIJOS = [
    ("Tecnología", "Servidor (Railway Pro, USD 20 + uso)", 30 * TRM, 1, "Donde corre el backend con HTTPS"),
    ("Tecnología", "Base de datos Postgres (Neon)", 20 * TRM, 1, "Datos de todas las fincas, con copias"),
    ("Tecnología", "Almacenamiento de fotos (Cloudflare R2)", 5 * TRM, 3, "Sacar las fotos de la base de datos"),
    ("Tecnología", "Compilaciones de la app (Expo EAS Starter)", 19 * TRM, 1, "APK, AAB de Play y versión de iPhone"),
    ("Tecnología", "Cuenta Apple Developer (USD 99/año)", round(99 * TRM / 12), 1, "Para publicar en iPhone"),
    ("Tecnología", "Dominio y correo del equipo (2 cuentas)", 75_000, 1, "trazagro.co + soporte@ y ventas@"),
    ("Tecnología", "SMS de códigos (Hablame, ~$6 c/u)", 15_000, 1, "La sesión se renueva sola: pocos SMS"),
    ("Tecnología", "Herramienta de programación con IA", 20 * TRM, 1, "Asistente para mantener el código"),
    ("Comercial", "Publicidad en Facebook, Instagram y Google", 600_000, 3, "Videos de 1 minuto a ganaderos"),
    ("Comercial", "Diseño y contenido (freelance por piezas)", 400_000, 2, "Videos, folletos, publicaciones"),
    ("Comercial", "Ferias, remates y eventos (provisión)", 500_000, 2, "Stand, inscripción, viáticos"),
    ("Comercial", "Transporte a fincas (gasolina, peajes, moto)", 700_000, 3, "El asesor visita 3-4 fincas por día"),
    ("Comercial", "Material impreso (folletos, QR, pendones)", 200_000, 2, "Reposición para ferias y visitas"),
    ("Comercial", "Planes de celular (2 líneas)", 110_000, 1, "Soporte por WhatsApp 324 827 6377"),
    ("Administrativo", "Contador (honorarios)", 500_000, 1, "Nómina, impuestos, factura electrónica"),
    ("Administrativo", "Software de facturación electrónica", 60_000, 2, "DIAN exige factura electrónica"),
    ("Administrativo", "Banco: cuota de manejo y 4x1000", 50_000, 1, "Cuenta de la empresa"),
    ("Administrativo", "Internet de la oficina en casa (parte)", 90_000, 1, "Prorrateo del internet del hogar"),
    ("Gastos hormiga", "Tintos, refrigerios y almuerzos con ganaderos", 180_000, 1, "Visitas, reuniones con el comité"),
    ("Gastos hormiga", "Datos y minutos extra en campo", 40_000, 1, "Recargas cuando se acaban los datos"),
    ("Gastos hormiga", "Parqueaderos y peajes urbanos", 60_000, 1, "Bancos, cámara de comercio, clientes"),
    ("Gastos hormiga", "Envíos y mensajería", 50_000, 1, "Documentos, muestras, contratos"),
    ("Gastos hormiga", "Papelería, fotocopias, etiquetas de prueba", 50_000, 1, "Impresiones de QR y formatos"),
    ("Gastos hormiga", "Cables, cargadores, batería externa", 30_000, 1, "Reposición: en campo se dañan"),
    ("Gastos hormiga", "Suscripciones pequeñas (Canva, nube)", 60_000, 1, "Diseño rápido y almacenamiento"),
    ("Gastos hormiga", "Imprevistos (≈5 % del gasto)", 200_000, 1, "Lo que siempre aparece"),
]

# Gastos de una sola vez: (concepto, valor, mes, explicación)
UNA_VEZ = [
    ("Constitución SAS, matrícula, RUT y firma electrónica", 600_000, 1, "Sin empresa no hay Fondo ni Play de organización"),
    ("Registro de marca TrazAgro en la SIC (2 clases, estimado)", 2_600_000, 1, "Clase 9 (app) y 42 (servicio en la nube)"),
    ("Abogado: privacidad, términos, contratos y convenio", 1_500_000, 1, "Ley 1581, contratos laborales y del gremio"),
    ("Cuenta Google Play (USD 25, una vez)", 25 * TRM, 1, "Publicar en la Play Store"),
    ("2 celulares Android de gama baja para pruebas", 1_400_000, 1, "Probar como el celular real del ganadero"),
    ("iPhone usado para pruebas", 1_600_000, 2, "Recordatorios y cámara en iPhone"),
    ("Portátil para el asesor de campo", 2_300_000, 3, "Capacitaciones y soporte"),
    ("Impresora de etiquetas QR", 600_000, 2, "Etiquetas de prueba y para el piloto"),
    ("Kit de feria (pendón, mantel, tableta demo)", 1_500_000, 2, "Reutilizable todo el año"),
    ("Piloto de 10 fincas (incentivos y materiales)", 1_000_000, 2, "Cinta de peso, gorras, etiquetas"),
    ("Videos tutoriales y tráiler", 1_200_000, 3, "Tutoriales de 1 minuto por pantalla"),
]

ESCENARIOS = {
    # nuevos clientes de pago directos por mes (se lanza en el mes 3), abandono mensual, precio promedio,
    # productores del convenio gremial, desde qué mes, precio por productor
    "Muy mal": dict(nuevos=[0, 0, 1, 2, 2, 3, 3, 3, 3, 4, 4, 4], abandono=0.08, precio=42_000, gremio=0, gremio_mes=13, gremio_precio=20_000),
    "Normal": dict(nuevos=[0, 0, 3, 4, 5, 6, 6, 7, 7, 8, 8, 8], abandono=0.05, precio=48_000, gremio=30, gremio_mes=9, gremio_precio=20_000),
    "Positivo": dict(nuevos=[0, 0, 6, 10, 13, 16, 18, 20, 22, 24, 25, 26], abandono=0.035, precio=55_000, gremio=200, gremio_mes=7, gremio_precio=20_000),
}
DENTRO_APP = 0.6  # parte de las suscripciones pagadas dentro de la app (Google cobra 15 %)
COMISION_GOOGLE = 0.15
COMISION_WOMPI = 0.033  # promedio tarjeta/PSE/Nequi con IVA, por fuera de la app (gremio, web)
SIMPLE = 0.059  # Régimen SIMPLE estimado: confirmar con el contador


def fijos_mes(m: int) -> int:
    return sum(v for _, _, v, desde, _ in FIJOS if m >= desde)


def nomina_mes(m: int) -> int:
    return sum(costo_empleado(s) for _, s, desde in EQUIPO if m >= desde)


def una_vez_mes(m: int) -> int:
    return sum(v for _, v, mes, _ in UNA_VEZ if mes == m)


def correr(nombre: str, meses: int = 24):
    e = ESCENARIOS[nombre]
    clientes, filas, saldo = 0.0, [], FONDO
    agotado = equilibrio = None
    for m in range(1, meses + 1):
        nuevos = e["nuevos"][m - 1] if m <= 12 else e["nuevos"][-1]
        clientes = clientes * (1 - e["abandono"]) + nuevos
        directo = clientes * e["precio"]
        gremio = e["gremio"] * e["gremio_precio"] if m >= e["gremio_mes"] else 0
        bruto = directo + gremio
        comisiones = directo * DENTRO_APP * COMISION_GOOGLE + (directo * (1 - DENTRO_APP) + gremio) * COMISION_WOMPI
        impuesto = bruto * SIMPLE
        costos = nomina_mes(m) + fijos_mes(m) + una_vez_mes(m) + nuevos * COMISION_CLIENTE
        neto = bruto - comisiones - impuesto - costos
        saldo += neto
        if agotado is None and saldo < 0:
            agotado = m
        if equilibrio is None and m > 3 and bruto - comisiones - impuesto >= nomina_mes(m) + fijos_mes(m):
            equilibrio = m
        filas.append(dict(mes=m, clientes=round(clientes), gremio=e["gremio"] if gremio else 0, bruto=round(bruto),
                          comisiones=round(comisiones), impuesto=round(impuesto), costos=round(costos), neto=round(neto), saldo=round(saldo)))
    return filas, agotado, equilibrio


if __name__ == "__main__":
    print("SMMLV 2027 supuesto", SMMLV, "Fondo", FONDO)
    for c, s, d in EQUIPO:
        print(c, costo_empleado(s))
    print("Fijos mes 12", fijos_mes(12), "Una vez", sum(v for _, v, _, _ in UNA_VEZ))
    for n in ESCENARIOS:
        f, a, eq = correr(n)
        y1 = f[:12]
        print(n, "clientes m12", y1[-1]["clientes"], "bruto m12", y1[-1]["bruto"], "bruto año", sum(r["bruto"] for r in y1),
              "neto año", sum(r["neto"] for r in y1), "saldo m12", y1[-1]["saldo"], "agotado", a, "equilibrio", eq, "saldo m24", f[-1]["saldo"])
