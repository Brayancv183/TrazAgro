"""Genera docs/Pendientes_TrazAgro_<versión>.docx a partir de docs/PENDIENTES.md.

Uso:  python scripts/generar_pendientes.py 7.0
Necesita python-docx (pip install python-docx). Formato: resumen, una tabla por sección
(Pendiente · Qué es o cómo probarlo · Quién · ✓), las ideas explicadas como texto y al final lo hecho.
"""
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor, Twips

VERSION = sys.argv[1] if len(sys.argv) > 1 else "7.0"
DOCS = Path(__file__).resolve().parent.parent / "docs"
SELVA, PASTO, LINE, TINT, MUTED = "1B5E20", "2E7D32", "C9D3C2", "F1F6EE", "5F6B62"
WIDTHS = [2700, 4660, 1300, 700]
FECHA = "29 de diciembre de 2026"
# Cambia este texto en cada ronda.
INTRO = ("Todo lo que falta, sacado de docs/PENDIENTES.md. Lo que marcaste con «ya» en la 9.2 pasó a la sección 6.2. "
         "En la sección 1 quedan sobre todo el widget de Android (necesita el APK nuevo), VetConecta, fotos sin señal y los roles del panel. "
         "En la sección 2 está lo que falta de tu parte y los errores 22 a 26 que quedan. "
         "Que el plan de la finca sea solo del dueño ya quedó hecho y probado (sección 7.5). "
         "Nómina, entrada por voz y resumen semanal siguen descartadas.")
WHO = {"1": "Tú: probar", "2": "Tú", "3": "Tú + Claude", "4": "Después", "5": "Idea"}


def parse(md: str):
    """Sections: {title, num, intro, items: [{done, text, subs}], prose: [lines]}."""
    sections, cur, item = [], None, None
    for raw in md.splitlines():
        if raw.startswith("## "):
            title = raw[3:].strip()
            num = re.match(r"(\d+)\.", title)
            cur = {"title": title, "num": num.group(1) if num else None, "intro": [], "items": [], "prose": []}
            sections.append(cur)
            item = None
            continue
        if cur is None or not raw.strip():
            continue
        if cur["num"] is None:  # explained ideas: kept as text
            cur["prose"].append(raw)
            continue
        m = re.match(r"^(\s*)- \[( |x)\] (.*)$", raw)
        if m:
            entry = {"done": m.group(2) == "x", "text": m.group(3), "subs": []}
            if m.group(1):
                if item:
                    item["subs"].append(entry)
            else:
                item = entry
                cur["items"].append(entry)
        elif not cur["items"]:
            cur["intro"].append(raw.lstrip("> ").strip())
    return sections


def cap(text: str) -> str:
    return text[0].upper() + text[1:] if text else text


def split_item(text: str):
    """«**Título:** detalle» → (Título, detalle); sin negrita al inicio, el texto entero es el título."""
    m = re.match(r"^\*\*(.+?)\*\*\s*(.*)$", text)
    if not m:
        return text, ""
    title, rest = m.group(1).strip(), m.group(2).strip()
    title = re.sub(r"^(POR PROBAR|Para el 5\.0) · ", "", title).rstrip(":")
    if rest.startswith(":"):
        rest = rest[1:].strip()
    # «**Título** (nota):» → la nota pasa al detalle
    if rest.startswith("(") and "):" in rest:
        note, rest = rest.split("):", 1)
        rest = rest.strip()
        rest = f"{note})." + (" " + cap(rest) if rest else "")
    return title, cap(rest)


def split_sub(text: str):
    m = re.match(r"^\*\*(.+?)\*\*[:.]?\s*(.*)$", text)
    if m:
        return m.group(1).rstrip(":"), m.group(2)
    m = re.match(r"^([^:«»]{2,40}):\s+(.*)$", text)
    if m:
        return m.group(1), cap(m.group(2))
    return text, ""


def runs(par, text, size=None, color=None, bold=False):
    """Writes text with **negrita** and `código` as runs."""
    for part in re.split(r"(\*\*.+?\*\*|`[^`]+`)", text):
        if not part:
            continue
        b, font = bold, None
        if part.startswith("**") and part.endswith("**"):
            part, b = part[2:-2], True
        elif part.startswith("`") and part.endswith("`"):
            part, font = part[1:-1], "Consolas"
        r = par.add_run(part)
        r.bold = b or None
        if font:
            r.font.name = font
        if size:
            r.font.size = Pt(size)
        if color:
            r.font.color.rgb = RGBColor.from_string(color)


def cell_fmt(cell, width, fill=None):
    tcPr = cell._tc.get_or_add_tcPr()
    w = OxmlElement("w:tcW"); w.set(qn("w:type"), "dxa"); w.set(qn("w:w"), str(width)); tcPr.append(w)
    borders = OxmlElement("w:tcBorders")
    for side in ("top", "left", "bottom", "right"):
        e = OxmlElement(f"w:{side}"); e.set(qn("w:val"), "single"); e.set(qn("w:sz"), "4"); e.set(qn("w:color"), LINE)
        borders.append(e)
    tcPr.append(borders)
    if fill:
        shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:color"), "auto"); shd.set(qn("w:fill"), fill)
        tcPr.append(shd)
    mar = OxmlElement("w:tcMar")
    for side, v in (("top", 60), ("left", 100), ("bottom", 60), ("right", 100)):
        e = OxmlElement(f"w:{side}"); e.set(qn("w:type"), "dxa"); e.set(qn("w:w"), str(v)); mar.append(e)
    tcPr.append(mar)
    cell.width = Twips(width)


def header_row(table, labels):
    row = table.rows[0]
    row._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
    for cell, label, w in zip(row.cells, labels, WIDTHS if len(labels) == 4 else [7000, 2360]):
        cell_fmt(cell, w, SELVA)
        runs(cell.paragraphs[0], label, size=9.5, color="FFFFFF", bold=True)


def add_row(table, cols, sub=False, shade=False):
    cells = table.add_row().cells
    for i, (cell, text) in enumerate(zip(cells, cols)):
        cell_fmt(cell, WIDTHS[i], TINT if shade else None)
        p = cell.paragraphs[0]
        if i == 3:
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        if i == 0:
            runs(p, ("   ↳ " if sub else "") + text, size=9.5 if sub else 10, bold=not sub, color=MUTED if sub else None)
        else:
            runs(p, text, size=9.5, color=MUTED if i == 2 else None)


def item_table(doc, items, who):
    t = doc.add_table(rows=1, cols=4)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    header_row(t, ["Pendiente", "Qué es o cómo probarlo", "Quién", "✓"])
    for n, it in enumerate(items):
        title, detail = split_item(it["text"])
        w = "Tú: probar" if it["text"].startswith("**POR PROBAR") else who
        add_row(t, [title, detail, w, "☐"], shade=n % 2 == 1)
        for sub in it["subs"]:
            if sub["done"]:
                continue
            st, sd = split_sub(sub["text"])
            add_row(t, [st, sd, "", "☐"], sub=True, shade=n % 2 == 1)


def main():
    sections = parse((DOCS / "PENDIENTES.md").read_text(encoding="utf-8"))
    doc = Document()
    sec = doc.sections[0]
    sec.left_margin = sec.right_margin = Twips(1440)
    st = doc.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(10.5)
    for name, color in (("Title", SELVA), ("Heading 1", SELVA), ("Heading 2", PASTO)):
        doc.styles[name].font.color.rgb = RGBColor.from_string(color)

    doc.add_paragraph(f"TrazAgro · Pendientes {VERSION}", style="Title")
    runs(doc.add_paragraph(), INTRO)
    runs(doc.add_paragraph(), f"Fecha: {FECHA}. Marca la casilla o escribe tu nota en la columna ✓ cuando lo pruebes o lo resuelvas.", size=10, color=MUTED)

    pending = [s for s in sections if s["num"] in WHO]
    done = [s for s in sections if s["num"] and s["num"] not in WHO]
    prose = [s for s in sections if s["num"] is None]

    doc.add_heading("Resumen", level=1)
    summary = doc.add_table(rows=1, cols=2); summary.autofit = False
    header_row(summary, ["Bloque", "Casillas"])
    rows = []
    for s in pending:
        open_items = [i for i in s["items"] if not i["done"]]
        rows.append((s["title"], str(sum(1 + len([x for x in i["subs"] if not x["done"]]) for i in open_items))))
    for s in prose:
        rows.append((s["title"], f"{sum(1 for l in s['prose'] if l.startswith('### '))} ideas"))
    for s in done:
        rows.append((s["title"], f"{len(s['items'])} hechos"))
    for n, (title, c) in enumerate(rows):
        for cell, text, w in zip(summary.add_row().cells, [title, c], [7000, 2360]):
            cell_fmt(cell, w, TINT if n % 2 else None)
            runs(cell.paragraphs[0], text, size=10)

    for s in pending:
        doc.add_heading(s["title"], level=1)
        for line in s["intro"]:
            runs(doc.add_paragraph(), line)
        item_table(doc, [i for i in s["items"] if not i["done"]], WHO[s["num"]])
        if s["num"] == "5":
            for p_sec in prose:
                doc.add_heading(p_sec["title"], level=1)
                for line in p_sec["prose"]:
                    if line.startswith("### "):
                        doc.add_heading(line[4:].replace("**", ""), level=2)
                        continue
                    m = re.match(r"^(\s*)- (.*)$", line)
                    if m:
                        runs(doc.add_paragraph(style="List Bullet 2" if m.group(1) else "List Bullet"), m.group(2))
                    else:
                        runs(doc.add_paragraph(), line)

    for s in done:
        doc.add_heading(s["title"], level=1)
        t = doc.add_table(rows=1, cols=4); t.autofit = False
        header_row(t, ["Hecho", "Detalle", "Ronda", "✓"])
        ronda = re.search(r"ronda (\d\.\d)", s["title"])
        for n, it in enumerate(s["items"]):
            title, detail = split_item(it["text"])
            m = re.match(r"^([^:«»]{2,60}):\s+(.*)$", title)
            if not detail and m:
                title, detail = m.group(1), cap(m.group(2))
            add_row(t, [title, detail, ronda.group(1) if ronda else "", "✓"], shade=n % 2 == 1)

    out = DOCS / f"Pendientes_TrazAgro_{VERSION}.docx"
    doc.save(out)
    print(out)


if __name__ == "__main__":
    main()
