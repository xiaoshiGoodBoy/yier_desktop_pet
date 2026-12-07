from collections import deque
from pathlib import Path
import json
from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "frontend/public/assets/bear_pet_v1"
FRAME = 240
SOURCES = [
    Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-78d8cd3c-be7e-4f36-9ad7-e430b2bc9cb2.png"),
    Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-39815a50-f886-4d23-8fac-d547d2f8f5bd.png"),
]

def remove_bg(image):
    rgb = image.convert("RGB"); w, h = rgb.size; px = rgb.load()
    outside = Image.new("L", rgb.size, 0); marked = outside.load(); q = deque()
    def bg(x, y):
        r, g, b = px[x, y]
        return min(r, g, b) >= 235 and max(r, g, b) - min(r, g, b) <= 14
    for x in range(w): q.extend(((x, 0), (x, h - 1)))
    for y in range(h): q.extend(((0, y), (w - 1, y)))
    while q:
        x, y = q.popleft()
        if marked[x, y] or not bg(x, y): continue
        marked[x, y] = 255
        if x: q.append((x - 1, y))
        if x + 1 < w: q.append((x + 1, y))
        if y: q.append((x, y - 1))
        if y + 1 < h: q.append((x, y + 1))
    out = image.convert("RGBA"); out.putalpha(ImageChops.invert(outside).filter(ImageFilter.GaussianBlur(.45))); return out

def normalize(image):
    crop = image.crop(image.getbbox()); height = 214; width = round(crop.width * height / crop.height)
    crop = crop.resize((width, height), Image.Resampling.LANCZOS)
    frame = Image.new("RGBA", (FRAME, FRAME), (0, 0, 0, 0)); frame.alpha_composite(crop, ((FRAME - width) // 2, 230 - height)); return frame

def main():
    OUTPUT.mkdir(parents=True, exist_ok=True); poses = [normalize(remove_bg(Image.open(p))) for p in SOURCES]
    for i, pose in enumerate(poses, 1): pose.save(OUTPUT / f"pose-{i}.png", optimize=True)
    frames = [poses[0], poses[0], poses[1], poses[1], poses[1], poses[0], poses[0]]
    strip = Image.new("RGBA", (FRAME * len(frames), FRAME), (0, 0, 0, 0))
    for i, frame in enumerate(frames): strip.alpha_composite(frame, (i * FRAME, 0))
    strip.save(OUTPUT / "pet-spritesheet.png", optimize=True)
    (OUTPUT / "animation.json").write_text(json.dumps({"frameWidth": FRAME, "frameHeight": FRAME, "frames": len(frames), "fps": 8, "loop": False, "file": "/assets/bear_pet_v1/pet-spritesheet.png"}, indent=2), encoding="utf-8")

if __name__ == "__main__": main()
