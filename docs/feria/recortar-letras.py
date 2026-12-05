# Saca las letras "TrazAgro" del logotipo oficial (docs/identidad visual/logotipo-vaca-trazabilidad.png):
# recorta, quita el fondo blanco conservando los bordes suaves y agranda 4x con bordes nítidos.
# Genera en docs/feria/img/:
#   trazagro-letras.png        colores originales (para fondos claros)
#   trazagro-letras-claro.png  "Traz" blanco y "Agro" verde lima (para fondos oscuros); la hoja queda igual
# Uso, desde la raíz del proyecto:  python docs/feria/recortar-letras.py
import os
import numpy as np
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
FUENTE = os.path.join(AQUI, "..", "identidad visual", "logotipo-vaca-trazabilidad.png")
SALIDA = os.path.join(AQUI, "img")

im = np.asarray(Image.open(FUENTE).convert("RGB")).astype(np.float64) / 255.0
zona = im[640:880, :]  # franja de las letras (debajo de la vaca, encima del lema)

# Fondo blanco -> transparencia (color-to-alpha): alpha = cuánto se aleja del blanco
alpha = np.clip((1.0 - zona.min(axis=2)) / 0.92, 0, 1)
ys, xs = np.where(alpha > 0.08)
y0, y1, x0, x1 = ys.min() - 6, ys.max() + 7, xs.min() - 6, xs.max() + 7
zona, alpha = zona[y0:y1, x0:x1], alpha[y0:y1, x0:x1]
color = np.where(alpha[..., None] > 0.02, (zona - (1 - alpha[..., None])) / np.maximum(alpha[..., None], 1e-3), 0)
color = np.clip(color, 0, 1)

# Agrandar 4x: color sólido estirado + alfa suavizado y luego afilado (bordes limpios, como vector)
K = 4
h, w = alpha.shape
def grande(canal):
    return np.asarray(Image.fromarray((canal * 255).astype(np.uint8)).resize((w * K, h * K), Image.LANCZOS)).astype(np.float64) / 255.0
a = grande(alpha)
a = np.clip((a - 0.32) / 0.36, 0, 1); a = a * a * (3 - 2 * a)  # smoothstep: borde nítido
# El color se toma de los píxeles bien opacos para que los bordes no se ensucien de blanco
solido = (alpha > 0.85)
rgb = np.zeros((h * K, w * K, 3))
for c in range(3):
    canal = np.where(solido, color[..., c], 0)
    peso = solido.astype(np.float64)
    from PIL import ImageFilter
    def borrosa(x, r):
        img = Image.fromarray((x * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5) if r == 0 else ImageFilter.GaussianBlur(r))
        return np.asarray(img).astype(np.float64) / 255.0
    num = borrosa(canal, 1.5); den = borrosa(peso, 1.5)
    relleno = np.where(den > 0.01, num / np.maximum(den, 1e-3), 0)
    rgb[..., c] = grande(np.clip(relleno, 0, 1))

# La hoja de la A: limpiar (dos verdes de marca, sin manchas) y darle su borde blanco, que en el original es el fondo
from PIL import ImageFilter
H, W = a.shape
x_agro = int(W * 0.48)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
hoja = (g > r + 0.03) & (a > 0.5)
hoja[:, :x_agro] = False
ys, xs = np.where(hoja)
by0, by1, bx0, bx1 = max(ys.min() - 60, 0), min(ys.max() + 60, H), max(xs.min() - 60, 0), min(xs.max() + 60, W)
def morf(m, filtro, veces):
    img = Image.fromarray((m * 255).astype(np.uint8))
    for _ in range(veces):
        img = img.filter(filtro)
    return np.asarray(img) > 127
sub = hoja[by0:by1, bx0:bx1]
sub = morf(morf(sub, ImageFilter.MaxFilter(9), 2), ImageFilter.MinFilter(9), 2)  # cerrar huecos y manchas
# La hoja del original viene borrosa: se borra y se dibuja limpia en el mismo sitio, tamaño e inclinación
from PIL import ImageDraw
zona_a = a[by0:by1, bx0:bx1]
huella = morf(sub, ImageFilter.MaxFilter(9), 3)          # hoja + su borde blanco original
zona_a[huella] = 0
pts = np.column_stack(np.where(sub))[:, ::-1].astype(np.float64)   # (x, y)
centro = pts.mean(axis=0)
_, _, vt = np.linalg.svd(pts - centro, full_matrices=False)
u = vt[0]; v = np.array([-u[1], u[0]])
if v[1] > 0: v = -v                                     # v apunta hacia arriba
pu = (pts - centro) @ u; pv = (pts - centro) @ v
L = (pu.max() - pu.min()) * 1.06; Wd = (pv.max() - pv.min()) * 0.98
centro = centro + u * (pu.max() + pu.min()) / 2
SS = 3
hh, ww = zona_a.shape
lienzo = Image.new("RGBA", (ww * SS, hh * SS), (0, 0, 0, 0))
dib = ImageDraw.Draw(lienzo)
def punto(sx, sy):
    p = centro + u * sx + v * sy
    return (p[0] * SS, p[1] * SS)
def contorno(extra):
    t = np.linspace(-1, 1, 160)
    medio = (L / 2 + extra)
    arriba = [punto(x * medio, (Wd / 2 + extra) * (1 - x * x) ** 0.7 * (1 - 0.22 * x)) for x in t]
    abajo = [punto(x * medio, -(Wd / 2 + extra) * (1 - x * x) ** 0.7 * (1 - 0.22 * x)) for x in t[::-1]]
    return arriba, abajo
o = Wd * 0.13
ar, ab = contorno(o); dib.polygon(ar + ab, fill=(255, 255, 255, 255))
ar, ab = contorno(0)
eje = [punto(x * L / 2, 0) for x in np.linspace(1, -1, 160)]
dib.polygon(ar + eje, fill=(0x8B, 0xC3, 0x4A, 255))
dib.polygon(eje[::-1] + ab, fill=(0x2E, 0x7D, 0x32, 255))
vena = [punto(x * L / 2, Wd * 0.04 * (1 - x * x)) for x in np.linspace(-0.92, 0.82, 80)]
dib.line(vena, fill=(255, 255, 255, 235), width=max(2, int(Wd * 0.07 * SS)), joint="curve")
lienzo = np.asarray(lienzo.resize((ww, hh), Image.LANCZOS)).astype(np.float64) / 255
la = lienzo[..., 3:4]
zona_rgb = rgb[by0:by1, bx0:bx1]
zona_rgb[:] = lienzo[..., :3] * la + zona_rgb * (1 - la)
zona_a[:] = la[..., 0] + zona_a * (1 - la[..., 0])
rgb[by0:by1, bx0:bx1] = zona_rgb; a[by0:by1, bx0:bx1] = zona_a
hoja_final = np.zeros_like(hoja); hoja_final[by0:by1, bx0:bx1] = la[..., 0] > 0.02

def guardar(rgb, nombre):
    out = np.dstack([np.clip(rgb, 0, 1), a])
    Image.fromarray((out * 255).round().astype(np.uint8), "RGBA").save(os.path.join(SALIDA, nombre))

guardar(rgb, "trazagro-letras.png")

# Versión para fondo oscuro: verde oscuro de "Traz" -> blanco, café de "Agro" -> verde lima; hoja sin cambios
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
cafe = (r > g + 0.04) & (r > b)                      # letras de Agro
verde_oscuro = (g > r) & (g < 0.45) & (r < 0.2)      # letras de Traz (la hoja es más clara)
mitad = np.arange(w * K)[None, :] < (w * K) * 0.48   # Traz está en la mitad izquierda
claro = rgb.copy()
claro[verde_oscuro & mitad] = [1, 1, 1]
claro[cafe & ~hoja_final] = [0xAE / 255, 0xD5 / 255, 0x81 / 255]
guardar(claro, "trazagro-letras-claro.png")

# Proporciones para usarla al lado del texto: alto total y alto de mayúscula (la T)
col_T = a[:, : int(w * K * 0.08)].max(axis=1) > 0.5
filas = np.where(col_T)[0]
print("tamaño", w * K, "x", h * K, "| alto de la T:", filas.max() - filas.min() + 1, "| arriba de la T:", filas.min())
