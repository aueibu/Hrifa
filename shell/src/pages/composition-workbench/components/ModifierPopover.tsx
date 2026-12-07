import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { listen } from '../../../lib/core';
import { Button, CloseIconButton, KitScope, MuteButton, Row } from '../../../ui';
import { useCompositionSettingsSelector } from '../compositionSettings';
import type { PacketBlock } from '../dataBlock';
import { EnsureDataBlockOps } from '../dataBlockOps';
import {
  DATA_BLOCK_SCHEMA_VERSION,
  isPacketBlock,
  type AuditionContext,
  type StoredDataBlock,
} from '../dataBlocks/registry';
import { PITCH_SET_TYPE_ID } from '../dataBlocks/types/pitchSet';
import { nextDataBlockName } from '../dataBlockTypes';
import { newDataBlockId, useDeskActions } from '../desk';
import { isTyping } from '../inputScope';
import { getModifierDef, type ModifierControl } from '../scene/modifiers';
import {
  applyModifier,
  moveModifier,
  removeModifier,
  setModifierMute,
  setModifierParam,
  setModifierRef,
  type SceneOpResult,
} from '../scene/sceneOps';
import type { ModifierInstance } from '../scene/sceneTypes';
import { DataBlockMenu } from './DataBlockMenu';
import { ModifierControlField, effectiveControlValue } from './ModifierControlField';
import { PitchSetRingControl } from './PitchSetRingControl';
import { PITCH_SET_PRESETS, buildPitchSetPacket, readPitchSetEntries } from './pitchSetRingModel';
import { newSceneEnv } from './SceneEditorContext';
import classes from './ModifierChainStrip.module.css';

const DEFAULT_POPOVER_WIDTH = 280;
const EDGE_MARGIN = 6;

export function isModifierControlVisible(
  control: ModifierControl,
  controls: readonly ModifierControl[],
  params: Record<string, unknown>,
  defaults: Record<string, unknown>
): boolean {
  if (!control.showWhen) {
    return true;
  }
  const controlling = controls.find((entry) => entry.key === control.showWhen?.key);
  const current = controlling
    ? effectiveControlValue(controlling, params, defaults)
    : (params[control.showWhen.key] ?? defaults[control.showWhen.key]);
  return current === control.showWhen.equals;
}

export interface ModifierPopoverProps {
  objectId: string;
  modifier: ModifierInstance;
  index: number;
  last: boolean;
  deskReason: string | null;
  problem: string;
  context: AuditionContext;
  blocks: readonly StoredDataBlock[];
  clipCents?: readonly number[];
  stripRef: RefObject<HTMLDivElement | null>;
  getAnchorEl: () => HTMLButtonElement | null;
  apply(
    run: (list: readonly StoredDataBlock[]) => SceneOpResult,
    coalesceKey?: string
  ): string | null;
  onApplyModifier?(run: (list: readonly StoredDataBlock[]) => SceneOpResult): SceneOpResult;
  onClose(): void;
}

/**
 * Anchored floating inspector popover for one modifier in the Note Editor's bottom chain strip.
 * Reuses `ModifierControlField`, `DataBlockMenu`, `MuteButton`, and `sceneOps` directly.
 */
export function ModifierPopover({
  objectId,
  modifier,
  index,
  last,
  deskReason,
  problem,
  context,
  blocks,
  clipCents,
  stripRef,
  getAnchorEl,
  apply,
  onApplyModifier,
  onClose,
}: ModifierPopoverProps) {
  const { commitDataBlockEditById } = useDeskActions();
  const edo = useCompositionSettingsSelector((settings) => settings.edo);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [leftPx, setLeftPx] = useState(EDGE_MARGIN);
  const [opError, setOpError] = useState<string | null>(null);

  const def = getModifierDef(modifier.type);
  const hasInlineRing = Boolean(
    def?.refSlots.some((slot) => {
      if (!slot.accepts.includes(PITCH_SET_TYPE_ID)) {
        return false;
      }
      const refId = modifier.refs[slot.slot]?.id;
      const target = refId ? blocks.find((block) => block.id === refId) : undefined;
      return target?.typeId === PITCH_SET_TYPE_ID && target.payload.kind === 'packet';
    })
  );

  useEffect(() => {
    setOpError(null);
  }, [modifier.id]);

  useEffect(() => {
    const sub = listen(document, 'keydown', (event) => {
      const keyEvent = event as KeyboardEvent;
      if (keyEvent.key !== 'Escape' || keyEvent.defaultPrevented || isTyping(keyEvent.target)) {
        return;
      }
      const hasOpenDropdown = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.mantine-Combobox-dropdown, .mantine-Popover-dropdown, .mantine-Menu-dropdown'
        )
      ).some((el) => el.style.display !== 'none' && el.getAttribute('aria-hidden') !== 'true');
      if (hasOpenDropdown) {
        return;
      }
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      onClose();
    });
    return () => sub.terminate();
  }, [onClose]);

  useLayoutEffect(() => {
    const stripEl = stripRef.current;
    const anchorEl = getAnchorEl();
    const popEl = popoverRef.current;
    if (!stripEl || !anchorEl || !popEl) {
      return;
    }
    const stripRect = stripEl.getBoundingClientRect();
    const chipRect = anchorEl.getBoundingClientRect();
    if (stripRect.width <= 0) {
      setLeftPx(EDGE_MARGIN);
      return;
    }
    const popWidth =
      popEl.offsetWidth || popEl.getBoundingClientRect().width || DEFAULT_POPOVER_WIDTH;
    const desired = chipRect.left - stripRect.left + chipRect.width / 2 - popWidth / 2;
    const maxLeft = Math.max(EDGE_MARGIN, stripRect.width - popWidth - EDGE_MARGIN);
    setLeftPx(Math.max(EDGE_MARGIN, Math.min(desired, maxLeft)));
  }, [stripRef, getAnchorEl, modifier.id, index, hasInlineRing]);

  const runApply = useCallback(
    (run: (list: readonly StoredDataBlock[]) => SceneOpResult, coalesceKey?: string) => {
      const err = apply(run, coalesceKey);
      setOpError(err);
      return err;
    },
    [apply]
  );

  if (!def) {
    return null;
  }

  const id = modifier.id;
  const params = modifier.params;
  const defaults = def.defaults();
  const setParam = (key: string, value: unknown, coalesceKey?: string) =>
    runApply((list) => setModifierParam(list, objectId, id, key, value), coalesceKey);

  const applyReason = modifier.mute ? 'Turn the modifier on to apply it.' : null;
  const applyInfo =
    index > 0
      ? 'Bake this modifier (and any active modifiers before it) into a new Notes data-block; muted and downstream modifiers stay in the stack.'
      : 'Bake this modifier into a new Notes data-block and remove it from the stack.';
  const leftReason = index === 0 ? 'It is already at the start of the chain.' : null;
  const rightReason = last ? 'It is already at the end of the chain.' : null;
  const displayProblem = problem || opError || '';

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`${def.label} modifier`}
      data-non-modal-overlay="true"
      className={hasInlineRing ? `${classes.popover} ${classes.popoverWithRing}` : classes.popover}
      style={{ left: `${leftPx}px` }}
    >
      <div className={classes.popoverHead}>
        <span className={classes.popoverTitle} title={def.label}>
          {def.label}
        </span>
        <MuteButton
          label={`Mute ${def.label}`}
          pressed={modifier.mute}
          disabled={deskReason !== null}
          info={deskReason ?? 'Skip this modifier. Muted skips it.'}
          onToggle={(next) => runApply((list) => setModifierMute(list, objectId, id, next))}
        />
        <Button
          size="compact-xs"
          variant="subtle"
          aria-label={`Move ${def.label} Left`}
          disabled={deskReason !== null || leftReason !== null}
          data-info={deskReason ?? leftReason ?? 'Move this modifier left. It runs earlier.'}
          onClick={() => runApply((list) => moveModifier(list, objectId, id, 'up'))}
        >
          ←
        </Button>
        <Button
          size="compact-xs"
          variant="subtle"
          aria-label={`Move ${def.label} Right`}
          disabled={deskReason !== null || rightReason !== null}
          data-info={deskReason ?? rightReason ?? 'Move this modifier right. It runs later.'}
          onClick={() => runApply((list) => moveModifier(list, objectId, id, 'down'))}
        >
          →
        </Button>
        <Button
          size="compact-xs"
          variant="default"
          aria-label={`Apply ${def.label}`}
          disabled={deskReason !== null || applyReason !== null}
          data-info={deskReason ?? applyReason ?? applyInfo}
          onClick={() => {
            const run = (list: readonly StoredDataBlock[]) =>
              applyModifier(list, newSceneEnv(), objectId, id, context);
            if (onApplyModifier) {
              const res = onApplyModifier(run);
              setOpError(res.ok ? null : res.error);
              if (res.ok) {
                onClose();
              }
              return;
            }
            const err = runApply(run);
            if (err === null) {
              onClose();
            }
          }}
        >
          Apply
        </Button>
        <CloseIconButton
          label={`Remove ${def.label}`}
          disabled={deskReason !== null}
          data-info={deskReason ?? 'Remove this modifier from the stack.'}
          onClick={() => {
            const err = runApply((list) => removeModifier(list, objectId, id));
            if (err === null) {
              onClose();
            }
          }}
        />
      </div>
      <KitScope propertySplit className={classes.popoverBody}>
        <EnsureDataBlockOps>
          {def.refSlots.map((slot) => {
            const target = modifier.refs[slot.slot]
              ? blocks.find((block) => block.id === modifier.refs[slot.slot]?.id)
              : undefined;
            const hasRef = Boolean(modifier.refs[slot.slot]);
            const acceptsPitchSet = slot.accepts.includes(PITCH_SET_TYPE_ID);
            const pitchSetTarget =
              target && target.typeId === PITCH_SET_TYPE_ID && isPacketBlock(target)
                ? target
                : null;
            return (
              <Fragment key={slot.slot}>
                <Row name={slot.label}>
                  <DataBlockMenu
                    spec={{ accepts: [...slot.accepts] }}
                    label={target?.name ?? 'None'}
                    ariaLabel={`${slot.label} of ${def.label}`}
                    info="The pitches this modifier works with. A Pitch set gives exact cents."
                    selectedId={target?.id ?? null}
                    disabledReason={deskReason}
                    onPick={(row) =>
                      runApply((list) =>
                        setModifierRef(list, objectId, id, slot.slot, row.block.id)
                      )
                    }
                  />
                  <Button
                    variant="default"
                    disabled={deskReason !== null || !hasRef}
                    data-info={
                      deskReason ??
                      (!hasRef
                        ? 'No pitch set is linked.'
                        : 'Clear the pitch set. The object is silent until one is chosen.')
                    }
                    onClick={() =>
                      runApply((list) => setModifierRef(list, objectId, id, slot.slot, null))
                    }
                  >
                    None
                  </Button>
                  {acceptsPitchSet && (
                    <Button
                      size="compact-xs"
                      variant="default"
                      aria-label={`New Pitch set for ${slot.label} of ${def.label}`}
                      disabled={deskReason !== null}
                      data-info={
                        deskReason ?? 'Create a new Pitch set on the desk and link it to this slot.'
                      }
                      onClick={() =>
                        runApply((list) => {
                          const created: PacketBlock = {
                            schemaVersion: DATA_BLOCK_SCHEMA_VERSION,
                            id: newDataBlockId(),
                            typeId: PITCH_SET_TYPE_ID,
                            name: nextDataBlockName(list, 'Pitch set'),
                            createdAt: new Date().toISOString(),
                            payload: {
                              kind: 'packet',
                              packet: buildPitchSetPacket(PITCH_SET_PRESETS[0].entries),
                            },
                          };
                          return setModifierRef(
                            [...list, created],
                            objectId,
                            id,
                            slot.slot,
                            created.id
                          );
                        })
                      }
                    >
                      + New
                    </Button>
                  )}
                </Row>
                {pitchSetTarget && (
                  <PitchSetRingControl
                    compact
                    entries={readPitchSetEntries(pitchSetTarget.payload.packet)}
                    clipCents={clipCents}
                    showSnapLines
                    clipLegendLabel="Clip notes (snap)"
                    showPresetRow
                    showTextInput
                    projectEdo={edo}
                    disabled={deskReason !== null}
                    onCommitEntries={(next) => {
                      const res = commitDataBlockEditById(
                        pitchSetTarget.id,
                        buildPitchSetPacket(next, pitchSetTarget.payload.packet),
                        'pitch-set-ring-edit',
                        { handEdit: true }
                      );
                      setOpError(res.ok ? null : res.error);
                    }}
                  />
                )}
              </Fragment>
            );
          })}
        </EnsureDataBlockOps>
        {def.controls
          .filter((control) => isModifierControlVisible(control, def.controls, params, defaults))
          .map((control) => (
            <ModifierControlField
              key={control.key}
              control={control}
              modifierLabel={def.label}
              objectId={objectId}
              modifierId={id}
              params={params}
              defaults={defaults}
              deskReason={deskReason}
              setParam={setParam}
            />
          ))}
        {displayProblem !== '' && (
          <div className={classes.problemLine} role="status" title={displayProblem}>
            {displayProblem}
          </div>
        )}
      </KitScope>
    </div>
  );
}
