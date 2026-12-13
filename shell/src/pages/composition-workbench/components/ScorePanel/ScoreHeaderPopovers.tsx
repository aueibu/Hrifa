import { Fragment, useMemo, useState } from 'react';
import { Popover } from '@mantine/core';
import type { KeySignatureSetting } from '../../../../lib/notation';
import { Button, Checkbox, SegmentedControl, Switch } from '../../../../ui';
import type { StoredDataBlock } from '../../dataBlocks/registry';
import { collectionDataOf, objectDataOf, sceneDataOf, trackDataOf } from '../../scene/sceneTypes';
import { toggleCustomTrack, updateScoreSession, type ScoreSession } from '../../scene/scoreSession';
import { SCORE_HOUSE_STYLE_OPTIONS, type ScoreHouseStyle } from './houseStyle';
import classes from './ScorePanel.module.css';

export const KEY_SIGNATURE_OPTIONS: readonly {
  readonly value: string;
  readonly label: string;
}[] = [
  { value: 'auto', label: 'Auto (from pitch set)' },
  { value: '0', label: '0 (none)' },
  { value: '1', label: '1♯ (F♯)' },
  { value: '2', label: '2♯ (F♯, C♯)' },
  { value: '3', label: '3♯ (F♯, C♯, G♯)' },
  { value: '4', label: '4♯ (F♯, C♯, G♯, D♯)' },
  { value: '5', label: '5♯ (F♯, C♯, G♯, D♯, A♯)' },
  { value: '6', label: '6♯ (F♯, C♯, G♯, D♯, A♯, E♯)' },
  { value: '7', label: '7♯ (F♯, C♯, G♯, D♯, A♯, E♯, B♯)' },
  { value: '-1', label: '1♭ (B♭)' },
  { value: '-2', label: '2♭ (B♭, E♭)' },
  { value: '-3', label: '3♭ (B♭, E♭, A♭)' },
  { value: '-4', label: '4♭ (B♭, E♭, A♭, D♭)' },
  { value: '-5', label: '5♭ (B♭, E♭, A♭, D♭, G♭)' },
  { value: '-6', label: '6♭ (B♭, E♭, A♭, D♭, G♭, C♭)' },
  { value: '-7', label: '7♭ (B♭, E♭, A♭, D♭, G♭, C♭, F♭)' },
];

export function parseKeySignatureOption(value: string | null): KeySignatureSetting | null {
  if (value === null) {
    return null;
  }
  if (value === 'auto') {
    return 'auto';
  }
  const num = Number(value);
  if (Number.isInteger(num) && num >= -7 && num <= 7) {
    return num as KeySignatureSetting;
  }
  return null;
}

interface TreeObjectNode {
  readonly id: string;
  readonly name: string;
  readonly trackId: string;
}

interface TreeTrackNode {
  readonly id: string;
  readonly name: string;
  readonly depth: number;
  readonly objects: readonly TreeObjectNode[];
}

interface TreeCollectionNode {
  readonly id: string;
  readonly name: string;
  readonly depth: number;
  readonly descendantTrackIds: readonly string[];
  readonly descendantObjectIds: readonly string[];
}

type SubsetTreeNode =
  | ({ readonly kind: 'collection' } & TreeCollectionNode)
  | ({ readonly kind: 'track' } & TreeTrackNode);

function buildSubsetTree(
  blocks: readonly StoredDataBlock[],
  sceneId: string | null
): { readonly nodes: readonly SubsetTreeNode[]; readonly allTrackIds: readonly string[] } {
  if (!sceneId) {
    return { nodes: [], allTrackIds: [] };
  }
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const scene = sceneDataOf(byId.get(sceneId));
  const rootId = scene?.rootCollectionRef?.id ?? null;
  if (!rootId) {
    return { nodes: [], allTrackIds: [] };
  }

  const objectsByTrack = new Map<string, TreeObjectNode[]>();
  for (const block of blocks) {
    const trackId = objectDataOf(block)?.trackRef?.id;
    if (trackId !== undefined) {
      const list = objectsByTrack.get(trackId);
      const entry: TreeObjectNode = { id: block.id, name: block.name, trackId };
      if (list) {
        list.push(entry);
      } else {
        objectsByTrack.set(trackId, [entry]);
      }
    }
  }

  const nodes: SubsetTreeNode[] = [];
  const allTrackIds: string[] = [];
  const seenCollections = new Set<string>();
  const seenTracks = new Set<string>();

  const collectDescendantTrackIds = (id: string, visited: Set<string>): string[] => {
    if (visited.has(id)) {
      return [];
    }
    visited.add(id);
    const block = byId.get(id);
    if (!block) {
      return [];
    }
    const track = trackDataOf(block);
    if (track) {
      return track.isReturn === true ? [] : [id];
    }
    const collection = collectionDataOf(block);
    if (!collection) {
      return [];
    }
    const out: string[] = [];
    for (const member of collection.memberRefs) {
      out.push(...collectDescendantTrackIds(member.id, visited));
    }
    return out;
  };

  const walk = (id: string, depth: number) => {
    const block = byId.get(id);
    if (!block) {
      return;
    }
    const track = trackDataOf(block);
    if (track) {
      if (track.isReturn === true || seenTracks.has(id)) {
        return;
      }
      seenTracks.add(id);
      allTrackIds.push(id);
      nodes.push({
        kind: 'track',
        id,
        name: block.name,
        depth,
        objects: objectsByTrack.get(id) ?? [],
      });
      return;
    }
    const collection = collectionDataOf(block);
    if (!collection || seenCollections.has(id)) {
      return;
    }
    seenCollections.add(id);
    const isRoot = id === rootId;
    if (!isRoot) {
      const descendantTrackIds = collectDescendantTrackIds(id, new Set());
      const descendantObjectIds = descendantTrackIds.flatMap((trackId) =>
        (objectsByTrack.get(trackId) ?? []).map((obj) => obj.id)
      );
      nodes.push({
        kind: 'collection',
        id,
        name: block.name,
        depth,
        descendantTrackIds,
        descendantObjectIds,
      });
    }
    const nextDepth = isRoot ? depth : depth + 1;
    for (const member of collection.memberRefs) {
      walk(member.id, nextDepth);
    }
  };

  walk(rootId, 0);
  return { nodes, allTrackIds };
}

function indentClass(depth: number): string {
  if (depth <= 0) {
    return '';
  }
  return depth === 1 ? classes.popoverIndent1 : classes.popoverIndent2;
}

export function ScoreSubsetPopover({
  blocks,
  sceneId,
  session,
}: {
  readonly blocks: readonly StoredDataBlock[];
  readonly sceneId: string | null;
  readonly session: ScoreSession;
}) {
  const [open, setOpen] = useState(false);
  const { nodes, allTrackIds } = useMemo(() => buildSubsetTree(blocks, sceneId), [blocks, sceneId]);

  const trackSet = useMemo(() => new Set(session.customTrackIds), [session.customTrackIds]);
  const objectSet = useMemo(() => new Set(session.customObjectIds), [session.customObjectIds]);

  const handleToggleTrack = (track: TreeTrackNode) => {
    const childObjectIds = new Set(track.objects.map((o) => o.id));
    if (trackSet.has(track.id)) {
      updateScoreSession({
        customTrackIds: session.customTrackIds.filter((id) => id !== track.id),
        customObjectIds: session.customObjectIds.filter((id) => !childObjectIds.has(id)),
      });
    } else {
      updateScoreSession({
        customTrackIds: [...session.customTrackIds, track.id],
        customObjectIds: session.customObjectIds.filter((id) => !childObjectIds.has(id)),
      });
    }
  };

  const handleToggleObject = (track: TreeTrackNode, objectId: string) => {
    const trackSelected = trackSet.has(track.id);
    if (trackSelected) {
      // Unchecking one object inside a fully checked track converts the track to remaining objects.
      const remainingSiblingIds = track.objects
        .filter((obj) => obj.id !== objectId)
        .map((obj) => obj.id);
      const nextTracks = session.customTrackIds.filter((id) => id !== track.id);
      const nextObjects = [
        ...session.customObjectIds.filter(
          (id) => id !== objectId && !remainingSiblingIds.includes(id)
        ),
        ...remainingSiblingIds,
      ];
      updateScoreSession({ customTrackIds: nextTracks, customObjectIds: nextObjects });
      return;
    }

    const nextObjects = objectSet.has(objectId)
      ? session.customObjectIds.filter((id) => id !== objectId)
      : [...session.customObjectIds, objectId];
    const nextObjectSet = new Set(nextObjects);
    const allObjectsChecked =
      track.objects.length > 0 && track.objects.every((obj) => nextObjectSet.has(obj.id));

    if (allObjectsChecked) {
      const childIds = new Set(track.objects.map((o) => o.id));
      updateScoreSession({
        customTrackIds: [...session.customTrackIds, track.id],
        customObjectIds: nextObjects.filter((id) => !childIds.has(id)),
      });
    } else {
      updateScoreSession({ customObjectIds: nextObjects });
    }
  };

  const handleToggleCollection = (col: TreeCollectionNode) => {
    const colTracks = new Set(col.descendantTrackIds);
    const colObjects = new Set(col.descendantObjectIds);
    const allChecked =
      col.descendantTrackIds.length > 0 && col.descendantTrackIds.every((id) => trackSet.has(id));
    if (allChecked) {
      updateScoreSession({
        customTrackIds: session.customTrackIds.filter((id) => !colTracks.has(id)),
        customObjectIds: session.customObjectIds.filter((id) => !colObjects.has(id)),
      });
    } else {
      const nextTracks = [...session.customTrackIds];
      for (const id of col.descendantTrackIds) {
        if (!trackSet.has(id)) {
          nextTracks.push(id);
        }
      }
      updateScoreSession({
        customTrackIds: nextTracks,
        customObjectIds: session.customObjectIds.filter((id) => !colObjects.has(id)),
      });
    }
  };

  const selectedCount = session.customTrackIds.length + session.customObjectIds.length;

  return (
    <Popover
      opened={open}
      onChange={setOpen}
      position="bottom-start"
      withinPortal
      closeOnClickOutside
      closeOnEscape
    >
      <Popover.Target>
        <Button
          variant="default"
          size="xs"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          {selectedCount > 0 ? `Subset (${selectedCount})` : 'Subset'}
        </Button>
      </Popover.Target>
      <Popover.Dropdown className={classes.popoverDropdown} data-non-modal-overlay="true">
        <div className={classes.popoverBody}>
          <div className={classes.popoverHeader}>
            <span>Custom subset</span>
            <div className={classes.popoverActions}>
              <Button
                variant="subtle"
                size="compact-xs"
                onClick={() =>
                  updateScoreSession({ customTrackIds: allTrackIds, customObjectIds: [] })
                }
              >
                All
              </Button>
              <Button
                variant="subtle"
                size="compact-xs"
                onClick={() => updateScoreSession({ customTrackIds: [], customObjectIds: [] })}
              >
                None
              </Button>
            </div>
          </div>
          <div className={classes.popoverTree}>
            {nodes.length === 0 ? (
              <div className={classes.popoverEmpty}>No scene tracks available.</div>
            ) : (
              nodes.map((node) => {
                if (node.kind === 'collection') {
                  const checkedCount = node.descendantTrackIds.filter((id) =>
                    trackSet.has(id)
                  ).length;
                  const allChecked =
                    node.descendantTrackIds.length > 0 &&
                    checkedCount === node.descendantTrackIds.length;
                  const hasDescendantObjects = node.descendantObjectIds.some((id) =>
                    objectSet.has(id)
                  );
                  const someChecked = !allChecked && (checkedCount > 0 || hasDescendantObjects);
                  return (
                    <div
                      key={node.id}
                      className={`${classes.popoverRow} ${indentClass(node.depth)}`}
                    >
                      <Checkbox
                        size="xs"
                        label={node.name}
                        checked={allChecked}
                        indeterminate={someChecked}
                        onChange={() => handleToggleCollection(node)}
                      />
                    </div>
                  );
                }

                const trackChecked = trackSet.has(node.id);
                const partialObjects =
                  !trackChecked && node.objects.some((obj) => objectSet.has(obj.id));

                return (
                  <Fragment key={node.id}>
                    <div className={`${classes.popoverRow} ${indentClass(node.depth)}`}>
                      <Checkbox
                        size="xs"
                        label={node.name}
                        checked={trackChecked}
                        indeterminate={partialObjects}
                        onChange={() =>
                          node.objects.length === 0
                            ? toggleCustomTrack(node.id)
                            : handleToggleTrack(node)
                        }
                      />
                    </div>
                    {node.objects.map((obj) => (
                      <div
                        key={obj.id}
                        className={`${classes.popoverRow} ${indentClass(node.depth + 1)}`}
                      >
                        <Checkbox
                          size="xs"
                          label={obj.name}
                          checked={trackChecked || objectSet.has(obj.id)}
                          onChange={() => handleToggleObject(node, obj.id)}
                        />
                      </div>
                    ))}
                  </Fragment>
                );
              })
            )}
          </div>
          <div className={classes.popoverDivider} />
          <div className={classes.popoverSwitchRow}>
            <span>Play shown only</span>
            <Switch
              size="xs"
              aria-label="Play shown only"
              checked={session.playShownOnly}
              onChange={(event) =>
                updateScoreSession({ playShownOnly: event.currentTarget.checked })
              }
            />
          </div>
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}

export function ScoreDisplayPopover({ session }: { readonly session: ScoreSession }) {
  const [open, setOpen] = useState(false);

  return (
    <Popover
      opened={open}
      onChange={setOpen}
      position="bottom-end"
      withinPortal
      closeOnClickOutside
      closeOnEscape
    >
      <Popover.Target>
        <Button
          variant="default"
          size="xs"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          Display
        </Button>
      </Popover.Target>
      <Popover.Dropdown className={classes.popoverDropdown} data-non-modal-overlay="true">
        <div className={classes.popoverBody}>
          <div className={classes.popoverHeader}>
            <span>Score display</span>
          </div>
          <div className={classes.popoverStyleBlock}>
            <span className={classes.popoverStyleLabel}>Engraving style</span>
            <SegmentedControl
              size="xs"
              fullWidth
              aria-label="Engraving style"
              value={session.scoreStyle}
              onChange={(value) => updateScoreSession({ scoreStyle: value as ScoreHouseStyle })}
              data={SCORE_HOUSE_STYLE_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
            />
          </div>
          <div className={classes.popoverDivider} />
          <div className={classes.popoverSwitchRow}>
            <span>Dynamics &amp; hairpins</span>
            <Switch
              size="xs"
              aria-label="Dynamics & hairpins"
              checked={session.showDynamics}
              onChange={(event) =>
                updateScoreSession({ showDynamics: event.currentTarget.checked })
              }
            />
          </div>
          <div className={classes.popoverSwitchRow}>
            <span>Overlap slurs</span>
            <Switch
              size="xs"
              aria-label="Overlap slurs"
              checked={session.showSlurs}
              onChange={(event) => updateScoreSession({ showSlurs: event.currentTarget.checked })}
            />
          </div>
          <div className={classes.popoverSwitchRow}>
            <span>Staccato shorthand</span>
            <Switch
              size="xs"
              aria-label="Staccato shorthand"
              checked={session.staccatoShorthand}
              onChange={(event) =>
                updateScoreSession({ staccatoShorthand: event.currentTarget.checked })
              }
            />
          </div>
          <div className={classes.popoverSwitchRow}>
            <span>Divisi staves (3+)</span>
            <Switch
              size="xs"
              aria-label="Divisi staves (3+)"
              checked={session.divisi}
              onChange={(event) => updateScoreSession({ divisi: event.currentTarget.checked })}
            />
          </div>
          <div className={classes.popoverSwitchRow}>
            <span>Object boundaries</span>
            <Switch
              size="xs"
              aria-label="Object boundaries"
              checked={session.showObjectBoundaries}
              onChange={(event) =>
                updateScoreSession({ showObjectBoundaries: event.currentTarget.checked })
              }
            />
          </div>
          <div className={classes.popoverSwitchRow}>
            <span>Sagittal comma names</span>
            <Switch
              size="xs"
              aria-label="Sagittal comma names"
              checked={session.showSagittalCommas}
              onChange={(event) =>
                updateScoreSession({ showSagittalCommas: event.currentTarget.checked })
              }
            />
          </div>
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
