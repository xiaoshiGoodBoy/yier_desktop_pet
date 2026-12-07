from collections import deque
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

SOURCE = Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-1344a1f0-9757-4f8a-9373-69c8c3c395db.png")
OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/assets/bear_parts_v1"


def polygon_mask(size, points, blur=1.0):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(blur)) if blur else mask


def ellipse_mask(size, box, blur=1.0):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).ellipse(box, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(blur)) if blur else mask


def remove_border_background(image):
    """Remove only light neutral pixels connected to a canvas border."""
    rgb = image.convert("RGB")
    width, height = rgb.size
    pixels = rgb.load()
    outside = Image.new("L", rgb.size, 0)
    outside_pixels = outside.load()
    queue = deque()

    def background_like(x, y):
        r, g, b = pixels[x, y]
        return min(r, g, b) >= 226 and max(r, g, b) - min(r, g, b) <= 22

    for x in range(width):
        if background_like(x, 0): queue.append((x, 0))
        if background_like(x, height - 1): queue.append((x, height - 1))
    for y in range(height):
        if background_like(0, y): queue.append((0, y))
        if background_like(width - 1, y): queue.append((width - 1, y))

    while queue:
        x, y = queue.popleft()
        if outside_pixels[x, y] or not background_like(x, y):
            continue
        outside_pixels[x, y] = 255
        if x: queue.append((x - 1, y))
        if x + 1 < width: queue.append((x + 1, y))
        if y: queue.append((x, y - 1))
        if y + 1 < height: queue.append((x, y + 1))

    alpha = ImageOps.invert(outside).filter(ImageFilter.GaussianBlur(.45))
    result = image.convert("RGBA")
    result.putalpha(alpha)
    return result


def color_mask(image, predicate, region=None, blur=.7):
    width, height = image.size
    x0, y0, x1, y1 = region or (0, 0, width, height)
    rgb = image.convert("RGB")
    data = rgb.load()
    mask = Image.new("L", image.size, 0)
    target = mask.load()
    for y in range(y0, y1):
        for x in range(x0, x1):
            if predicate(*data[x, y]):
                target[x, y] = 255
    return mask.filter(ImageFilter.GaussianBlur(blur))


def save_layer(source, name, mask):
    layer = source.copy()
    layer.putalpha(ImageChops.multiply(source.getchannel("A"), mask))
    layer.save(OUTPUT / f"{name}.png")
    return layer


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    source = remove_border_background(Image.open(SOURCE))
    size = source.size
    source.save(OUTPUT / "00_full_bear_transparent.png")

    # The masks intentionally overlap slightly at joints. That overlap prevents
    # transparent seams when the parts are rotated by a 2D animation rig.
    head = polygon_mask(size, [(45, 65), (972, 70), (1008, 690), (905, 858), (690, 900), (305, 892), (72, 810), (24, 620)], 1.2)
    body = polygon_mask(size, [(180, 820), (840, 820), (910, 1080), (805, 1325), (225, 1325), (115, 1070)], 1.2)
    body_core = polygon_mask(size, [(205, 815), (820, 815), (838, 1040), (805, 1215), (770, 1340), (640, 1360), (585, 1245), (440, 1245), (380, 1355), (252, 1340), (205, 1210), (185, 1040)], 1.2)
    left_arm = polygon_mask(size, [(181, 867), (267, 849), (311, 890), (306, 1048), (223, 1080), (151, 1020), (136, 924)], 1.0)
    right_arm = polygon_mask(size, [(748, 880), (803, 850), (866, 872), (925, 932), (906, 1027), (835, 1085), (742, 1042)], 1.0)
    left_leg = polygon_mask(size, [(213, 1110), (445, 1120), (448, 1298), (380, 1355), (254, 1340), (204, 1260)], 1.0)
    right_leg = polygon_mask(size, [(585, 1120), (818, 1110), (824, 1260), (775, 1345), (645, 1358), (580, 1298)], 1.0)
    shadow = ellipse_mask(size, (211, 1270, 835, 1415), 2.0)

    brown = lambda r, g, b: r > 55 and r < 155 and g > 22 and g < 100 and b > 12 and b < 85 and r > g * 1.25
    pink = lambda r, g, b: r > 210 and g > 120 and g < 220 and b > 110 and b < 205 and r > g
    left_eye = color_mask(source, brown, (130, 530, 275, 680))
    right_eye = color_mask(source, brown, (485, 530, 635, 680))
    mouth = color_mask(source, brown, (300, 595, 455, 690))
    left_cheek = color_mask(source, pink, (35, 620, 195, 825))
    right_cheek = color_mask(source, pink, (580, 625, 785, 835))
    bow = color_mask(source, brown, (300, 820, 515, 1015))
    left_ear = color_mask(source, brown, (65, 75, 290, 295))
    right_ear = color_mask(source, brown, (750, 80, 990, 330))

    layers = [
        ("01_head", head), ("02_body", body), ("02b_body_core", body_core),
        ("03_left_arm", left_arm), ("04_right_arm", right_arm),
        ("05_left_leg", left_leg), ("06_right_leg", right_leg),
        ("07_left_ear", left_ear), ("08_right_ear", right_ear),
        ("09_left_eye", left_eye), ("10_right_eye", right_eye),
        ("11_left_cheek", left_cheek), ("12_right_cheek", right_cheek),
        ("13_mouth", mouth), ("14_bow", bow), ("15_shadow", shadow),
    ]
    rendered = [(name, save_layer(source, name, mask)) for name, mask in layers]

    thumb_w, thumb_h = 230, 270
    sheet = Image.new("RGBA", (thumb_w * 4, thumb_h * 4), (246, 242, 239, 255))
    draw = ImageDraw.Draw(sheet)
    for index, (name, layer) in enumerate(rendered):
        bbox = layer.getbbox()
        if bbox:
            crop = layer.crop(bbox)
            crop.thumbnail((190, 210), Image.Resampling.LANCZOS)
            x = (index % 4) * thumb_w + (thumb_w - crop.width) // 2
            y = (index // 4) * thumb_h + 12 + (210 - crop.height) // 2
            sheet.alpha_composite(crop, (x, y))
        draw.text(((index % 4) * thumb_w + 12, (index // 4) * thumb_h + 232), name, fill=(85, 55, 48, 255))
    sheet.convert("RGB").save(OUTPUT / "parts_preview.jpg", quality=92)

    (OUTPUT / "README.md").write_text("""# 小熊拆分素材 v1\n\n- 所有 PNG 均保持原图 1026×1444 画布和原始坐标。\n- `00_full_bear_transparent.png` 是去除背景后的完整角色。\n- 头、身体、手、腿使用轮廓蒙版提取，关节处保留少量重叠。\n- 五官、脸颊、耳朵、领结按颜色与区域提取。\n- 这是单图自动拆分初版；手臂后的身体、腿部根部等遮挡区域仍需补画后才能进行大幅度动作。\n""", encoding="utf-8")


if __name__ == "__main__":
    main()
