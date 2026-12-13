/**
 * Controller for step-by-step solution guide and puzzle coach.
 */
class GuideController {
  constructor(app) {
    this.app = app;
  }

  // =========================================================================
  // Interactive Step-by-Step Solution Guide Controller
  // =========================================================================
  openSolverGuide(pre) {
    if (!this.app.solverModal) return;

    if (this.app.currentType === 'mixup' && pre === undefined && this.app.cube.getMixupPieces) {
      this.app.playback.showToast('Building the Mixup guide… (this can take a few seconds)');
      this.app.instant.solveMixupInWorker(this.app.cube.getMixupPieces()).then((r) => this.openSolverGuide(r));
      return;
    }

    const GuideDB = window.PUZZLE_GUIDES;
    const regInfo = (typeof puzzleRegistry !== 'undefined') ? puzzleRegistry.get(this.app.currentType) : null;
    const guideInfo = (GuideDB && GuideDB[this.app.currentType]) ? GuideDB[this.app.currentType] : (GuideDB ? ((regInfo && regInfo.isCuboid) ? GuideDB.cuboid : GuideDB.cube3) : null);

    if (this.app.solverPuzzleBadge && guideInfo) {
      this.app.solverPuzzleBadge.textContent = `${guideInfo.title} (${guideInfo.difficulty})`;
    }

    this.app.solverStages = [];
    const faceletMap = this.app.cube.getFaceletMap();
    const guide = window.GuideBuilder.build(this.app.currentType, faceletMap, this.app.history, this.app.historyPointer, { pieces: this.app.cube.getMixupPieces ? this.app.cube.getMixupPieces() : null, precomputed: pre || null });
    if (guide.error) {
      this.app.playback.showToast('' + guide.error);
      return;
    }
    this.app.solverStages = guide.stages;
    if (this.app.solverStages.length === 0 || this.app.solverStages.every(st => !st.moves || st.moves.length === 0)) {
      this.app.playback.showToast('The puzzle is already solved');
      return;
    }

    let totalMoves = 0;
    this.app.solverStages.forEach(s => totalMoves += (s.moves ? s.moves.length : 0));
    if (this.app.solverTotalMoves) {
      this.app.solverTotalMoves.textContent = `${totalMoves} moves total (${this.app.solverStages.length} steps)`;
    }

    this.renderSolverStageTabs();
    this.renderSpecialPuzzleCoach(this.app.currentType);
    this.selectSolverStage(0);

    this.app.solverModal.classList.remove('hidden');
  }

  renderSolverStageTabs() {
    if (!this.app.solverStageTabs) return;
    this.app.solverStageTabs.innerHTML = '';

    this.app.solverStages.forEach((stage, idx) => {
      const btn = document.createElement('button');
      btn.className = `stage-tab-btn ${idx === this.app.solverActiveStageIdx ? 'active' : ''}`;
      btn.dataset.stageIdx = idx;
      btn.innerHTML = `
        <span>${stage.badge || `Step ${idx + 1}`}</span>
        <span class="stage-tab-count">(${stage.moves ? stage.moves.length : 0}m)</span>
      `;
      btn.addEventListener('click', () => {
        this.selectSolverStage(idx);
      });
      this.app.solverStageTabs.appendChild(btn);
    });
  }

  selectSolverStage(stageIdx) {
    if (stageIdx < 0 || stageIdx >= this.app.solverStages.length) return;
    this.app.solverActiveStageIdx = stageIdx;
    this.app.solverActiveMoveIdx = 0;
    this.app.solverIsPlaying = false;
    this.updateSolverPlayButton();

    if (this.app.solverStageTabs) {
      this.app.solverStageTabs.querySelectorAll('.stage-tab-btn').forEach((b, i) => {
        b.classList.toggle('active', i === stageIdx);
      });
    }

    const stage = this.app.solverStages[stageIdx];
    if (!stage) return;

    if (this.app.stageBadge) this.app.stageBadge.textContent = stage.badge || `Step ${stageIdx + 1}`;
    if (this.app.stageTitle) this.app.stageTitle.textContent = stage.title || '';
    if (this.app.stageAlgRef) this.app.stageAlgRef.innerHTML = `<code>${stage.algReference || 'Notation Guide'}</code>`;
    if (this.app.stageGoalText) this.app.stageGoalText.textContent = stage.goal || '';
    if (this.app.stageCoachText) this.app.stageCoachText.textContent = stage.explanation || '';
    if (this.app.stageMoveCount) this.app.stageMoveCount.textContent = stage.moves ? stage.moves.length : 0;

    this.renderStageMoveChips();
  }

  renderStageMoveChips() {
    if (!this.app.stageMovesChips) return;
    this.app.stageMovesChips.innerHTML = '';

    const stage = this.app.solverStages[this.app.solverActiveStageIdx];
    const moves = (stage && stage.moves) ? stage.moves : [];

    if (this.app.stageCurrentMoveIdx) this.app.stageCurrentMoveIdx.textContent = this.app.solverActiveMoveIdx;
    if (this.app.stageTotalMovesInStage) this.app.stageTotalMovesInStage.textContent = moves.length;

    if (moves.length === 0) {
      this.app.stageMovesChips.innerHTML = '<span style="font-size: 12px; color: var(--text-dim); padding: 4px;">No moves required for this stage (already aligned!)</span>';
      return;
    }

    moves.forEach((m, idx) => {
      const chip = document.createElement('button');
      chip.className = `move-chip ${idx === this.app.solverActiveMoveIdx ? 'active' : ''} ${idx < this.app.solverActiveMoveIdx ? 'done' : ''}`;
      chip.textContent = m;
      chip.dataset.idx = idx;

      chip.addEventListener('click', async () => {
        if (this.app.cube.isAnimating) return;
        while (this.app.solverActiveMoveIdx < idx) {
          await this.solverStepNext();
        }
      });

      this.app.stageMovesChips.appendChild(chip);
    });
  }

  updateStageChipsHighlight() {
    if (!this.app.stageMovesChips) return;
    const chips = this.app.stageMovesChips.querySelectorAll('.move-chip');
    chips.forEach((chip, idx) => {
      chip.classList.toggle('active', idx === this.app.solverActiveMoveIdx);
      chip.classList.toggle('done', idx < this.app.solverActiveMoveIdx);
    });

    const stage = this.app.solverStages[this.app.solverActiveStageIdx];
    const moves = (stage && stage.moves) ? stage.moves : [];
    if (this.app.stageCurrentMoveIdx) this.app.stageCurrentMoveIdx.textContent = this.app.solverActiveMoveIdx;
    if (this.app.stageTotalMovesInStage) this.app.stageTotalMovesInStage.textContent = moves.length;
  }

  async solverStepNext() {
    if (this.app.cube.isAnimating) return;
    const stage = this.app.solverStages[this.app.solverActiveStageIdx];
    if (!stage || !stage.moves) return;

    if (this.app.solverActiveMoveIdx >= stage.moves.length) {
      // Stage already completed!
      if (this.app.solverActiveStageIdx < this.app.solverStages.length - 1) {
        this.selectSolverStage(this.app.solverActiveStageIdx + 1);
      } else {
        this.app.playback.showToast('Puzzle solved, all stages complete');
        this.app.solverIsPlaying = false;
        this.updateSolverPlayButton();
      }
      return;
    }

    const rawMove = stage.moves[this.app.solverActiveMoveIdx];
    const parsed = this.app.engine.parseMove(rawMove);
    if (parsed) {
      const sp = parseInt(this.app.solverSpeedSelect ? this.app.solverSpeedSelect.value : 250, 10);
      this.app.cube.setSpeed(sp);
      await this.app.cube.executeMove(parsed);
      this.app.instant.recordMoveInHistory(parsed, rawMove);
    }

    this.app.solverActiveMoveIdx++;
    this.updateStageChipsHighlight();

    if (this.app.solverActiveMoveIdx >= stage.moves.length) {
      if (this.app.solverActiveStageIdx < this.app.solverStages.length - 1) {
        setTimeout(() => {
          if (this.app.solverIsPlaying) {
            this.selectSolverStage(this.app.solverActiveStageIdx + 1);
          }
        }, 150);
      } else {
        this.app.playback.showToast('Puzzle solved, all stages complete');
        this.app.solverIsPlaying = false;
        this.updateSolverPlayButton();
      }
    }
  }

  async solverStepPrev() {
    if (this.app.cube.isAnimating) return;
    const stage = this.app.solverStages[this.app.solverActiveStageIdx];
    if (!stage || !stage.moves || this.app.solverActiveMoveIdx <= 0) return;

    this.app.solverActiveMoveIdx--;
    const rawMove = stage.moves[this.app.solverActiveMoveIdx];
    const invertedStr = this.invertMoveStr(rawMove);
    const parsed = this.app.engine.parseMove(invertedStr);

    if (parsed) {
      const sp = parseInt(this.app.solverSpeedSelect ? this.app.solverSpeedSelect.value : 250, 10);
      this.app.cube.setSpeed(sp);
      await this.app.cube.executeMove(parsed);
      this.app.instant.recordMoveInHistory(parsed, invertedStr);
    }

    this.updateStageChipsHighlight();
  }

  invertMoveStr(m) {
    if (!m) return m;
    if (m.endsWith("2")) return m;
    if (m.endsWith("'")) return m.slice(0, -1);
    return m + "'";
  }

  async solverTogglePlay() {
    if (this.app.solverIsPlaying) {
      this.app.solverIsPlaying = false;
      this.updateSolverPlayButton();
      return;
    }

    this.app.solverIsPlaying = true;
    this.updateSolverPlayButton();

    while (this.app.solverIsPlaying) {
      const stage = this.app.solverStages[this.app.solverActiveStageIdx];
      if (!stage || !stage.moves) break;

      if (this.app.solverActiveMoveIdx >= stage.moves.length) {
        if (this.app.solverActiveStageIdx < this.app.solverStages.length - 1) {
          this.selectSolverStage(this.app.solverActiveStageIdx + 1);
          await new Promise(r => setTimeout(r, 200));
        } else {
          this.app.playback.showToast('Solution finished');
          this.app.solverIsPlaying = false;
          this.updateSolverPlayButton();
          break;
        }
      }

      await this.solverStepNext();
      const delay = parseInt(this.app.solverSpeedSelect ? this.app.solverSpeedSelect.value : 250, 10);
      await new Promise(r => setTimeout(r, delay));
    }

    this.updateSolverPlayButton();
  }

  updateSolverPlayButton() {
    if (!this.app.btnSolverPlay) return;
    if (this.app.solverIsPlaying) {
      if (this.app.solverPlayIcon) this.app.solverPlayIcon.textContent = '⏸';
      if (this.app.solverPlayLabel) this.app.solverPlayLabel.textContent = 'Pause';
      this.app.btnSolverPlay.classList.add('playing');
    } else {
      if (this.app.solverPlayIcon) this.app.solverPlayIcon.textContent = '▶';
      if (this.app.solverPlayLabel) this.app.solverPlayLabel.textContent = 'Play Step';
      this.app.btnSolverPlay.classList.remove('playing');
    }
  }

  async solverResetCurrentStage() {
    if (this.app.cube.isAnimating) return;
    const stage = this.app.solverStages[this.app.solverActiveStageIdx];
    if (!stage || !stage.moves) return;

    this.app.solverIsPlaying = false;
    this.updateSolverPlayButton();

    while (this.app.solverActiveMoveIdx > 0) {
      await this.solverStepPrev();
    }
  }

  async solverAutoSolveAll() {
    if (this.app.solverIsPlaying) return;
    this.app.solverIsPlaying = true;
    this.updateSolverPlayButton();

    for (let sIdx = this.app.solverActiveStageIdx; sIdx < this.app.solverStages.length; sIdx++) {
      if (!this.app.solverIsPlaying) break;
      if (sIdx !== this.app.solverActiveStageIdx) {
        this.selectSolverStage(sIdx);
        await new Promise(r => setTimeout(r, 150));
      }

      const stage = this.app.solverStages[sIdx];
      while (this.app.solverActiveMoveIdx < stage.moves.length && this.app.solverIsPlaying) {
        await this.solverStepNext();
        const delay = parseInt(this.app.solverSpeedSelect ? this.app.solverSpeedSelect.value : 250, 10);
        await new Promise(r => setTimeout(r, delay));
      }
    }

    this.app.solverIsPlaying = false;
    this.updateSolverPlayButton();
  }

  renderSpecialPuzzleCoach(type) {
    if (!this.app.coachTipsContainer) return;
    this.app.coachTipsContainer.innerHTML = '';

    const tips = {
      mirror: [
        {
          title: 'Layer Thickness Recognition',
          desc: 'Measure pieces by elevation: 0.65 (Thin/Yellow), 1.0 (Medium/Equatorial), 1.35 (Thick/White). Always start your cross on the thickest layer!',
          alg: null
        },
        {
          title: 'Flush Plane Verification',
          desc: 'A piece is placed with 100% orientation precision when all its outer sides create a flat, seamless plane with adjacent pieces with 0 ridges.',
          alg: null
        }
      ],
      fisher: [
        {
          title: 'Center 90° Rotation Parity',
          desc: 'Fisher centers have directional grains! Use this 4-move cycle repeated 5 times to rotate the top center 90° without disturbing anything else:',
          alg: "R U R' U R U R' U R U R' U R U R' U R U R' U"
        },
        {
          title: 'Edge-Corner Duality & False Solves',
          desc: 'Triangular corners can be flipped upside down without looking scrambled. If you get a single flipped edge on the last layer, pop out a middle edge and reinsert it flipped!',
          alg: null
        }
      ],
      mixup: [
        {
          title: '45° Slice Commutator (Shape Restoration)',
          desc: 'Execute this 45° commutator to interchange centers and edges and restore the standard cubic silhouette:',
          alg: "M45 M45 U2 M45' M45' U2"
        },
        {
          title: 'Center Orbit Routing',
          desc: 'Route centers back to their correct faces using slice commutators:',
          alg: "M45 U2 M45' U2"
        }
      ],
      cube4: [
        {
          title: '4×4 OLL Parity (1 Inverted Edge)',
          desc: 'Flips the front-top composite edge wing without disturbing centers:',
          alg: "Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'"
        },
        {
          title: '4×4 PLL Parity (Opposite Edges Swap)',
          desc: 'Swaps the front and back composite edge pairs on the top layer:',
          alg: "2R2 U2 2R2 Uw2 2R2 Uw2"
        }
      ]
    };

    const puzzleTips = tips[type] || [
      {
        title: '3×3 Core Principle',
        desc: 'Centers are fixed mechanisms! White is always opposite Yellow, Green opposite Blue, Red opposite Orange.',
        alg: null
      },
      {
        title: 'Sexy Move Trigger (R U R\' U\')',
        desc: 'The fundamental 4-move building block used for inserting corners, orienting the yellow cross, and corner twists.',
        alg: "R U R' U'"
      }
    ];

    puzzleTips.forEach(t => {
      const card = document.createElement('div');
      card.className = 'coach-tip-card';

      let algButton = '';
      if (t.alg) {
        algButton = `<button class="btn-parity-run" data-alg="${t.alg}" title="Run algorithm live on 3D cube">▶ Run on Cube</button>`;
      }

      card.innerHTML = `
        <div class="coach-tip-header">
          <span class="coach-tip-title">${t.title}</span>
          ${algButton}
        </div>
        <p class="coach-tip-body">${t.desc}</p>
      `;

      if (t.alg) {
        const btn = card.querySelector('.btn-parity-run');
        if (btn) {
          btn.addEventListener('click', async () => {
            this.app.playback.showToast(`Executing: ${t.title}`);
            const prevSpeed = this.app.cube.animationDuration;
            this.app.cube.setSpeed(180);
            const tokens = t.alg.trim().split(/\s+/);
            for (const tk of tokens) {
              const parsed = this.app.engine.parseMove(tk);
              if (parsed) {
                await this.app.cube.executeMove(parsed);
                this.app.instant.recordMoveInHistory(parsed, tk);
              }
            }
            this.app.cube.setSpeed(prevSpeed);
          });
        }
      }

      this.app.coachTipsContainer.appendChild(card);
    });
  }
}

if (typeof window !== 'undefined') window.GuideController = GuideController;
