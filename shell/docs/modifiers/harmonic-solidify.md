# Harmonic Solidify

**ID:** `harmonic-solidify` · **Flow:** `notes -> notes` (`Notes` -> `Notes`)

Extrudes each incoming note into a stack of overtone or utonal harmonic voices using exact just-intonation prime-ratio shifts (preserving `monzo` pitches) or exact cent equivalents on non-monzo pitches.

## Reference Slots

None.

## Parameters

| UI Label | Key | Type | Default | Range / Options | Description |
| --- | --- | --- | --- | --- | --- |
| **Mode** | `mode` | Choice | `'overtone'` | `'overtone'`, `'utonal'` | `'overtone'` stacks upward partials `k / anchor`; `'utonal'` stacks downward subharmonics `anchor / k`. |
| **Anchor harmonic** | `anchor` | Integer | `4` | `1`–`16` | Harmonic partial assigned to the source note (`anchor = 4` with `count = 4` produces `4:5:6:7`). |
| **Voices** | `count` | Integer | `3` | `2`–`8` | Total harmonic voices emitted per note pitch, including the source voice. |
| **Stride** | `stride` | Integer | `1` | `1`–`4` | Step between successive partials (`k = anchor + i * stride`). |
| **Velocity taper** | `velocityTaper` | Number | `0.8` | `0.4`–`1` | Per-voice velocity multiplier (`base * velocityTaper ** i`, clamped to `0.05..1`). |
| **Strum span** | `strumSpan` | Number (quarters) | `0` | `-2`–`2` | Optional roll span across each note's extruded voices (`0` disables strumming; negative values roll before the beat). |
| **Strum skew** | `strumSkew` | Number | `0` | `-1`–`1` | Smooth power-curve skew for the post-extrude strum (`0` is linear; negative values bunch early, positive values accelerate late). |

## Behavior & Edge Cases

- **Exact pitch preservation:** Voice `0` keeps the original pitch unchanged; derived pitches outside `0..12700` midicents are dropped.
- **Provenance:** Each voice emits as a separate 1-pitch note item referencing its source item id.
- **Empty input:** An empty **Notes** packet passes through unchanged.
