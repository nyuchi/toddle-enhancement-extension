"""Generate the extension icons: three mineral columns on the Mzizi dark card.

Pure stdlib — zlib + struct is all a PNG needs, and the alternative was adding
an image dependency to a repo that otherwise has none.
"""
import struct, zlib

# Mzizi dark-mode minerals, in the footer strip's order.
BG      = (0x1A, 0x19, 0x17)
COBALT  = (0x00, 0xB0, 0xFF)
MALACH  = (0x64, 0xFF, 0xDA)
GOLD    = (0xFF, 0xD7, 0x40)

SS = 8  # supersampling factor, for anti-aliased edges


def rounded_rect(x, y, w, h, r):
    """Point-in-rounded-rectangle test."""
    def inside(px, py):
        if not (x <= px <= x + w and y <= py <= y + h):
            return False
        cx = min(max(px, x + r), x + w - r)
        cy = min(max(py, y + r), y + h - r)
        dx, dy = px - cx, py - cy
        return dx * dx + dy * dy <= r * r
    return inside


def render(size):
    s = size * SS
    # Card: full-bleed rounded square.
    card = rounded_rect(0, 0, s - 1, s - 1, s * 0.22)

    # Three columns of different heights — a gradebook, not a flag.
    pad = s * 0.20
    gap = s * 0.075
    col_w = (s - 2 * pad - 2 * gap) / 3
    heights = (0.46, 0.62, 0.38)
    colours = (COBALT, MALACH, GOLD)
    bars = []
    for i, (frac, colour) in enumerate(zip(heights, colours)):
        bx = pad + i * (col_w + gap)
        bh = (s - 2 * pad) * frac + (s - 2 * pad) * 0.18
        by = s - pad - bh
        bars.append((rounded_rect(bx, by, col_w, bh, col_w * 0.34), colour))

    # Supersample down to the target size.
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    fx = px * SS + sx + 0.5
                    fy = py * SS + sy + 0.5
                    if not card(fx, fy):
                        continue
                    colour = BG
                    for hit, bar_colour in bars:
                        if hit(fx, fy):
                            colour = bar_colour
                            break
                    acc[0] += colour[0]; acc[1] += colour[1]; acc[2] += colour[2]; acc[3] += 255
            n = SS * SS
            a = acc[3] // n
            if a == 0:
                row += bytes((0, 0, 0, 0))
            else:
                # Un-premultiply so edge pixels keep their colour.
                cov = acc[3] / 255.0
                row += bytes((
                    min(255, round(acc[0] / cov)),
                    min(255, round(acc[1] / cov)),
                    min(255, round(acc[2] / cov)),
                    a,
                ))
        rows.append(bytes(row))
    return rows


def write_png(path, size):
    rows = render(size)
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data
                + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF))

    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw, 9))
           + chunk(b"IEND", b""))
    open(path, "wb").write(png)
    print(f"{path}: {size}x{size}, {len(png)} bytes")


if __name__ == "__main__":
    import os
    here = os.path.dirname(os.path.abspath(__file__))
    icons = os.path.join(os.path.dirname(here), "icons")
    for n in (16, 48, 128):
        write_png(os.path.join(icons, f"icon{n}.png"), n)
