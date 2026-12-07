import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu } from '@mantine/core';
import { listen } from '../../../lib/core';
import { Button } from '../../../ui';
import { useCompositionSettingsSelector } from '../compositionSettings';
import { useOptionalDataBlockEditorSession } from '../DataBlockEditorSessionProvider';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { useDeskActions, useDeskSelector, useDeskStatus } from '../desk';
import { recordGroup } from '../history';
import { transportRhythmContext } from '../rhythmRealization';
import { modifierProblems } from '../scene/evaluateScene';
import { getModifierDef, modifierDefs, type ModifierControl } from '../scene/modifiers';
import { addModifier, moveModifier, type SceneOpResult } from '../scene/sceneOps';
import { useSceneSessionSelector } from '../scene/sceneSession';
import {
  objectDataOf,
  resolvedObjectFields,
  type ModifierInstance,
  type ObjectData,
} from '../scene/sceneTypes';
import { deepEqualData } from '../scene/sceneViews';
import { layerSound } from '../sounds';
import { effectiveControlValue } from './ModifierControlField';
import { isModifierControlVisible, ModifierPopover } from './ModifierPopover';
import { useOpenDataBlock } from './OpenDataBlockContext';
import { extractNotePacketCents } from './pitchSetRingModel';
import { NO_DESK, newSceneEnv } from './SceneEditorContext';
import classes from './ModifierChainStrip.module.css';

export interface ModifierChainStripProps {
  dataBlockId: string;
  openModifierId?: string | null;
  onOpenModifierChange?: (id: string | null) => void;
}

export interface ResolvedTarget {
  targetObjectId: string;
  modifiers: ModifierInstance[];
}

export function resolveTargetObject(
  allDataBlocks: readonly StoredDataBlock[],
  selectedId: string | null,
  dataBlockId: string
): ResolvedTarget | null {
  const byId = new Map(allDataBlocks.map((block) => [block.id, block]));
  const matchBlock = (
    block: StoredDataBlock | undefined
  ): {
    block: StoredDataBlock;
    effective: ObjectData;
    sourceBlock: StoredDataBlock | null;
  } | null => {
    const data = objectDataOf(block);
    if (!block || !data) {
      return null;
    }
    const resolved = resolvedObjectFields(data, byId);
    if (resolved.effective.primaryDataRef?.id !== dataBlockId) {
      return null;
    }
    return { block, effective: resolved.effective, sourceBlock: resolved.sourceBlock };
  };

  const selectedMatch = selectedId ? matchBlock(byId.get(selectedId)) : null;
  if (selectedMatch) {
    return {
      targetObjectId: selectedMatch.sourceBlock?.id ?? selectedMatch.block.id,
      modifiers: selectedMatch.effective.modifiers,
    };
  }

  for (const block of allDataBlocks) {
    const candidate = matchBlock(block);
    if (candidate) {
      return {
        targetObjectId: candidate.sourceBlock?.id ?? candidate.block.id,
        modifiers: candidate.effective.modifiers,
      };
    }
  }
  return null;
}

function reorderModifierInList(
  blocks: readonly StoredDataBlock[],
  objectId: string,
  modifierId: string,
  fromIndex: number,
  toIndex: number
): SceneOpResult {
  if (fromIndex === toIndex) {
    return { ok: true, blocks: [...blocks], created: [] };
  }
  const direction = toIndex < fromIndex ? 'up' : 'down';
  const steps = Math.abs(toIndex - fromIndex);
  let cur: readonly StoredDataBlock[] = blocks;
  for (let i = 0; i < steps; i += 1) {
    const res = moveModifier(cur, objectId, modifierId, direction);
    if (!res.ok) {
      return res;
    }
    cur = res.blocks;
  }
  return { ok: true, blocks: [...cur], created: [] };
}

function formatControlSummary(control: ModifierControl, value: string | number | boolean): string {
  if (control.kind === 'number') {
    const rounded = typeof value === 'number' ? Math.round(value * 1000) / 1000 : value;
    return `${rounded}${control.suffix ?? ''}`;
  }
  if (control.kind === 'choice') {
    const match = control.options.find((option) => option.value === value);
    return match ? match.label : String(value);
  }
  if (control.kind === 'toggle') {
    return value ? control.label : 'Off';
  }
  return String(value);
}

function summarizeModifier(modifier: ModifierInstance, blocks: readonly StoredDataBlock[]): string {
  const def = getModifierDef(modifier.type);
  if (!def) {
    return '';
  }
  const defaults = def.defaults();
  const visible = def.controls.filter((control) =>
    isModifierControlVisible(control, def.controls, modifier.params, defaults)
  );
  const changed = visible.find(
    (control) =>
      effectiveControlValue(control, modifier.params, defaults) !==
      effectiveControlValue(control, defaults, defaults)
  );
  if (changed) {
    return formatControlSummary(changed, effectiveControlValue(changed, modifier.params, defaults));
  }
  for (const slot of def.refSlots) {
    const refId = modifier.refs[slot.slot]?.id;
    if (refId) {
      const target = blocks.find((block) => block.id === refId);
      if (target) {
        return target.name;
      }
    }
  }
  if (visible.length > 0) {
    return formatControlSummary(
      visible[0],
      effectiveControlValue(visible[0], modifier.params, defaults)
    );
  }
  return '';
}

/**
 * Calm bottom modifier chain strip inside the Note Editor, with clickable chips, horizontal
 * drag-to-reorder, `Add Modifier ▾`, and an anchored `ModifierPopover`.
 */
export function ModifierChainStrip({
  dataBlockId,
  openModifierId: controlledOpenId,
  onOpenModifierChange,
}: ModifierChainStripProps) {
  const allDataBlocks = useDeskSelector((snapshot) => snapshot.allDataBlocks);
  const { latestDataBlockList, applyDataBlockList } = useDeskActions();
  const { loading, locked } = useDeskStatus();
  const openDataBlock = useOpenDataBlock();
  const editorSession = useOptionalDataBlockEditorSession();
  const selectedId = useSceneSessionSelector((session) => session.selectedId);
  const pulseUnit = useCompositionSettingsSelector(
    (settings) => transportRhythmContext(settings.transport).pulseUnit,
    deepEqualData
  );
  const rhythm = useCompositionSettingsSelector((settings) => settings.sounds.rhythm);

  const [internalOpenId, setInternalOpenId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{ index: number; side: 'before' | 'after' } | null>(
    null
  );
  const stripRef = useRef<HTMLDivElement | null>(null);
  const chipRefs = useRef(new Map<string, HTMLButtonElement | null>());

  const activeOpenId = controlledOpenId !== undefined ? controlledOpenId : internalOpenId;
  const setOpenId = useCallback(
    (next: string | null) => {
      if (controlledOpenId === undefined) {
        setInternalOpenId(next);
      }
      onOpenModifierChange?.(next);
    },
    [controlledOpenId, onOpenModifierChange]
  );

  const deskReason = loading || locked ? NO_DESK : null;

  const target = useMemo(
    () => resolveTargetObject(allDataBlocks, selectedId, dataBlockId),
    [allDataBlocks, selectedId, dataBlockId]
  );

  const targetObjectId = target?.targetObjectId ?? null;
  const context = useMemo(
    () => ({ pulseUnit, rhythmSound: layerSound(rhythm, 0) }),
    [pulseUnit, rhythm]
  );

  const problems = useMemo(
    () => (targetObjectId ? modifierProblems(allDataBlocks, targetObjectId, context) : []),
    [allDataBlocks, targetObjectId, context]
  );

  const sourceBlock = useMemo(
    () => allDataBlocks.find((block) => block.id === dataBlockId),
    [allDataBlocks, dataBlockId]
  );
  const clipCents = useMemo(
    () =>
      sourceBlock?.payload.kind === 'packet'
        ? extractNotePacketCents(sourceBlock.payload.packet)
        : [],
    [sourceBlock]
  );

  const targetModifiers = target?.modifiers ?? [];
  const activeIndex = activeOpenId ? targetModifiers.findIndex((m) => m.id === activeOpenId) : -1;
  const activeModifier = activeIndex >= 0 ? targetModifiers[activeIndex] : null;
  const hasOpenPopover = activeModifier !== null;
  const handleClose = useCallback(() => setOpenId(null), [setOpenId]);
  const getActiveAnchorEl = useCallback(
    () => (activeOpenId ? (chipRefs.current.get(activeOpenId) ?? null) : null),
    [activeOpenId]
  );

  useEffect(() => {
    if (!hasOpenPopover) {
      return;
    }
    const sub = listen(document, 'pointerdown', (event) => {
      const node = event.target instanceof Element ? event.target : null;
      if (!node) {
        return;
      }
      if (stripRef.current?.contains(node)) {
        return;
      }
      if (
        node.closest(
          '[data-combobox-dropdown], .mantine-Combobox-dropdown, .mantine-Popover-dropdown, .mantine-Menu-dropdown'
        )
      ) {
        return;
      }
      setOpenId(null);
    });
    return () => sub.terminate();
  }, [hasOpenPopover, setOpenId]);

  const commit = useCallback(
    (
      run: (list: readonly StoredDataBlock[]) => SceneOpResult,
      coalesceKey?: string
    ): SceneOpResult => {
      const result = run(latestDataBlockList());
      if (!result.ok) {
        return result;
      }
      let accepted = true;
      recordGroup(
        () => {
          accepted = applyDataBlockList(
            result.blocks,
            coalesceKey === undefined ? undefined : { coalesce: true, coalesceKey }
          );
        },
        coalesceKey === undefined ? undefined : { coalesceKey }
      );
      return accepted ? result : { ok: false, error: NO_DESK };
    },
    [latestDataBlockList, applyDataBlockList]
  );

  const apply = useCallback(
    (run: (list: readonly StoredDataBlock[]) => SceneOpResult, coalesceKey?: string) => {
      const res = commit(run, coalesceKey);
      return res.ok ? null : res.error;
    },
    [commit]
  );

  const handleApplyModifier = useCallback(
    (run: (list: readonly StoredDataBlock[]) => SceneOpResult) => {
      const res = commit(run);
      if (res.ok && res.created[0]) {
        editorSession?.carryView(dataBlockId, res.created[0]);
        openDataBlock?.(res.created[0]);
      }
      return res;
    },
    [commit, editorSession, dataBlockId, openDataBlock]
  );

  if (!target || !targetObjectId) {
    return null;
  }

  const { modifiers } = target;

  return (
    <div ref={stripRef} className={classes.strip} aria-label="Modifier chain">
      <div className={classes.actions}>
        <Menu position="top-start" withinPortal={false} transitionProps={{ duration: 0 }}>
          <Menu.Target>
            <Button
              size="compact-xs"
              variant="default"
              disabled={deskReason !== null}
              data-info={deskReason ?? 'Add a modifier at the end of the chain. It runs last.'}
            >
              Add Modifier <span aria-hidden>▾</span>
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {modifierDefs().map((def) => (
              <Menu.Item
                key={def.id}
                onClick={() => {
                  const res = commit((list) =>
                    addModifier(list, newSceneEnv(), targetObjectId, def.id)
                  );
                  if (res.ok && res.created[0]) {
                    setOpenId(res.created[0]);
                  }
                }}
              >
                {def.label}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      </div>
      <div className={classes.chain}>
        {modifiers.length === 0 ? (
          <span className={classes.emptyHint}>No modifiers</span>
        ) : (
          modifiers.map((modifier, index) => {
            const def = getModifierDef(modifier.type);
            if (!def) {
              return null;
            }
            const summary = summarizeModifier(modifier, allDataBlocks);
            const problem = problems.find((entry) => entry.modifierId === modifier.id)?.text ?? '';
            const isActive = activeModifier?.id === modifier.id;
            const dropSide = dropTarget?.index === index ? dropTarget.side : undefined;
            const chipClasses = [
              classes.chip,
              isActive ? classes.chipActive : '',
              modifier.mute ? classes.chipMuted : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <Fragment key={modifier.id}>
                {index > 0 && (
                  <span className={classes.chevron} aria-hidden="true">
                    ›
                  </span>
                )}
                <Button
                  ref={(el) => {
                    if (el) {
                      chipRefs.current.set(modifier.id, el);
                    } else {
                      chipRefs.current.delete(modifier.id);
                    }
                  }}
                  size="compact-xs"
                  variant={isActive ? 'light' : 'default'}
                  className={chipClasses}
                  aria-expanded={isActive}
                  aria-label={`${def.label}${summary ? ` ${summary}` : ''}${modifier.mute ? ' (muted)' : ''}`}
                  data-active={isActive ? 'true' : undefined}
                  data-muted={modifier.mute ? 'true' : undefined}
                  data-drop-side={dropSide}
                  draggable={deskReason === null}
                  onClick={() => setOpenId(isActive ? null : modifier.id)}
                  onDragStart={(event) => {
                    event.dataTransfer?.setData('text/plain', `mod:${index}:${modifier.id}`);
                    setDragIndex(index);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragIndex === null) {
                      return;
                    }
                    if (dragIndex === index) {
                      setDropTarget(null);
                      return;
                    }
                    const rect = event.currentTarget.getBoundingClientRect();
                    const side = event.clientX > rect.left + rect.width / 2 ? 'after' : 'before';
                    setDropTarget({ index, side });
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null && dropTarget) {
                      const dragged = modifiers[dragIndex];
                      let to =
                        dropTarget.side === 'after' ? dropTarget.index + 1 : dropTarget.index;
                      if (dragIndex < to) {
                        to -= 1;
                      }
                      if (dragged && dragIndex !== to) {
                        apply((list) =>
                          reorderModifierInList(list, targetObjectId, dragged.id, dragIndex, to)
                        );
                      }
                    }
                    setDragIndex(null);
                    setDropTarget(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDropTarget(null);
                  }}
                >
                  <span className={classes.chipInner}>
                    {problem !== '' && (
                      <span
                        className={classes.problemDot}
                        title={problem}
                        aria-label={`Problem: ${problem}`}
                      />
                    )}
                    <span className={classes.chipName}>{def.label}</span>
                    {summary !== '' && <span className={classes.chipSummary}>{summary}</span>}
                  </span>
                </Button>
              </Fragment>
            );
          })
        )}
      </div>
      {activeModifier && (
        <ModifierPopover
          objectId={targetObjectId}
          modifier={activeModifier}
          index={activeIndex}
          last={activeIndex === modifiers.length - 1}
          deskReason={deskReason}
          problem={problems.find((entry) => entry.modifierId === activeModifier.id)?.text ?? ''}
          context={context}
          blocks={allDataBlocks}
          clipCents={clipCents}
          stripRef={stripRef}
          getAnchorEl={getActiveAnchorEl}
          apply={apply}
          onApplyModifier={handleApplyModifier}
          onClose={handleClose}
        />
      )}
    </div>
  );
}
