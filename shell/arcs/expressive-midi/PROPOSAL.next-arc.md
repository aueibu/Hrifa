# Proposal: the next expressive-midi arc (M4, 2026-12-09)

Orchestrator document. Four choices for the human, each with one recommendation and an example where the options differ. Background: `HANDOFF.md` roadmap (Stages 2 to 5), `SCENARIOS.rules.md` (the `tuned` baseline), licenses checked 2026-12-09 from each dataset's own page (table below).

## What this arc found that changes the roadmap

- The rule voice splitter is right on 97.6 % of 76,599 chorale notes; most of the 473 wrong-voice notes are real crossings. A trained voice separator (roadmap Stage 2) has little left to win.
- A phrase-end model (the other Stage 2 idea; our rules find phrases from fermatas, which most music lacks) would train on Essen, the only large corpus with marked phrases. Essen's terms are "for personal use (single-user) only", "only for the purpose of academic research", no redistribution. It can't feed a model we ship.
- The `tuned` rules already sound right to the human on chorales. The open question is how far they are from real players, and only performance data answers it.

## Choice 1: what the next arc does

| Option | What you get at the end | Example where it differs |
| --- | --- | --- |
| **A. Performance data, one instrument family (recommended)** | Loudness envelopes (the CC1 stand-in), note timing and pitch drift measured from real recordings, aligned to their scores; a listening and numbers comparison against `tuned` | Bach10 has 10 Bach chorales played by four instruments: you hear a real player's swell on a chorale line next to `tuned.mid` of the same chorale, and we measure where they differ (e.g. does the real swell peak at 60 % of the phrase, as ours does?) |
| B. Rules in the Workbench | The `tuned` rules ported to TypeScript and applied to a Workbench project (you decide the control, its name and place) | You hear expression on your own pieces in the app, but the rules stay hand-made; nothing learned |
| C. First trained score model | Phrase ends or voice separation as a small ONNX model in the shell | Proves the model pipeline, but on a task the rules already do well, with weak data rights |

Why A: the roadmap's CC1 model (Stage 4) can't start without it, and its comparison tells us whether a model can beat `tuned` at all. B stays available any time (no data needed); the ONNX pipeline proof moves into Stage 4, where there is a model worth shipping.

## Choice 2: first instrument family (for A)

| Option | Data with clear rights | Why |
| --- | --- | --- |
| **Strings (recommended)** | MusicNet (CC BY 4.0: string quartets, solo strings; the arc counts them from its metadata file first) plus URMP and Bach10 (violin) for local comparison only | Strings swell within a note, which is exactly what CC1 shapes; a quartet maps onto four chorale voices |
| Winds | Bach10 (clarinet, saxophone, bassoon), URMP; neither states a license, so local only | Swell within a note too, but no data we may ship a model from |
| Piano | MAESTRO and ASAP (velocity and timing; CC BY-NC-SA 4.0) | Richest timing and velocity data. A piano note can't swell after it starts, but phrases still swell and crescendo across notes (velocity and timing), and ASAP aligns that to the score. (Corrected after the human's answer: the first draft wrongly said piano can't teach swells.) |

## Choice 3: where a trained model runs (decided now, built in Stage 4)

| Option | Example where it differs |
| --- | --- |
| **In the browser (ONNX runtime, recommended)** | You change the soprano's note in bar 3 of Original Chorale 1: the curve is recomputed on the spot, and it works on your own new pieces. Cost: a new npm dependency and a WebAssembly download (size measured in that arc; `DECISIONS.md` row) |
| Offline in Python, ship curves only | The curve for bar 3 stays the old one until someone reruns Python; only pieces that existed at build time (the demo chorales) get curves. No new dependency |

## Choice 4: what data a shipped model may learn from

The arc rule stays: non-commercial or unclear sources are never committed. Open: may a model trained on them be shipped on the public Pages site? Share-alike licenses may require the weights to carry the same license; no source settles whether weights count as an adaptation.

- **Recommended:** shipped models learn only from MusicNet (CC BY 4.0, per-recording source checked) and your own takes; non-commercial and unlicensed data is used on the PC/VM for comparison only.
- Alternative: also ship models trained on non-commercial data, marked CC BY-NC-SA.

## Dataset license table (checked 2026-12-09 from each official page)

| Dataset | Content | License (exact) | Train locally | Commit samples | Ship a model trained on it |
| --- | --- | --- | --- | --- | --- |
| MusicNet | 330 recordings, 1M+ note labels (timing, instrument); no velocity | "Creative Commons Attribution 4.0 International" (zenodo 5120004); audio "Creative Commons licensed and Public Domain performances" | yes | yes, with attribution | yes, with attribution |
| URMP | 44 chamber pieces: audio per part, MIDI, f0, note times | not stated (citation and optional form only) | yes | no | no |
| Bach10 | 10 Bach chorales, 4 instruments, aligned note onsets/offsets | not stated ("freely downloaded", form) | yes | no | no |
| PHENICX-Anechoic | 4 orchestral excerpts, anechoic audio, note times | conflicting: page says CC BY 4.0; terms say annotations non-commercial, "can not redistribute them nor modify them", CC BY-NC-SA 3.0; audio via Aalto University | yes | no | no |
| MAESTRO v3 | 1,276 piano performances, MIDI with velocity and pedals | CC BY-NC-SA 4.0 | yes | no (arc rule) | Choice 4 |
| ASAP | about 1,067 piano performances aligned to about 222 scores | CC BY-NC-SA 4.0 | yes | no (arc rule) | Choice 4 |
| craigsapp/bach-370-chorales (`**kern`) | 370 chorale scores | CC BY-NC-SA 4.0 | yes | no (arc rule) | Choice 4 |
| Essen (`**kern`) | 8,473 folk songs, phrases marked `{ }` | CCARH: personal single-user use, academic research only, no redistribution; files `!!!YEM: Copyright 1995, estate of Helmut Schaffrath.` | no (not academic research) | no | no |
| Josquin Research Project (`**kern`) | Renaissance polyphony | CC BY-NC 4.0; per-file `!!!YEC`/`!!!YEM` may add terms | yes | no (arc rule) | Choice 4 |
| KernScores | score collections | not verified (site down 2026-12-09); read each file's `!!!YEM`/`!!!YEC` | check first | no | check first |
| When in Rome | about 2,000 harmonic analyses | new content CC BY-SA 4.0; converted analyses keep their source's license | yes | yes (new content, attribution, same license) | yes (new content), share-alike |
| DCML ABC | 70 Beethoven quartet movements with harmony labels | CC BY-NC-SA 4.0 | yes | no (arc rule) | Choice 4 |
| music21 Bach chorales (this arc) | 414 encodings | no rights line; music21 `license.txt` only ("choice 1": notes-only samples) | yes | notes-only samples | Choice 4 |

Only MAESTRO and ASAP carry per-note velocity; URMP, Bach10, PHENICX and MusicNet carry real note timing, and loudness must be measured from the audio. `**kern` sets are scores only.

## Checkpoint decisions

2026-12-09, human:

- Choice 1: "1A" (performance data).
- Choice 2: "ok strings | But also phrases can swell and crescendo even if the notes are fixed once played. Thats been the biggest disconnect for me here because bach clearly gets played on a piano and swells and phrases." Orchestrator reading: both. Piano (ASAP aligned to scores, MAESTRO) for phrase-level shaping across notes (velocity contour, timing, crescendo); strings (MusicNet, plus URMP/Bach10 locally) for the swell within held notes (CC1). Measure phrase shape and within-note swell as two separate targets.
- Choice 3: "browser" (ONNX runtime in the shell; new npm dependency and `DECISIONS.md` row in that arc).
- Choice 4: "alternative": models trained on non-commercial data may ship on the Pages site, marked CC BY-NC-SA. The data rule is unchanged: non-commercial or unclear data files are never committed.
