#!/usr/bin/env python3
"""Generates the logos of viracocha and of the pacha family (SVG + PNG).

Usage: python3 generate.py            # writes the .svg files and the family image
       python3 generate.py --png      # also renders .png with headless chromium

All of them share the hexagonal stone, the stepped fret and the gold; only the central emblem changes.
"""
import math, random, subprocess, sys, glob, os
from pathlib import Path

HERE = Path(__file__).parent
C = 512  # centro del lienzo de 1024


def hexpts(r, cx=C, cy=C):
    return [(cx + r * math.cos(math.radians(-90 + 60 * k)), cy + r * math.sin(math.radians(-90 + 60 * k))) for k in range(6)]


def poly(pts):
    return 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts) + ' Z'


# ───────────────────────── emblemas (coordenadas centradas en 0,0) ─────────────────────────
DARK = '#3b2506'


def emblem_viracocha():
    out = []
    for i in range(16):
        a = math.radians(i * 22.5 - 90)
        long = i % 2 == 0
        tip, half = (140, 8.5) if long else (112, 7)
        b1, b2 = a - math.radians(half), a + math.radians(half)
        pts = [(60 * math.cos(b1), 60 * math.sin(b1)), (tip * math.cos(a), tip * math.sin(a)), (60 * math.cos(b2), 60 * math.sin(b2))]
        out.append(f'<path d="{poly(pts)}"/>')
    out.append('<circle r="54"/>')
    gold = ''.join(out)
    face = (f'<circle r="38" fill="none" stroke="{DARK}" stroke-width="3.5" opacity=".7"/>'
            f'<path d="M-26,-17 H26" stroke="{DARK}" stroke-width="5" stroke-linecap="round"/>'
            f'<circle cx="-16" cy="-4" r="6.5" fill="{DARK}"/><circle cx="16" cy="-4" r="6.5" fill="{DARK}"/>'
            f'<path d="M-16,6 V30 M16,6 V30" stroke="{DARK}" stroke-width="5" stroke-linecap="round"/>'
            f'<path d="M-9,34 H9" stroke="{DARK}" stroke-width="4" stroke-linecap="round" opacity=".8"/>')
    return gold, face


def emblem_chakana():
    u = 24
    quad = [(1, -6), (1, -4), (2, -4), (2, -2), (4, -2), (4, -1), (6, -1)]
    pts = []
    for _ in range(4):
        pts += quad
        quad = [(-y, x) for x, y in quad]
    pts = [(x * u, y * u) for x, y in pts]
    gold = f'<path d="{poly(pts)}"/>'
    face = (f'<circle r="{u*0.95:.1f}" fill="{DARK}"/><circle r="{u*0.5:.1f}" fill="url(#GOLD)"/>')
    return gold, face


def emblem_pacha():
    tiers = [(122, 70, 28), (86, -12 + 40, -12), (50, -52 + 40, -52)]
    g = []
    for half, y1, y0 in [(122, 72, 30), (86, 30, -10), (50, -10, -50)]:
        g.append(f'<rect x="{-half}" y="{y0}" width="{2*half}" height="{y1-y0}" rx="2"/>')
    SY = -116  # el sol queda a >= 16 px de la pirámide (cima en y=-50)
    g.append(f'<circle cx="0" cy="{SY}" r="24"/>')
    for i in range(8):
        a = math.radians(i * 45)
        g.append(f'<path d="{poly([(36*math.cos(a-.2), SY+36*math.sin(a-.2)), (50*math.cos(a), SY+50*math.sin(a)), (36*math.cos(a+.2), SY+36*math.sin(a+.2))])}"/>')
    zz = 'M-124,106 ' + ' '.join(f'L{-124+15*(k+1)},{106 + (10 if k % 2 == 0 else -10)}' for k in range(16))
    g.append(f'<path d="{zz}" fill="none" stroke="url(#GOLD)" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>')
    face = (f'<path d="M-14,72 V50 H14 V72 Z" fill="{DARK}"/>'
            f'<circle cx="0" cy="{SY}" r="10" fill="none" stroke="{DARK}" stroke-width="4" opacity=".65"/>'
            f'<path d="M-72,30 H72 M-36,-10 H36" stroke="{DARK}" stroke-width="3" opacity=".45"/>')
    return f'<g transform="translate(0 22)">{"".join(g)}</g>', f'<g transform="translate(0 22)">{face}</g>'


def emblem_khipu():
    g = ['<rect x="-124" y="-104" width="248" height="12" rx="6"/>',
         '<circle cx="-128" cy="-98" r="13"/><circle cx="128" cy="-98" r="13"/>']
    xs = [-96, -58, -20, 20, 58, 96]
    lens = [150, 104, 188, 132, 172, 92]
    knots = [[.38, .62, .84], [.5, .78], [.3, .5, .7, .9], [.45, .72], [.34, .56, .86], [.6]]
    for x, ln, ks in zip(xs, lens, knots):
        g.append(f'<path d="M{x},-98 V{-98+ln}" stroke="#f0a818" stroke-width="6" stroke-linecap="round" fill="none"/>')
        for k in ks:
            g.append(f'<circle cx="{x}" cy="{-98+ln*k:.1f}" r="10" stroke="{DARK}" stroke-width="2.5"/>')
    for x, ln in [(-77, 56), (0, 70), (77, 50)]:
        g.append(f'<path d="M{x},-98 V{-98+ln}" stroke="#f0a818" stroke-width="4" stroke-linecap="round" fill="none"/>'
                 f'<circle cx="{x}" cy="{-98+ln*.7:.1f}" r="7" stroke="{DARK}" stroke-width="2"/>')
    face = f'<path d="M-124,-98 H124" stroke="{DARK}" stroke-width="2.5" opacity=".5"/>'
    return f'<g transform="translate(0 10)">{"".join(g)}</g>', f'<g transform="translate(0 10)">{face}</g>'


def emblem_harawi():
    """Tocapu: bloque cuadrado de textil inca, con motivos escalonados en bajorrelieve."""
    pattern = ['1000001',
               '0110110',
               '0100010',
               '0001000',
               '0100010',
               '0110110',
               '1000001']
    n, c, pad = 7, 32, 14
    half = n * c / 2
    side = n * c + 2 * pad
    gold = f'<rect x="{-side/2}" y="{-side/2}" width="{side}" height="{side}" rx="3"/>'
    dark = ''.join(f'<rect x="{-half + j*c:.1f}" y="{-half + i*c:.1f}" width="{c}" height="{c}"/>'
                   for i, row in enumerate(pattern) for j, v in enumerate(row) if v == '0')
    face = (f'<rect x="{-half-4}" y="{-half-4}" width="{n*c+8}" height="{n*c+8}" fill="none" stroke="{DARK}" stroke-width="3"/>'
            f'<g fill="{DARK}">{dark}</g>')
    return gold, face


def emblem_chasqui():
    """Pututu: la caracola con la que el chasqui, mensajero del camino inca, anunciaba su llegada."""
    # eje horizontal antes de inclinarla: la punta en pisos, el cuerpo con picos y la boca abierta
    spire = ('<path d="M-128,-2 L-104,-14 L-100,14 L-128,6 Z"/>'
             '<path d="M-96,-22 L-72,-36 L-64,28 L-94,18 Z"/>'
             '<path d="M-64,-40 L-40,-62 L-28,-40 L-26,46 L-58,34 Z"/>')
    body = ('<path d="M-18,-46 L-4,-80 L16,-56 L40,-82 L54,-52 L82,-66 L86,-38 '
            'C104,-24 112,-6 134,6 C112,12 104,30 88,48 C60,76 14,74 -18,52 Z"/>')
    face = (f'<path d="M-4,28 C24,0 62,-14 108,4 C92,12 86,30 68,42 C44,58 16,52 -4,28 Z" fill="{DARK}"/>'
            '<path d="M12,30 C36,12 62,4 90,9" fill="none" stroke="url(#GOLD)" stroke-width="7" stroke-linecap="round"/>')
    tilt = 'translate(-3 18) rotate(-24)'
    return f'<g transform="{tilt}">{spire}{body}</g>', f'<g transform="{tilt}">{face}</g>'


def emblem_yuyay():
    """Espiral escalonada andina: un solo trazo que gira hacia el centro y cuyos brazos son greca, como el borde de la piedra."""
    p, t, k = 40, 14, 7                        # paso entre brazos, grosor del trazo, largo máximo (en pasos)
    step, amp = 22, 10                          # largo de cada escalón y cuánto sube
    dirs = [(1, 0), (0, 1), (-1, 0), (0, -1)]
    pts, (x, y) = [(0.0, 0.0)], (0.0, 0.0)
    for i in range(2 * k - 1):                 # largos 1,1,2,2,3,3… pasos: cada vuelta queda a un paso de la anterior
        dx, dy = dirs[i % 4]
        nx, ny = -dy, dx
        length = (i // 2 + 1) * p
        if i == 2 * k - 2:
            length -= p                         # el último brazo no pasa de la columna anterior: la espiral se cierra sobre sí misma
        m = max(1, round(length / step))
        m += (m + 1) % 2                       # impar: el brazo empieza y termina sobre su eje
        for j in range(m):
            o = amp if j % 2 else 0
            a0, a1 = j * length / m, (j + 1) * length / m
            pts += [(x + dx * a0 + nx * o, y + dy * a0 + ny * o), (x + dx * a1 + nx * o, y + dy * a1 + ny * o)] if j else [(x + dx * a1 + nx * o, y + dy * a1 + ny * o)]
            if j + 1 < m:
                o2 = amp if (j + 1) % 2 else 0
                pts.append((x + dx * a1 + nx * o2, y + dy * a1 + ny * o2))
        x, y = x + dx * length, y + dy * length
    clean = [pts[0]]
    for q in pts[1:]:
        if abs(q[0] - clean[-1][0]) > 1e-6 or abs(q[1] - clean[-1][1]) > 1e-6:
            clean.append(q)
    pts = clean
    cx = (min(q[0] for q in pts) + max(q[0] for q in pts)) / 2
    cy = (min(q[1] for q in pts) + max(q[1] for q in pts)) / 2
    pts = [(qx - cx, qy - cy) for qx, qy in pts]
    h = t / 2

    def normal(a, b):                          # normal izquierda de un segmento
        dx, dy = b[0] - a[0], b[1] - a[1]
        n = math.hypot(dx, dy)
        return (dy / n, -dx / n)

    left, right = [], []
    for i, q in enumerate(pts):
        prev = normal(pts[i - 1], q) if i > 0 else None
        nxt = normal(q, pts[i + 1]) if i < len(pts) - 1 else None
        n1, n2 = (prev or nxt), (nxt or prev)
        f = 1 if (prev and nxt) else 0.5       # en una esquina de 90° se suman las dos normales; en los extremos, solo una
        left.append((q[0] + (n1[0] + n2[0]) * h * f, q[1] + (n1[1] + n2[1]) * h * f))
        right.append((q[0] - (n1[0] + n2[0]) * h * f, q[1] - (n1[1] + n2[1]) * h * f))
    outline = left + right[::-1]
    gold = f'<path d="{poly(outline)}" stroke="#f0a818" stroke-width="2" stroke-linejoin="miter"/>'
    center = 'M' + ' L'.join(f'{qx:.1f},{qy:.1f}' for qx, qy in pts)
    face = f'<path d="{center}" fill="none" stroke="{DARK}" stroke-width="2" opacity=".3"/>'
    return gold, face


VB = (168, 158, 688, 782)  # recorte ajustado al hexágono y su sombra


def family_layout(scale=0.52, gap=22):
    """Honeycomb of 5 pointy-top hexagons (2 over 3 over 2): every neighbour sits at the same distance, with a uniform gap."""
    hw = 2 * 340 * math.cos(math.radians(30)) * scale        # width of one hexagon on screen
    dx = hw + gap                                            # centre-to-centre distance within a row
    dy = dx * math.sin(math.radians(60))                     # row spacing that keeps all six neighbours at distance dx
    mx, bottom = 50 * scale, 71 * scale     # transparent margin kept around each logo (shadow included)
    cy1 = (340 + 14) * scale                                 # 14 = transparent margin above the stone
    cx = dx + hw / 2 + mx
    slots = [('viracocha', cx - dx / 2, cy1), ('pacha', cx + dx / 2, cy1),
             ('pacha-chakana', cx - dx, cy1 + dy), ('pacha-khipu', cx, cy1 + dy), ('pacha-harawi', cx + dx, cy1 + dy),
             ('pacha-yuyay', cx - dx / 2, cy1 + 2 * dy), ('pacha-chasqui', cx + dx / 2, cy1 + 2 * dy)]
    width = 2 * (dx + hw / 2 + mx)
    height = cy1 + 2 * dy + (340 + 17) * scale + bottom          # centre of the last row + stone and shadow below it
    return slots, (0, 0, round(width), round(height)), scale


FVB = family_layout()[1]

EMBLEMS = {
    'viracocha': emblem_viracocha,
    'pacha': emblem_pacha,
    'pacha-chakana': emblem_chakana,
    'pacha-khipu': emblem_khipu,
    'pacha-harawi': emblem_harawi,
    'pacha-yuyay': emblem_yuyay,
    'pacha-chasqui': emblem_chasqui,
}


# Tamaño de cada emblema, para que todos dejen el mismo aire: ninguno ocupa más de ~3/4 del hexágono interior.
SCALE = {'viracocha': 1.25, 'pacha': .96, 'pacha-chakana': 1.19, 'pacha-khipu': 1.05, 'pacha-harawi': .98, 'pacha-yuyay': .96, 'pacha-chasqui': 1.28}


# ───────────────────────── piedra, greca y filtros ─────────────────────────
def band(uid):
    """Greca escalonada grabada a lo largo de los seis lados."""
    Rb = 288.7
    pts = hexpts(Rb)
    units = 8
    body = []
    for i in range(6):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % 6]
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        L = math.hypot(x1 - x0, y1 - y0)
        w = L / units
        d = []
        for k in range(units):
            o = k * w
            s = w / 36
            seg = [(0, 14), (0, 5), (6, 5), (6, -4), (12, -4), (12, -13), (24, -13), (24, -4), (30, -4), (30, 5), (36, 5), (36, 14)]
            d.append(('M' if k == 0 else 'L') + ' L'.join(f'{o + px * s:.1f},{py}' for px, py in seg))
        path = ' '.join(d)
        body.append(f'<g transform="translate({x0:.1f} {y0:.1f}) rotate({ang:.2f})">'
                    f'<path d="{path}" fill="none" stroke="#9a9aa2" stroke-opacity=".45" stroke-width="4.5" stroke-linejoin="miter" transform="translate(1.8 1.8)"/>'
                    f'<path d="{path}" fill="none" stroke="#141417" stroke-width="4.5" stroke-linejoin="miter"/></g>')
    for x, y in pts:
        body.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="11" fill="#17171a" stroke="#8a8a92" stroke-opacity=".4" stroke-width="2"/>'
                    f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="url(#gold{uid})"/>')
    return ''.join(body)


def cracks(name):
    rnd = random.Random(name)
    out = []
    for _ in range(3):
        a = math.radians(rnd.uniform(0, 360))
        r = 262
        x, y = C + r * math.cos(a), C + r * math.sin(a)
        d = f'M{x:.0f},{y:.0f}'
        ta = a + math.pi + rnd.uniform(-.5, .5)
        for _ in range(rnd.randint(4, 6)):
            ta += rnd.uniform(-.7, .7)
            step = rnd.uniform(18, 42)
            x += step * math.cos(ta); y += step * math.sin(ta)
            d += f' L{x:.0f},{y:.0f}'
        out.append(f'<path d="{d}" stroke="#0e0e10" stroke-opacity=".55" stroke-width="2" fill="none"/>'
                   f'<path d="{d}" stroke="#aaaab2" stroke-opacity=".12" stroke-width="1.5" fill="none" transform="translate(1.5 1.5)"/>')
    return ''.join(out)


def sparks(name):
    rnd = random.Random(name + 'sparks')
    return ''.join(
        f'<circle cx="{C + math.cos(a) * r:.0f}" cy="{C + math.sin(a) * r:.0f}" r="{rnd.uniform(1.8, 3.6):.1f}" fill="#ffd45e" filter="url(#spark)" opacity="{rnd.uniform(.6, 1):.2f}"/>'
        for a, r in [(rnd.uniform(0, 6.28), rnd.uniform(150, 205)) for _ in range(9)])


def defs(uid, seed):
    return f'''<defs>
<linearGradient id="face{uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#55555c"/><stop offset="1" stop-color="#2b2b30"/></linearGradient>
<linearGradient id="field{uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2c2c31"/><stop offset="1" stop-color="#3c3c42"/></linearGradient>
<linearGradient id="rim{uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9a9aa2"/><stop offset=".5" stop-color="#4a4a50"/><stop offset="1" stop-color="#15151a"/></linearGradient>
<linearGradient id="gold{uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe989"/><stop offset=".5" stop-color="#f4ad1c"/><stop offset="1" stop-color="#a45f0a"/></linearGradient>
<radialGradient id="halo{uid}"><stop offset="0" stop-color="#ffb400" stop-opacity=".32"/><stop offset="1" stop-color="#ffb400" stop-opacity="0"/></radialGradient>
<filter id="stone{uid}" x="0" y="0" width="1024" height="1024" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
 <feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="5" seed="{seed}" result="n"/>
 <feDiffuseLighting in="n" surfaceScale="2.4" diffuseConstant="1.15" lighting-color="#fff" result="l"><feDistantLight azimuth="225" elevation="58"/></feDiffuseLighting>
 <feComposite in="l" in2="SourceGraphic" operator="arithmetic" k1="1.2" k2="0" k3="0" k4="0"/>
</filter>
<filter id="shadow{uid}" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="16"/></filter>
<filter id="spark" x="-300%" y="-300%" width="700%" height="700%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="goldfx{uid}" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">
 <feGaussianBlur in="SourceAlpha" stdDeviation="16" result="g0"/>
 <feFlood flood-color="#ffa800" flood-opacity=".5"/><feComposite in2="g0" operator="in" result="glow"/>
 <feGaussianBlur in="SourceAlpha" stdDeviation="4" result="s0"/><feOffset in="s0" dx="5" dy="8" result="s1"/>
 <feFlood flood-color="#000" flood-opacity=".7"/><feComposite in2="s1" operator="in" result="shd"/>
 <feGaussianBlur in="SourceAlpha" stdDeviation="2.6" result="b"/>
 <feSpecularLighting in="b" surfaceScale="5" specularConstant="1" specularExponent="24" lighting-color="#fff8d6" result="sp"><feDistantLight azimuth="225" elevation="48"/></feSpecularLighting>
 <feComposite in="sp" in2="SourceAlpha" operator="in" result="sp2"/>
 <feComposite in="SourceGraphic" in2="sp2" operator="arithmetic" k1="0" k2="1" k3=".95" k4="0" result="lit"/>
 <feMerge><feMergeNode in="glow"/><feMergeNode in="shd"/><feMergeNode in="lit"/></feMerge>
</filter>
</defs>'''


def logo_group(name, uid=''):
    gold, face = EMBLEMS[name]()
    face = face.replace('url(#GOLD)', f'url(#gold{uid})')
    gold = gold.replace('url(#GOLD)', f'url(#gold{uid})')
    seed = sum(map(ord, name)) % 97 + 3
    R = 340
    outer, inner = hexpts(R), hexpts(261)
    return defs(uid, seed) + f'''
<path d="{poly(hexpts(R, C, C + 8))}" fill="#000" opacity=".55" filter="url(#shadow{uid})" transform="translate(0 26)"/>
<path d="{poly(hexpts(R, C, C + 17))}" fill="#131316"/>
<path d="{poly(outer)}" fill="url(#face{uid})" filter="url(#stone{uid})"/>
<path d="{poly(hexpts(R - 5))}" fill="none" stroke="url(#rim{uid})" stroke-width="9" stroke-linejoin="round"/>
{cracks(name)}
{band(uid)}
<path d="{poly(inner)}" fill="url(#field{uid})" filter="url(#stone{uid})"/>
<path d="{poly(inner)}" fill="none" stroke="#0d0d10" stroke-width="7" stroke-linejoin="round"/>
<path d="{poly(hexpts(256))}" fill="none" stroke="#a0a0a8" stroke-opacity=".28" stroke-width="2" stroke-linejoin="round" transform="translate(2 3)"/>
<circle cx="{C}" cy="{C}" r="230" fill="url(#halo{uid})"/>
<g transform="translate({C} {C}) scale({SCALE[name]})">
 <g fill="url(#gold{uid})" filter="url(#goldfx{uid})">{gold}</g>
 {face}
</g>
{sparks(name)}'''


def svg(name):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VB[0]} {VB[1]} {VB[2]} {VB[3]}" width="{VB[2]}" height="{VB[3]}">{logo_group(name)}</svg>'


def family():
    slots, fvb, scale = family_layout()
    parts = [f'<g transform="translate({x:.1f} {y:.1f}) scale({scale}) translate(-{C} -{C})">{logo_group(n, str(i))}</g>'
             for i, (n, x, y) in enumerate(slots)]
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{fvb[0]} {fvb[1]} {fvb[2]} {fvb[3]}" width="{fvb[2]}" height="{fvb[3]}">{"".join(parts)}</svg>'


def render_png(svg_path, size):
    shell = glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell'))[0]
    png = str(svg_path).replace('.svg', '.png')
    html = Path(str(svg_path).replace('.svg', '.html'))
    html.write_text(f'<html><body style="margin:0;background:transparent">{Path(svg_path).read_text()}</body></html>')
    subprocess.run([shell, '--no-sandbox', '--hide-scrollbars', '--default-background-color=00000000',
                    f'--window-size={size[0]},{size[1]}', f'--screenshot={png}', f'file://{html}'], check=True, capture_output=True)
    html.unlink()


if __name__ == '__main__':
    for n in EMBLEMS:
        (HERE / f'{n}.svg').write_text(svg(n))
    (HERE / 'family.svg').write_text(family())
    if '--png' in sys.argv:
        for n in EMBLEMS:
            render_png(HERE / f'{n}.svg', VB[2:])
        render_png(HERE / 'family.svg', FVB[2:])
    print('ok')
