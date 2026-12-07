import json
import math
from collections import deque
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "frontend/public/assets/bear_animation_v2"
FRAME = 240
SOURCES = {
    "idle": ROOT / "frontend/public/assets/bear_parts_v1/00_full_bear_transparent.png",
    "sit": Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-5978971d-d831-4143-ac7c-e97fbb4f3abc.png"),
    "wave": Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-f81f7f4f-9d3f-4c7f-8d7a-d3c0dcb91982.png"),
    "ready": Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-08adcb3e-20de-4ad1-be07-8bf101e5f2d8.png"),
    "eat": Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-533af1a1-d8f8-4746-8266-c40a876b8381.png"),
    "jump": Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-62f6e8a8-420c-409a-9093-56b7159d3442.png"),
}


def remove_background(image):
    rgba = image.convert("RGBA")
    rgb = rgba.convert("RGB")
    width, height = rgb.size
    pixels = rgb.load()
    outside = Image.new("L", rgb.size, 0)
    marked = outside.load()
    queue = deque()

    def background_like(x, y):
        r, g, b = pixels[x, y]
        return min(r, g, b) >= 210 and max(r, g, b) - min(r, g, b) <= 30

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
    alpha = ImageChops.invert(outside).filter(ImageFilter.GaussianBlur(.55))
    # Watermark is isolated in the bottom-right corner, outside the character.
    watermark = Image.new("L", rgba.size, 255)
    watermark.paste(0, (1040, 1710, width, height))
    rgba.putalpha(ImageChops.multiply(alpha, watermark))
    return rgba


def normalize(image, height=216, baseline=232):
    crop = image.crop(image.getbbox())
    width = round(crop.width * height / crop.height)
    crop = crop.resize((width, height), Image.Resampling.LANCZOS)
    frame = Image.new("RGBA", (FRAME, FRAME), (0, 0, 0, 0))
    frame.alpha_composite(crop, ((FRAME - width) // 2, baseline - height))
    return frame


def transform(source, sx=1, sy=1, x=0, y=0, rotate=0):
    crop = source.crop(source.getbbox())
    crop = crop.resize((max(1, round(crop.width * sx)), max(1, round(crop.height * sy))), Image.Resampling.LANCZOS)
    if rotate: crop = crop.rotate(rotate, Image.Resampling.BICUBIC, expand=True)
    frame = Image.new("RGBA", (FRAME, FRAME), (0, 0, 0, 0))
    frame.alpha_composite(crop, (round((FRAME - crop.width) / 2 + x), round(232 - crop.height + y)))
    return frame


def transition(first, second, count, bounce=.02):
    frames = []
    for index in range(count):
        t = index / (count - 1)
        pulse = math.sin(t * math.pi)
        # Hide the pose change at maximum anticipation. Three short blended
        # frames prevent a pop, while the squash keeps double outlines subtle.
        if t < .42:
            pose = first
        elif t > .58:
            pose = second
        else:
            mix = (t - .42) / .16
            mix = mix * mix * (3 - 2 * mix)
            pose = Image.blend(first, second, mix)
        frames.append(transform(pose, 1 + pulse * (bounce + .012), 1 - pulse * (bounce + .09), y=pulse * 7))
    return frames


def breathe(source, count, amount=1):
    frames = []
    for index in range(count):
        phase = math.sin(index / count * math.tau)
        frames.append(transform(source, 1 + phase * .003, 1 - phase * .006, y=phase * amount))
    return frames


def prepare_poses():
    poses = {}
    pose_dir = OUTPUT / "poses"
    pose_dir.mkdir(parents=True, exist_ok=True)
    for name, path in SOURCES.items():
        source = Image.open(path).convert("RGBA")
        if name != "idle": source = remove_background(source)
        poses[name] = normalize(source)
        poses[name].save(pose_dir / f"{name}.png", optimize=True)
    return poses


def build_sequences(p):
    play = transition(p["idle"], p["wave"], 12)
    play += [transform(p["wave"], y=-math.sin(i / 9 * math.pi) * 4, rotate=-math.sin(i / 9 * math.pi) * 1.7) for i in range(1, 9)]
    play += transition(p["wave"], p["jump"], 12)
    play += [transform(p["jump"], 1.015, 1.015, y=-math.sin(i / 8 * math.pi) * 9) for i in range(1, 8)]
    play += transition(p["jump"], p["idle"], 12)

    feed = transition(p["idle"], p["ready"], 12, .015)
    feed += [transform(p["ready"], 1 + math.sin(i / 6 * math.pi) * .004, 1 - math.sin(i / 6 * math.pi) * .006) for i in range(1, 6)]
    feed += transition(p["ready"], p["eat"], 12, .012)
    feed += [transform(p["eat"], 1 + math.sin(i * math.pi / 2) * .008, 1 - abs(math.sin(i * math.pi / 2)) * .012, y=abs(math.sin(i * math.pi / 2)) * 2) for i in range(10)]
    feed += transition(p["eat"], p["idle"], 14, .018)
    return {
        "idle": breathe(p["idle"], 24, 1.1),
        "sit": transition(p["idle"], p["sit"], 18, .025),
        "sitting": breathe(p["sit"], 24, .65),
        "stand": transition(p["sit"], p["idle"], 18, .02),
        "play": play,
        "feed": feed,
    }


def save_strip(path, frames):
    strip = Image.new("RGBA", (FRAME * len(frames), FRAME), (0, 0, 0, 0))
    for index, frame in enumerate(frames): strip.alpha_composite(frame, (index * FRAME, 0))
    strip.save(path, optimize=True)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    sequences = build_sequences(prepare_poses())
    fps = {"idle": 24, "sit": 24, "sitting": 24, "stand": 24, "play": 20, "feed": 20, "pet": 8}
    loops = {"idle": True, "sit": False, "sitting": True, "stand": False, "play": False, "feed": False, "pet": False}
    metadata = {"frameWidth": FRAME, "frameHeight": FRAME, "sequences": {}}
    for name, frames in sequences.items():
        save_strip(OUTPUT / f"{name}.png", frames)
        metadata["sequences"][name] = {"file": f"/assets/bear_animation_v2/{name}.png", "frames": len(frames), "fps": fps[name], "loop": loops[name]}
    (OUTPUT / "animation.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__": main()
