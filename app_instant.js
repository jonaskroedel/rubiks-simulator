/**
 * CubeApp methods: Instant Solve (Kociemba and per-puzzle solvers).
 */
installMethods(CubeApp, class {
  /**
   * Solve a Mixup position in a Web Worker so the page stays responsive.
   * Resolves with {ok, result|error}, or null when no worker can be started (then the caller solves synchronously).
   */
  solveMixupInWorker(pieces) {
    return new Promise((resolve) => {
      let worker;
      try { worker = new Worker('mixup_worker.js'); } catch (e) { resolve(null); return; }
      worker.onmessage = (ev) => { worker.terminate(); resolve(ev.data); };
      worker.onerror = () => { worker.terminate(); resolve(null); };
      worker.postMessage({ pieces });
    });
  }

  openInstantSolve(pre) {
    if (!this.instantSolveModal) return;

    if (this.currentType === 'mixup' && pre === undefined && this.cube.getMixupPieces) {
      this.showToast('Solving the Mixup… (this can take a few seconds)');
      this.solveMixupInWorker(this.cube.getMixupPieces()).then((r) => this.openInstantSolve(r));
      return;
    }

    const faceletMap = this.cube.getFaceletMap();
    const startTime = performance.now();
    const result = window.OptimalSolver.solve(this.currentType, faceletMap, this.currentSize, 'full', this.history, { pointer: this.historyPointer, pieces: this.cube.getMixupPieces ? this.cube.getMixupPieces() : null, precomputed: pre || null });
    const elapsed = Math.round(performance.now() - startTime);
    if (!result.timeMs) result.timeMs = elapsed;

    this.instantSolveResult = result;
    this.instantMoveIdx = 0;
    this.instantIsPlaying = false;
    this.updateInstantPlayButton();

    if (result.error) {
      if (this.instantMoveCount) this.instantMoveCount.textContent = 'Unsolvable State';
      if (this.instantSolveTime) this.instantSolveTime.textContent = `${result.timeMs}ms`;
      if (this.instantSolveMethod) this.instantSolveMethod.textContent = result.method || 'Validator';
      if (this.instantAlgorithmText) {
        this.instantAlgorithmText.innerHTML = `<span style="color: #ef4444; font-weight: 600;">Error:</span> ${result.error}<br><small style="color: #94a3b8; margin-top: 6px; display: inline-block;">Please check physical cube stickers in the 3D Rebuilder to correct parity or color count.</small>`;
      }
      if (this.instantEfficiencyText) {
        this.instantEfficiencyText.textContent = 'Invalid cube arrangement: check for twisted corners or flipped edges.';
      }
      if (this.instantTotalChips) this.instantTotalChips.textContent = '0';
      if (this.instantCurrentIdx) this.instantCurrentIdx.textContent = '0';
      if (this.instantMoveChips) this.instantMoveChips.innerHTML = '';
      this.instantSolveModal.classList.remove('hidden');
      return;
    }

    if (result.isSolved || result.moves.length === 0) {
      if (this.instantMoveCount) this.instantMoveCount.textContent = 'Solved (0 Moves)';
      if (this.instantSolveTime) this.instantSolveTime.textContent = `${result.timeMs}ms`;
      if (this.instantSolveMethod) this.instantSolveMethod.textContent = result.method;
      if (this.instantAlgorithmText) {
        this.instantAlgorithmText.textContent = 'The puzzle is already in a solved state!';
      }
      if (this.instantEfficiencyText) {
        this.instantEfficiencyText.textContent = 'Zero moves needed. Enjoy the solved cube!';
      }
      if (this.instantTotalChips) this.instantTotalChips.textContent = '0';
      if (this.instantCurrentIdx) this.instantCurrentIdx.textContent = '0';
      if (this.instantMoveChips) this.instantMoveChips.innerHTML = '';
      this.instantSolveModal.classList.remove('hidden');
      return;
    }

    // Active optimal sequence
    if (this.instantMoveCount) {
      this.instantMoveCount.textContent = `${result.moveCount} Moves${result.optimal ? " (Optimal)" : " (Verified)"}`;
    }
    if (this.instantSolveTime) {
      this.instantSolveTime.textContent = `Found in ${result.timeMs}ms`;
    }
    if (this.instantSolveMethod) {
      this.instantSolveMethod.textContent = result.method;
    }
    if (this.instantAlgorithmText) {
      this.instantAlgorithmText.textContent = result.algorithm;
    }
    if (this.instantEfficiencyText) {
      if (result.optimal) {
        this.instantEfficiencyText.textContent = `Exhaustive search guarantee: no shorter solution exists (${result.moveCount} moves, half-turn metric).`;
      } else if (this.currentType === 'cube3' || this.currentType === 'mirror' || this.currentType === 'fisher') {
        this.instantEfficiencyText.textContent = `Two-phase solution: ${result.moveCount} moves (standard CFOP averages 55-60). Verified by simulation against your current stickers.`;
      } else {
        this.instantEfficiencyText.textContent = `Verified solution of ${result.moveCount} moves, checked by simulation against your current stickers. It is correct but not guaranteed to be the shortest.`;
      }
    }
    if (this.instantTotalChips) {
      this.instantTotalChips.textContent = `${result.moves.length}`;
    }

    this.renderInstantMoveChips();
    this.updateInstantChips();
    this.instantSolveModal.classList.remove('hidden');
  }

  renderInstantMoveChips() {
    if (!this.instantMoveChips || !this.instantSolveResult) return;
    this.instantMoveChips.innerHTML = '';

    this.instantSolveResult.moves.forEach((move, idx) => {
      const chip = document.createElement('button');
      chip.className = `move-chip ${idx === this.instantMoveIdx ? 'active' : ''}`;
      chip.textContent = move;
      chip.dataset.idx = idx;

      chip.addEventListener('click', async () => {
        if (this.instantIsPlaying) return;
        if (idx > this.instantMoveIdx) {
          while (this.instantMoveIdx < idx) {
            await this.instantStepNext();
          }
        } else if (idx < this.instantMoveIdx) {
          while (this.instantMoveIdx > idx) {
            await this.instantStepPrev();
          }
        }
      });

      this.instantMoveChips.appendChild(chip);
    });
  }

  updateInstantChips() {
    if (!this.instantMoveChips) return;
    const chips = this.instantMoveChips.querySelectorAll('.move-chip');
    chips.forEach((chip, idx) => {
      chip.classList.toggle('active', idx === this.instantMoveIdx);
      chip.classList.toggle('done', idx < this.instantMoveIdx);
    });
    if (this.instantCurrentIdx) {
      this.instantCurrentIdx.textContent = `${this.instantMoveIdx}`;
    }
    const activeChip = this.instantMoveChips.querySelector('.move-chip.active');
    if (activeChip) {
      activeChip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }

  copyInstantAlgorithm() {
    if (!this.instantSolveResult || !this.instantSolveResult.algorithm) return;
    const text = this.instantSolveResult.algorithm;
    navigator.clipboard.writeText(text).then(() => {
      if (this.btnCopyInstantAlg) {
        const orig = this.btnCopyInstantAlg.innerHTML;
        this.btnCopyInstantAlg.innerHTML = 'Copied';
        setTimeout(() => {
          if (this.btnCopyInstantAlg) this.btnCopyInstantAlg.innerHTML = orig;
        }, 2000);
      }
      this.showToast('Copied optimal algorithm to clipboard!');
    }).catch(() => {
      this.showToast(`Algorithm: ${text}`);
    });
  }

  async instantStepNext() {
    if (!this.instantSolveResult || !this.instantSolveResult.moves) return;
    if (this.instantMoveIdx >= this.instantSolveResult.moves.length) {
      this.instantIsPlaying = false;
      this.updateInstantPlayButton();
      return;
    }

    const rawMove = this.instantSolveResult.moves[this.instantMoveIdx];
    const parsed = this.engine.parseMove(rawMove);
    if (parsed) {
      const sp = parseInt(this.instantSpeedSelect ? this.instantSpeedSelect.value : 200, 10);
      this.cube.setSpeed(sp);
      await this.cube.executeMove(parsed);
      this.recordMoveToHistory(parsed, { targetColor: 'Optimal', targetColorHex: '#f59e0b' });
    }

    this.instantMoveIdx++;
    this.updateInstantChips();

    if (this.instantMoveIdx >= this.instantSolveResult.moves.length) {
      this.instantIsPlaying = false;
      this.updateInstantPlayButton();
      this.showToast('Cube solved with optimal solution');
    }
  }

  async instantStepPrev() {
    if (!this.instantSolveResult || !this.instantSolveResult.moves) return;
    if (this.instantMoveIdx <= 0) return;

    this.instantMoveIdx--;
    const rawMove = this.instantSolveResult.moves[this.instantMoveIdx];
    const invertedStr = this.invertMoveStr(rawMove);
    const parsed = this.engine.parseMove(invertedStr);
    if (parsed) {
      const sp = parseInt(this.instantSpeedSelect ? this.instantSpeedSelect.value : 200, 10);
      this.cube.setSpeed(sp);
      await this.cube.executeMove(parsed);
      this.recordMoveToHistory(parsed, { targetColor: 'Optimal Undo', targetColorHex: '#f59e0b' });
    }

    this.updateInstantChips();
  }

  async instantTogglePlay() {
    if (this.instantIsPlaying) {
      this.instantIsPlaying = false;
      this.updateInstantPlayButton();
      return;
    }

    if (!this.instantSolveResult || !this.instantSolveResult.moves) return;
    if (this.instantMoveIdx >= this.instantSolveResult.moves.length) {
      await this.instantReset();
    }

    this.instantIsPlaying = true;
    this.updateInstantPlayButton();

    // Auto-compact modal so the full 3D cube is visible while animating
    const instantCard = this.instantSolveModal ? this.instantSolveModal.querySelector('.instant-solve-card') : null;
    if (instantCard && !instantCard.classList.contains('compact-mode')) {
      instantCard.classList.add('compact-mode');
      if (this.btnInstantMinimize) this.btnInstantMinimize.innerHTML = '⤢ Expand';
    }

    while (this.instantIsPlaying && this.instantMoveIdx < this.instantSolveResult.moves.length) {
      await this.instantStepNext();
      if (this.instantMoveIdx < this.instantSolveResult.moves.length && this.instantIsPlaying) {
        const sp = parseInt(this.instantSpeedSelect ? this.instantSpeedSelect.value : 200, 10);
        const delay = Math.max(20, Math.floor(sp * 0.2));
        await new Promise(r => setTimeout(r, delay));
      }
    }

    this.instantIsPlaying = false;
    this.updateInstantPlayButton();
  }

  updateInstantPlayButton() {
    if (!this.btnInstantPlay) return;
    if (this.instantIsPlaying) {
      if (this.instantPlayIcon) this.instantPlayIcon.textContent = '⏸';
      if (this.instantPlayLabel) this.instantPlayLabel.textContent = 'Pause';
    } else {
      if (this.instantPlayIcon) this.instantPlayIcon.textContent = '▶';
      if (this.instantPlayLabel) this.instantPlayLabel.textContent = 'Animate Solve';
    }
  }

  async instantReset() {
    this.instantIsPlaying = false;
    this.updateInstantPlayButton();
    if (!this.instantSolveResult || !this.instantSolveResult.moves) return;

    const prevSpeed = this.cube.animationDuration;
    this.cube.setSpeed(60);
    while (this.instantMoveIdx > 0) {
      await this.instantStepPrev();
    }
    this.cube.setSpeed(prevSpeed);
  }

  async instantJumpToSolved() {
    this.instantIsPlaying = false;
    this.updateInstantPlayButton();
    if (!this.instantSolveResult || !this.instantSolveResult.moves) return;

    const prevSpeed = this.cube.animationDuration;
    this.cube.setSpeed(0);
    while (this.instantMoveIdx < this.instantSolveResult.moves.length) {
      await this.instantStepNext();
    }
    this.cube.setSpeed(prevSpeed);
    this.showToast('Jumped to solved state');
  }

  recordMoveInHistory(parsed, rawMove) {
    if (!parsed) return;
    this.recordMoveToHistory(parsed, { targetColor: 'Step', targetColorHex: '#10b981' });
  }

});
