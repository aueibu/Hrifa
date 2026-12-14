/** Top bar, one thin row: back link, title, tuning tabs, transport (scale, chord, stop), sound menu, glossary, scheme. */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Popover, Slider, Text } from '@mantine/core';
import { ColorSchemeToggle } from '../../../components/ColorSchemeToggle/ColorSchemeToggle';
import {
  Button,
  Checkbox,
  NativeSelect,
  SegmentedControl,
  TextInput,
  ActionIcon,
} from '../../../ui';
import { PARTIALS, ROLLOFF, SOUND_ROLLOFF_MIN, soundPartials } from '../audio/engine';
import { useLabDeveloperOptions } from '../state/developerOptions';
import { MAX_TABS, WAVES, tabName, type Wave } from '../state/labState';
import { DeveloperMenu } from './DeveloperMenu';
import { BookIcon, CopyIcon, HomeIcon, PlayIcon, PlusIcon, SoundIcon, StopIcon } from './icons';
import { ReverbControls } from './ReverbControls';
import { CommitNumber, Hint, Tip, useLabSlow } from './ui';
import classes from './lab.module.css';

/** The Wave select's labels: Harmonic names the partials the sound really uses (7, or the Roughness Partials when the Developer option links them). */
const waveLabel = (w: Wave, partials: number): string =>
  w === 'harmonic' ? `Harmonic (${partials} ${partials === 1 ? 'partial' : 'partials'})` : 'Sine';

/** One tab: a button that switches, double-click to rename (empty goes back to the automatic name), a close mark. */
function TabButton({ index }: { index: number }) {
  const { state, dispatch } = useLabSlow();
  const t = state.tabs[index];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const canceled = useRef(false);
  useEffect(() => {
    if (editing) {
      input.current?.select();
    }
  }, [editing]);
  const name = tabName(t);
  const commit = () => {
    setEditing(false);
    if (canceled.current) {
      canceled.current = false;
      return;
    }
    if (draft.trim() !== name) {
      dispatch({ type: 'tab/rename', index, name: draft });
    }
  };
  if (editing) {
    return (
      <span className={classes.tabWrap}>
        <TextInput
          ref={input}
          size="xs"
          aria-label={`Rename tab ${name}`}
          value={draft}
          className={classes.tabInput}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit();
            } else if (e.key === 'Escape') {
              canceled.current = true;
              setEditing(false);
            }
          }}
        />
      </span>
    );
  }
  return (
    <span className={classes.tabWrap}>
      <Hint label={`${index < 9 ? `Alt+${index + 1}: ` : ''}double-click to rename`}>
        <button
          type="button"
          role="tab"
          aria-selected={index === state.active}
          className={classes.tab}
          onClick={() => dispatch({ type: 'tab/switch', index })}
          onDoubleClick={() => {
            setDraft(name);
            canceled.current = false;
            setEditing(true);
          }}
        >
          {name}
        </button>
      </Hint>
      {state.tabs.length > 1 && (
        <button
          type="button"
          className={classes.tabClose}
          aria-label={`Close ${name}`}
          onClick={() => dispatch({ type: 'tab/close', index })}
        >
          &times;
        </button>
      )}
    </span>
  );
}

export function TopBar({ onGlossary }: { onGlossary: () => void }) {
  const { state, dispatch, audio } = useLabSlow();
  const { ui } = state;
  const [dev] = useLabDeveloperOptions();
  const { scorerOpts } = state.retuner.settings;
  const partials = soundPartials(
    dev.soundFollowsRoughness,
    scorerOpts.harmonics,
    scorerOpts.rolloff
  ).count;
  // the boxes are the Roughness values; they are disabled when the sound does not use them (Sine, or the link off)
  const partialsDisabled = ui.wave !== 'harmonic' || !dev.soundFollowsRoughness;
  return (
    <div className={classes.topbar}>
      <Link to="/" className={classes.homeLink} aria-label="Home">
        <HomeIcon />
        <span className={classes.homeText}>Home</span>
      </Link>
      <h1 className={classes.pageTitle}>Harmonic Field Lab</h1>
      <Tip k="tabs" as="control">
        <div role="tablist" aria-label="Tunings" className={classes.tabs}>
          {state.tabs.map((t, i) => (
            <TabButton key={t.id} index={i} />
          ))}
          <Tip k="duplicateTab" as="control">
            <button
              type="button"
              className={classes.tab}
              aria-label="Duplicate tab"
              disabled={state.tabs.length >= MAX_TABS}
              onClick={() => dispatch({ type: 'tab/duplicate' })}
            >
              <CopyIcon />
            </button>
          </Tip>
          <button
            type="button"
            className={classes.tab}
            aria-label="New tuning"
            disabled={state.tabs.length >= MAX_TABS}
            onClick={() => dispatch({ type: 'tab/add' })}
          >
            <PlusIcon />
          </button>
        </div>
      </Tip>
      <span className={classes.grow} />
      <div className={classes.transport} role="group" aria-label="Transport">
        <Tip k="playScale" as="control">
          <Button
            size="compact-xs"
            variant="default"
            leftSection={<PlayIcon />}
            onClick={audio.playScale}
          >
            scale
          </Button>
        </Tip>
        <Tip k="playChord" as="control">
          <Button
            size="compact-xs"
            variant="default"
            leftSection={<PlayIcon />}
            onClick={audio.playChord}
          >
            chord
          </Button>
        </Tip>
        <Tip k="modePlayback" as="control">
          <SegmentedControl
            size="xs"
            aria-label="Mode playback"
            value={ui.modePlayback}
            onChange={(v) =>
              dispatch({
                type: 'ui',
                patch: { modePlayback: v === 'relative' ? 'relative' : 'parallel' },
              })
            }
            data={[
              { label: 'Parallel', value: 'parallel' },
              { label: 'Relative', value: 'relative' },
            ]}
          />
        </Tip>
        <Tip k="keyboardMode" as="control">
          <SegmentedControl
            size="xs"
            aria-label="Keyboard mode"
            value={ui.keyboardMode}
            onChange={(v) =>
              dispatch({
                type: 'ui',
                patch: { keyboardMode: v === 'chords' || v === 'split' ? v : 'notes' },
              })
            }
            data={[
              { label: 'Notes', value: 'notes' },
              { label: 'Chords', value: 'chords' },
              { label: 'Split', value: 'split' },
            ]}
          />
        </Tip>
        <Tip k="linkedMelody" as="control">
          <Checkbox
            size="xs"
            label="Linked melody"
            checked={ui.linkedMelody}
            onChange={(e) =>
              dispatch({ type: 'ui', patch: { linkedMelody: e.currentTarget.checked } })
            }
          />
        </Tip>
        {ui.linkedMelody && (
          <Tip k="linkedRoot" as="control">
            <SegmentedControl
              size="xs"
              aria-label="Melody root"
              value={ui.linkedRoot ?? dev.linkedRootDefault}
              onChange={(v) =>
                dispatch({
                  type: 'ui',
                  patch: { linkedRoot: v === 'reroot' ? 'reroot' : 'transpose' },
                })
              }
              data={[
                { label: 'Transpose', value: 'transpose' },
                { label: 'Re-root', value: 'reroot' },
              ]}
            />
          </Tip>
        )}
        <Tip k="stop" as="control">
          <ActionIcon variant="default" size="sm" aria-label="Stop" onClick={audio.stopAll}>
            <StopIcon />
          </ActionIcon>
        </Tip>
      </div>
      <Tip k="soundMenu" as="control">
        <Popover position="bottom-end" width={280} transitionProps={{ duration: 0 }}>
          <Popover.Target>
            <ActionIcon variant="default" size="sm" aria-label="Sound settings">
              <SoundIcon />
            </ActionIcon>
          </Popover.Target>
          <Popover.Dropdown>
            <div className={classes.formStack}>
              <Tip k="wave" as="control" block>
                <NativeSelect
                  size="xs"
                  label="Wave"
                  data={WAVES.map((w) => ({ value: w, label: waveLabel(w, partials) }))}
                  value={ui.wave}
                  onChange={(e) =>
                    dispatch({
                      type: 'ui',
                      patch: { wave: e.currentTarget.value === 'harmonic' ? 'harmonic' : 'sine' },
                    })
                  }
                />
              </Tip>
              <div>
                <div className={classes.rowBetween}>
                  <Tip k="scorerOptions" as="control">
                    <CommitNumber
                      size="xs"
                      label="Partials"
                      w={88}
                      min={1}
                      max={16}
                      hideControls
                      disabled={partialsDisabled}
                      value={dev.soundFollowsRoughness ? scorerOpts.harmonics : PARTIALS}
                      onCommit={(n) =>
                        dispatch({ type: 'ret/settings', patch: { scorerOpts: { harmonics: n } } })
                      }
                    />
                  </Tip>
                  <Tip k="scorerOptions" as="control">
                    <CommitNumber
                      size="xs"
                      label="Rolloff"
                      w={88}
                      min={0.01}
                      max={1}
                      allowDecimal
                      decimalScale={2}
                      hideControls
                      disabled={partialsDisabled}
                      value={dev.soundFollowsRoughness ? scorerOpts.rolloff : ROLLOFF}
                      onCommit={(n) =>
                        dispatch({ type: 'ret/settings', patch: { scorerOpts: { rolloff: n } } })
                      }
                    />
                  </Tip>
                </div>
                {!dev.soundFollowsRoughness && (
                  <div className={classes.soundNote}>
                    Linked off in Developer: the sound uses {PARTIALS} and {ROLLOFF}.
                  </div>
                )}
                {dev.soundFollowsRoughness && scorerOpts.rolloff < SOUND_ROLLOFF_MIN && (
                  <div className={classes.soundNote}>The sound uses {SOUND_ROLLOFF_MIN}.</div>
                )}
              </div>
              <Tip k="baseHz" as="control" block>
                <CommitNumber
                  size="xs"
                  label="1/1 Hz"
                  value={ui.baseHz}
                  min={20}
                  max={5000}
                  allowDecimal
                  decimalScale={4}
                  hideControls
                  onCommit={(baseHz) => dispatch({ type: 'ui', patch: { baseHz } })}
                />
              </Tip>
              <Tip k="volume" as="control" block>
                <Text size="xs">Volume</Text>
                <Slider
                  size="xs"
                  value={Math.round(ui.volume * 100)}
                  onChange={(v) => dispatch({ type: 'ui', patch: { volume: v / 100 } })}
                  label={null}
                  aria-label="Volume"
                />
              </Tip>
              <ReverbControls />
              <Tip k="scalePreview" as="control" block>
                <Text size="xs">Scale preview</Text>
                <SegmentedControl
                  size="xs"
                  fullWidth
                  aria-label="Scale preview direction"
                  value={ui.scalePreview}
                  onChange={(v) =>
                    dispatch({
                      type: 'ui',
                      patch: { scalePreview: v === 'updown' ? 'updown' : 'up' },
                    })
                  }
                  data={[
                    { label: 'Up', value: 'up' },
                    { label: 'Up-down', value: 'updown' },
                  ]}
                />
              </Tip>
            </div>
          </Popover.Dropdown>
        </Popover>
      </Tip>
      <DeveloperMenu />
      <Tip k="glossary" as="control">
        <Button variant="default" size="compact-xs" leftSection={<BookIcon />} onClick={onGlossary}>
          Glossary
        </Button>
      </Tip>
      <ColorSchemeToggle />
    </div>
  );
}
