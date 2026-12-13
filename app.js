/**
 * Main application controller for the Rubik's Cube simulator.
 * Core wiring lives here; feature groups are mixed in from app_*.js.
 */

class CubeApp {
  constructor() {
    this.playback = new PlaybackController(this);
    this.rebuilder = new RebuilderController(this);
    this.instant = new InstantSolveController(this);
    this.guide = new GuideController(this);
    this.currentSize = 3;
    this.currentType = 'cube3'; // 'cube2', 'cube3', 'cube4', 'fisher', 'mirror', 'mixup'

    const NotationEngineClass = window.NotationEngine;
    const RubiksCube3DClass = window.RubiksCube3D;

    this.engine = new NotationEngineClass(this.currentSize, this.currentType);
    
    // Playback state
    this.moveQueue = [];
    this.currentStepIndex = 0;
    this.isPlaying = false;
    this.isPaused = false;

    // Move History Stack & Pointer
    this.history = [];
    this.historyPointer = 0;
    this.historyMode = 'branch'; // 'branch' or 'insert'

    // Saved States / Bookmarks
    this.savedStates = this.playback.loadSavedStatesFromStorage();

    // Physical Cube Rebuilder State
    this.rebuilderActiveBrush = 'U';
    this.rebuilderNet = null;
    this.rebuilder3DPainter = null;

    // Instant Solve State
    this.instantSolveResult = null;
    this.instantMoveIdx = 0;
    this.instantIsPlaying = false;

    // Step-by-Step Solver Guide State
    this.solverStages = [];
    this.solverActiveStageIdx = 0;
    this.solverActiveMoveIdx = 0;
    this.solverIsPlaying = false;

    // Theme Presets Catalog
    this.initThemePresets();

    // Presets catalog
    this.initPresets();

    // DOM Elements
    this.cacheElements();

    // Init 3D Cube
    const canvasContainer = document.getElementById('canvas-container');
    this.cube = new RubiksCube3DClass(canvasContainer, this.currentSize, this.currentType);

    // Initial solved snapshot
    this.initHistory();

    // Bind events & orientation HUD
    this.bindEvents();

    // Initial UI state
    this.updatePresetsDropdown();
    this.playback.renderChessHistory();
    this.playback.renderSavedStatesList();
    this.updateKeypadForPuzzle();
    this.syncDesignerInputsFromTheme();
    this.playback.validateAndPreviewInput();
  }

  initHistory() {
    this.history = [{
      index: 0,
      raw: 'Start',
      name: 'Solved Puzzle (Initial)',
      targetColor: 'White',
      targetColorHex: this.cube ? this.cube.theme.U : '#F7F8FA',
      snapshot: this.cube.saveSnapshot(),
      timestamp: Date.now()
    }];
    this.historyPointer = 0;
  }

  initThemePresets() {
    this.themePresets = {
      classic: {
        name: 'WCA Classic',
        U: '#F7F8FA', D: '#FFD500', F: '#009E48', B: '#0046AD', R: '#C41230', L: '#FF5500',
        body: '#121316', radius: 24, padding: 16, roughness: 0.28, metalness: 0.04
      },
      cyberpunk: {
        name: 'Cyberpunk Neon',
        U: '#fdf2f8', D: '#facc15', F: '#10b981', B: '#06b6d4', R: '#f43f5e', L: '#a855f7',
        body: '#090d16', radius: 18, padding: 14, roughness: 0.15, metalness: 0.12
      },
      pastel: {
        name: 'Pastel Dream',
        U: '#f8fafc', D: '#fef08a', F: '#86efac', B: '#93c5fd', R: '#fca5a5', L: '#fdba74',
        body: '#2d3748', radius: 32, padding: 18, roughness: 0.45, metalness: 0.02
      },
      japanese: {
        name: 'Japanese Scheme',
        U: '#F7F8FA', D: '#0046AD', F: '#009E48', B: '#FFD500', R: '#C41230', L: '#FF5500',
        body: '#121316', radius: 24, padding: 16, roughness: 0.28, metalness: 0.04
      },
      carbon: {
        name: 'Carbon Stealth',
        U: '#94a3b8', D: '#64748b', F: '#0f766e', B: '#1e3a8a', R: '#991b1b', L: '#c2410c',
        body: '#0b0f17', radius: 12, padding: 12, roughness: 0.5, metalness: 0.25
      },
      silver: {
        name: 'Mirror Silver',
        U: '#e2e8f0', D: '#cbd5e1', F: '#94a3b8', B: '#64748b', R: '#e2e8f0', L: '#cbd5e1',
        body: '#1e293b', radius: 8, padding: 10, roughness: 0.18, metalness: 0.88
      },
      gold: {
        name: 'Mirror Gold',
        U: '#fef08a', D: '#facc15', F: '#eab308', B: '#ca8a04', R: '#f59e0b', L: '#fbbf24',
        body: '#1c1917', radius: 8, padding: 10, roughness: 0.2, metalness: 0.85
      }
    };
  }

  cacheElements() {
    // Top Bar
    this.sizeButtons = document.querySelectorAll('.size-btn');
    this.camPresetButtons = document.querySelectorAll('.cam-preset-btn');
    this.resetCamBtn = document.getElementById('btn-reset-cam');
    this.btnToggleHistory = document.getElementById('btn-toggle-history');
    this.headerHistoryCount = document.getElementById('header-history-count');
    this.btnToggleDesigner = document.getElementById('btn-toggle-designer');
    this.btnToggleRebuilder = document.getElementById('btn-toggle-rebuilder');
    this.btnToggleSolver = document.getElementById('btn-toggle-solver');
    this.btnInstantSolve = document.getElementById('btn-instant-solve');
    this.btnDockInstantSolve = document.getElementById('btn-dock-instant-solve');

    // Physical Cube Rebuilder Elements
    this.rebuilderModal = document.getElementById('modal-rebuilder');
    this.btnCloseRebuilder = document.getElementById('btn-close-rebuilder');
    this.btnRebuilderRead3D = document.getElementById('btn-rebuilder-read-3d');
    this.btnRebuilderResetSolved = document.getElementById('btn-rebuilder-reset-solved');
    this.btnRebuilderClear = document.getElementById('btn-rebuilder-clear');
    this.btnRebuilderApply = document.getElementById('btn-rebuilder-apply');
    this.btnRebuilderApplySolve = document.getElementById('btn-rebuilder-apply-solve');
    this.btnRebuilderInstantSolve = document.getElementById('btn-rebuilder-instant-solve');
    this.rebuilderStatusBanner = document.getElementById('rebuilder-status-banner');
    this.rebuilderStatusText = document.getElementById('rebuilder-status-text');
    this.rebuilderStatusDetails = document.getElementById('rebuilder-status-details');
    this.cubeUnfoldedNet = document.getElementById('cube-unfolded-net');
    this.rebuilderPalettePills = document.getElementById('rebuilder-palette-pills');
    this.rebuilderPuzzleTypePill = document.getElementById('rebuilder-puzzle-type-pill');
    this.rebuilderWorkspace = document.getElementById('rebuilder-workspace');
    this.rebuilderTab3D = document.getElementById('btn-rebuilder-tab-3d');
    this.rebuilderTabSplit = document.getElementById('btn-rebuilder-tab-split');
    this.rebuilderTabNet = document.getElementById('btn-rebuilder-tab-net');
    this.rebuilder3DCanvasWrap = document.getElementById('rebuilder-3d-canvas-wrap');
    this.camSnapButtons = document.querySelectorAll('.cam-snap-btn');

    // Instant Solve (Least Moves) Modal Elements
    this.instantSolveModal = document.getElementById('modal-instant-solve');
    this.btnCloseInstant = document.getElementById('btn-close-instant');
    this.btnInstantMinimize = document.getElementById('btn-instant-minimize');
    this.instantMoveCount = document.getElementById('instant-move-count');
    this.instantSolveTime = document.getElementById('instant-solve-time');
    this.instantSolveMethod = document.getElementById('instant-solve-method');
    this.instantAlgorithmText = document.getElementById('instant-algorithm-text');
    this.btnCopyInstantAlg = document.getElementById('btn-copy-instant-alg');
    this.instantTotalChips = document.getElementById('instant-total-chips');
    this.instantCurrentIdx = document.getElementById('instant-current-idx');
    this.instantMoveChips = document.getElementById('instant-move-chips');
    this.btnInstantPrev = document.getElementById('btn-instant-prev');
    this.btnInstantPlay = document.getElementById('btn-instant-play');
    this.instantPlayIcon = document.getElementById('instant-play-icon');
    this.instantPlayLabel = document.getElementById('instant-play-label');
    this.btnInstantNext = document.getElementById('btn-instant-next');
    this.btnInstantReset = document.getElementById('btn-instant-reset');
    this.instantSpeedSelect = document.getElementById('instant-speed-select');
    this.btnInstantJumpSolved = document.getElementById('btn-instant-jump-solved');
    this.instantEfficiencyText = document.getElementById('instant-efficiency-text');

    // Step-by-Step Solver Guide Elements
    this.solverModal = document.getElementById('modal-solver-guide');
    this.btnCloseSolver = document.getElementById('btn-close-solver');
    this.solverStageTabs = document.getElementById('solver-stage-tabs');
    this.stageBadge = document.getElementById('stage-badge');
    this.stageTitle = document.getElementById('stage-title');
    this.stageAlgRef = document.getElementById('stage-alg-ref');
    this.stageGoalText = document.getElementById('stage-goal-text');
    this.stageCoachText = document.getElementById('stage-coach-text');
    this.stageMoveCount = document.getElementById('stage-move-count');
    this.stageCurrentMoveIdx = document.getElementById('stage-current-move-idx');
    this.stageTotalMovesInStage = document.getElementById('stage-total-moves-in-stage');
    this.stageMovesChips = document.getElementById('stage-moves-chips');
    this.btnSolverPrev = document.getElementById('btn-solver-prev');
    this.btnSolverPlay = document.getElementById('btn-solver-play');
    this.btnSolverNext = document.getElementById('btn-solver-next');
    this.btnSolverResetStage = document.getElementById('btn-solver-reset-stage');
    this.btnSolverSolveAll = document.getElementById('btn-solver-solve-all');
    this.solverSpeedSelect = document.getElementById('solver-speed-select');
    this.solverTotalMoves = document.getElementById('solver-total-moves');
    this.solverPuzzleBadge = document.getElementById('solver-puzzle-badge');
    this.solverPlayIcon = document.getElementById('solver-play-icon');
    this.solverPlayLabel = document.getElementById('solver-play-label');
    this.specialPuzzleCoach = document.getElementById('special-puzzle-coach');
    this.coachAccordionToggle = document.getElementById('coach-accordion-toggle');
    this.coachTipsContainer = document.getElementById('coach-tips-container');

    // Orientation HUD
    this.btnToggleViewMode = document.getElementById('btn-toggle-view-mode');
    this.modeText = document.getElementById('mode-text');
    this.hudPills = {
      F: { color: document.getElementById('pill-color-F'), dot: document.querySelector('#pill-F .pill-dot') },
      R: { color: document.getElementById('pill-color-R'), dot: document.querySelector('#pill-R .pill-dot') },
      U: { color: document.getElementById('pill-color-U'), dot: document.querySelector('#pill-U .pill-dot') },
      L: { color: document.getElementById('pill-color-L'), dot: document.querySelector('#pill-L .pill-dot') },
      B: { color: document.getElementById('pill-color-B'), dot: document.querySelector('#pill-B .pill-dot') },
      D: { color: document.getElementById('pill-color-D'), dot: document.querySelector('#pill-D .pill-dot') }
    };

    // Input & Timeline
    this.notationInput = document.getElementById('notation-input');
    this.btnRun = document.getElementById('btn-run');
    this.btnClear = document.getElementById('btn-clear');
    this.inputStatus = document.getElementById('input-status');
    this.timelineContainer = document.getElementById('move-timeline');
    this.progressFill = document.getElementById('progress-fill');
    this.progressText = document.getElementById('progress-text');

    // Playback controls
    this.btnPlayPause = document.getElementById('btn-play-pause');
    this.btnStepNext = document.getElementById('btn-step-next');
    this.btnStepPrev = document.getElementById('btn-step-prev');
    this.btnStop = document.getElementById('btn-stop');

    // Action buttons
    this.btnScramble = document.getElementById('btn-scramble');
    this.btnResetCube = document.getElementById('btn-reset-cube');
    this.btnInvertSeq = document.getElementById('btn-invert-seq');
    this.presetSelect = document.getElementById('preset-select');

    // Speed slider
    this.speedSlider = document.getElementById('speed-slider');
    this.speedLabel = document.getElementById('speed-label');

    // Keypad & Help
    this.keypadToggleBtn = document.getElementById('btn-toggle-keypad');
    this.keypadPanel = document.getElementById('keypad-panel');
    this.keypadRowMixup = document.getElementById('keypad-row-mixup');
    this.helpToggleBtn = document.getElementById('btn-toggle-help');
    this.helpModal = document.getElementById('help-modal');
    this.helpCloseBtn = document.getElementById('btn-close-help');

    // History Sidebar
    this.historySidebar = document.getElementById('history-sidebar');
    this.btnCloseHistory = document.getElementById('btn-close-history');
    this.historyStepBadge = document.getElementById('history-step-badge');
    this.tabBtnMoves = document.getElementById('tab-btn-moves');
    this.tabBtnStates = document.getElementById('tab-btn-states');
    this.tabContentMoves = document.getElementById('tab-content-moves');
    this.tabContentStates = document.getElementById('tab-content-states');
    this.savedStatesCount = document.getElementById('saved-states-count');

    // Chess Navigation
    this.btnNavStart = document.getElementById('btn-nav-start');
    this.btnNavPrev = document.getElementById('btn-nav-prev');
    this.btnNavNext = document.getElementById('btn-nav-next');
    this.btnNavEnd = document.getElementById('btn-nav-end');
    this.btnQuickBookmark = document.getElementById('btn-quick-bookmark');

    // Chess Table
    this.chessRowStart = document.getElementById('chess-row-start');
    this.chessTableBody = document.getElementById('chess-table-body');
    this.btnCopyHistory = document.getElementById('btn-copy-history');
    this.btnClearHistory = document.getElementById('btn-clear-history');

    // Saved States Tab
    this.saveStateNameInput = document.getElementById('save-state-name-input');
    this.btnSaveStateConfirm = document.getElementById('btn-save-state-confirm');
    this.savedStatesList = document.getElementById('saved-states-list');
    this.btnExportStates = document.getElementById('btn-export-states');
    this.btnImportStates = document.getElementById('btn-import-states');
    this.importStatesFile = document.getElementById('import-states-file');

    // Designer Modal Elements
    this.designerModal = document.getElementById('designer-modal');
    this.btnCloseDesigner = document.getElementById('btn-close-designer');
    this.btnApplyDesigner = document.getElementById('btn-apply-designer');
    this.btnResetTheme = document.getElementById('btn-reset-theme');
    this.btnExportTheme = document.getElementById('btn-export-theme');
    this.presetThemeBtns = document.querySelectorAll('.theme-preset-btn');

    this.facePickers = {
      U: document.getElementById('picker-color-U'),
      D: document.getElementById('picker-color-D'),
      F: document.getElementById('picker-color-F'),
      B: document.getElementById('picker-color-B'),
      R: document.getElementById('picker-color-R'),
      L: document.getElementById('picker-color-L')
    };

    this.hexLabels = {
      U: document.getElementById('hex-U'),
      D: document.getElementById('hex-D'),
      F: document.getElementById('hex-F'),
      B: document.getElementById('hex-B'),
      R: document.getElementById('hex-R'),
      L: document.getElementById('hex-L')
    };

    this.pickerColorBody = document.getElementById('picker-color-body');
    this.bodyPresetPills = document.querySelectorAll('.body-preset-pill');

    this.sliderRadius = document.getElementById('slider-radius');
    this.valRadius = document.getElementById('val-radius');
    this.sliderPadding = document.getElementById('slider-padding');
    this.valPadding = document.getElementById('val-padding');
    this.sliderRoughness = document.getElementById('slider-roughness');
    this.valRoughness = document.getElementById('val-roughness');
    this.sliderMetalness = document.getElementById('slider-metalness');
    this.valMetalness = document.getElementById('val-metalness');

    // Custom Cube Builder Elements
    this.btnOpenCustomBuilder = document.getElementById('btn-open-custom-builder');
    this.modalCustomCube = document.getElementById('modal-custom-cube');
    this.btnCloseCustomBuilder = document.getElementById('btn-close-custom-builder');
    this.customDimX = document.getElementById('custom-dim-x');
    this.customDimY = document.getElementById('custom-dim-y');
    this.customDimZ = document.getElementById('custom-dim-z');
    this.customCubeName = document.getElementById('custom-cube-name');
    this.customCubeId = document.getElementById('custom-cube-id');
    this.customCodePreview = document.getElementById('custom-code-preview');
    this.btnCopyCubeCode = document.getElementById('btn-copy-cube-code');
    this.btnCreateCustomCube = document.getElementById('btn-create-custom-cube');
    this.cuboidPresetBtns = document.querySelectorAll('.btn-cuboid-preset');
  }

  initPresets() {
    this.presets = {
      cube2: [
        { name: 'Sexy Move (4 moves)', seq: "R U R' U'" },
        { name: 'Sune (7 moves)', seq: "R U R' U R U2 R'" },
        { name: 'Anti-Sune (7 moves)', seq: "R U2 R' U' R U' R'" },
        { name: 'J-Perm (13 moves)', seq: "R U R' F' R U R' U' R' F R2 U' R'" },
        { name: '2x2 Checkerboard', seq: "R2 F2 R2" }
      ],
      cube3: [
        { name: 'Sexy Move', seq: "R U R' U'" },
        { name: 'T-Perm (PLL)', seq: "R U R' U' R' F R2 U' R' U' R U R' F'" },
        { name: 'Y-Perm (PLL)', seq: "F R U' R' U' R U R' F' R U R' U' R' F R F'" },
        { name: 'J-Perm (PLL)', seq: "R U R' F' R U R' U' R' F R2 U' R'" },
        { name: 'Sune (OLL)', seq: "R U R' U R U2 R'" },
        { name: 'Anti-Sune (OLL)', seq: "R U2 R' U' R U' R'" },
        { name: 'Checkerboard Pattern', seq: "M2 E2 S2" },
        { name: 'Cube in a Cube', seq: "F L F U' R U F2 L2 U' L' B D' B' L2 U" },
        { name: 'Anaconda Pattern', seq: "L U B' U' R L' B R' F B' D R D' F'" },
        { name: 'Superflip (20 moves)', seq: "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2" }
      ],
      cube4: [
        { name: 'Sexy Move', seq: "R U R' U'" },
        { name: 'Wide Sexy Move', seq: "Rw U Rw' U'" },
        { name: 'T-Perm', seq: "R U R' U' R' F R2 U' R' U' R U R' F'" },
        { name: '4x4 Checkerboard (Inner)', seq: "2R2 2L2 2U2 2D2 2F2 2B2" },
        { name: '4x4 Checkerboard (Wide)', seq: "Rw2 Lw2 Uw2 Dw2 Fw2 Bw2" },
        { name: 'OLL Parity (Opposite Edges)', seq: "Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'" },
        { name: 'PLL Parity (Opposite Edges)', seq: "2R2 U2 2R2 Uw2 2R2 2U2" }
      ],
      fisher: [
        { name: 'T-Perm Shape-Shift', seq: "R U R' U' R' F R2 U' R' U' R U R' F'" },
        { name: 'Sune Shape-Shift', seq: "R U R' U R U2 R'" },
        { name: 'Corner Swap Trigger', seq: "R U R' U'" },
        { name: 'Middle Layer Twist', seq: "M2 U2 M2 U2" }
      ],
      mirror: [
        { name: 'T-Perm Jagged Shift', seq: "R U R' U' R' F R2 U' R' U' R U R' F'" },
        { name: 'Cube in a Cube Jagged', seq: "F L F U' R U F2 L2 U' L' B D' B' L2 U" },
        { name: 'Checkerboard Architecture', seq: "R2 L2 U2 D2 F2 B2" },
        { name: 'Sexy Move Extrusion', seq: "R U R' U'" }
      ],
      mixup: [
        { name: '45° Edge-Center Swap (90°)', seq: "M45 M45 U2 M45 M45 U2" },
        { name: 'Mixup 45° Star Shape', seq: "M45 E45 S45" },
        { name: 'Mixup 45° Reset', seq: "S45' E45' M45'" },
        { name: 'Oskar Edge-Center Cycle', seq: "M45 M45 U2 M45' M45' U2" }
      ],
      cube3x3x4: [
        { name: 'Layer Flip & Edge Swap', seq: "R2 U2 R2 U2 R2" },
        { name: 'Adjacent Corner Swap', seq: "R2 U R2 U' R2 F2 U' F2 U F2" },
        { name: 'Opposite Corner Swap', seq: "R2 U2 R2 U2 R2 U2" },
        { name: 'Middle Layer Edge Parity', seq: "2R2 U2 2R2 Uw2 2R2 2U2" }
      ]
    };
  }

  updatePresetsDropdown() {
    if (!this.presetSelect) return;
    this.presetSelect.innerHTML = '<option value="" disabled selected>— Select Algorithm Preset —</option>';
    const list = this.presets[this.currentType] || this.presets[this.currentSize] || [];
    list.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.seq;
      opt.textContent = `${p.name} [${p.seq}]`;
      this.presetSelect.appendChild(opt);
    });
  }

  bindEvents() {
    // Orientation HUD listener
    this.cube.setOnOrientationChange((orientation, mode) => {
      this.updateOrientationHUD(orientation, mode);
    });

    // View Mode Toggle
    if (this.btnToggleViewMode) {
      this.btnToggleViewMode.addEventListener('click', () => {
        const nextMode = this.cube.viewMode === 'relative' ? 'fixed' : 'relative';
        this.cube.setViewMode(nextMode);
        this.playback.showToast(nextMode === 'relative' 
          ? 'View-Relative: R is to the right of where you look' 
          : 'Fixed Mode: Standard absolute WCA orientation');
      });
    }

    // Puzzle / Size Selector
    this.sizeButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const newSize = parseInt(btn.dataset.size, 10);
        const newType = btn.dataset.type || (newSize === 2 ? 'cube2' : (newSize === 4 ? 'cube4' : 'cube3'));

        if (newType === this.currentType && newSize === this.currentSize) return;

        this.sizeButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        this.switchPuzzle(newSize, newType);
      });
    });

    // Custom Cube Builder Studio Events
    if (this.btnOpenCustomBuilder && this.modalCustomCube) {
      this.btnOpenCustomBuilder.addEventListener('click', () => {
        this.openCustomCubeModal();
      });
    }

    if (this.btnCloseCustomBuilder && this.modalCustomCube) {
      this.btnCloseCustomBuilder.addEventListener('click', () => {
        this.modalCustomCube.classList.add('hidden');
      });
    }

    if (this.customDimX) this.customDimX.addEventListener('input', () => this.updateCustomCubePreview());
    if (this.customDimY) this.customDimY.addEventListener('input', () => this.updateCustomCubePreview());
    if (this.customDimZ) this.customDimZ.addEventListener('input', () => this.updateCustomCubePreview());
    if (this.customCubeName) this.customCubeName.addEventListener('input', () => this.updateCustomCubePreview());

    if (this.cuboidPresetBtns) {
      this.cuboidPresetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          this.cuboidPresetBtns.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          const x = parseInt(btn.dataset.x, 10) || 3;
          const y = parseInt(btn.dataset.y, 10) || 4;
          const z = parseInt(btn.dataset.z, 10) || 3;
          const name = btn.dataset.name || `${x}×${y}×${z} Cuboid`;
          if (this.customDimX) this.customDimX.value = x;
          if (this.customDimY) this.customDimY.value = y;
          if (this.customDimZ) this.customDimZ.value = z;
          if (this.customCubeName) this.customCubeName.value = name;
          this.updateCustomCubePreview();
        });
      });
    }

    if (this.btnCopyCubeCode) {
      this.btnCopyCubeCode.addEventListener('click', () => {
        const code = this.customCodePreview ? this.customCodePreview.textContent : '';
        if (code) {
          navigator.clipboard.writeText(code).then(() => {
            this.playback.showToast('JavaScript definition copied to clipboard');
          }).catch(() => {
            this.playback.showToast('Code copied!');
          });
        }
      });
    }

    if (this.btnCreateCustomCube) {
      this.btnCreateCustomCube.addEventListener('click', () => {
        this.createCustomCube();
      });
    }

    // Cube Designer Modal Toggle
    if (this.btnToggleDesigner && this.designerModal) {
      this.btnToggleDesigner.addEventListener('click', () => {
        this.syncDesignerInputsFromTheme();
        this.designerModal.classList.remove('hidden');
      });
    }

    if (this.btnCloseDesigner && this.designerModal) {
      this.btnCloseDesigner.addEventListener('click', () => {
        this.designerModal.classList.add('hidden');
      });
    }

    if (this.btnApplyDesigner && this.designerModal) {
      this.btnApplyDesigner.addEventListener('click', () => {
        this.designerModal.classList.add('hidden');
        this.playback.showToast('Custom theme applied!');
      });
    }

    // Physical Cube Rebuilder Events
    if (this.btnToggleRebuilder && this.rebuilderModal) {
      this.btnToggleRebuilder.addEventListener('click', () => {
        this.rebuilder.openRebuilder();
      });
    }

    if (this.btnCloseRebuilder && this.rebuilderModal) {
      this.btnCloseRebuilder.addEventListener('click', () => {
        this.rebuilderModal.classList.add('hidden');
      });
    }

    if (this.btnRebuilderRead3D) {
      this.btnRebuilderRead3D.addEventListener('click', () => {
        this.rebuilder.rebuilderReadFrom3D();
      });
    }

    if (this.btnRebuilderResetSolved) {
      this.btnRebuilderResetSolved.addEventListener('click', () => {
        this.rebuilder.rebuilderResetSolved();
      });
    }

    if (this.btnRebuilderClear) {
      this.btnRebuilderClear.addEventListener('click', () => {
        this.rebuilder.rebuilderClear();
      });
    }

    if (this.btnRebuilderApply) {
      this.btnRebuilderApply.addEventListener('click', () => {
        this.rebuilder.rebuilderApplyTo3D(false);
      });
    }

    if (this.btnRebuilderApplySolve) {
      this.btnRebuilderApplySolve.addEventListener('click', () => {
        this.rebuilder.rebuilderApplyTo3D(true);
      });
    }

    if (this.btnRebuilderInstantSolve) {
      this.btnRebuilderInstantSolve.addEventListener('click', () => {
        if (this.rebuilderNet) {
          this.rebuilder.rebuilderApplyTo3D(false);
        }
        this.instant.openInstantSolve();
      });
    }

    // 3D Rebuilder View Tabs
    const setRebuilderView = (mode) => {
      if (!this.rebuilderWorkspace) return;
      this.rebuilderWorkspace.className = `rebuilder-workspace mode-${mode}`;
      if (this.rebuilderTab3D) this.rebuilderTab3D.classList.toggle('active', mode === '3d');
      if (this.rebuilderTabSplit) this.rebuilderTabSplit.classList.toggle('active', mode === 'split');
      if (this.rebuilderTabNet) this.rebuilderTabNet.classList.toggle('active', mode === 'net');
      setTimeout(() => {
        if (this.rebuilder3DPainter) this.rebuilder3DPainter.resize();
      }, 50);
    };

    if (this.rebuilderTab3D) this.rebuilderTab3D.addEventListener('click', () => setRebuilderView('3d'));
    if (this.rebuilderTabSplit) this.rebuilderTabSplit.addEventListener('click', () => setRebuilderView('split'));
    if (this.rebuilderTabNet) this.rebuilderTabNet.addEventListener('click', () => setRebuilderView('net'));

    // 3D Rebuilder Camera Snap Bar
    if (this.camSnapButtons) {
      this.camSnapButtons.forEach(btn => {
        btn.addEventListener('click', () => {
          const snap = btn.dataset.snap;
          if (this.rebuilder3DPainter) {
            this.rebuilder3DPainter.snapCamera(snap);
          }
        });
      });
    }

    // Instant Solve Events (Header, Dock, Modal Controls)
    if (this.btnInstantSolve) {
      this.btnInstantSolve.addEventListener('click', () => {
        this.instant.openInstantSolve();
      });
    }

    if (this.btnDockInstantSolve) {
      this.btnDockInstantSolve.addEventListener('click', () => {
        this.instant.openInstantSolve();
      });
    }

    if (this.btnCloseInstant && this.instantSolveModal) {
      this.btnCloseInstant.addEventListener('click', () => {
        this.instantIsPlaying = false;
        this.instantSolveModal.classList.add('hidden');
      });
    }

    if (this.btnInstantMinimize && this.instantSolveModal) {
      this.btnInstantMinimize.addEventListener('click', () => {
        const card = this.instantSolveModal.querySelector('.instant-solve-card');
        if (card) {
          const isCompact = card.classList.toggle('compact-mode');
          this.btnInstantMinimize.innerHTML = isCompact ? '⤢ Expand' : 'Compact';
        }
      });
    }

    if (this.btnCopyInstantAlg) {
      this.btnCopyInstantAlg.addEventListener('click', () => {
        this.instant.copyInstantAlgorithm();
      });
    }

    if (this.btnInstantNext) {
      this.btnInstantNext.addEventListener('click', () => {
        this.instant.instantStepNext();
      });
    }

    if (this.btnInstantPrev) {
      this.btnInstantPrev.addEventListener('click', () => {
        this.instant.instantStepPrev();
      });
    }

    if (this.btnInstantPlay) {
      this.btnInstantPlay.addEventListener('click', () => {
        this.instant.instantTogglePlay();
      });
    }

    if (this.btnInstantReset) {
      this.btnInstantReset.addEventListener('click', () => {
        this.instant.instantReset();
      });
    }

    if (this.btnInstantJumpSolved) {
      this.btnInstantJumpSolved.addEventListener('click', () => {
        this.instant.instantJumpToSolved();
      });
    }

    // Step-by-Step Solver Guide Events
    if (this.btnToggleSolver && this.solverModal) {
      this.btnToggleSolver.addEventListener('click', () => {
        this.guide.openSolverGuide();
      });
    }

    if (this.btnCloseSolver && this.solverModal) {
      this.btnCloseSolver.addEventListener('click', () => {
        this.solverIsPlaying = false;
        this.solverModal.classList.add('hidden');
      });
    }

    if (this.btnSolverPrev) {
      this.btnSolverPrev.addEventListener('click', () => {
        this.guide.solverStepPrev();
      });
    }

    if (this.btnSolverPlay) {
      this.btnSolverPlay.addEventListener('click', () => {
        this.guide.solverTogglePlay();
      });
    }

    if (this.btnSolverNext) {
      this.btnSolverNext.addEventListener('click', () => {
        this.guide.solverStepNext();
      });
    }

    if (this.btnSolverResetStage) {
      this.btnSolverResetStage.addEventListener('click', () => {
        this.guide.solverResetCurrentStage();
      });
    }

    if (this.btnSolverSolveAll) {
      this.btnSolverSolveAll.addEventListener('click', () => {
        this.guide.solverAutoSolveAll();
      });
    }

    if (this.coachAccordionToggle && this.specialPuzzleCoach) {
      this.coachAccordionToggle.addEventListener('click', () => {
        this.specialPuzzleCoach.classList.toggle('collapsed');
      });
    }

    // Theme Presets Click
    this.presetThemeBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const presetKey = btn.dataset.preset;
        const presetData = this.themePresets[presetKey];
        if (!presetData) return;

        this.presetThemeBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        this.cube.applyTheme(presetData);
        this.syncDesignerInputsFromTheme();
        this.playback.showToast(`Applied theme preset: ${presetData.name}`);
      });
    });

    // Color Pickers
    Object.keys(this.facePickers).forEach(face => {
      const picker = this.facePickers[face];
      if (!picker) return;
      picker.addEventListener('input', (e) => {
        const hex = e.target.value.toUpperCase();
        if (this.hexLabels[face]) this.hexLabels[face].textContent = hex;
        this.cube.applyTheme({ [face]: hex });
      });
    });

    // Body Color Picker
    if (this.pickerColorBody) {
      this.pickerColorBody.addEventListener('input', (e) => {
        const hex = e.target.value;
        this.cube.applyTheme({ body: hex });
      });
    }

    // Body Preset Pills
    this.bodyPresetPills.forEach(pill => {
      pill.addEventListener('click', () => {
        this.bodyPresetPills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        const col = pill.dataset.color;
        if (this.pickerColorBody) this.pickerColorBody.value = col;
        this.cube.applyTheme({ body: col });
      });
    });

    // Sliders
    if (this.sliderRadius) {
      this.sliderRadius.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (this.valRadius) this.valRadius.textContent = `${val}px`;
        this.cube.applyTheme({ radius: val });
      });
    }

    if (this.sliderPadding) {
      this.sliderPadding.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (this.valPadding) this.valPadding.textContent = `${val}px`;
        this.cube.applyTheme({ padding: val });
      });
    }

    if (this.sliderRoughness) {
      this.sliderRoughness.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (this.valRoughness) this.valRoughness.textContent = `${Math.round(val * 100)}%`;
        this.cube.applyTheme({ roughness: val });
      });
    }

    if (this.sliderMetalness) {
      this.sliderMetalness.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        if (this.valMetalness) this.valMetalness.textContent = `${Math.round(val * 100)}%`;
        this.cube.applyTheme({ metalness: val });
      });
    }

    // Reset Theme
    if (this.btnResetTheme) {
      this.btnResetTheme.addEventListener('click', () => {
        this.cube.applyTheme(this.themePresets.classic);
        this.syncDesignerInputsFromTheme();
        this.playback.showToast('Reset theme to WCA Classic.');
      });
    }

    // Export Theme
    if (this.btnExportTheme) {
      this.btnExportTheme.addEventListener('click', () => {
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.cube.theme, null, 2));
        const dlAnchor = document.createElement('a');
        dlAnchor.setAttribute("href", dataStr);
        dlAnchor.setAttribute("download", `cubesim_theme_${Date.now()}.json`);
        document.body.appendChild(dlAnchor);
        dlAnchor.click();
        dlAnchor.remove();
        this.playback.showToast('Theme exported to JSON file!');
      });
    }

    // History Sidebar Toggle
    if (this.btnToggleHistory) {
      this.btnToggleHistory.addEventListener('click', () => {
        this.historySidebar.classList.toggle('collapsed');
        const isOpen = !this.historySidebar.classList.contains('collapsed');
        this.btnToggleHistory.classList.toggle('active', isOpen);
        setTimeout(() => window.dispatchEvent(new Event('resize')), 240);
      });
    }

    if (this.btnCloseHistory) {
      this.btnCloseHistory.addEventListener('click', () => {
        this.historySidebar.classList.add('collapsed');
        if (this.btnToggleHistory) this.btnToggleHistory.classList.remove('active');
        setTimeout(() => window.dispatchEvent(new Event('resize')), 240);
      });
    }

    // Sidebar Tab Switching
    if (this.tabBtnMoves && this.tabBtnStates) {
      this.tabBtnMoves.addEventListener('click', () => {
        this.tabBtnMoves.classList.add('active');
        this.tabBtnStates.classList.remove('active');
        this.tabContentMoves.classList.add('active');
        this.tabContentStates.classList.remove('active');
      });

      this.tabBtnStates.addEventListener('click', () => {
        this.tabBtnStates.classList.add('active');
        this.tabBtnMoves.classList.remove('active');
        this.tabContentStates.classList.add('active');
        this.tabContentMoves.classList.remove('active');
      });
    }

    // Chess Navigation Buttons
    if (this.btnNavStart) {
      this.btnNavStart.addEventListener('click', () => this.playback.jumpToHistoryStep(0));
    }
    if (this.btnNavPrev) {
      this.btnNavPrev.addEventListener('click', () => this.playback.jumpToHistoryStep(Math.max(0, this.historyPointer - 1)));
    }
    if (this.btnNavNext) {
      this.btnNavNext.addEventListener('click', () => this.playback.jumpToHistoryStep(Math.min(this.history.length - 1, this.historyPointer + 1)));
    }
    if (this.btnNavEnd) {
      this.btnNavEnd.addEventListener('click', () => this.playback.jumpToHistoryStep(this.history.length - 1));
    }
    if (this.btnQuickBookmark) {
      this.btnQuickBookmark.addEventListener('click', () => {
        const defaultName = `State at move ${this.historyPointer}` + (this.historyPointer > 0 ? ` (${this.history[this.historyPointer].raw})` : '');
        this.playback.saveCurrentState(defaultName);
      });
    }

    if (this.chessRowStart) {
      this.chessRowStart.addEventListener('click', () => this.playback.jumpToHistoryStep(0));
    }

    // History Mode Radios
    document.querySelectorAll('input[name="historyMode"]').forEach(radio => {
      radio.addEventListener('change', (e) => {
        this.historyMode = e.target.value;
        this.playback.showToast(`Mode set to: ${this.historyMode === 'branch' ? 'Branch / Replace' : 'Insert after current'}`);
      });
    });

    if (this.btnCopyHistory) {
      this.btnCopyHistory.addEventListener('click', () => {
        const movesStr = this.history.slice(1).map(m => m.raw).join(' ');
        if (!movesStr) {
          this.playback.showToast('No moves to copy.');
          return;
        }
        navigator.clipboard.writeText(movesStr).then(() => {
          this.playback.showToast('Move sequence copied to clipboard');
        });
      });
    }

    if (this.btnClearHistory) {
      this.btnClearHistory.addEventListener('click', () => {
        if (confirm('Clear move history and reset puzzle to solved state?')) {
          this.cube.reset();
          this.initHistory();
          this.playback.renderChessHistory();
          this.playback.showToast('Move history cleared.');
        }
      });
    }

    if (this.btnSaveStateConfirm) {
      this.btnSaveStateConfirm.addEventListener('click', () => {
        const name = this.saveStateNameInput.value.trim();
        this.playback.saveCurrentState(name);
        this.saveStateNameInput.value = '';
      });
    }

    if (this.saveStateNameInput) {
      this.saveStateNameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.btnSaveStateConfirm.click();
        }
      });
    }

    if (this.btnExportStates) {
      this.btnExportStates.addEventListener('click', () => this.playback.exportStatesJSON());
    }
    if (this.btnImportStates && this.importStatesFile) {
      this.btnImportStates.addEventListener('click', () => this.importStatesFile.click());
      this.importStatesFile.addEventListener('change', (e) => this.playback.handleImportStatesFile(e));
    }

    // Camera Presets
    this.camPresetButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.cam;
        this.cube.setCameraPreset(preset);
      });
    });

    if (this.resetCamBtn) {
      this.resetCamBtn.addEventListener('click', () => {
        this.cube.setCameraPreset('isometric');
      });
    }

    // Input live typing
    this.notationInput.addEventListener('input', () => {
      this.playback.validateAndPreviewInput();
    });

    this.notationInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.playback.startSequenceExecution();
      }
    });

    this.btnRun.addEventListener('click', () => {
      this.playback.startSequenceExecution();
    });

    this.btnClear.addEventListener('click', () => {
      this.notationInput.value = '';
      this.playback.validateAndPreviewInput();
      this.notationInput.focus();
    });

    // Playback Controls
    this.btnPlayPause.addEventListener('click', () => {
      if (this.isPlaying) {
        this.playback.pausePlayback();
      } else {
        this.playback.resumeOrStartPlayback();
      }
    });

    this.btnStepNext.addEventListener('click', () => {
      this.playback.stepNext();
    });

    this.btnStepPrev.addEventListener('click', () => {
      this.playback.stepPrev();
    });

    this.btnStop.addEventListener('click', () => {
      this.playback.stopPlayback();
    });

    this.btnScramble.addEventListener('click', () => {
      this.playback.executeScramble();
    });

    this.btnResetCube.addEventListener('click', () => {
      this.playback.stopPlayback();
      this.cube.reset();
      this.initHistory();
      this.playback.renderChessHistory();
      this.playback.showToast('Puzzle reset to solved state.');
    });

    this.btnInvertSeq.addEventListener('click', () => {
      const current = this.notationInput.value;
      const inverted = this.engine.invertSequence(current);
      if (inverted) {
        this.notationInput.value = inverted;
        this.playback.validateAndPreviewInput();
        this.playback.showToast('Sequence reversed and inverted!');
      }
    });

    this.presetSelect.addEventListener('change', () => {
      if (!this.presetSelect.value) return;
      this.notationInput.value = this.presetSelect.value;
      this.playback.validateAndPreviewInput();
      this.presetSelect.selectedIndex = 0;
    });

    this.speedSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      let label = `${val}ms`;
      if (val === 0) label = 'Instant (0ms)';
      else if (val <= 100) label = `Fast (${val}ms)`;
      else if (val <= 260) label = `Normal (${val}ms)`;
      else label = `Slow (${val}ms)`;
      this.speedLabel.textContent = label;
      this.cube.setSpeed(val);
    });

    if (this.keypadToggleBtn && this.keypadPanel) {
      this.keypadToggleBtn.addEventListener('click', () => {
        this.keypadPanel.classList.toggle('hidden');
        this.keypadToggleBtn.classList.toggle('active');
      });
    }

    document.querySelectorAll('.key-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const moveToken = btn.dataset.move;
        if (!moveToken) return;

        const current = this.notationInput.value.trim();
        this.notationInput.value = current ? `${current} ${moveToken}` : moveToken;
        this.playback.validateAndPreviewInput();
        this.notationInput.focus();
      });
    });

    if (this.helpToggleBtn && this.helpModal) {
      this.helpToggleBtn.addEventListener('click', () => {
        this.helpModal.classList.remove('hidden');
      });
    }

    if (this.helpCloseBtn && this.helpModal) {
      this.helpCloseBtn.addEventListener('click', () => {
        this.helpModal.classList.add('hidden');
      });
    }

    if (this.helpModal) {
      this.helpModal.addEventListener('click', (e) => {
        if (e.target === this.helpModal) {
          this.helpModal.classList.add('hidden');
        }
      });
    }

    window.addEventListener('keydown', (e) => {
      if (document.activeElement === this.notationInput || document.activeElement === this.saveStateNameInput) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        this.btnPlayPause.click();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.playback.jumpToHistoryStep(Math.min(this.history.length - 1, this.historyPointer + 1));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.playback.jumpToHistoryStep(Math.max(0, this.historyPointer - 1));
      } else if (e.key === 'r' || e.key === 'R') {
        if (e.ctrlKey) return;
        this.notationInput.focus();
      }
    });
  }

  syncDesignerInputsFromTheme() {
    const th = this.cube.theme;
    Object.keys(this.facePickers).forEach(face => {
      if (this.facePickers[face] && th[face]) {
        this.facePickers[face].value = th[face];
        if (this.hexLabels[face]) this.hexLabels[face].textContent = th[face].toUpperCase();
      }
    });

    if (this.pickerColorBody && th.body) {
      this.pickerColorBody.value = th.body;
    }

    if (this.sliderRadius && th.radius !== undefined) {
      this.sliderRadius.value = th.radius;
      if (this.valRadius) this.valRadius.textContent = `${th.radius}px`;
    }

    if (this.sliderPadding && th.padding !== undefined) {
      this.sliderPadding.value = th.padding;
      if (this.valPadding) this.valPadding.textContent = `${th.padding}px`;
    }

    if (this.sliderRoughness && th.roughness !== undefined) {
      this.sliderRoughness.value = th.roughness;
      if (this.valRoughness) this.valRoughness.textContent = `${Math.round(th.roughness * 100)}%`;
    }

    if (this.sliderMetalness && th.metalness !== undefined) {
      this.sliderMetalness.value = th.metalness;
      if (this.valMetalness) this.valMetalness.textContent = `${Math.round(th.metalness * 100)}%`;
    }
  }

  switchPuzzle(newSize, newType) {
    this.playback.stopPlayback();

    const reg = (typeof puzzleRegistry !== 'undefined') ? puzzleRegistry.get(newType) : null;
    if (reg) {
      if (reg.size) newSize = reg.size;
      else if (reg.dimensions) newSize = Math.max(...reg.dimensions);
    } else if (newType === 'cube3x3x4') {
      newSize = 4;
    }

    this.currentSize = newSize;
    this.currentType = newType;
    this.rebuilderNet = null;

    const dims = (reg && reg.dimensions) ? reg.dimensions : (newType === 'cube3x3x4' ? [3, 4, 3] : [newSize, newSize, newSize]);
    this.engine.setSize(newSize, newType, dims);
    this.cube.setSize(newSize, newType);

    this.initHistory();
    this.playback.renderChessHistory();
    this.updatePresetsDropdown();
    this.updateKeypadForPuzzle();
    this.playback.validateAndPreviewInput();

    const names = {
      cube2: '2×2 Pocket Cube',
      cube3: '3×3 Standard Cube',
      cube4: '4×4 Revenge Cube',
      cube3x3x4: '3×3×4 Articulated Cuboid',
      fisher: 'Tony Fisher 45° Shape-Mod',
      mirror: 'Mirror / Bump Cube (Brushed Metallic)',
      mixup: 'WitEden & Oskar Mixup 3x3'
    };

    const displayName = (reg && reg.name) ? reg.name : (names[newType] || newType);
    this.playback.showToast(`Switched to: ${displayName}`);
  }

  openCustomCubeModal() {
    if (!this.modalCustomCube) return;
    this.updateCustomCubePreview();
    this.modalCustomCube.classList.remove('hidden');
  }

  updateCustomCubePreview() {
    const x = parseInt(this.customDimX ? this.customDimX.value : 3, 10) || 3;
    const y = parseInt(this.customDimY ? this.customDimY.value : 4, 10) || 4;
    const z = parseInt(this.customDimZ ? this.customDimZ.value : 3, 10) || 3;
    const name = this.customCubeName ? this.customCubeName.value.trim() : `${x}×${y}×${z} Cuboid`;
    const id = `cube${x}x${y}x${z}`;

    if (this.customCubeId) this.customCubeId.value = id;

    const def = {
      id: id,
      name: name,
      dimensions: [x, y, z],
      category: 'Cuboid',
      description: `Custom ${x}×${y}×${z} fully articulated twisty puzzle.`
    };

    if (this.customCodePreview && typeof window.generatePuzzleCodeSnippet === 'function') {
      this.customCodePreview.textContent = window.generatePuzzleCodeSnippet(def);
    }
  }

  createCustomCube() {
    const x = Math.max(1, parseInt(this.customDimX ? this.customDimX.value : 3, 10) || 3);
    const y = Math.max(1, parseInt(this.customDimY ? this.customDimY.value : 4, 10) || 4);
    const z = Math.max(1, parseInt(this.customDimZ ? this.customDimZ.value : 3, 10) || 3);
    const name = (this.customCubeName ? this.customCubeName.value.trim() : '') || `${x}×${y}×${z} Cuboid`;
    const id = `cube${x}x${y}x${z}`;

    const def = {
      id,
      name,
      dimensions: [x, y, z],
      size: Math.max(x, y, z),
      isCuboid: true,
      category: 'Cuboid',
      description: `Custom ${x}×${y}×${z} twisty puzzle.`
    };

    if (typeof window.definePuzzle === 'function') {
      window.definePuzzle(def);
    }

    let btn = document.querySelector(`.size-btn[data-type="${id}"]`);
    if (!btn) {
      const container = document.querySelector('.size-selector');
      if (container) {
        btn = document.createElement('button');
        btn.className = 'size-btn special';
        btn.dataset.type = id;
        btn.dataset.size = Math.max(x, y, z);
        btn.textContent = `${x}×${y}×${z}`;
        btn.title = name;
        btn.addEventListener('click', () => {
          document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          this.switchPuzzle(Math.max(x, y, z), id);
        });
        if (this.btnOpenCustomBuilder) {
          container.insertBefore(btn, this.btnOpenCustomBuilder);
        } else {
          container.appendChild(btn);
        }
      }
    }

    if (this.modalCustomCube) {
      this.modalCustomCube.classList.add('hidden');
    }

    document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    this.switchPuzzle(Math.max(x, y, z), id);
    this.playback.showToast(`Created & switched to ${name}!`);
  }

  updateKeypadForPuzzle() {
    const sliceKeys = document.querySelectorAll('.key-btn[data-slice="true"]');
    sliceKeys.forEach(btn => {
      btn.disabled = (this.currentSize === 2);
      btn.style.opacity = this.currentSize === 2 ? '0.35' : '1.0';
    });

    // Show or hide Mixup 45° button row
    if (this.keypadRowMixup) {
      this.keypadRowMixup.style.display = (this.currentType === 'mixup') ? 'flex' : 'none';
    }
  }

  updateOrientationHUD(orientation, mode) {
    if (this.modeText) {
      this.modeText.textContent = (mode === 'relative') ? 'View-Relative' : 'Fixed WCA';
    }

    const faces = ['F', 'R', 'U', 'L', 'B', 'D'];
    faces.forEach(face => {
      const fData = orientation[face];
      const pill = this.hudPills[face];
      if (fData && pill) {
        if (pill.color) pill.color.textContent = fData.color;
        if (pill.dot) pill.dot.style.background = fData.colorHex;
      }
    });
  }

}

if (typeof window !== 'undefined') {
  window.CubeApp = CubeApp;
  window.addEventListener('DOMContentLoaded', () => {
    window.cubeApp = new CubeApp();
  });
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CubeApp };
}
