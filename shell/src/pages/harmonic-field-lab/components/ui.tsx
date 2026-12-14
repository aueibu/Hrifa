/** Small shared pieces of the lab: tooltips from texts.ts, number cells, name/value rows, severity helpers. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  cloneElement,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Text,
  Tooltip,
  type TooltipProps,
  type TextareaProps,
  type TextInputProps,
} from '@mantine/core';
import { useMergedRef } from '@mantine/hooks';
import { Data } from '../../../components/Data/Data';
import { listen } from '../../../lib/core/lifecycle';
import { errorBand } from '../../../lib/harmonic-field';
import { BlockView } from '../helpMarkup';
import { glueUnits } from '../markup';
import { useLabDeveloperOptions } from '../state/developerOptions';
import { TIPS, type TextEntry, type TipKey } from '../texts';
import classes from './lab.module.css';

interface TipProps {
  k: TipKey;
  children: ReactNode;
  /** `label` (default): a dotted-underline button. `control`: wraps a control, no underline. `block` only with control. */
  as?: 'label' | 'control';
  block?: boolean;
  /** The dynamic line, shown first (directly under the term) in the tooltip, never in the glossary (e.g. the preset's own description). A plain string, not markup. */
  extra?: string;
}

/** The Developer menu's tooltip options as Mantine Tooltip props: every tooltip of the lab takes these. */
export function useTooltipProps() {
  const [o] = useLabDeveloperOptions();
  return { disabled: !o.tooltips, openDelay: o.tooltipDelay };
}

interface NestReporter {
  enter: () => void;
  leave: () => void;
}
const NestContext = createContext<NestReporter | null>(null);

/**
 * Lab tooltips use the theme's own surface and text (Mantine's default is the inverted scheme, which made the tinted error
 * values unreadable: their colors are chosen for the normal surface). A border and shadow lift the bubble off the panel.
 */
const LAB_TOOLTIP_STYLES = {
  tooltip: {
    '--tooltip-bg': 'var(--panel-raised)',
    '--tooltip-color': 'var(--text)',
    border: '1px solid var(--control-border)',
    boxShadow: 'var(--mantine-shadow-md)',
  },
} as TooltipProps['styles'];

/** Mirrors @floating-ui/react `matchesFocusVisible` so click-focus never pins tooltips open in real browsers. */
function matchesFocusVisible(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return true;
  }
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    return true;
  }
  try {
    return target.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Innermost tooltip wins (as a native `title` did). A tooltip whose reference contains another tooltip's reference would
 * open both bubbles in a browser (the outer's `mouseenter` fires once and entering the child does not end it). Each lab
 * tooltip reports to the nearest tooltip above it while its own reference is hovered or focused; that one is hidden
 * (`disabled`) meanwhile. Its open state is untouched, so it shows again as soon as the pointer is back on its own area.
 *
 * Lazy mount (`TESTSPEED-1`): when `opened` is uncontrolled, Mantine `<Tooltip>` (and its `@floating-ui/react` hooks)
 * mounts only while the trigger is active, using `defaultOpened` so Mantine's `useDismiss` (`Escape` / outside press)
 * stays enabled while idle controls render only `<NestContext.Provider>{child}</NestContext.Provider>`.
 */
export function LabTooltip({
  children,
  disabled,
  opened,
  openDelay = 0,
  events,
  refProp = 'ref',
  ...rest
}: TooltipProps & { children: ReactElement }) {
  const hoverEnabled = events ? Boolean(events.hover) : true;
  const focusEnabled = Boolean(events?.focus);
  const touchEnabled = Boolean(events?.touch);
  const parent = useContext(NestContext);
  const [inner, setInner] = useState(0);
  const [open, setOpen] = useState(false);
  const hovered = useRef(false);
  const focused = useRef(false);
  const touched = useRef(false);
  const reported = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const targetRef = useRef<HTMLElement | null>(null);
  const off = Boolean(disabled);
  const offRef = useRef(off);
  offRef.current = off;

  const mine = useMemo<NestReporter>(
    () => ({
      enter: () => setInner((n) => n + 1),
      leave: () => setInner((n) => Math.max(0, n - 1)),
    }),
    []
  );

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const syncParent = useCallback(() => {
    const active = (hovered.current || focused.current || touched.current) && !offRef.current;
    if (active === reported.current) {
      return;
    }
    reported.current = active;
    if (active) {
      parent?.enter();
    } else {
      parent?.leave();
    }
  }, [parent]);

  const dismiss = useCallback(() => {
    hovered.current = false;
    focused.current = false;
    touched.current = false;
    clearTimer();
    setOpen(false);
    syncParent();
  }, [clearTimer, syncParent]);

  useEffect(() => {
    syncParent();
    if (off) {
      clearTimer();
      setOpen(false);
    }
  }, [off, clearTimer, syncParent]);

  useEffect(() => {
    if (!open || opened !== undefined) {
      return undefined;
    }
    const sub = listen(
      document,
      'pointerdown',
      (e) => {
        const el = targetRef.current;
        if (!el || !(e.target instanceof Node) || !el.contains(e.target)) {
          dismiss();
        }
      },
      true
    );
    return () => sub.terminate();
  }, [open, opened, dismiss]);

  useEffect(
    () => () => {
      clearTimer();
      if (reported.current) {
        parent?.leave();
      }
    },
    [parent, clearTimer]
  );

  const isTriggered = () => hovered.current || focused.current || touched.current;

  const scheduleOpen = () => {
    if (offRef.current) {
      return;
    }
    if (openDelay <= 0) {
      clearTimer();
      setOpen(true);
      return;
    }
    if (timer.current !== null || open) {
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!offRef.current && isTriggered()) {
        setOpen(true);
      }
    }, openDelay);
  };

  const maybeClose = () => {
    if (!isTriggered()) {
      clearTimer();
      setOpen(false);
    }
  };

  const props = children.props as Record<string, ((e: unknown) => void) | undefined>;
  const childRef = (children.props as Record<string, unknown>)[refProp] as
    | Ref<HTMLElement>
    | undefined;
  const mergedRef = useMergedRef(targetRef, childRef);

  const child = cloneElement(children, {
    ...(opened === undefined ? { [refProp]: mergedRef } : null),
    onMouseEnter: (e: unknown) => {
      if (hoverEnabled) {
        hovered.current = true;
        scheduleOpen();
        syncParent();
      }
      props.onMouseEnter?.(e);
    },
    onMouseLeave: (e: unknown) => {
      if (hoverEnabled || touched.current) {
        hovered.current = false;
        touched.current = false;
        maybeClose();
        syncParent();
      }
      props.onMouseLeave?.(e);
    },
    onFocus: (e: unknown) => {
      if (focusEnabled) {
        const target =
          (e as { currentTarget?: EventTarget | null } | null)?.currentTarget ?? targetRef.current;
        if (matchesFocusVisible(target)) {
          focused.current = true;
          if (!offRef.current) {
            clearTimer();
            setOpen(true);
          }
          syncParent();
        }
      }
      props.onFocus?.(e);
    },
    onBlur: (e: unknown) => {
      if (focusEnabled || touched.current) {
        focused.current = false;
        touched.current = false;
        maybeClose();
        syncParent();
      }
      props.onBlur?.(e);
    },
    onTouchStart: (e: unknown) => {
      if (touchEnabled) {
        touched.current = true;
        scheduleOpen();
        syncParent();
      }
      props.onTouchStart?.(e);
    },
    onKeyDown: (e: unknown) => {
      if ((e as { key?: string } | null)?.key === 'Escape' && (open || isTriggered())) {
        dismiss();
      }
      props.onKeyDown?.(e);
    },
  } as object);

  if (opened !== undefined) {
    return (
      <NestContext.Provider value={mine}>
        <Tooltip
          styles={LAB_TOOLTIP_STYLES}
          {...rest}
          openDelay={openDelay}
          events={events}
          refProp={refProp}
          opened={opened}
          disabled={off || inner > 0}
        >
          {child}
        </Tooltip>
      </NestContext.Provider>
    );
  }

  return (
    <NestContext.Provider value={mine}>
      {child}
      {open && !off && inner === 0 && (
        <Tooltip
          styles={LAB_TOOLTIP_STYLES}
          {...rest}
          openDelay={openDelay}
          events={events}
          refProp={refProp}
          target={targetRef}
          defaultOpened
          disabled={false}
        />
      )}
    </NestContext.Provider>
  );
}

/** The tooltip body: the entry's term, the dynamic text, paragraphs, then the keys and the example (or just a bold `label` and the dynamic text). */
function TipBody({
  entry,
  extra,
  label,
}: {
  entry?: TextEntry;
  extra?: ReactNode;
  label?: string;
}) {
  const paragraphs = entry?.help.filter((b) => b.kind === 'p') ?? [];
  const rest = entry
    ? [
        ...entry.help.filter((b) => b.kind === 'keys'),
        ...entry.help.filter((b) => b.kind === 'example'),
      ]
    : [];
  const title = entry?.term ?? label;
  const dynamicBlock = extra && (
    <Text span display="block" mt={title ? '0.5em' : 0} className={classes.helpDynamic}>
      {typeof extra === 'string' ? glueUnits(extra) : extra}
    </Text>
  );
  // every entry, old form included: term, dynamic line, help paragraphs, keys, example last
  return (
    <>
      {title && (
        <Text span fw={600} display="block">
          {title}
        </Text>
      )}
      {dynamicBlock}
      {paragraphs.map((b, i) => (
        <BlockView key={`p${i}`} block={b} first={i === 0 && !extra} />
      ))}
      {rest.map((b, i) => (
        <BlockView key={`r${i}`} block={b} />
      ))}
    </>
  );
}

/** Hover/focus tooltip whose text is the glossary entry `k` (one source of truth). */
export function Tip({ k, children, as = 'label', block, extra }: TipProps) {
  const entry = TIPS[k];
  const tipProps = useTooltipProps();
  return (
    <LabTooltip
      multiline
      w={300}
      {...tipProps}
      position="top"
      events={{ hover: true, focus: true, touch: true }}
      label={<TipBody entry={entry} extra={extra} />}
    >
      {as === 'label' ? (
        <button type="button" className={classes.tip} data-tipk={k}>
          {children}
        </button>
      ) : block ? (
        <div className={classes.tipControl} data-block="true" data-tipk={k}>
          {children}
        </div>
      ) : (
        <span className={classes.tipControl} data-tipk={k}>
          {children}
        </span>
      )}
    </LabTooltip>
  );
}

interface HintProps {
  /** One element that can take a ref; the tooltip adds no wrapper of its own. */
  children: ReactElement;
  /** Fixed help from the glossary entry, shown as `Tip` shows it. */
  k?: TipKey;
  /** A bold first line, when there is no `k`. */
  label?: string;
  /** The dynamic line (same color as the rest): directly under the term, before the help paragraphs. Not markup: name keys with `SHORTCUTS`. */
  dynamic?: ReactNode;
  disabled?: boolean;
  position?: 'top' | 'bottom';
  /** The bubble takes the width of its longest line (up to `HINT_FIT_MAX_WIDTH`) instead of the fixed 300: for tooltips of one-line rows. */
  fit?: boolean | string;
}

/** The widest a `fit` tooltip grows; a longer line is cut by its own rule, not wrapped. */
export const HINT_FIT_MAX_WIDTH = 'min(90vw, 40rem)';

/** The widest the chord ring's tooltip grows: its help paragraphs and key rows wrap at this width, its one-line rows stay whole. */
export const RING_TIP_MAX_WIDTH = 'min(90vw, 26rem)';

/**
 * A tooltip on an existing element, for text built from the current values (it replaces a native `title`). Same look, delay and
 * on/off as `Tip` (Developer menu); the child keeps its own size and position.
 */
export function Hint({ children, k, label, dynamic, disabled, position = 'top', fit }: HintProps) {
  const tipProps = useTooltipProps();
  return (
    <LabTooltip
      multiline
      {...(fit
        ? { w: 'max-content', maw: typeof fit === 'string' ? fit : HINT_FIT_MAX_WIDTH }
        : { w: 300 })}
      {...tipProps}
      disabled={tipProps.disabled || disabled}
      position={position}
      events={{ hover: true, focus: true, touch: true }}
      label={
        <TipBody entry={k ? TIPS[k] : undefined} label={k ? undefined : label} extra={dynamic} />
      }
    >
      {children}
    </LabTooltip>
  );
}

/** A number or identifier: DM Mono, tabular. */
export function Num({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <Data span className={classes.num} c={muted ? 'dimmed' : undefined}>
      {children}
    </Data>
  );
}

/** Name (muted) and value (text): the parameter-list grammar. */
export function Row({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <div className={classes.kv}>
      <span className={classes.kvName}>{name}</span>
      <span className={classes.kvValue}>{children}</span>
    </div>
  );
}

/** A thin panel header strip: title left, tools right. */
export function Strip({
  title,
  children,
  id,
}: {
  title: ReactNode;
  children?: ReactNode;
  id?: string;
}) {
  const pinActions = useContext(PinActionsContext);
  return (
    <div className={classes.strip}>
      <h2 className={classes.stripTitle} id={id}>
        {title}
      </h2>
      <div className={classes.stripTools}>
        {children}
        {pinActions}
      </div>
    </div>
  );
}

/** Inside a pinned column, the move and unpin buttons the panel's own header strip shows after its tools. */
export const PinActionsContext = createContext<ReactNode>(null);

/**
 * Click and keyboard handlers for a note in any view: a plain click or Enter/Space toggles it in the subset;
 * Alt+click or Alt+Enter pins it (or unpins it) in the inspector, and does not toggle.
 */
/** Row handlers: like `noteHandlers`, but the keys only act when the row itself has focus (not a button or box inside it). */
export function rowHandlers(
  lab: { clickNote: (i: number) => void; pinNote: (i: number) => void },
  i: number
) {
  const h = noteHandlers(lab, i);
  return {
    onClick: h.onClick,
    onKeyDown: (e: {
      key: string;
      altKey: boolean;
      preventDefault: () => void;
      target: unknown;
      currentTarget: unknown;
    }) => {
      if (e.target === e.currentTarget) {
        h.onKeyDown(e);
      }
    },
  };
}

/**
 * The preview a modifier click asks for: Ctrl (Cmd on a Mac) = listed, Shift = pure, both = both together. Null for a
 * plain click, and for Alt (Alt+click pins).
 */
export function previewKind(e: {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): PreviewKind | null {
  const ctrl = e.ctrlKey || e.metaKey;
  if (e.altKey || (!ctrl && !e.shiftKey)) {
    return null;
  }
  return ctrl && e.shiftKey ? 'both' : ctrl ? 'listed' : 'pure';
}

export function noteHandlers(
  lab: { clickNote: (i: number) => void; pinNote: (i: number) => void },
  i: number
) {
  return {
    onClick: (e: { altKey: boolean }) => (e.altKey ? lab.pinNote(i) : lab.clickNote(i)),
    onKeyDown: (e: { key: string; altKey: boolean; preventDefault: () => void }) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (e.altKey) {
          lab.pinNote(i);
        } else {
          lab.clickNote(i);
        }
      }
    },
  };
}

/** Signed one-decimal cents with the sign always printed (the second channel next to a sharp/flat color). */
export const signed = (x: number, dp = 1) => {
  const t = x.toFixed(dp);
  return Number(t) === 0 ? (0).toFixed(dp) : (x > 0 ? '+' : '') + t;
};

/** The error band of a SIZE in cents (pass `Math.abs(error)`): 0 exact, 1 under 5, 2 under 15, 3 under 30, 4 beyond. It names the strength only; the signed colors (orange sharp, cyan flat) come from `state/tileColors.ts` `signedErrorTile` and `signedErrorTextColor`. */
export const severity = errorBand;
/** Sign of a cents error for display: "+", the minus sign U+2212, or "" when it is exact (under 0.05 c). */
export const signChar = (x: number) => (Math.abs(x) < 0.05 ? '' : x > 0 ? '+' : '−');
/** A signed cents value with its unit and no space, e.g. "+21.5 c" or "−21.5 c"; exact reads "0 c". */
export const signedCents = (x: number, dp = 1) =>
  Math.abs(x) < 0.05 ? '0 c' : `${signChar(x)}${Math.abs(x).toFixed(dp)} c`;

export const SEV_LABEL = ['exact', 'under 5 c', '5 to 15 c', '15 to 30 c', '30 c or more'];

import { Textarea, TextInput, ScrubNumber } from '../../../ui';
import type { PreviewKind } from '../audio/plan';
export {
  useIsNoteChord,
  useIsNoteHovered,
  useIsNotePinned,
  useIsNoteSounding,
  useLab,
  useLabSeams,
  useLabSlow,
  useLiveChord,
  useLiveChordHoverPitches,
  useLiveChordPicked,
  useLiveHover,
  useLivePin,
  useLivePreview,
  useLiveSelect,
  useLiveSelected,
  useLiveSounding,
  useLiveSoundingChords,
  useLiveSoundingGhosts,
  useLiveSoundingMarks,
  useLiveSoundingPitches,
  useLiveStore,
  useViz,
} from '../state/context';

/** How long typing pauses before a text-driven field rebuild (the prototype's `regen()` delay). */
export const REGEN_DELAY_MS = 120;

/**
 * A value edited by typing, committed after the typing pauses (so typing "3/2" never rebuilds the field for "3" and drops
 * selected notes). `change(v, false)` shows the text but commits nothing. `flush` commits at once (Enter, blur, unmount).
 */
function useDebouncedField<T>(value: T, commit: (v: T) => void) {
  const [local, setLocal] = useState<T>(value);
  const pending = useRef<{ v: T } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  useEffect(() => {
    if (!pending.current) {
      setLocal(value);
    }
  }, [value]);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const p = pending.current;
    pending.current = null;
    if (p) {
      commitRef.current(p.v);
    }
  }, []);
  const change = (v: T, valid = true) => {
    setLocal(v);
    window.clearTimeout(timer.current);
    if (!valid) {
      pending.current = null;
      return;
    }
    pending.current = { v };
    timer.current = window.setTimeout(flush, REGEN_DELAY_MS);
  };
  useEffect(() => flush, [flush]);
  return { local, setLocal, change, flush };
}

/**
 * A number field that lets the user clear and retype: the text is local while editing, a valid number (whole by default;
 * pass `allowDecimal`) is committed once typing pauses (or on blur), and the field snaps back to the stored value on blur.
 * Never commits NaN or an out-of-range number.
 */
export function CommitNumber({
  value,
  onCommit,
  min,
  max,
  'aria-label': ariaLabel,
  label,
  prefix,
  suffix,
  placeholder,
  disabled,
  className,
  allowDecimal,
  w,
}: {
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  'aria-label'?: string;
  label?: string;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: string;
  hideControls?: boolean;
  allowDecimal?: boolean;
  decimalScale?: number;
  w?: string | number;
}) {
  const bounds: [number, number] | undefined =
    min !== undefined && max !== undefined ? [min, max] : undefined;
  return (
    <ScrubNumber
      aria-label={ariaLabel}
      label={label}
      prefix={prefix}
      suffix={suffix}
      placeholder={placeholder}
      disabled={disabled}
      className={className}
      style={w !== undefined ? { width: w } : undefined}
      step={allowDecimal ? 0.1 : 1}
      clamp={bounds}
      value={value}
      onChange={(n) => onCommit(allowDecimal ? n : Math.trunc(n))}
    />
  );
}

/**
 * `CommitNumber` that may also be empty: clearing the box commits `null`, a valid number
 * commits as usual, and a number out of range is never accepted. For an optional setting such as the odd limit filter.
 */
export function CommitOptionalNumber({
  value,
  onCommit,
  min,
  max,
  'aria-label': ariaLabel,
  label,
  prefix,
  suffix,
  placeholder,
  disabled,
  className,
  allowDecimal,
  w,
}: {
  value: number | null;
  onCommit: (n: number | null) => void;
  min?: number;
  max?: number;
  'aria-label'?: string;
  label?: string;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: string;
  hideControls?: boolean;
  allowDecimal?: boolean;
  decimalScale?: number;
  w?: string | number;
}) {
  const bounds: [number, number] | undefined =
    min !== undefined && max !== undefined ? [min, max] : undefined;
  return (
    <ScrubNumber
      aria-label={ariaLabel}
      label={label}
      prefix={prefix}
      suffix={suffix}
      placeholder={placeholder}
      disabled={disabled}
      className={className}
      style={w !== undefined ? { width: w } : undefined}
      step={allowDecimal ? 0.1 : 1}
      clamp={bounds}
      value={value}
      onChange={(n) => onCommit(allowDecimal ? n : Math.trunc(n))}
      onEmpty={() => onCommit(null)}
    />
  );
}

/** A text field whose value is committed once typing pauses, on Enter and on blur. */
export function DebouncedText({
  value,
  onCommit,
  ...rest
}: { value: string; onCommit: (v: string) => void } & Omit<
  TextInputProps,
  'value' | 'onChange' | 'onBlur'
>) {
  const f = useDebouncedField(value, onCommit);
  return (
    <TextInput
      {...rest}
      value={f.local}
      onChange={(e) => f.change(e.currentTarget.value)}
      onBlur={f.flush}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          f.flush();
        }
      }}
    />
  );
}

/** A multi-line text field whose value is committed once typing pauses and on blur. */
export function DebouncedTextarea({
  value,
  onCommit,
  ...rest
}: { value: string; onCommit: (v: string) => void } & Omit<
  TextareaProps,
  'value' | 'onChange' | 'onBlur'
>) {
  const f = useDebouncedField(value, onCommit);
  return (
    <Textarea
      {...rest}
      value={f.local}
      onChange={(e) => f.change(e.currentTarget.value)}
      onBlur={f.flush}
    />
  );
}
