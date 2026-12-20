import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createOnfinthesAudio,
  type OnfinthesAudioController,
} from '../../lib/audio/onfinthesAudio';
import { useStore } from '../../lib/core/react';
import {
  analyzeCellSquare,
  computeHarmonicBridges,
  computeRhythmicBridges,
  computeTimbralBridges,
  type Bridge,
  type ChamberState,
} from '../../lib/onfinthes';
import { ChamberBar } from './ChamberBar';
import { InventoryPanel } from './InventoryPanel';
import { computeVoiceTransitions } from './onfinthesHelpers';
import {
  applyBridge,
  clearWalk,
  jumpToWalkStep,
  onfinthesStore,
  orderBridgesForLens,
  resetSession,
  selectCell,
  setActiveLens,
  setActiveTable,
  setMiddleSlot,
  setTimelineOpen,
  setXyMode,
  updateChamber,
  updateVoice,
} from './onfinthesStore';
import { SquareAndFanPanel } from './SquareAndFanPanel';
import { VoiceInspectorPanel } from './VoiceInspectorPanel';
import { WalkTimelineDock } from './WalkTimelineDock';
import { XyTransitionPlot } from './XyTransitionPlot';
import classes from './OnfinthesPage.module.css';

export function OnfinthesPage() {
  const state = useStore(onfinthesStore);
  const audioRef = useRef<OnfinthesAudioController | null>(null);
  const [hoveredBridgeId, setHoveredBridgeId] = useState<string | null>(null);
  const [selectedBridgeId, setSelectedBridgeId] = useState<string | null>(null);
  const [playingStepIdx, setPlayingStepIdx] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
      updateChamber({ droneOn: false });
    };
  }, []);

  const getAudio = (): OnfinthesAudioController => {
    if (!audioRef.current) {
      audioRef.current = createOnfinthesAudio();
    }
    return audioRef.current;
  };

  const activeCell = state.inventory.find((c) => c.id === state.activeCellId) ?? state.inventory[0];

  const analysis = useMemo(() => {
    if (!activeCell) {
      return null;
    }
    const ctx = analyzeCellSquare(activeCell, state.chamber, state.middleSlot, state.prevTrioKey);
    const rawBridges =
      state.activeTable === 'harmonic'
        ? computeHarmonicBridges(activeCell, state.chamber, ctx)
        : state.activeTable === 'timbral'
          ? computeTimbralBridges(activeCell, state.chamber, ctx)
          : computeRhythmicBridges(activeCell, state.chamber, ctx);
    const orderedBridges = orderBridgesForLens(
      rawBridges,
      ctx,
      state.activeLensId,
      state.prevTrioKey
    );
    return { ctx, orderedBridges };
  }, [
    activeCell,
    state.chamber,
    state.middleSlot,
    state.prevTrioKey,
    state.activeTable,
    state.activeLensId,
  ]);

  if (!activeCell || !analysis) {
    return null;
  }

  const { ctx, orderedBridges } = analysis;

  const selectedBridge =
    (selectedBridgeId ? orderedBridges.find((b) => b.id === selectedBridgeId) : null) ??
    (state.activeLensId === 'combined'
      ? orderedBridges.find((b) => b.rankPriority === 0)
      : undefined) ??
    orderedBridges[0] ??
    null;

  const displayBridge =
    (hoveredBridgeId ? orderedBridges.find((b) => b.id === hoveredBridgeId) : null) ??
    selectedBridge;

  const xyTransitions = computeVoiceTransitions(
    activeCell,
    displayBridge,
    ctx.square,
    ctx.activeIndices
  );

  const visitedCount = (state.visitedByWorld[ctx.world.id] ?? []).length;

  const handleToggleDrone = () => {
    const nextOn = !onfinthesStore.get().chamber.droneOn;
    updateChamber({ droneOn: nextOn });
    const nextChamber = onfinthesStore.get().chamber;
    void getAudio().setChamberDrone(nextChamber, nextOn);
  };

  const handleUpdateChamber = (patch: Partial<ChamberState>) => {
    updateChamber(patch);
    const nextChamber = onfinthesStore.get().chamber;
    if (nextChamber.droneOn) {
      void getAudio().setChamberDrone(nextChamber, true);
    }
  };

  const handleAuditionActive = () => {
    setPlayingStepIdx(null);
    void getAudio().auditionCell(activeCell, state.chamber);
  };

  const handleStopAll = () => {
    setPlayingStepIdx(null);
    audioRef.current?.stopAll();
    if (state.chamber.droneOn) {
      updateChamber({ droneOn: false });
    }
  };

  const handlePreviewBridge = (bridge: Bridge) => {
    setPlayingStepIdx(null);
    void getAudio().auditionBridge(activeCell, bridge, state.chamber);
  };

  const handleWalkBridge = (bridge: Bridge) => {
    audioRef.current?.stopWalk();
    setPlayingStepIdx(null);
    setHoveredBridgeId(null);
    setSelectedBridgeId(null);
    applyBridge(bridge, true);
  };

  const handlePlayWalk = () => {
    if (state.walkSteps.length === 0) {
      return;
    }
    setPlayingStepIdx(0);
    void getAudio().playWalkSequence(
      state.walkSteps,
      state.chamber,
      (stepIdx) => setPlayingStepIdx(stepIdx),
      () => setPlayingStepIdx(null)
    );
  };

  const handleStopWalk = () => {
    setPlayingStepIdx(null);
    audioRef.current?.stopWalk();
  };

  const handleClearWalk = () => {
    handleStopWalk();
    clearWalk();
  };

  const handleSelectStep = (stepIdx: number) => {
    const target = state.walkSteps[stepIdx];
    setPlayingStepIdx(null);
    jumpToWalkStep(stepIdx);
    setHoveredBridgeId(null);
    setSelectedBridgeId(null);
    if (target) {
      void getAudio().auditionCell(target.cell, state.chamber);
    }
  };

  return (
    <div className={classes.root}>
      <ChamberBar
        activeCell={activeCell}
        chamber={state.chamber}
        inventory={state.inventory}
        walkSteps={state.walkSteps}
        onToggleDrone={handleToggleDrone}
        onUpdateChamber={handleUpdateChamber}
        onAuditionActive={handleAuditionActive}
        onStopAll={handleStopAll}
      />

      <main className={classes.stage}>
        <InventoryPanel
          inventory={state.inventory}
          activeCellId={activeCell.id}
          chamber={state.chamber}
          onSelectCell={(id) => {
            setHoveredBridgeId(null);
            setSelectedBridgeId(null);
            selectCell(id);
          }}
          onAuditionActive={handleAuditionActive}
          onResetSession={() => {
            setPlayingStepIdx(null);
            audioRef.current?.stopAll();
            setHoveredBridgeId(null);
            setSelectedBridgeId(null);
            resetSession();
          }}
        />

        <SquareAndFanPanel
          cell={activeCell}
          ctx={ctx}
          middleSlot={state.middleSlot}
          activeTable={state.activeTable}
          activeLensId={state.activeLensId}
          prevTrioKey={state.prevTrioKey}
          orderedBridges={orderedBridges}
          hoveredBridgeId={hoveredBridgeId}
          selectedBridge={selectedBridge}
          onHoverBridge={setHoveredBridgeId}
          onSelectBridge={setSelectedBridgeId}
          onSetMiddleSlot={setMiddleSlot}
          onSetActiveTable={(table) => {
            setHoveredBridgeId(null);
            setSelectedBridgeId(null);
            setActiveTable(table);
          }}
          onSetActiveLens={setActiveLens}
          onPreviewBridge={handlePreviewBridge}
          onWalkBridge={handleWalkBridge}
        />

        <div className={classes.rightColumn}>
          <VoiceInspectorPanel
            cell={activeCell}
            chamber={state.chamber}
            bridge={displayBridge}
            world={ctx.world}
            visitedCount={visitedCount}
            onUpdateVoice={updateVoice}
          />
          <XyTransitionPlot
            sourceCell={activeCell}
            bridge={displayBridge}
            transitions={xyTransitions}
            xyMode={state.xyMode}
            onChangeXyMode={setXyMode}
          />
        </div>
      </main>

      <WalkTimelineDock
        walkSteps={state.walkSteps}
        activeCell={activeCell}
        chamber={state.chamber}
        timelineOpen={state.timelineOpen}
        playingStepIdx={playingStepIdx}
        onToggleOpen={() => setTimelineOpen(!state.timelineOpen)}
        onPlayWalk={handlePlayWalk}
        onStopWalk={handleStopWalk}
        onClearWalk={handleClearWalk}
        onSelectStep={handleSelectStep}
      />
    </div>
  );
}
