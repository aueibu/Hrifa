# Finger Jitter

**ID:** `finger-jitter` · **Flow:** `notes -> notes` (`Notes` -> `Notes`)

Applies deterministic seeded micro-timing and velocity humanization to every note in the incoming **Notes** data.

## Reference Slots

None.

## Parameters

| UI Label | Key | Type | Default | Range / Options | Description |
| --- | --- | --- | --- | --- | --- |
| **Unit** | `unit` | Choice | `'beats'` | `'beats'`, `'ms'` | Chooses whether timing spread is measured in quarter-note beats or milliseconds (converted at reference 120 BPM). |
| **Spread (Q)** | `spreadBeats` | Number (quarters) | `0` | `0`–`0.5` | Maximum onset offset in quarter notes when `unit` is `'beats'`. |
| **Spread (ms)** | `spreadMs` | Number (ms) | `0` | `0`–`150` | Maximum onset offset in milliseconds when `unit` is `'ms'`. |
| **Timing** | `timing` | Choice | `'centered'` | `'centered'`, `'early'`, `'late'` | Shifts notes symmetrically around the beat (`'centered'`), strictly before (`'early'`), or strictly after (`'late'`). |
| **Velocity** | `velocityPct` | Number (%) | `0` | `0`–`50` | Symmetric percentage jitter around each note's velocity, clamped to `0.05..1`. |
| **Seed** | `seed` | Integer | `1` | `1`–`999` | Deterministic PRNG seed so identical inputs and seeds produce byte-identical results. |

## Behavior & Edge Cases

- **Neutral default:** Starts with `spreadBeats` = `0`, `spreadMs` = `0`, and `velocityPct` = `0`, leaving incoming notes unchanged.
- **Beat-0 floor:** Shifted onsets are clamped to `>= 0` so no note lands before beat 0.
- **Multi-pitch items:** Multi-pitch chord items are exploded into 1-pitch note items so each finger jitters independently.
- **Empty input:** An empty **Notes** packet passes through unchanged.
