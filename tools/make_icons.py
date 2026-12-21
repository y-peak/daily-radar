#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 PWA 需要的图标。

**为什么图标是必须的**：Chrome/Edge 判断"能不能安装"的硬性条件里就有
「manifest 里至少有 192x192 和 512x512 两个图标」。之前 manifest 里写的是
`"icons": []`，看着像 PWA，实际浏览器根本不给安装入口 —— 这是"app 装不上"的根因。

图标设计：深绿底上的书页、日出和雷达弧线，网页与 Android 共用。

    pip install pillow
    python tools/make_icons.py

产物写进 radar/static/icons/，跟着仓库走（图标是资产，不该每次构建现算）。
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "radar" / "static" / "icons"

ACCENT = (16, 60, 53, 255)
LIME = (206, 244, 119, 255)
WHITE = (239, 249, 220, 255)


def draw_radar(size: int, padding_ratio: float = 0.0,
               transparent_bg: bool = False) -> Image.Image:
    """画一个 size×size 的图标。padding_ratio 给 maskable 用（安全区内缩）。

    `transparent_bg=True` 时**不画底**，只留图形 —— 安卓自适应图标的前景层
    要求透明底 + 图形缩在中间（系统会按各家桌面形状去裁），
    所以 `tools/make_android_icons.py` 会用到这个开关。
    """
    # 4 倍超采样再缩，边缘不会毛糙
    ss = 4
    n = size * ss
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # 背景：圆角方块（maskable 时铺满，普通图标留一点圆角）
    radius = int(n * 0.22)
    if padding_ratio > 0:
        # maskable：整个画布填满，视觉元素缩到中间 60%
        if not transparent_bg:
            d.rectangle([0, 0, n, n], fill=ACCENT)
        inner = n * (1 - padding_ratio * 2)
        scale = inner / n
    else:
        if not transparent_bg:
            d.rounded_rectangle([0, 0, n - 1, n - 1], radius=radius, fill=ACCENT)
        scale = 1.0

    # 用同一坐标系绘制普通、遮罩和透明前景，保持书脊留白。
    unit = n * scale / 100
    def xy(x, y):
        return (n/2 + (x-50)*unit, n/2 + (y-50)*unit)

    def curve(a, b, c):
        return [xy(*((1-t)**2*i + 2*(1-t)*t*j + t*t*k
                     for i,j,k in zip(a,b,c))) for t in (m/32 for m in range(33))]

    d.arc([xy(19, 15), xy(81, 77)], 195, 307, fill=LIME, width=max(2, round(4*unit)))
    d.ellipse([xy(70, 22), xy(80, 32)], fill=LIME)
    d.ellipse([xy(36, 29), xy(64, 57)], fill="#ffcb6b")
    d.rectangle([xy(47, 51), xy(53, 87)], fill=ACCENT)
    for side, color in [(-1, WHITE), (1, LIME)]:
        def page(offset, y):
            return (50 + side*offset, y)
        # 封底与书页之间的深色切口在小图标上也要能看清。
        d.polygon(curve(page(2,86), page(16,76), page(38,75)) +
                  [xy(*page(38,48)), xy(*page(2,66))], fill="#53bd9e")
        for gap, ink in [(5, ACCENT), (0, color)]:
            d.polygon(curve(page(2,56+gap), page(14,43+gap), page(33+gap,42+gap)) +
                      curve(page(33+gap,67+gap), page(15,68+gap), page(2,79+gap)), fill=ink)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    targets = {
        "icon-192.png": (192, 0.0),
        "icon-512.png": (512, 0.0),
        "icon-maskable-192.png": (192, 0.14),
        "icon-maskable-512.png": (512, 0.14),
        "apple-touch-icon.png": (180, 0.0),
        "favicon-32.png": (32, 0.0),
        "favicon-16.png": (16, 0.0),
    }
    for name, (size, pad) in targets.items():
        img = draw_radar(size, pad)
        img.save(OUT / name)
        print(f"  {name:<26} {size}x{size}")

    # .ico 给老浏览器兜底（Pillow 能直接写 ico）
    draw_radar(48).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    print(f"  {'favicon.ico':<26} 16/32/48")
    print(f"\n写入 {OUT}")


if __name__ == "__main__":
    main()
