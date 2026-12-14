/**
 * Keys panel: one big ring comparing the subset with a key (hovered, else last clicked, else the current key), its
 * summary line and the Switch / Add buttons, then one mini ring per key with its common-tone count.
 */
import { useState } from 'react';
import { Button } from '../../../ui';
import type { PreviewTarget } from '../audio/plan';
import { MAX_KEYS_NOTES, type KeyRingData } from '../state/derive';
import {
  addTo,
  commonTones,
  keyDiff,
  keySummary,
  subsetSig,
  switchTo,
  viewedKey,
  type ClickedKey,
  type KeyDiff,
} from '../state/keysModes';
import { chevronBox, fitView, layoutLabels, leaderEnds, type Box } from '../state/labelLayout';
import { noteRender } from '../state/renderProbe';
import { SVG_FS_LABEL } from '../state/typeScale';
import { ChangeTicks, type TickSpec } from './ChangeTicks';
import { RING_GAP, RingChevron } from './ModeRoot';
import { useSendHover } from './Send';
import {
  Hint,
  Num,
  Strip,
  Tip,
  useLabSlow,
  useLiveChord,
  useLiveHover,
  useLivePin,
  useLiveSounding,
} from './ui';
import classes from './panels.module.css';

/** The big ring's width on screen, px (22rem, `.bigKeySvg`), for the ticks' px-to-units factor. */
const BIG_PX = 352;
const BIG = 260;
const BC = BIG / 2;
const BR = 92;
/** Room round the ring for labels that move out to a further lane. */
const BPAD = 50;

/** The large comparison ring: four groups with four shapes (filled, plus, minus strike, dashed). */
function BigKeyRing({ k, diff, label }: { k: KeyRingData; diff: KeyDiff; label: string }) {
  noteRender('BigKeyRing');
  const lab = useLabSlow();
  const liveHover = useLiveHover();
  const livePin = useLivePin();
  const liveSounding = useLiveSounding();
  const liveChord = useLiveChord();
  const { field, repC, ratios } = lab.base;
  const at = (c: number, r = BR) => {
    const a = (c / repC) * 2 * Math.PI - Math.PI / 2;
    return { x: BC + r * Math.cos(a), y: BC + r * Math.sin(a) };
  };
  const common = new Set(diff.common);
  const added = new Set(diff.added);
  const dropped = new Set(diff.dropped);
  // label places: the key root first (it must clear its chevron); none overlap another or the chevron
  const order = field
    .map((_, i) => i)
    .sort((a, b) => (a === k.rootIdx ? -1 : b === k.rootIdx ? 1 : a - b));
  const dots = field.map((n) => at(n.c));
  const rootDot = dots[k.rootIdx];
  const obstacles: Box[] = rootDot ? [chevronBox(BC, BC, rootDot.x, rootDot.y, RING_GAP)] : [];
  const placed = layoutLabels(
    order.map((i) => ({ ...at(field[i].c, BR + 30), text: ratios[i] })),
    {
      cx: BC,
      cy: BC,
      laneStep: 22,
      lanes: 3,
      advance: 6.6,
      subAdvance: 5.4,
      lineH: 12,
      subH: 10,
      subDy: 10,
      pad: 5.5,
      obstacles,
      bounds: { x0: -BPAD, y0: -BPAD, x1: BIG + BPAD, y1: BIG + BPAD },
    }
  );
  const places = new Map(order.map((i, j) => [i, placed[j]]));
  // fit the drawing to the ring, the chevron and the labels actually placed (no room kept for unused lanes)
  const baseBoxes = [...obstacles, ...placed.map((p) => p.box)];
  const base = fitView(BC, BC, BR + 14, baseBoxes)
    .split(' ')
    .map(Number);
  // change ticks (M8m): the field's added and dropped notes and the key's missing degrees. `pk` is units per px at the svg's width (22rem across the view)
  const pk = base[2] / BIG_PX;
  const tickList: TickSpec[] = [
    ...field.flatMap((n, i): TickSpec[] =>
      added.has(i) || dropped.has(i)
        ? [{ angle: (n.c / repC) * 2 * Math.PI, kind: added.has(i) ? 'added' : 'dropped' }]
        : []
    ),
    ...k.moved.flatMap((m): TickSpec[] =>
      m.found ? [] : [{ angle: (m.c / repC) * 2 * Math.PI, kind: 'missing' }]
    ),
  ];
  return (
    <svg
      viewBox={base.join(' ')}
      className={classes.bigKeySvg}
      role="group"
      aria-label={label}
      data-testid="big-key-ring"
    >
      <circle className={classes.bigKeyCircle} cx={BC} cy={BC} r={BR} />
      <ChangeTicks ticks={tickList} R={BR} k={pk} center={{ x: BC, y: BC }} />
      {field.map((n, i) => {
        const p = at(n.c);
        const kind = common.has(i)
          ? 'common'
          : added.has(i)
            ? 'added'
            : dropped.has(i)
              ? 'dropped'
              : 'plain';
        const sounding = liveSounding.has(i);
        // the key's root is the mode root this key would give
        const isRoot = i === k.rootIdx;
        const label = places.get(i)!;
        return (
          <g
            key={i}
            data-note={i}
            data-kind={kind}
            data-root={isRoot ? 'true' : undefined}
            role={isRoot ? 'group' : undefined}
            aria-label={isRoot ? `${ratios[i]}, mode root` : undefined}
            data-sounding={sounding ? 'true' : undefined}
            onMouseEnter={() => lab.setHover(i)}
            onMouseLeave={() => lab.setHover(null)}
            onClick={(e) => {
              if (e.altKey) {
                lab.setPin(livePin === i ? null : i);
              }
            }}
          >
            {livePin === i && <circle className={classes.pinRing} cx={p.x} cy={p.y} r={14} />}
            {liveHover === i && <circle className={classes.selRing} cx={p.x} cy={p.y} r={14} />}
            {sounding && <circle className={classes.bigKeyLit} cx={p.x} cy={p.y} r={11} />}
            {liveChord.has(i) && <circle className={classes.bigKeyChord} cx={p.x} cy={p.y} r={9} />}
            {isRoot && <RingChevron cx={BC} cy={BC} x={p.x} y={p.y} />}
            {kind === 'plain' && <circle className={classes.bigKeyPlain} cx={p.x} cy={p.y} r={3} />}
            {kind === 'common' && (
              <circle className={classes.bigKeyCommon} cx={p.x} cy={p.y} r={6} />
            )}
            {/* added / dropped notes are ticks (drawn above, before the labels); this invisible disc keeps the note's hover and Alt+click target on the ring */}
            {(kind === 'added' || kind === 'dropped') && (
              <circle className={classes.bigKeyHit} cx={p.x} cy={p.y} r={8} />
            )}
            {label.leader && (
              <line
                className={classes.bigKeyLeader}
                data-testid="label-leader"
                {...leaderEnds(p.x, p.y, label.x, label.y)}
              />
            )}
            <text
              className={classes.svgLabel}
              style={label.scale < 1 ? { fontSize: SVG_FS_LABEL * label.scale } : undefined}
              data-on={kind !== 'plain'}
              x={label.x}
              y={label.y}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {ratios[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

interface ActEvent {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

function KeyRing({
  k,
  subset,
  viewed,
  current,
  onHover,
  onAct,
}: {
  k: KeyRingData;
  subset: readonly number[];
  viewed: boolean;
  current: boolean;
  onHover: (root: number | null) => void;
  onAct: (k: KeyRingData, e: ActEvent) => void;
}) {
  const lab = useLabSlow();
  const { field, repC } = lab.base;
  const S = 56;
  const C = S / 2;
  const R = 18;
  const at = (c: number, r = R) => {
    const a = (c / repC) * 2 * Math.PI - Math.PI / 2;
    return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
  };
  const rootNote = field[k.rootIdx];
  const rootDot = rootNote ? at(rootNote.c) : null;
  const x = commonTones(subset, k.idx);
  // the key's own notes from its root up, for hold 1
  const keyIdx = switchTo(k.idx, k.rootIdx);
  const scaleTarget: PreviewTarget = {
    kind: 'scale',
    idx: [...keyIdx.idx.slice(keyIdx.mode), ...keyIdx.idx.slice(0, keyIdx.mode)],
  };
  const label = k.complete
    ? `Key on ${k.root}: the whole scale fits`
    : `Key on ${k.root}: ${k.missing} scale note${k.missing === 1 ? '' : 's'} missing from the field`;
  const send = useSendHover(`key:${k.rootIdx}`, () => ({
    kind: 'subset',
    label: `Key on ${k.root}`,
    pitches: k.idx
      .filter((i): i is number => i !== null)
      .map((i) => field[i])
      .filter((n) => n !== undefined)
      .map((n) => ({ m: n.m ? { ...n.m } : null, c: n.c })),
    rep: lab.base.rep,
    root: field[k.rootIdx]
      ? { m: field[k.rootIdx].m ? { ...field[k.rootIdx].m! } : null, c: field[k.rootIdx].c }
      : null,
  }));
  return (
    <li>
      <Hint
        k="keyRings"
        dynamic={`${label}. ${x} of the subset's ${subset.length} notes are common to this key.`}
      >
        <button
          type="button"
          className={classes.keyRing}
          data-complete={k.complete}
          data-viewed={viewed}
          data-current={current}
          aria-label={`${label}; ${x} of ${subset.length} notes in common with the subset`}
          onMouseEnter={(e) => {
            send.enter(e);
            onHover(k.rootIdx);
            lab.audio.setPreviewTarget(scaleTarget);
          }}
          onMouseLeave={() => {
            send.leave();
            onHover(null);
            lab.audio.clearPreviewTarget(scaleTarget);
          }}
          onFocus={() => {
            onHover(k.rootIdx);
            lab.audio.setPreviewTarget(scaleTarget);
          }}
          onBlur={() => {
            onHover(null);
            lab.audio.clearPreviewTarget(scaleTarget);
          }}
          onClick={(e) => onAct(k, e)}
        >
          <svg viewBox={`0 0 ${S} ${S}`} className={classes.keySvg} role="img" aria-label={label}>
            <circle className={classes.keyCircle} cx={C} cy={C} r={R} />
            {field.map((n, i) => {
              const p = at(n.c);
              return <circle key={i} className={classes.keyField} cx={p.x} cy={p.y} r={2} />;
            })}
            {rootDot && (
              <RingChevron
                cx={C}
                cy={C}
                x={rootDot.x}
                y={rootDot.y}
                gap={5}
                scale={0.55}
                testId="mini-key-root"
              />
            )}
            {k.moved.map((m, d) => {
              const p = at(m.c, R + 0.5);
              return m.found ? (
                <circle key={d} className={classes.keyFound} cx={p.x} cy={p.y} r={3.2} />
              ) : (
                <path
                  key={d}
                  className={classes.keyMiss}
                  d={`M${p.x - 2.6} ${p.y - 2.6}l5.2 5.2M${p.x + 2.6} ${p.y - 2.6}l-5.2 5.2`}
                />
              );
            })}
          </svg>
          <Num>{k.root}</Num>
          <Num muted>{k.complete ? 'fits' : `−${k.missing}`}</Num>
          <Tip k="commonTones" as="control">
            <span data-testid="common-tones">
              <Num muted>{`${x}|${subset.length}`}</Num>
            </span>
          </Tip>
        </button>
      </Hint>
    </li>
  );
}

export function KeysPanel() {
  noteRender('KeysPanel');
  const lab = useLabSlow();
  const { an, base } = lab;
  const [clicked, setClicked] = useState<ClickedKey | null>(null);
  const [hoverKey, setHoverKey] = useState<number | null>(null);
  if (!an.keys) {
    if (hoverKey !== null) {
      setHoverKey(null);
    }
    return (
      <>
        <Strip title={<Tip k="keysModes">Keys</Tip>} />
        <div className={classes.panelBody}>
          <span className={classes.hint} role="status">
            {base.rel.length === 0
              ? 'Select notes to see their keys.'
              : `Keys are worked out for subsets of up to ${MAX_KEYS_NOTES} notes in a field this size. Select fewer notes.`}
          </span>
        </div>
      </>
    );
  }
  const { keyRings, completeKeys } = an.keys;
  const field = base.field;
  const tabIndex = lab.state.active;
  const fieldKey = `${field.length}:${Math.round(field.reduce((a, n) => a + n.c, 0) * 100)}`;
  const sig = subsetSig(tabIndex, fieldKey, base.idx, base.mode);
  // a click is forgotten as soon as the subset changes any other way, so it cannot come back later
  if (clicked && clicked.sig !== sig) {
    setClicked(null);
  }
  if (hoverKey !== null && !keyRings.some((r) => r.rootIdx === hoverKey)) {
    setHoverKey(null);
  }
  const currentRoot = base.idx[base.mode];
  const root = viewedKey(hoverKey, clicked, sig, currentRoot);
  const k =
    keyRings.find((r) => r.rootIdx === root) ?? keyRings.find((r) => r.rootIdx === currentRoot);
  const diff = k ? keyDiff(base.idx, k.idx) : null;
  const source =
    hoverKey !== null && k?.rootIdx === hoverKey
      ? 'pointed at'
      : clicked && clicked.sig === sig && k?.rootIdx === clicked.root
        ? 'last clicked'
        : 'current key';
  const doSwitch = (r: KeyRingData) => {
    const next = switchTo(r.idx, r.rootIdx);
    setClicked({ root: r.rootIdx, sig: subsetSig(tabIndex, fieldKey, next.idx, next.mode) });
    lab.dispatch({ type: 'sel/set', idx: next.idx, mode: next.mode });
  };
  const doAdd = (r: KeyRingData) => {
    const next = addTo(base.idx, base.mode, r.idx);
    setClicked({ root: r.rootIdx, sig: subsetSig(tabIndex, fieldKey, next.idx, next.mode) });
    lab.dispatch({ type: 'sel/join', idx: next.idx });
  };
  const onAct = (r: KeyRingData, e: ActEvent) => {
    if (e.altKey) {
      // Alt+click pins the key's root note, as Alt+click pins a note in every other view
      const pin = lab.liveStore.get().pin;
      lab.setPin(pin === r.rootIdx ? null : r.rootIdx);
    } else if (e.ctrlKey || e.metaKey) {
      setClicked({ root: r.rootIdx, sig });
      lab.audio.playFieldScale(switchTo(r.idx, r.rootIdx).idx);
    } else if (e.shiftKey) {
      doAdd(r);
    } else {
      doSwitch(r);
    }
  };
  const viewLabel =
    k && diff
      ? `Key on ${base.ratios[k.rootIdx]} against the subset: ${keySummary(diff)}`
      : 'Key comparison';
  return (
    <>
      <Strip title={<Tip k="keysModes">Keys</Tip>} />
      <div className={`${classes.panelBody} ${classes.keysBody}`} data-testid="keys-body">
        {k && diff && (
          <section className={classes.bigKey} aria-label="Key comparison">
            <h3 className={classes.familyHead}>
              <Tip k="keyView">Key comparison</Tip>
              <Num muted>
                key on {base.ratios[k.rootIdx]} ({source})
              </Num>
            </h3>
            <BigKeyRing k={k} diff={diff} label={viewLabel} />
            <p className={classes.bigKeySummary} data-testid="key-summary" role="status">
              {keySummary(diff)}
            </p>
            <span className={classes.legend} aria-label="Marks">
              <Tip k="keyMarks">
                <span className={classes.legendItem}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <circle className={classes.bigKeyCommon} cx="8" cy="8" r="5" />
                  </svg>
                  common
                </span>{' '}
                <span className={classes.legendItem}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <line className={classes.bigKeyCircle} x1="0" y1="14" x2="16" y2="14" />
                    <ChangeTicks
                      ticks={[{ angle: 0, kind: 'added' }]}
                      R={0}
                      k={0.8}
                      center={{ x: 8, y: 14 }}
                    />
                  </svg>
                  added
                </span>{' '}
                <span className={classes.legendItem}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <line className={classes.bigKeyCircle} x1="0" y1="2" x2="16" y2="2" />
                    <ChangeTicks
                      ticks={[{ angle: 0, kind: 'dropped' }]}
                      R={0}
                      k={0.8}
                      center={{ x: 8, y: 2 }}
                    />
                  </svg>
                  dropped
                </span>{' '}
                <span className={classes.legendItem}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <line className={classes.bigKeyCircle} x1="0" y1="2" x2="16" y2="2" />
                    <ChangeTicks
                      ticks={[{ angle: 0, kind: 'missing' }]}
                      R={0}
                      k={0.8}
                      center={{ x: 8, y: 2 }}
                    />
                  </svg>
                  missing
                </span>
              </Tip>
            </span>
            <div className={classes.keyActions} role="group" aria-label="Key actions">
              <Tip k="keySwitch" as="control">
                <Button
                  size="compact-xs"
                  variant="default"
                  disabled={diff.added.length === 0 && diff.dropped.length === 0}
                  onClick={() => doSwitch(k)}
                >
                  Switch to key
                </Button>
              </Tip>
              <Tip k="keyAdd" as="control">
                <Button
                  size="compact-xs"
                  variant="default"
                  disabled={diff.added.length === 0}
                  onClick={() => doAdd(k)}
                >
                  Add key
                </Button>
              </Tip>
            </div>
          </section>
        )}
        <h3 className={classes.familyHead}>
          <Tip k="keyRings">Key rings</Tip>
          <Num muted>
            {completeKeys.length} of {field.length} complete
          </Num>
        </h3>
        <ul
          className={`${classes.keyRings} ${classes.keyRingsScroll}`}
          aria-label="Keys"
          data-testid="key-rings-scroll"
        >
          {keyRings.map((r) => (
            <KeyRing
              key={r.rootIdx}
              k={r}
              subset={base.idx}
              viewed={k?.rootIdx === r.rootIdx}
              current={r.rootIdx === currentRoot}
              onHover={setHoverKey}
              onAct={onAct}
            />
          ))}
        </ul>
      </div>
    </>
  );
}
