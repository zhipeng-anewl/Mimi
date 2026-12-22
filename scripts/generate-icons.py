"""Generate CSS icon classes from official WeUI icons plus Tabler outline icons.

WeUI ships its icons as inline SVG strings inside `icon.js`; Tabler ships single
SVG files. Both are converted to base64 `data:` URIs and emitted as CSS mask
classes so颜色可以跟着 `color`（currentColor）走，避免组件化图标只能传死值。

Sources and licenses:
- WeUI (weui-miniprogram) — MIT
- Tabler Icons (@tabler/icons) — MIT

Usage (requires network):

    python scripts/generate-icons.py

Output: miniprogram/styles/icons.wxss（被 app.wxss 通过 @import 引用）。
新增图标时把名字加进 ICONS 或 TABLER_ICONS，重新运行即可。
"""

from __future__ import annotations

import base64
import re
import urllib.request
from pathlib import Path

WEUI_VERSION = "1.5.6"
TABLER_VERSION = "3.31.0"

WEUI_ICON_JS_URL = (
    f"https://unpkg.com/weui-miniprogram@{WEUI_VERSION}/miniprogram_dist/icon/icon.js"
)
TABLER_ICON_URL = (
    "https://unpkg.com/@tabler/icons@" + TABLER_VERSION + "/icons/outline/{name}.svg"
)

# WeUI 图标（官方设计体系，与微信视觉一致）
ICONS = [
    "note",      # 订单/单据
    "location",  # 地址
    "me",        # 个人
    "search",    # 搜索
    "time",      # 时间/出餐
    "done",      # 完成
    "error",     # 失败/取消
    "refresh",   # 重新加载
    "arrow",     # 右箭头
]

# Tabler 图标：类名 -> Tabler 图标名。用于 WeUI 缺失的形象化图形。
TABLER_ICONS = {
    "store": "building-store",  # 商家/店铺
    "motorbike": "motorbike",   # 配送员骑电动车
}

OUT_PATH = (
    Path(__file__).resolve().parent.parent
    / "miniprogram"
    / "styles"
    / "icons.wxss"
)

HEADER = """/* 图标：WeUI 官方图标集 {weui} 与 Tabler Icons {tabler}（均为 MIT）。
 * 由 scripts/generate-icons.py 生成，请勿手工编辑；
 * 采用 CSS mask + currentColor，颜色跟随父元素 color。
 */
"""

BASE_RULES = [
    ".mi {",
    "  display: inline-block;",
    "  width: 40rpx;",
    "  height: 40rpx;",
    "  background-color: currentColor;",
    "  -webkit-mask-repeat: no-repeat;",
    "  mask-repeat: no-repeat;",
    "  -webkit-mask-position: center;",
    "  mask-position: center;",
    "  -webkit-mask-size: contain;",
    "  mask-size: contain;",
    "}",
    "",
    ".mi--sm { width: 32rpx; height: 32rpx; }",
    ".mi--lg { width: 48rpx; height: 48rpx; }",
    ".mi--xl { width: 56rpx; height: 56rpx; }",
    "",
    "/* 颜色修饰：默认继承父元素 color */",
    ".mi--brand { color: var(--mimi-brand-strong); }",
    ".mi--muted { color: var(--mimi-text-secondary); }",
    "",
]


def fetch_text(url: str) -> str:
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read().decode("utf-8", "replace")


def extract_weui_outline(js: str, name: str) -> str | None:
    pattern = r'(?:"%s"|%s)\s*:\s*\{\s*outline\s*:\s*' % (
        re.escape(name),
        re.escape(name),
    )
    match = re.search(pattern, js)

    if match is None:
        return None

    start = match.end()

    if js[start] != "'":
        return None

    end = js.index("'", start + 1)
    return js[start + 1 : end]


def to_class(name: str, svg: str) -> str:
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    data_uri = f"data:image/svg+xml;base64,{encoded}"
    return (
        f'.mi-{name} {{ -webkit-mask-image: url("{data_uri}"); '
        f'mask-image: url("{data_uri}"); }}'
    )


def main() -> None:
    weui_js = fetch_text(WEUI_ICON_JS_URL)
    lines = [HEADER.format(weui=WEUI_VERSION, tabler=TABLER_VERSION).rstrip("\n"), ""]
    lines.extend(BASE_RULES)
    missing: list[str] = []

    for name in ICONS:
        svg = extract_weui_outline(weui_js, name)

        if svg is None:
            missing.append(f"weui:{name}")
            continue

        lines.append(to_class(name, svg))

    for class_name, tabler_name in TABLER_ICONS.items():
        try:
            svg = fetch_text(TABLER_ICON_URL.format(name=tabler_name))
        except Exception:  # noqa: BLE001 - 缺图时统一报错
            missing.append(f"tabler:{tabler_name}")
            continue

        # mask 只取 alpha，描边必须是可见色；Tabler 默认用 currentColor
        svg = svg.replace("currentColor", "#000000")
        svg = re.sub(r'\s+class="[^"]*"', "", svg)
        lines.append(to_class(class_name, svg))

    if missing:
        raise SystemExit(f"以下图标获取失败: {missing}")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    with open(OUT_PATH, "w", encoding="utf-8", newline="\n") as handle:
        handle.write("\n".join(lines) + "\n")

    total = len(ICONS) + len(TABLER_ICONS)
    print(f"wrote {OUT_PATH} ({OUT_PATH.stat().st_size} bytes, {total} icons)")


if __name__ == "__main__":
    main()
