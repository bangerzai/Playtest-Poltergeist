import './styles/app.css';
import { isJudgeMode, isPlaytestMode, isReviewerMode, RecordingStore, type Recording } from './recording';
import { startBelfry } from './belfry/app';
import { startLantern } from './lantern/app';
import { caseFor } from './belfry/route';
import { roomA } from './sim/room';
import { startGame, type GameHandle } from './ui/game';
import { startGhostVoice } from './ui/ghostVoice';
import { mountHome } from './ui/home';
import { buildJudgeEntrance } from './ui/judge';
import { buildOpenRecordingPanel } from './ui/openRecording';
import { openViewer, type ViewerHandle } from './ui/viewer';

function start(): void {
  // Before any screen is built, so every screen has the way back to the start.
  mountHome(location.search);
  startGhostVoice();
  const activeCase = caseFor(location.search);
  if (activeCase !== 'foyer') {
    const main = document.querySelector('main');
    const probe = document.createElement('canvas');
    let supported = false;
    try {
      supported = !!probe.getContext('2d');
    } catch {
      supported = false;
    }
    for (const id of ['objective', 'game', 'controls']) {
      const e = document.getElementById(id);
      if (e) e.hidden = true;
    }
    if (!main || !supported) {
      const unsupported = document.getElementById('unsupported');
      if (unsupported) unsupported.hidden = false;
      return;
    }
    const host = document.createElement('div');
    host.id = activeCase + '-host';
    main.append(host);
    const replay = new URLSearchParams(location.search).get('replay');
    if (activeCase === 'lantern' && (replay === 'frames' || replay === 'tidewire')) {
      import('./ui/framePair').then(({ startFramePair }) => startFramePair(host, replay === 'tidewire'))
        .catch(() => { host.textContent = 'The screenshot comparison slipped my grasp. Reload and I’ll fetch it.'; });
    } else if (activeCase === 'lantern' && replay === 'capture') {
      import('./capture/captureDesk').then(({ startCaptureDesk }) => startCaptureDesk(host))
        .catch(() => { host.textContent = 'The capture screen slipped away from me. Reload and I’ll fetch it.'; });
    } else if (activeCase === 'lantern') startLantern(host, location.search);
    else startBelfry(host, location.search);
    return;
  }
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  const unsupported = document.getElementById('unsupported');
  const controls = document.getElementById('controls');
  const ctx = canvas?.getContext('2d') ?? null;
  if (!canvas || !ctx || !controls) {
    if (canvas) canvas.hidden = true;
    if (unsupported) unsupported.hidden = false;
    return; // do not start the simulation
  }
  if (isReviewerMode(location.search) && !isPlaytestMode(location.search)) {
    const banner = document.createElement('p');
    banner.id = 'reviewer-mode';
    banner.textContent = 'Reviewer mode: runs are tagged developer';
    canvas.before(banner);
  }
  canvas.width = roomA.viewport.width;
  canvas.height = roomA.viewport.height;
  const store = RecordingStore.browser();
  const viewerHost = document.createElement('div');
  viewerHost.id = 'viewer-host';
  viewerHost.hidden = true;
  controls.after(viewerHost);
  let game: GameHandle | null = null;
  let viewer: ViewerHandle | null = null;
  const showGame = (hidden: boolean): void => {
    canvas.hidden = hidden;
    controls.hidden = hidden;
    viewerHost.hidden = !hidden;
  };
  const storedRuns = (): Recording[] => {
    const stored = store.list();
    return stored.ok ? stored.value : [];
  };
  /** Start the room, or a fresh run if it is already running. */
  const judge = isJudgeMode(location.search);
  /** Judge route only: leave the own-run viewer for the entrance. Set below. */
  let leaveToEntrance: (() => void) | null = null;
  const playRoom = (): void => {
    if (game) game.playAgain();
    else game = startGame({ canvas, ctx, controls, onHaunt, store, pointerControls: judge, progressFeedback: judge });
  };
  function onHaunt(recording: Recording): void {
    const leave = leaveToEntrance;
    viewer = openViewer({
      container: viewerHost,
      recording,
      others: storedRuns(),
      store,
      // The run is already saved; leaving only closes the viewer. A new run starts only from Play.
      leave: leave ? { label: 'Back to the judge entrance', onLeave: leave } : undefined,
      onPlayAgain: () => {
        viewer?.destroy();
        viewer = null;
        showGame(false);
        game?.playAgain();
      },
    });
    showGame(true);
    viewerHost.querySelector<HTMLElement>('#viewer-run')?.focus();
  }

  // Judge entrance (opt-in; playtest wins on mixed URLs). Nothing runs or is recorded until Play.
  if (judge) {
    const objective = document.getElementById('objective');
    /** Close the viewer and show the entrance, focusing the choice the judge left through. */
    const backToEntrance = (focus: 'play' | 'open'): void => {
      viewer?.destroy();
      viewer = null;
      viewerHost.hidden = true;
      canvas.hidden = true;
      controls.hidden = true;
      if (objective) objective.hidden = true;
      entrance.show(focus);
    };
    leaveToEntrance = () => backToEntrance('play');
    // Secondary path: inspect an exported file or a saved run. No gameplay run is started or saved by opening.
    const openPanel = buildOpenRecordingPanel({
      store,
      onBack: () => {
        openPanel.hide();
        entrance.show('open');
      },
      onOpen: (recording, notice) => {
        openPanel.hide();
        canvas.hidden = true;
        controls.hidden = true;
        viewerHost.hidden = false;
        viewer = openViewer({
          container: viewerHost,
          recording,
          others: storedRuns(),
          store,
          playLabel: 'Play the room',
          leave: { label: 'Back to the judge entrance', onLeave: () => backToEntrance('open') },
          openNotice: notice,
          onPlayAgain: () => {
            viewer?.destroy();
            viewer = null;
            if (objective) objective.hidden = false;
            showGame(false);
            playRoom();
          },
        });
        viewerHost.querySelector<HTMLElement>('#viewer-run')?.focus();
      },
    });
    const entrance = buildJudgeEntrance({
      onPlay: () => {
        entrance.hide();
        if (objective) objective.hidden = false;
        showGame(false);
        playRoom(); // focuses the canvas
      },
      onOpen: () => {
        entrance.hide();
        openPanel.show();
      },
      onInspect: () => {
        entrance.hide();
        if (objective) objective.hidden = true;
        // Visible before opening, so the viewer can move focus to the paired-view heading.
        canvas.hidden = true;
        controls.hidden = true;
        viewerHost.hidden = false;
        // No recording is created or saved: the viewer opens on the bundled fixtures.
        viewer = openViewer({
          container: viewerHost,
          recording: null,
          others: storedRuns(),
          store,
          openExamples: true,
          playLabel: 'Play the room',
          examplesExit: {
            label: 'Back to the judge entrance',
            onExit: () => {
              viewer?.destroy();
              viewer = null;
              viewerHost.hidden = true;
              entrance.show('inspect');
            },
          },
          onPlayAgain: () => {
            viewer?.destroy();
            viewer = null;
            if (objective) objective.hidden = false;
            showGame(false);
            playRoom();
          },
        });
      },
    });
    canvas.before(entrance.element);
    canvas.before(openPanel.element);
    canvas.hidden = true;
    controls.hidden = true;
    if (objective) objective.hidden = true;
    entrance.show(null);
    return;
  }

  game = startGame({ canvas, ctx, controls, onHaunt, store });
}

start();
