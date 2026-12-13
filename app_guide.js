/**
 * CubeApp methods: step-by-step solution guide and puzzle coach.
 */
installMethods(CubeApp, class {
  // =========================================================================
  // Interactive Step-by-Step Solution Guide Controller
  // =========================================================================
  openSolverGuide(pre) {
    if (!this.solverModal) return;

    if (this.currentType === 'mixup' && pre === undefined && this.cube.getMixupPieces) {
      this.showToast('Building the Mixup guide… (this can take a few seconds)');
      this.solveMixupInWorker(this.cube.getMixupPieces()).then((r) => this.openSolverGuide(r));
      return;
    }

    const GuideDB = window.PUZZLE_GUIDES;
    const regInfo = (typeof puzzleRegistry !== 'undefined') ? puzzleRegistry.get(this.currentType) : null;
    const guideInfo = (GuideDB && GuideDB[this.currentType]) ? GuideDB[this.currentType] : (GuideDB ? ((regInfo && regInfo.isCuboid) ? GuideDB.cuboid : GuideDB.cube3) : null);

    if (this.solverPuzzleBadge && guideInfo) {
      this.solverPuzzleBadge.textContent = `${guideInfo.title} (${guideInfo.difficulty})`;
    }

    this.solverStages = [];
    const faceletMap = this.cube.getFaceletMap();
    const guide = window.GuideBuilder.build(this.currentType, faceletMap, this.history, this.historyPointer, { pieces: this.cube.getMixupPieces ? this.cube.getMixupPieces() : null, precomputed: pre || null });
    if (guide.error) {
      this.showToast('' + guide.error);
      return;
    }
    this.solverStages = guide.stages;
    if (this.solverStages.length === 0 || this.solverStages.every(st => !st.moves || st.moves.length === 0)) {
      this.showToast('The puzzle is already solved');
      return;
    }

    let totalMoves = 0;
    this.solverStages.forEach(s => totalMoves += (s.moves ? s.moves.length : 0));
    if (this.solverTotalMoves) {
      this.solverTotalMoves.textContent = `${totalMoves} moves total (${this.solverStages.length} steps)`;
    }

    this.renderSolverStageTabs();
    this.renderSpecialPuzzleCoach(this.currentType);
    this.selectSolverStage(0);

    this.solverModal.classList.remove('hidden');
  }

  renderSolverStageTabs() {
    if (!this.solverStageTabs) return;
    this.solverStageTabs.innerHTML = '';

    this.solverStages.forEach((stage, idx) => {
      const btn = document.createElement('button');
      btn.className = `stage-tab-btn ${idx === this.solverActiveStageIdx ? 'active' : ''}`;
      btn.dataset.stageIdx = idx;
      btn.innerHTML = `
        <span>${stage.badge || `Step ${idx + 1}`}</span>
        <span class="stage-tab-count">(${stage.moves ? stage.moves.length : 0}m)</span>
      `;
      btn.addEventListener('click', () => {
        this.selectSolverStage(idx);
      });
      this.solverStageTabs.appendChild(btn);
    });
  }

  selectSolverStage(stageIdx) {
    if (stageIdx < 0 || stageIdx >= this.solverStages.length) return;
    this.solverActiveStageIdx = stageIdx;
    this.solverActiveMoveIdx = 0;
    this.solverIsPlaying = false;
    this.updateSolverPlayButton();

    if (this.solverStageTabs) {
      this.solverStageTabs.querySelectorAll('.stage-tab-btn').forEach((b, i) => {
        b.classList.toggle('active', i === stageIdx);
      });
    }

    const stage = this.solverStages[stageIdx];
    if (!stage) return;

    if (this.stageBadge) this.stageBadge.textContent = stage.badge || `Step ${stageIdx + 1}`;
    if (this.stageTitle) this.stageTitle.textContent = stage.title || '';
    if (this.stageAlgRef) this.stageAlgRef.innerHTML = `<code>${stage.algReference || 'Notation Guide'}</code>`;
    if (this.stageGoalText) this.stageGoalText.textContent = stage.goal || '';
    if (this.stageCoachText) this.stageCoachText.textContent = stage.explanation || '';
    if (this.stageMoveCount) this.stageMoveCount.textContent = stage.moves ? stage.moves.length : 0;

    this.renderStageMoveChips();
  }

  renderStageMoveChips() {
    if (!this.stageMovesChips) return;
    this.stageMovesChips.innerHTML = '';

    const stage = this.solverStages[this.solverActiveStageIdx];
    const moves = (stage && stage.moves) ? stage.moves : [];

    if (this.stageCurrentMoveIdx) this.stageCurrentMoveIdx.textContent = this.solverActiveMoveIdx;
    if (this.stageTotalMovesInStage) this.stageTotalMovesInStage.textContent = moves.length;

    if (moves.length === 0) {
      this.stageMovesChips.innerHTML = '<span style="font-size: 12px; color: var(--text-dim); padding: 4px;">No moves required for this stage (already aligned!)</span>';
      return;
    }

    moves.forEach((m, idx) => {
      const chip = document.createElement('button');
      chip.className = `move-chip ${idx === this.solverActiveMoveIdx ? 'active' : ''} ${idx < this.solverActiveMoveIdx ? 'done' : ''}`;
      chip.textContent = m;
      chip.dataset.idx = idx;

      chip.addEventListener('click', async () => {
        if (this.cube.isAnimating) return;
        while (this.solverActiveMoveIdx < idx) {
          await this.solverStepNext();
        }
      });

      this.stageMovesChips.appendChild(chip);
    });
  }

  updateStageChipsHighlight() {
    if (!this.stageMovesChips) return;
    const chips = this.stageMovesChips.querySelectorAll('.move-chip');
    chips.forEach((chip, idx) => {
      chip.classList.toggle('active', idx === this.solverActiveMoveIdx);
      chip.classList.toggle('done', idx < this.solverActiveMoveIdx);
    });

    const stage = this.solverStages[this.solverActiveStageIdx];
    const moves = (stage && stage.moves) ? stage.moves : [];
    if (this.stageCurrentMoveIdx) this.stageCurrentMoveIdx.textContent = this.solverActiveMoveIdx;
    if (this.stageTotalMovesInStage) this.stageTotalMovesInStage.textContent = moves.length;
  }

  async solverStepNext() {
    if (this.cube.isAnimating) return;
    const stage = this.solverStages[this.solverActiveStageIdx];
    if (!stage || !stage.moves) return;

    if (this.solverActiveMoveIdx >= stage.moves.length) {
      // Stage already completed!
      if (this.solverActiveStageIdx < this.solverStages.length - 1) {
        this.selectSolverStage(this.solverActiveStageIdx + 1);
      } else {
        this.showToast('Puzzle solved, all stages complete');
        this.solverIsPlaying = false;
        this.updateSolverPlayButton();
      }
      return;
    }

    const rawMove = stage.moves[this.solverActiveMoveIdx];
    const parsed = this.engine.parseMove(rawMove);
    if (parsed) {
      const sp = parseInt(this.solverSpeedSelect ? this.solverSpeedSelect.value : 250, 10);
      this.cube.setSpeed(sp);
      await this.cube.executeMove(parsed);
      this.recordMoveInHistory(parsed, rawMove);
    }

    this.solverActiveMoveIdx++;
    this.updateStageChipsHighlight();

    if (this.solverActiveMoveIdx >= stage.moves.length) {
      if (this.solverActiveStageIdx < this.solverStages.length - 1) {
        setTimeout(() => {
          if (this.solverIsPlaying) {
            this.selectSolverStage(this.solverActiveStageIdx + 1);
          }
        }, 150);
      } else {
        this.showToast('Puzzle solved, all stages complete');
        this.solverIsPlaying = false;
        this.updateSolverPlayButton();
      }
    }
  }

  async solverStepPrev() {
    if (this.cube.isAnimating) return;
    const stage = this.solverStages[this.solverActiveStageIdx];
    if (!stage || !stage.moves || this.solverActiveMoveIdx <= 0) return;

    this.solverActiveMoveIdx--;
    const rawMove = stage.moves[this.solverActiveMoveIdx];
    const invertedStr = this.invertMoveStr(rawMove);
    const parsed = this.engine.parseMove(invertedStr);

    if (parsed) {
      const sp = parseInt(this.solverSpeedSelect ? this.solverSpeedSelect.value : 250, 10);
      this.cube.setSpeed(sp);
      await this.cube.executeMove(parsed);
      this.recordMoveInHistory(parsed, invertedStr);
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
    if (this.solverIsPlaying) {
      this.solverIsPlaying = false;
      this.updateSolverPlayButton();
      return;
    }

    this.solverIsPlaying = true;
    this.updateSolverPlayButton();

    while (this.solverIsPlaying) {
      const stage = this.solverStages[this.solverActiveStageIdx];
      if (!stage || !stage.moves) break;

      if (this.solverActiveMoveIdx >= stage.moves.length) {
        if (this.solverActiveStageIdx < this.solverStages.length - 1) {
          this.selectSolverStage(this.solverActiveStageIdx + 1);
          await new Promise(r => setTimeout(r, 200));
        } else {
          this.showToast('Solution finished');
          this.solverIsPlaying = false;
          this.updateSolverPlayButton();
          break;
        }
      }

      await this.solverStepNext();
      const delay = parseInt(this.solverSpeedSelect ? this.solverSpeedSelect.value : 250, 10);
      await new Promise(r => setTimeout(r, delay));
    }

    this.updateSolverPlayButton();
  }

  updateSolverPlayButton() {
    if (!this.btnSolverPlay) return;
    if (this.solverIsPlaying) {
      if (this.solverPlayIcon) this.solverPlayIcon.textContent = '⏸';
      if (this.solverPlayLabel) this.solverPlayLabel.textContent = 'Pause';
      this.btnSolverPlay.classList.add('playing');
    } else {
      if (this.solverPlayIcon) this.solverPlayIcon.textContent = '▶';
      if (this.solverPlayLabel) this.solverPlayLabel.textContent = 'Play Step';
      this.btnSolverPlay.classList.remove('playing');
    }
  }

  async solverResetCurrentStage() {
    if (this.cube.isAnimating) return;
    const stage = this.solverStages[this.solverActiveStageIdx];
    if (!stage || !stage.moves) return;

    this.solverIsPlaying = false;
    this.updateSolverPlayButton();

    while (this.solverActiveMoveIdx > 0) {
      await this.solverStepPrev();
    }
  }

  async solverAutoSolveAll() {
    if (this.solverIsPlaying) return;
    this.solverIsPlaying = true;
    this.updateSolverPlayButton();

    for (let sIdx = this.solverActiveStageIdx; sIdx < this.solverStages.length; sIdx++) {
      if (!this.solverIsPlaying) break;
      if (sIdx !== this.solverActiveStageIdx) {
        this.selectSolverStage(sIdx);
        await new Promise(r => setTimeout(r, 150));
      }

      const stage = this.solverStages[sIdx];
      while (this.solverActiveMoveIdx < stage.moves.length && this.solverIsPlaying) {
        await this.solverStepNext();
        const delay = parseInt(this.solverSpeedSelect ? this.solverSpeedSelect.value : 250, 10);
        await new Promise(r => setTimeout(r, delay));
      }
    }

    this.solverIsPlaying = false;
    this.updateSolverPlayButton();
  }

  renderSpecialPuzzleCoach(type) {
    if (!this.coachTipsContainer) return;
    this.coachTipsContainer.innerHTML = '';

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
            this.showToast(`Executing: ${t.title}`);
            const prevSpeed = this.cube.animationDuration;
            this.cube.setSpeed(180);
            const tokens = t.alg.trim().split(/\s+/);
            for (const tk of tokens) {
              const parsed = this.engine.parseMove(tk);
              if (parsed) {
                await this.cube.executeMove(parsed);
                this.recordMoveInHistory(parsed, tk);
              }
            }
            this.cube.setSpeed(prevSpeed);
          });
        }
      }

      this.coachTipsContainer.appendChild(card);
    });
  }
});
