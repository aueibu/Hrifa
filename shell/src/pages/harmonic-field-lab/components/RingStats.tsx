/** Pitch circle, glanceable stats and step-size bars to its right, and the note inspector under them. */
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Popover, VisuallyHidden } from '@mantine/core';
import {
  PitchRing as SharedPitchRing,
  RING_BOX_REM,
  RING_R as R,
  RING_SIZE as SIZE,
  type PitchRingGhost,
  type PitchRingNote,
  type PitchRingTick,
  type RingDotExtra,
  type RingOverlayArgs,
} from '../../../components/PitchRing';
import { landingPitch, landingReadout, noteText, parseInterval } from '../../../lib/harmonic-field';
import { NativeSelect, SegmentedControl, TextInput, ActionIcon } from '../../../ui';
import { fieldRowsOf, fifthsFor, periodText, spectrumOf } from '../state/derive';
import { useLabDeveloperOptions } from '../state/developerOptions';
import { ghostsOf, type Ghost } from '../state/ghosts';
import type { RingView } from '../state/labState';
import { noteRender } from '../state/renderProbe';
import { FieldCompact } from './FieldPanel';
import { OutsideCount } from './GhostMarks';
import { GearIcon } from './icons';
import { rootLabel, useModeRoot } from './ModeRoot';
import type { MonzoView } from './MonzoPanel';
import {
  META_SETS_DEFAULTS,
  RelativeModal,
  mainPxPerUnit,
  type BandMode,
  type MetaSets,
  type RelativeHover,
  type RelativeMode,
} from './RelativeMenu';
import {
  Num,
  Row,
  Tip,
  noteHandlers,
  signed,
  useLabSlow,
  useLiveHover,
  useLivePin,
  useLiveSelect,
  useLiveSelected,
} from './ui';
import classes from './lab.module.css';

export type { RingDotExtra, RingOverlayArgs };

/** Ring radius in the Fifths view (smaller: it carries step names, ratios and offsets outside). Not scaled by `radius`. */
const RF = 92;
const CHAINS = ['12', '17', '19', '31'];
/** Note names for the 12-step chain with 3/2, D-flat to F-sharp (steps -5 to +6); other lengths show the step number. */
const CHAIN12 = ['D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯'];

export interface PitchRingProps {
  view: RingView;
  steps: number;
  /** The ring line's radius in units (default `RING_R`, 104). The drawing, the label bounds and the fitted view follow it, and the marks' RADII (dots, ghosts, the hover and pin rings, the chevron) are scaled by `radius / RING_R`; stroke widths, dashes, the label text size and the label lanes keep their size in units. */
  radius?: number;
  /** The outline of the subset and chord polygons is drawn as separate edges that stop at the edge of each corner's mark (its scaled radius plus half its stroke), the fill still running to the centers. Default: the polygons are drawn whole, as on the main ring. */
  trimPolygons?: boolean;
  /** Every field dot is drawn solid (default: only the subset's, the rest hollow). */
  solidAll?: boolean;
  /** The field indices shown as the chord (blue polygon and outlines); default: the lab's highlighted chord. */
  chord?: ReadonlySet<number>;
  /** With `chord`: the blue polygon goes through these exact pitches (cents, folded into the repeat), so a pitch that is no field note still has a corner. Chromatic view only. */
  chordCents?: readonly number[];
  /** The field notes that sound (lit green), in place of the lab's `sounding`: a host that gets the lights from its own channel (the chord library's ring) passes them. Default: the lab's. */
  sounding?: ReadonlySet<number>;
  /** The ghost marks (sounding pitches that match no field note), in place of `useGhosts()`. Default: the lab's. */
  ghosts?: readonly Ghost[];
  /** The note that wears the hover outline, in place of the lab's hover (null: none). A host that keeps its own hover (the chord library's ring) passes it, so a hover there does not re-draw the rest of the lab. Default: the lab's hover. */
  hover?: number | null;
  /** The props of field dot `i`, in place of the main ring's (hover sets the lab hover, a click toggles the subset). Handlers, `role`, `aria-*` and `data-*` here replace the dot's own. */
  dotProps?: (i: number) => RingDotExtra;
  /** Extra marks drawn after the dots (pointer-events none); the sounding ghosts then come after them. */
  overlay?: (a: RingOverlayArgs) => ReactNode;
  /** The drawing's on-screen pixels per unit; the svg gets that width (default: the svg fills its box). */
  pxPerUnit?: number;
  /** An extra class on the svg (after the ring's own). */
  className?: string;
  /** The svg's accessible name (default: the pitch circle's description). */
  ariaLabel?: string;
}

const EMPTY_SET: ReadonlySet<number> = new Set();
const EMPTY_CENTS: readonly number[] = [];

export function PitchRing({
  view,
  steps,
  radius = R,
  trimPolygons = false,
  solidAll = false,
  chord: chordProp,
  chordCents,
  sounding: soundingProp,
  ghosts: ghostsProp,
  hover: hoverProp,
  dotProps,
  overlay,
  pxPerUnit,
  className,
  ariaLabel,
}: PitchRingProps) {
  const lab = useLabSlow();
  const { base, state } = lab;
  const selected = useLiveSelected();
  const liveSounding = useLiveSelect((s) => (soundingProp !== undefined ? EMPTY_SET : s.sounding));
  const sounding = soundingProp ?? liveSounding;
  const liveChord = useLiveSelect((s) => (chordProp !== undefined ? EMPTY_SET : s.chord));
  const chord = chordProp ?? liveChord;
  const liveHover = useLiveSelect((s) => (hoverProp !== undefined ? null : s.hover));
  const hoverIdx = hoverProp !== undefined ? hoverProp : liveHover;
  const pin = useLivePin();
  const { field, repC, ratios } = base;
  const modeRoot = useModeRoot();
  const center = (SIZE + 2 * (radius - R)) / 2;

  const L = useMemo(
    () => (view === 'fifths' ? fifthsFor(field, repC, state.ui.ringGen, steps) : null),
    [view, field, repC, state.ui.ringGen, steps]
  );

  const notes = useMemo<PitchRingNote[]>(() => {
    if (view === 'chromatic' || !L) {
      return field.map((n, i) => ({
        cents: n.c,
        label: ratios[i],
      }));
    }
    return field.map((n, i) => {
      const p = L.notes[i];
      const a = p.turn * 2 * Math.PI - Math.PI / 2;
      const r = p.offChain ? RF - 30 : RF - 20 * p.stack;
      const rl = RF + 32;
      const on = selected.has(i);
      const isLit = sounding.has(i);
      const extra = `, step ${p.step}, ${p.offset >= 0 ? '+' : ''}${p.offset.toFixed(1)} cents${p.offChain ? ', off the chain' : ''}`;
      return {
        cents: n.c,
        label: ratios[i],
        subLabel: p.offChain ? 'off' : signed(p.offset),
        offChain: p.offChain,
        position: {
          x: center + r * Math.cos(a),
          y: center + r * Math.sin(a),
          lx: center + rl * Math.cos(a),
          ly: center + rl * Math.sin(a),
          turn: p.turn,
        },
        ariaLabel: `${ratios[i]}, ${n.c.toFixed(1)} cents${on ? ', in subset' : ''}${pin === i ? ', pinned' : ''}${isLit ? ', sounding' : ''}${rootLabel(modeRoot, i)}${extra}`,
      };
    });
  }, [view, L, field, ratios, center, selected, sounding, pin, modeRoot]);

  const ticks = useMemo<PitchRingTick[] | undefined>(() => {
    if (!L) {
      return undefined;
    }
    return L.positions.map((p) => ({
      key: p.step,
      turn: p.turn,
      label: steps <= 19 ? (steps === 12 ? CHAIN12[p.step - L.lo] : String(p.step)) : undefined,
    }));
  }, [L, steps]);

  const liveGhostCents = useLiveSelect((s) =>
    ghostsProp !== undefined ? EMPTY_CENTS : s.soundingGhosts
  );
  const labGhosts = useMemo(
    () => (ghostsProp !== undefined ? [] : ghostsOf(field, repC, liveGhostCents)),
    [ghostsProp, field, repC, liveGhostCents]
  );
  const ghosts = ghostsProp ?? labGhosts;
  const sharedGhosts = useMemo<PitchRingGhost[] | undefined>(() => {
    if (view !== 'chromatic') {
      return undefined;
    }
    return ghosts.map((gh) => ({
      key: gh.c,
      turn: gh.turn,
      testId: 'ring-ghost',
      ariaLabel: `Ghost: ${gh.text}`,
      title: gh.text,
    }));
  }, [view, ghosts]);

  // M8g: the Product dialog's preview (products not yet in the field), on the main ring only (a host that passes its own ghosts gets none)
  const productCents = ghostsProp === undefined ? lab.state.relative.productGhosts : null;
  const afterOverlayGhosts = useMemo<PitchRingGhost[] | undefined>(() => {
    if (view !== 'chromatic' || !productCents?.length) {
      return undefined;
    }
    return ghostsOf(field, repC, productCents).map((gh) => ({
      key: `product-${gh.c}`,
      turn: gh.turn,
      tone: 'above',
      testId: 'ring-product-ghost',
      ariaLabel: `Product preview: ${gh.c.toFixed(1)} c`,
    }));
  }, [view, productCents, field, repC]);

  const resolvedDotProps = useCallback(
    (i: number): RingDotExtra =>
      dotProps
        ? dotProps(i)
        : {
            onMouseEnter: () => lab.setHover(i),
            onMouseLeave: () => lab.setHover(null),
            onFocus: () => lab.setHover(i),
            onBlur: () => lab.setHover(null),
            ...noteHandlers(lab, i),
          },
    [dotProps, lab]
  );

  const lit = [...sounding].filter((i) => i < field.length).sort((a, b) => a - b);

  return (
    <SharedPitchRing
      notes={notes}
      periodCents={repC}
      radius={radius}
      ringLineRadius={view === 'fifths' ? RF : undefined}
      tickRadius={view === 'fifths' ? RF : undefined}
      selected={selected}
      solidAll={solidAll}
      trimPolygons={trimPolygons}
      chord={chord}
      chordCents={view === 'chromatic' ? chordCents : undefined}
      sounding={sounding}
      hover={hoverIdx}
      pin={pin}
      modeRoot={modeRoot}
      ghosts={sharedGhosts}
      afterOverlayGhosts={afterOverlayGhosts}
      ticks={ticks}
      dotProps={resolvedDotProps}
      overlay={overlay}
      pxPerUnit={pxPerUnit}
      className={className}
      ariaLabel={
        ariaLabel ??
        `Pitch circle, ${view} view: ${selected.size} of ${field.length} notes selected${
          lit.length ? `; ${lit.map((i) => ratios[i]).join(', ')} sounding` : ''
        }`
      }
    />
  );
}

/**
 * The main ring, memoized: a hover inside the Relative picker changes only the ring panel's own state (its props here stay the
 * same), so the ring behind the picker is not redrawn on every pointer move. A lab change still redraws it (it reads the lab).
 */
const MainPitchRing = memo(PitchRing);

/** The ring with its header: caption, the view toggle (Chromatic | Fifths) centered over the ring, and the ring menu. */
export function RingPanel() {
  const lab = useLabSlow();
  const { state, dispatch, tab, base } = lab;
  const { ringView: view, ringSteps: steps, ringGen } = state.ui;
  const genOk = parseInterval(ringGen) !== null;
  const [devOptions] = useLabDeveloperOptions();
  // Relative pitches (M8b, M8e): with this generator (Chromatic view) Shift+click makes a ring note the source and opens the
  // modal; a plain click toggles the subset, right-click or Delete removes the note. The modal is kept by the source note's pitch
  // (adding a note moves field indices); `hover` is the half the pointer is on.
  const isRelative = tab.gen.method === 'relative' && view === 'chromatic';
  const [menuC, setMenuC] = useState<number | null>(null);
  const [hover, setHover] = useState<RelativeHover | null>(null);
  // the main ring's pixels per unit, measured when the modal opens; how the bands are turned (runtime only)
  const boxRef = useRef<HTMLDivElement>(null);
  const [mainPpu, setMainPpu] = useState(() => mainPxPerUnit(null));
  // From note | Fixed is kept in settings.v1 (H-34) so the picker reopens the way it was left
  const bandMode: BandMode = state.ui.relBands;
  const setBandMode = useCallback(
    (m: BandMode) => dispatch({ type: 'ui', patch: { relBands: m } }),
    [dispatch]
  );
  // the last source note (cents), so the header's open button reopens the picker where it was left
  const lastSourceC = useRef(0);
  // the header's Near button opens the picker straight on Near; a Shift+click opens it on the rings
  const [startNear, setStartNear] = useState(false);
  const openAt = useCallback((c: number | null) => {
    // the main ring's svg is the box's direct child (the header has its own icons)
    const svg = Array.from(boxRef.current?.children ?? []).find((el) => el.tagName === 'svg');
    setMainPpu(mainPxPerUnit(svg ?? null));
    if (c !== null) {
      lastSourceC.current = c;
    }
    setMenuC(c);
  }, []);
  const [ringStart, setRingStart] = useState(0);
  const [metaSets, setMetaSets] = useState<MetaSets>(META_SETS_DEFAULTS);
  const [relMode, setRelMode] = useState<RelativeMode>('rings');
  const [monzoView, setMonzoView] = useState<MonzoView>('strips');
  const menuIdx =
    isRelative && menuC !== null ? base.field.findIndex((n) => Math.abs(n.c - menuC) < 1e-6) : -1;
  const menuOpen = menuIdx >= 0;
  const closeMenu = useCallback(() => {
    setMenuC(null);
    setHover(null);
    dispatch({ type: 'relative/dismiss' });
  }, [dispatch]);
  // a note that is gone (or another method, or the toggle off) closes the modal
  useEffect(() => {
    if (menuC !== null && !menuOpen) {
      setMenuC(null);
      setHover(null);
    }
  }, [menuC, menuOpen]);
  const from = menuOpen ? base.field[menuIdx] : null;
  // (M8c hover keys 1 / 4 / 5: the picker owns the preview sound since M8p, see RelativeModal.)
  const messageRef = useRef(state.relative.message);
  messageRef.current = state.relative.message;
  const relativeDots = useCallback(
    (i: number): RingDotExtra => {
      const open = () => {
        setStartNear(false);
        openAt(base.field[i]?.c ?? null);
      };
      const isRef = Math.abs(base.field[i]?.c ?? 0) < 1e-6;
      const remove = () => {
        if (!isRef) {
          dispatch({ type: 'relative/remove', index: i });
        }
      };
      // the main ring's own handlers (plain click toggles the subset, Alt+click pins); Shift opens the popup, right-click removes
      const own = noteHandlers(lab, i);
      return {
        onMouseEnter: () => lab.setHover(i),
        onMouseLeave: () => lab.setHover(null),
        onFocus: () => lab.setHover(i),
        onBlur: () => lab.setHover(null),
        // Shift+mousedown would extend the page's text selection over the ratio labels
        onMouseDown: (e) => {
          if (e.shiftKey) {
            e.preventDefault();
          }
        },
        onClick: (e) => (e.shiftKey ? open() : own.onClick(e)),
        onContextMenu: (e) => {
          e.preventDefault();
          remove();
        },
        onKeyDown: (e) => {
          if ((e.key === 'Enter' || e.key === ' ') && e.shiftKey) {
            e.preventDefault();
            open();
          } else if (e.key === 'Delete') {
            e.preventDefault();
            remove();
          } else {
            own.onKeyDown(e);
          }
        },
      };
    },
    [lab, base.field, dispatch, openAt]
  );
  // the generator column's Rings | Near | Monzo buttons (`relative/open`): open the picker in that view (Near = the meta ring on
  // 1/1, as the picker's own Near button) on the last source note if it is still in the field, else 1/1. The picker works in the
  // Chromatic view only, so a request from the Fifths view switches the ring to Chromatic. A request made before this panel
  // mounted is ignored (`seenOpen` starts at its count).
  const openReq = state.relative.open ?? null;
  const seenOpen = useRef(openReq?.n ?? 0);
  useEffect(() => {
    if (!openReq || openReq.n === seenOpen.current) {
      return;
    }
    seenOpen.current = openReq.n;
    if (view !== 'chromatic') {
      dispatch({ type: 'ui', patch: { ringView: 'chromatic' } });
    }
    setRelMode(openReq.view === 'monzo' ? 'monzo' : 'rings');
    setStartNear(openReq.view === 'near');
    const c = lastSourceC.current;
    openAt(base.field.some((n) => Math.abs(n.c - c) < 1e-6) ? c : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- acts once per request (its count), with the field and view of that moment
  }, [openReq?.n]);
  const landing = from && hover ? landingPitch(from, hover.ratio.note, hover.dir, base.rep) : null;
  const line =
    menuOpen && state.relative.message
      ? state.relative.message
      : from && hover && landing
        ? landingReadout(hover.ratio.text, hover.dir, from, landing)
        : null;
  return (
    <div
      ref={boxRef}
      className={classes.ringBox}
      style={{ '--ring-box-w': `${RING_BOX_REM}rem` } as CSSProperties}
    >
      <div className={classes.ringHead}>
        <span className={classes.ringCap}>
          <Tip k="pitchCircle">Pitch circle</Tip>
          <OutsideCount />
        </span>
        <Tip k="ringView" as="control">
          <SegmentedControl
            size="xs"
            aria-label="Ring view"
            value={view}
            onChange={(v) =>
              dispatch({ type: 'ui', patch: { ringView: v === 'fifths' ? 'fifths' : 'chromatic' } })
            }
            data={[
              { value: 'chromatic', label: 'Chromatic' },
              { value: 'fifths', label: 'Fifths' },
            ]}
          />
        </Tip>
        <span className={`${classes.ringHeadEnd} ${classes.inline}`}>
          <Tip k="ringMenu" as="control">
            <Popover position="bottom-end" width={220} transitionProps={{ duration: 0 }}>
              <Popover.Target>
                <ActionIcon variant="default" size="sm" aria-label="Ring menu">
                  <GearIcon />
                </ActionIcon>
              </Popover.Target>
              <Popover.Dropdown>
                <div className={classes.formStack}>
                  <TextInput
                    size="xs"
                    label="Generator (stacked)"
                    value={ringGen}
                    error={genOk ? undefined : 'Cannot read this interval; using 3/2'}
                    classNames={{ error: classes.inputError }}
                    description="3/2, 4/3, 701.96c or 7&#92;12"
                    onChange={(e) =>
                      dispatch({ type: 'ui', patch: { ringGen: e.currentTarget.value } })
                    }
                  />
                  <NativeSelect
                    size="xs"
                    label="Chain length"
                    data={CHAINS}
                    value={String(steps)}
                    onChange={(e) =>
                      dispatch({ type: 'ui', patch: { ringSteps: Number(e.currentTarget.value) } })
                    }
                  />
                </div>
              </Popover.Dropdown>
            </Popover>
          </Tip>
        </span>
      </div>
      <MainPitchRing view={view} steps={steps} dotProps={isRelative ? relativeDots : undefined} />
      {menuOpen && from && (
        <RelativeModal
          opened
          from={from}
          fromIdx={menuIdx}
          rep={base.rep}
          repC={base.repC}
          step={devOptions.relativeRingStep}
          mainPpu={mainPpu}
          hover={hover}
          onHover={(h) => {
            setHover(h);
            if (h && state.relative.message) {
              dispatch({ type: 'relative/dismiss' });
            }
          }}
          onPick={(h) => {
            const to = landingPitch(from, h.ratio.note, h.dir, base.rep);
            dispatch({ type: 'relative/add', text: noteText(to) });
          }}
          // the note goes and the modal closes on its own (its note is gone); 1/1 never reaches here (its modal has no Remove button, and the state refuses it with KEEP_UNISON)
          onRemove={() => dispatch({ type: 'relative/remove', index: menuIdx })}
          startNear={startNear}
          onSource={(i) => {
            // the same as closing and Shift+clicking that note on the main ring
            openAt(base.field[i]?.c ?? null);
            setHover(null);
          }}
          onClose={closeMenu}
          line={line}
          bandMode={bandMode}
          onBandMode={setBandMode}
          metaSets={metaSets}
          onMetaSets={setMetaSets}
          ringStart={ringStart}
          onRingStart={setRingStart}
          mode={relMode}
          onMode={setRelMode}
          monzoView={monzoView}
          onMonzoView={setMonzoView}
          monzo={state.relative.monzo}
          onMonzoCommit={(monzo) => dispatch({ type: 'relative/monzoSet', monzo })}
          onMonzoTouch={() => {
            if (messageRef.current) {
              dispatch({ type: 'relative/dismiss' });
            }
          }}
          onAdd={(text) => dispatch({ type: 'relative/add', text })}
          message={state.relative.message}
        />
      )}
    </div>
  );
}

const ordinal = (n: number) =>
  n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/** The row of the note pointed at (or pinned with Alt+click): a small readout card; dashes until something is pointed at. */
function Inspector() {
  noteRender('Inspector');
  const lab = useLabSlow();
  const hover = useLiveHover();
  const pin = useLivePin();
  const { field, repC } = lab.base;
  const rows = useMemo(() => fieldRowsOf(field, repC), [field, repC]);
  const i = hover ?? pin;
  const r = i === null ? null : (rows[i] ?? null);
  const dash = <span className={classes.kvName}>&ndash;</span>;
  return (
    <Tip k="inspector" as="control" block>
      <div className={classes.inspector} aria-live="polite">
        <div className={classes.inspHead}>
          {r ? (
            <>
              <Num>{r.ratio}</Num>
              {pin === i && (
                <Tip k="unpinNote" as="control">
                  <button
                    type="button"
                    className={classes.pinBadge}
                    aria-label="Unpin this note"
                    onClick={() => lab.setPin(null)}
                  >
                    pinned
                  </button>
                </Tip>
              )}
            </>
          ) : (
            <span className={classes.kvName}>Point at a note (Alt+click pins it)</span>
          )}
        </div>
        <Row name="cents">{r ? <Num>{r.cents.toFixed(2)}</Num> : dash}</Row>
        <Row name="monzo">
          {r ? (
            <span role="img" aria-label={r.monzoName ?? 'monzo: none, an irrational note'}>
              <Num>{r.monzo}</Num>
            </span>
          ) : (
            dash
          )}
        </Row>
        <Row name="top / bottom">
          {r ? (
            <span role="img" aria-label={r.topBottomName ?? 'none, an irrational note'}>
              <Num>{r.topBottom ?? '—'}</Num>
            </span>
          ) : (
            dash
          )}
        </Row>
        <Row name="Tenney">{r ? <Num>{r.tenney ?? '—'}</Num> : dash}</Row>
        <Row name="12-EDO">{r ? <Num>{r.vs12}</Num> : dash}</Row>
        <Row name="vs JI">{r ? <Num>{r.vsJI}</Num> : dash}</Row>
      </div>
    </Tip>
  );
}

/** Glanceable basics beside the ring, and the note inspector. */
export function Stats() {
  noteRender('Stats');
  const { base } = useLabSlow();
  const { analysis, field } = base;
  return (
    <div className={classes.stats}>
      <div className={classes.statGrid}>
        <Row name={<Tip k="notes">Notes</Tip>}>
          <Num>
            {base.idx.length}/{field.length}
          </Num>
        </Row>
        <Row name={<Tip k="period">Period</Tip>}>
          <Num>{periodText(base.rep)}</Num>
        </Row>
        <Row name={<Tip k="stepPattern">Steps</Tip>}>
          <Num>{analysis ? analysis.N : '–'}</Num>
        </Row>
        <Row name={<Tip k="primeLimit">Prime limit</Tip>}>
          <Num>{analysis?.primeLimit ?? '–'}</Num>
        </Row>
        <Row name={<Tip k="meanTenney">Mean Tenney</Tip>}>
          <Num>{analysis?.meanTenney != null ? analysis.meanTenney.toFixed(2) : '–'}</Num>
        </Row>
      </div>
      <Inspector />
    </div>
  );
}

/** Beside the strip: the shape verdicts and the step-size bars (their letters are the ones under the strip). */
export function ShapeStats() {
  const { base } = useLabSlow();
  const { analysis } = base;
  const sp = useMemo(() => spectrumOf(base), [base]);
  const maxStep = analysis ? Math.max(...analysis.groups.map((g) => g.size)) : 1;
  return (
    <div className={classes.side}>
      <section className={classes.sideBlock} aria-label="Shape">
        <h3 className={classes.sideHead}>
          <Tip k="shape">Shape</Tip>
        </h3>
        <Row name={<Tip k="propriety">Propriety</Tip>}>{sp ? sp.prop.verdict : '–'}</Row>
        <Row name={<Tip k="constantStructure">Const. structure</Tip>}>
          {sp ? (sp.cs.cs ? 'yes' : 'no') : '–'}
          {sp && !sp.cs.cs && sp.cs.example && (
            <Num muted>
              {' '}
              ({ordinal((sp.cs.example.ks[0] ?? 0) + 1)}/{ordinal((sp.cs.example.ks[1] ?? 0) + 1)})
            </Num>
          )}
        </Row>
        <Row name={<Tip k="variety">Variety</Tip>}>
          <Num>{sp?.spectrum[0]?.variety ?? '–'}</Num>
        </Row>
        <Row name={<Tip k="structure">Structure</Tip>}>
          {!analysis
            ? '–'
            : analysis.structure.kind === 'mos'
              ? `MOS ${analysis.structure.L}L ${analysis.structure.s}s`
              : analysis.structure.kind === 'equal'
                ? 'equal'
                : 'not MOS'}
        </Row>
      </section>
      <section className={classes.sideBlock} aria-label="Step sizes">
        <h3 className={classes.sideHead}>
          <Tip k="stepBars">Step sizes (c)</Tip>
        </h3>
        <ul className={classes.bars} aria-label="Step sizes">
          {analysis?.groups.map((g) => (
            <li key={g.letter} className={classes.barRow}>
              <Num muted>{g.letter}</Num>
              <span className={classes.barTrack}>
                <span
                  className={classes.sizeBar}
                  aria-hidden="true"
                  style={{ width: `${(g.size / maxStep) * 100}%` }}
                />
              </span>
              <Num>{g.size.toFixed(1)}</Num>
              <VisuallyHidden>cents, </VisuallyHidden>
              <Num muted>&times;{g.count}</Num>
            </li>
          ))}
        </ul>
      </section>
      <FieldCompact />
    </div>
  );
}
