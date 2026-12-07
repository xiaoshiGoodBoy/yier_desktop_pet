from pathlib import Path
from PIL import Image, ImageSequence

source = Path("/var/folders/wk/lk7f3r_52119dd6j87p8px3r0000gn/T/codex-clipboard-44c9382d-a6bb-4020-a915-a0956309c387.gif")
output = Path(__file__).resolve().parents[1] / "frontend/public/assets/bear_play_v2"
output.mkdir(parents=True, exist_ok=True)
image = Image.open(source)
durations = []
frames = []
for index, frame in enumerate(ImageSequence.Iterator(image)):
    rgba = frame.convert("RGBA")
    rgba.save(output / f"frame-{index + 1:02d}.png", optimize=True)
    frames.append(rgba)
    durations.append(frame.info.get("duration", image.info.get("duration", 90)))
strip = Image.new("RGBA", (image.width * len(frames), image.height), (0, 0, 0, 0))
for index, frame in enumerate(frames):
    strip.alpha_composite(frame, (index * image.width, 0))
strip.save(output / "spritesheet.png", optimize=True)
frames[0].save(output / "play.png", save_all=True, append_images=frames[1:], duration=durations, loop=0, disposal=2, optimize=False)
(output / "animation.json").write_text(__import__('json').dumps({
    "frameWidth": image.width, "frameHeight": image.height, "frames": len(frames),
    "fps": 1000 / (sum(durations) / len(durations)), "durations": durations,
    "loop": False, "file": "/assets/bear_play_v2/spritesheet.png"
}, ensure_ascii=False, indent=2), encoding="utf-8")
