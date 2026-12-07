"""Create a new 2D Horror video project.

python new_project.py horror <project_dir>
python new_project.py dread <project_dir> [--preset haunted-school-tv|doctor-clipboard|office-night|motel-tv|ten-second]   (v0.14 DreadRules scene-only mode)

Copies the kit (three.js engine, set-dressing library, example story), the shared tools (tts, words, captions, srt, thumbnails,
contact sheets, scene_audit) and the audio engine (dsp, instruments, horror_sounds, mix) into the project, and makes the work/out/thumb/stills folders.
Afterwards run `npm install` inside the project (see the skill for the browser step).
"""
import shutil
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
PLUGIN = TOOLS.parent
KITS = {"horror": PLUGIN / "skills" / "2d-horror-animation" / "kit", "dread": PLUGIN / "skills" / "2d-horror-animation" / "kit"}
SHARED = ["tts.py", "words.py", "captions.py", "srt.py", "thumbnail.mjs", "sheet.py", "align.py", "scene_audit.mjs", "dreadrules.mjs", "dread_audio.py"]
AUDIO = ["dsp.py", "instruments.py", "horror_sounds.py", "mix.py"]


def main():
    args = [a for a in sys.argv[1:]]
    preset = None
    if "--preset" in args:
        i = args.index("--preset"); preset = args[i + 1] if i + 1 < len(args) else None; del args[i:i + 2]
    sys.argv = [sys.argv[0]] + args
    if len(sys.argv) != 3 or sys.argv[1] not in KITS:
        print(__doc__)
        sys.exit(2)
    kit, dest = KITS[sys.argv[1]], Path(sys.argv[2]).resolve()
    if not kit.is_dir():
        have = [k for k, v in KITS.items() if v.is_dir()]
        print(f"This plugin doesn't include the '{sys.argv[1]}' style (it has: {', '.join(have)}). Install that style's plugin first.")
        sys.exit(1)
    if dest.exists() and any(dest.iterdir()):
        print(f"{dest} already exists and is not empty. Pick a new folder name.")
        sys.exit(1)
    shutil.copytree(kit, dest, dirs_exist_ok=True, ignore=shutil.ignore_patterns("node_modules", "__pycache__"))
    (dest / "tools").mkdir(exist_ok=True)
    for f in SHARED:
        shutil.copy2(TOOLS / f, dest / "tools" / f)
    (dest / "audio").mkdir(exist_ok=True)
    for f in AUDIO:
        shutil.copy2(TOOLS / f, dest / "audio" / f)
    for d in ["work", "out", "thumb", "stills"]:
        (dest / d).mkdir(exist_ok=True)
    if sys.argv[1] == "dread":
        # DreadRules mode: the project renders dreadstory.js + dreadset.js from web/plan.js by default (the Night Desk example stays available with ?story=example)
        mj = dest / "web" / "main.js"
        mj.write_text(mj.read_text().replace("get('story') === 'dread'", "get('story') !== 'example'"))
        import subprocess
        if preset:
            r = subprocess.run(["node", str(dest / "tools" / "dreadrules.mjs"), "--preset", preset, "--project", str(dest)], capture_output=True, text=True)
            print(r.stdout.strip() or r.stderr.strip())
        print("Edit rules / setting with: node tools/dreadrules.mjs --setting school --rules rules.txt --duration 30 --project .   then: node render.mjs frames \"0-<N-1>\"   and: python tools/dread_audio.py work/plan.json audio/mix.wav")
    print(f"Created {sys.argv[1]} project at {dest}")
    print("Next: cd into it and run `npm install`.")


if __name__ == "__main__":
    main()
