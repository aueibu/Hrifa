# Strum

**ID:** `strum` · **Flow:** `notes -> notes` (`Notes` -> `Notes`)

Spreads simultaneous notes (chords whose onsets lie within `1/128` of a quarter note) across a configurable time span in quarter notes, rolling upward, downward, or alternating per chord.

## Reference Slots

None.

## Parameters

| UI Label | Key | Type | Default | Range / Options | Description |
| --- | --- | --- | --- | --- | --- |
| **Direction** | `direction` | Choice | `'up'` | `'up'`, `'down'`, `'alternate'` | Orders chord voices low-to-high (`'up'`), high-to-low (`'down'`), or alternates Up/Down per chord (`'alternate'`). |
| **Span** | `span` | Number (quarters) | `0` | `-2`–`2` | Beat span across each chord. Positive values spread forward from the beat; negative values roll early into the beat (clamped at `>= 0`). |
| **Skew** | `skew` | Number | `0` | `-1`–`1` | Power-curve timing skew from `-1` to `1` (`0` spaces voices linearly; negative values bunch early, positive values accelerate late). |
| **Preserve end** | `preserveEnd` | Toggle | `true` | `true` / `false` | Keeps each voice's original end time (clamped to a `1/32` Q minimum duration); when off, keeps original note durations unchanged. |

## Behavior & Edge Cases

- **Neutral default:** Starts with `span` = `0`, leaving incoming notes unchanged until adjusted.
- **Single notes:** Standalone single-pitch notes outside any chord pass through untouched.
- **Multi-pitch items:** Chords stored inside a single multi-pitch item are exploded into 1-pitch note items so each voice moves independently.
- **Empty input:** An empty **Notes** packet passes through unchanged.
