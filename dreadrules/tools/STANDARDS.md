# Finishing standards (2D Horror)

Every video from this plugin ends the same way unless the user asks for something else.

## Voice and timing
- Never edit or re-time the voice. The picture follows the voice.
- **Voiceover file given:** `python -I tools/words.py voice.mp3 work/words.json` (add `tl`, `es`, `auto`, ... for other languages). If the user also gave the script, correct misheard words in `work/words.json` against it (keep the times).
- **Script only:** `python tools/tts.py script.txt voice.mp3 --words work/words.json` makes a free Microsoft Edge neural voice (default Andrew, `--voice en-US-AvaNeural` etc. for others, `--rate -5%` for slower). It writes the exact word timings, so Whisper isn't needed. Read `voice_spoken.txt` and fix anything TTS would misread (abbreviations, units, URLs), then re-run. Send the mp3 to the user straight away.
- Total frames = round(duration x 30). Everything runs at 30 fps.

## Sound: voice first
- Write the music + SFX cue sheet in `audio/audio.py` (it has a worked horror example; keep the synths in `horror_sounds.py`, rewrite the cues for the new story). It writes `music.wav` and `sfx.wav`. Horror sound rules: one low bed under everything, silence is an instrument, hits only on story beats, duck the music to nothing ~14 frames BEFORE a scare then hit, never more than three SFX at once.
- Convert the voice first: `ffmpeg -y -i voice.mp3 -ar 48000 -ac 2 audio/voice48.wav`, then inside `audio/`: `python audio.py` and `python mix.py voice48.wav music.wav sfx.wav`.
- `mix.py` sets the music bed at -16 dB under the voice with a dip at 1-4 kHz, ducks it about 5 dB more while the voice talks, keeps SFX at -11 dB with peaks below the voice, and finishes at -14 LUFS with a -1 dBFS limiter. Check the printed levels. If the user says the voice is hard to hear, lower `MUSIC` (0.12) and `DUCK` (-7).
- Lock the picture timing before the sound. Any timing change means re-running audio.py and mix.py.

## Captions
- **9:16 Shorts / Reels:** burn in word-highlight captions: `python tools/captions.py work/words.json work/captions.ass`, then add `-vf "subtitles=work/captions.ass"` to the final ffmpeg encode (run ffmpeg from the project folder so the relative path works). 1-3 words per chunk, uppercase Arial Black, the spoken word turns yellow.
- **16:9 long-form:** no burned captions. Make `out/subtitles_en.srt` with `python -I tools/srt.py work/words.json out/subtitles_en.srt` for YouTube's CC upload.

## Thumbnails: always two
- Make two curiosity thumbnails, A and B, and recommend one. 1080x1920 for Shorts, 1280x720 (or 1920x1080) for long-form.
- Background: a story frame with an expressive face or the mystery object and empty space for text.
- Text: 2-4 huge words that open a question and don't repeat the title (e.g. "THIS WAS / MEDICINE?!"). A white line plus a bigger yellow `#FFD21F` line. Keep text in the top quarter on Shorts and everything important above the bottom 20 % (the Shorts UI covers it).
- Tool: `node tools/thumbnail.mjs thumb/thumb_a.json` (spec: `bg`, `out`, `lines[]`, optional `ring`, `arrow`, `badge`; see the example spec in the kit). Horror thumbnails: the threat half-seen in the dark with glowing eyes, or one rule with a word crossed out; 2-4 words, e.g. "DON'T LOOK / AT THE DOOR". Shoot them with `work/thumbframes.mjs` (it hides the rule-card overlay).

## Post text
- Finish with copy-ready **title + description/caption + hashtags** in chat and in `out/post_text.txt`. No emojis. Long-form also gets chapters (timestamps) in the description.

## Rendering on a home PC
- Render in the foreground and keep the PC awake: a sleeping PC freezes the render. On Windows, tell the user to set Sleep to "Never" while rendering, or ask for keep-awake if the app offers it.
- Send a stills contact sheet before the long render (`python tools/sheet.py <stills_dir> <sheet.jpg>`), then QA the final video with a contact sheet of about 12 frames.
- Keep the previous version as `*_v1.mp4` when re-rendering.

## Detail gate (before any long render)
- `node tools/scene_audit.mjs` must report every shot as pass. It renders each shot without characters and checks visible objects, distinct prop kinds, decals, lights, flat untextured areas and black voids against the shot's tier. Fix the set, not the thresholds. See `skills/2d-horror-animation/references/SCENE-DETAIL.md`.

## Content rules
- Horror is suggestion, not gore: no graphic injury, no real-world violence against real people, nothing that depicts or instructs self-harm, nothing sexual involving minors. Keep it ad-friendly: the scare is the unseen, the shadow, the wrong detail.
- Stories, characters and shots are original. Never recreate another creator's video, characters or branding.
- No real living people as cartoon characters, no brand logos or mascots.
- If the video presents something as true, check the key facts with a web search and tell the user about anything that's off.
