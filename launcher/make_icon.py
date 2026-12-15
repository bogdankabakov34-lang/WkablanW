#!/usr/bin/env python3
"""
Генерирует многоразмерную Windows-иконку VortexPvE (16, 32, 48, 256 px)
без внешних зависимостей (чистый Python + zlib + PNG-in-ICO).
"""
import math
import os
import struct
import zlib


def clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, v))


def lerp(a, b, t):
    return a + (b - a) * t


def sd_rounded_box(px, py, bx, by, r):
    qx = abs(px) - bx + r
    qy = abs(py) - by + r
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def point_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def render_rgba(size):
    # Молния / ромб Vortex в нормализованных координатах [-1, 1]
    bolt = [
        (0.08, -0.66),
        (-0.38, 0.06),
        (-0.04, 0.06),
        (-0.14, 0.66),
        (0.38, -0.08),
        (0.03, -0.08),
    ]
    rows = bytearray()
    for y in range(size):
        rows.append(0)  # PNG filter type 0
        ny = (y + 0.5) / size * 2.0 - 1.0
        for x in range(size):
            nx = (x + 0.5) / size * 2.0 - 1.0

            d_box = sd_rounded_box(nx, ny, 0.92, 0.92, 0.30)
            aa = clamp(0.5 - d_box * (size * 0.45))
            if aa <= 0.001:
                rows.extend((0, 0, 0, 0))
                continue

            # Глубокий тёмно-обсидиановый градиент с неоновой аурой
            grad = clamp((nx + ny + 2.0) * 0.25)
            r = lerp(9, 24, grad)
            g = lerp(14, 20, grad)
            b = lerp(30, 52, grad)

            # Мягкое циан/фиолетовое свечение в центре
            dist_c = math.hypot(nx, ny)
            glow = math.exp(-dist_c * dist_c * 2.4)
            r += glow * lerp(25, 130, clamp((nx + 1.0) * 0.5))
            g += glow * lerp(145, 55, clamp((nx + 1.0) * 0.5))
            b += glow * 210

            # Неоновая рамка по периметру
            border = math.exp(-((d_box + 0.055) ** 2) / 0.0016)
            bt = clamp((nx - ny + 2.0) * 0.25)
            r = lerp(r, lerp(56, 168, bt), border * 0.85)
            g = lerp(g, lerp(189, 85, bt), border * 0.85)
            b = lerp(b, lerp(248, 247, bt), border * 0.85)

            # Ромбовидный контур внутри (стиль алмаза Minecraft)
            d_diamond = abs(nx) + abs(ny) - 0.72
            d_ring = math.exp(-((d_diamond) ** 2) / 0.0015)
            r = lerp(r, 56, d_ring * 0.55)
            g = lerp(g, 215, d_ring * 0.55)
            b = lerp(b, 255, d_ring * 0.55)

            # Молния Vortex с суперсэмплингом 2x2
            hits = 0
            for sx in (-0.25, 0.25):
                for sy in (-0.25, 0.25):
                    px = nx + (sx / size) * 2.0
                    py = ny + (sy / size) * 2.0
                    if point_in_poly(px, py, bolt):
                        hits += 1
            if hits > 0:
                ba = hits / 4.0
                lt = clamp((ny + 0.7) / 1.4)
                br = lerp(210, 56, lt)
                bg = lerp(250, 220, lt)
                bb = lerp(255, 255, lt)
                r = lerp(r, br, ba)
                g = lerp(g, bg, ba)
                b = lerp(b, bb, ba)

            rows.extend((
                int(clamp(r / 255.0) * 255),
                int(clamp(g / 255.0) * 255),
                int(clamp(b / 255.0) * 255),
                int(aa * 255),
            ))
    return bytes(rows)


def encode_png(size, raw_rows):
    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(raw_rows, 9)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')


def build_ico(out_path, sizes=(16, 32, 48, 256)):
    images = []
    for s in sizes:
        raw = render_rgba(s)
        png = encode_png(s, raw)
        images.append((s, png))

    # ICONDIR header: reserved=0, type=1 (ICO), count=len(images)
    out = bytearray(struct.pack('<HHH', 0, 1, len(images)))
    offset = 6 + 16 * len(images)
    for s, png in images:
        dim = 0 if s >= 256 else s
        out.extend(struct.pack('<BBBBHHII', dim, dim, 0, 0, 1, 32, len(png), offset))
        offset += len(png)
    for _, png in images:
        out.extend(png)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, 'wb') as f:
        f.write(out)


if __name__ == '__main__':
    build_ico('launcher/vortex.ico')
    build_ico('public/favicon.ico', sizes=(16, 32, 48))
    print('Generated launcher/vortex.ico & public/favicon.ico')
