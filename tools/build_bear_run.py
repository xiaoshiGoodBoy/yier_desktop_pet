import json
import math
from collections import deque
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "frontend/public/assets/bear_run_v1"
FRAME = 240
SOURCES = [
    Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-deb6d532-fd03-44d5-8400-db8a93220f1b.png"),
    Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-9bb67cf5-d6ee-40de-a57c-5592b0e1e840.png"),
    Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-3d1970fb-ba00-4f3e-b6fb-a1f9e96cf4fb.png"),
]


def remove_background(image):
    rgb = image.convert("RGB")
    width, height = rgb.size
    pixels = rgb.load()
    outside = Image.new("L", rgb.size, 0)
    marked = outside.load()
    queue = deque()

    def background_like(x, y):
        r, g, b = pixels[x, y]
        return min(r, g, b) >= 235 and max(r, g, b) - min(r, g, b) <= 14

    for x in range(width): queue.extend(((x, 0), (x, height - 1)))
    for y in range(height): queue.extend(((0, y), (width - 1, y)))
    while queue:
        x, y = queue.popleft()
        if marked[x, y] or not background_like(x, y): continue
        marked[x, y] = 255
        if x: queue.append((x - 1, y))
        if x + 1 < width: queue.append((x + 1, y))
        if y: queue.append((x, y - 1))
        if y + 1 < height: queue.append((x, y + 1))
    alpha = ImageChops.invert(outside).filter(ImageFilter.GaussianBlur(.45))
    rgba = image.convert("RGBA")
    rgba.putalpha(alpha)
    return rgba


def normalize(image, height=214, baseline=230):
    crop = image.crop(image.getbbox())
    width = round(crop.width * height / crop.height)
    crop = crop.resize((width, height), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (FRAME, FRAME), (0, 0, 0, 0))
    canvas.alpha_composite(crop, ((FRAME - width) // 2, baseline - height))
    return canvas


def transform(source, sx=1, sy=1, x=0, y=0, rotate=0):
    crop = source.crop(source.getbbox())
    crop = crop.resize((max(1, round(crop.width * sx)), max(1, round(crop.height * sy))), Image.Resampling.LANCZOS)
    if rotate: crop = crop.rotate(rotate, Image.Resampling.BICUBIC, expand=True)
    canvas = Image.new("RGBA", (FRAME, FRAME), (0, 0, 0, 0))
    canvas.alpha_composite(crop, (round((FRAME - crop.width) / 2 + x), round(230 - crop.height + y)))
    return canvas


def build_frames(poses):
    left, land, right = poses
    # Never blend two silhouettes. Each pose stays whole while scale, lift and
    # rotation provide anticipation and landing; pose changes happen on the
    # most compressed contact frame where they are least noticeable.
    return [
        transform(left, 1.008, .992, x=-1, y=1, rotate=-.4),
        transform(left, .995, 1.012, x=-2, y=-3, rotate=-.9),
        transform(left, .99, 1.022, x=-1, y=-6, rotate=-1.1),
        transform(left, 1.002, 1.004, x=0, y=-2, rotate=-.3),
        transform(land, 1.022, .974, x=0, y=3),
        transform(land, 1.01, .988, x=1, y=1),
        transform(right, 1.004, 1.002, x=1, y=-1, rotate=.3),
        transform(right, .99, 1.022, x=1, y=-6, rotate=1.1),
        transform(right, .995, 1.012, x=2, y=-3, rotate=.9),
        transform(right, 1.008, .992, x=1, y=1, rotate=.4),
        transform(land, 1.022, .974, x=0, y=3),
        transform(land, 1.01, .988, x=-1, y=1),
    ]


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    pose_dir = OUTPUT / "poses"
    pose_dir.mkdir(exist_ok=True)
    poses = []
    for index, path in enumerate(SOURCES, 1):
        pose = normalize(remove_background(Image.open(path)))
        pose.save(pose_dir / f"run_{index}.png", optimize=True)
        poses.append(pose)
    frames = build_frames(poses)

    strip = Image.new("RGBA", (FRAME * len(frames), FRAME), (0, 0, 0, 0))
    for index, frame in enumerate(frames): strip.alpha_composite(frame, (index * FRAME, 0))
    strip.save(OUTPUT / "run-spritesheet.png", optimize=True)

    duration = 50  # 20 FPS
    frames[0].save(OUTPUT / "run.gif", save_all=True, append_images=frames[1:], duration=duration, loop=0, disposal=2, transparency=0, optimize=False)
    frames[0].save(OUTPUT / "run.png", save_all=True, append_images=frames[1:], duration=duration, loop=0, disposal=2, optimize=True)
    metadata = {"frameWidth": FRAME, "frameHeight": FRAME, "frames": len(frames), "fps": 20, "loop": True, "file": "/assets/bear_run_v1/run-spritesheet.png"}
    (OUTPUT / "run.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__": main()
