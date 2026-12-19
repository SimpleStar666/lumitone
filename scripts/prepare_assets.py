"""维护者脚本：把 .work/raw 下的原始素材压缩并派生为仓库内资源（原始素材不入库）。
用法：python scripts/prepare_assets.py（需要 Pillow；先准备 .work/raw/*.jpg 与 icon.png）
"""
from PIL import Image, ImageOps, ImageFilter, ImageDraw
from pathlib import Path
root = Path(__file__).resolve().parent.parent
raw = root / ".work" / "raw"
web = root / "apps" / "web" / "public"
def save_jpg(src, dst, size=None, quality=88):
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    if size: im.thumbnail(size, Image.LANCZOS)
    im.save(dst, "JPEG", quality=quality, optimize=True, progressive=True)
    print(dst.name, im.size, dst.stat().st_size // 1024, "KB")
# samples
save_jpg(raw/"portrait.jpg", web/"samples"/"portrait.jpg", (1200,1600), 88)
save_jpg(raw/"mountain.jpg", web/"samples"/"mountain.jpg", (1600,1200), 88)
save_jpg(raw/"night.jpg", web/"samples"/"night.jpg", (1600,1200), 88)
save_jpg(raw/"coffee.jpg", web/"samples"/"coffee.jpg", (1600,1200), 88)
save_jpg(raw/"ref-seaside.jpg", web/"refs"/"seaside.jpg", (1200,900), 86)
save_jpg(raw/"ref-forest.jpg", web/"refs"/"forest.jpg", (1200,900), 86)
# icon assets
icon = Image.open(raw/"icon.png").convert("RGBA")
# crop tiny transparent border and resize square
icon = icon.resize((1024,1024), Image.LANCZOS)
icon.save(web/"brand"/"icon.png", optimize=True)
for s in (512, 192, 180, 32):
    icon.resize((s,s), Image.LANCZOS).save(web/"brand"/f"icon-{s}.png", optimize=True)
# windows ico
icon.save(root/"apps"/"desktop"/"build"/"icon.ico", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
# android mipmaps
dens = {"mdpi":48,"hdpi":72,"xhdpi":96,"xxhdpi":144,"xxxhdpi":192}
res = root/"android"/"app"/"src"/"main"/"res"
for d,s in dens.items():
    p = res/f"mipmap-{d}"; p.mkdir(parents=True, exist_ok=True)
    icon.resize((s,s), Image.LANCZOS).save(p/"ic_launcher.png", optimize=True)
    # round icon mask
    r = icon.resize((s,s), Image.LANCZOS)
    mask = Image.new("L",(s,s),0); ImageDraw.Draw(mask).ellipse((0,0,s-1,s-1), fill=255)
    out = Image.new("RGBA",(s,s),(0,0,0,0)); out.paste(r,(0,0),mask)
    out.save(p/"ic_launcher_round.png", optimize=True)
# Android 8+ 自适应图标前景：108dp 画布，图标内容居中占 66dp 安全区
fg_dens = {"mdpi":108,"hdpi":162,"xhdpi":216,"xxhdpi":324,"xxxhdpi":432}
fg_content = icon.resize((660, 660), Image.LANCZOS)
fg = Image.new("RGBA", (1080, 1080), (0, 0, 0, 0))
fg.alpha_composite(fg_content, ((1080 - 660) // 2, (1080 - 660) // 2))
for d, s in fg_dens.items():
    p = res/f"mipmap-{d}"; p.mkdir(parents=True, exist_ok=True)
    fg.resize((s, s), Image.LANCZOS).save(p/"ic_launcher_foreground.png", optimize=True)
print("assets done")
