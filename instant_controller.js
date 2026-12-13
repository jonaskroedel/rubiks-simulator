/**
 * Controller for Instant Solve (Kociemba and per-puzzle solvers).
 */
class InstantSolveController {
  constructor(app) {
    this.app = app;
  }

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
    if (!this.app.instantSolveModal) return;

    if (this.app.currentType === 'mixup' && pre === undefined && this.app.cube.getMixupPieces) {
      this.app.playback.showToast('Solving the Mixup… (this can take a few seconds)');
      this.solveMixupInWorker(this.app.cube.getMixupPieces()).then((r) => this.openInstantSolve(r));
      return;
    }

    const faceletMap = this.app.cube.getFaceletMap();
    const startTime = performance.now();
    const result = window.OptimalSolver.solve(this.app.currentType, faceletMap, this.app.currentSize, 'full', this.app.history, { pointer: this.app.historyPointer, pieces: this.app.cube.getMixupPieces ? this.app.cube.getMixupPieces() : null, precomputed: pre || null });
    const elapsed = Math.round(performance.now() - startTime);
    if (!result.timeMs) result.timeMs = elapsed;

    this.app.instantSolveResult = result;
    this.app.instantMoveIdx = 0;
    this.app.instantIsPlaying = false;
    this.updateInstantPlayButton();

    if (result.error) {
      if (this.app.instantMoveCount) this.app.instantMoveCount.textContent = 'Unsolvable State';
      if (this.app.instantSolveTime) this.app.instantSolveTime.textContent = `${result.timeMs}ms`;
      if (this.app.instantSolveMethod) this.app.instantSolveMethod.textContent = result.method || 'Validator';
      if (this.app.instantAlgorithmText) {
        this.app.instantAlgorithmText.innerHTML = `<span style="color: #ef4444; font-weight: 600;">Error:</span> ${result.error}<br><small style="color: #94a3b8; margin-top: 6px; display: inline-block;">Please check physical cube stickers in the 3D Rebuilder to correct parity or color count.</small>`;
      }
      if (this.app.instantEfficiencyText) {
        this.app.instantEfficiencyText.textContent = 'Invalid cube arrangement: check for twisted corners or flipped edges.';
      }
      if (this.app.instantTotalChips) this.app.instantTotalChips.textContent = '0';
      if (this.app.instantCurrentIdx) this.app.instantCurrentIdx.textContent = '0';
      if (this.app.instantMoveChips) this.app.instantMoveChips.innerHTML = '';
      this.app.instantSolveModal.classList.remove('hidden');
      return;
    }

    if (result.isSolved || result.moves.length === 0) {
      if (this.app.instantMoveCount) this.app.instantMoveCount.textContent = 'Solved (0 Moves)';
      if (this.app.instantSolveTime) this.app.instantSolveTime.textContent = `${result.timeMs}ms`;
      if (this.app.instantSolveMethod) this.app.instantSolveMethod.textContent = result.method;
      if (this.app.instantAlgorithmText) {
        this.app.instantAlgorithmText.textContent = 'The puzzle is already in a solved state!';
      }
      if (this.app.instantEfficiencyText) {
        this.app.instantEfficiencyText.textContent = 'Zero moves needed. Enjoy the solved cube!';
      }
      if (this.app.instantTotalChips) this.app.instantTotalChips.textContent = '0';
      if (this.app.instantCurrentIdx) this.app.instantCurrentIdx.textContent = '0';
      if (this.app.instantMoveChips) this.app.instantMoveChips.innerHTML = '';
      this.app.instantSolveModal.classList.remove('hidden');
      return;
    }

    // Active optimal sequence
    if (this.app.instantMoveCount) {
      this.app.instantMoveCount.textContent = `${result.moveCount} Moves${result.optimal ? " (Optimal)" : " (Verified)"}`;
    }
    if (this.app.instantSolveTime) {
      this.app.instantSolveTime.textContent = `Found in ${result.timeMs}ms`;
    }
    if (this.app.instantSolveMethod) {
      this.app.instantSolveMethod.textContent = result.method;
    }
    if (this.app.instantAlgorithmText) {
      this.app.instantAlgorithmText.textContent = result.algorithm;
    }
    if (this.app.instantEfficiencyText) {
      if (result.optimal) {
        this.app.instantEfficiencyText.textContent = `Exhaustive search guarantee: no shorter solution exists (${result.moveCount} moves, half-turn metric).`;
      } else if (this.app.currentType === 'cube3' || this.app.currentType === 'mirror' || this.app.currentType === 'fisher') {
        this.app.instantEfficiencyText.textContent = `Two-phase solution: ${result.moveCount} moves (standard CFOP averages 55-60). Verified by simulation against your current stickers.`;
      } else {
        this.app.instantEfficiencyText.textContent = `Verified solution of ${result.moveCount} moves, checked by simulation against your current stickers. It is correct but not guaranteed to be the shortest.`;
      }
    }
    if (this.app.instantTotalChips) {
      this.app.instantTotalChips.textContent = `${result.moves.length}`;
    }

    this.renderInstantMoveChips();
    this.updateInstantChips();
    this.app.instantSolveModal.classList.remove('hidden');
  }

  renderInstantMoveChips() {
    if (!this.app.instantMoveChips || !this.app.instantSolveResult) return;
    this.app.instantMoveChips.innerHTML = '';

    this.app.instantSolveResult.moves.forEach((move, idx) => {
      const chip = document.createElement('button');
      chip.className = `move-chip ${idx === this.app.instantMoveIdx ? 'active' : ''}`;
      chip.textContent = move;
      chip.dataset.idx = idx;

      chip.addEventListener('click', async () => {
        if (this.app.instantIsPlaying) return;
        if (idx > this.app.instantMoveIdx) {
          while (this.app.instantMoveIdx < idx) {
            await this.instantStepNext();
          }
        } else if (idx < this.app.instantMoveIdx) {
          while (this.app.instantMoveIdx > idx) {
            await this.instantStepPrev();
          }
        }
      });

      this.app.instantMoveChips.appendChild(chip);
    });
  }

  updateInstantChips() {
    if (!this.app.instantMoveChips) return;
    const chips = this.app.instantMoveChips.querySelectorAll('.move-chip');
    chips.forEach((chip, idx) => {
      chip.classList.toggle('active', idx === this.app.instantMoveIdx);
      chip.classList.toggle('done', idx < this.app.instantMoveIdx);
    });
    if (this.app.instantCurrentIdx) {
      this.app.instantCurrentIdx.textContent = `${this.app.instantMoveIdx}`;
    }
    const activeChip = this.app.instantMoveChips.querySelector('.move-chip.active');
    if (activeChip) {
      activeChip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }

  copyInstantAlgorithm() {
    if (!this.app.instantSolveResult || !this.app.instantSolveResult.algorithm) return;
    const text = this.app.instantSolveResult.algorithm;
    navigator.clipboard.writeText(text).then(() => {
      if (this.app.btnCopyInstantAlg) {
        const orig = this.app.btnCopyInstantAlg.innerHTML;
        this.app.btnCopyInstantAlg.innerHTML = 'Copied';
        setTimeout(() => {
          if (this.app.btnCopyInstantAlg) this.app.btnCopyInstantAlg.innerHTML = orig;
        }, 2000);
      }
      this.app.playback.showToast('Copied optimal algorithm to clipboard!');
    }).catch(() => {
      this.app.playback.showToast(`Algorithm: ${text}`);
    });
  }

  async instantStepNext() {
    if (!this.app.instantSolveResult || !this.app.instantSolveResult.moves) return;
    if (this.app.instantMoveIdx >= this.app.instantSolveResult.moves.length) {
      this.app.instantIsPlaying = false;
      this.updateInstantPlayButton();
      return;
    }

    const rawMove = this.app.instantSolveResult.moves[this.app.instantMoveIdx];
    const parsed = this.app.engine.parseMove(rawMove);
    if (parsed) {
      const sp = parseInt(this.app.instantSpeedSelect ? this.app.instantSpeedSelect.value : 200, 10);
      this.app.cube.setSpeed(sp);
      await this.app.cube.executeMove(parsed);
      this.app.playback.recordMoveToHistory(parsed, { targetColor: 'Optimal', targetColorHex: '#f59e0b' });
    }

    this.app.instantMoveIdx++;
    this.updateInstantChips();

    if (this.app.instantMoveIdx >= this.app.instantSolveResult.moves.length) {
      this.app.instantIsPlaying = false;
      this.updateInstantPlayButton();
      this.app.playback.showToast('Cube solved with optimal solution');
    }
  }

  async instantStepPrev() {
    if (!this.app.instantSolveResult || !this.app.instantSolveResult.moves) return;
    if (this.app.instantMoveIdx <= 0) return;

    this.app.instantMoveIdx--;
    const rawMove = this.app.instantSolveResult.moves[this.app.instantMoveIdx];
    const invertedStr = this.app.guide.invertMoveStr(rawMove);
    const parsed = this.app.engine.parseMove(invertedStr);
    if (parsed) {
      const sp = parseInt(this.app.instantSpeedSelect ? this.app.instantSpeedSelect.value : 200, 10);
      this.app.cube.setSpeed(sp);
      await this.app.cube.executeMove(parsed);
      this.app.playback.recordMoveToHistory(parsed, { targetColor: 'Optimal Undo', targetColorHex: '#f59e0b' });
    }

    this.updateInstantChips();
  }

  async instantTogglePlay() {
    if (this.app.instantIsPlaying) {
      this.app.instantIsPlaying = false;
      this.updateInstantPlayButton();
      return;
    }

    if (!this.app.instantSolveResult || !this.app.instantSolveResult.moves) return;
    if (this.app.instantMoveIdx >= this.app.instantSolveResult.moves.length) {
      await this.instantReset();
    }

    this.app.instantIsPlaying = true;
    this.updateInstantPlayButton();

    // Auto-compact modal so the full 3D cube is visible while animating
    const instantCard = this.app.instantSolveModal ? this.app.instantSolveModal.querySelector('.instant-solve-card') : null;
    if (instantCard && !instantCard.classList.contains('compact-mode')) {
      instantCard.classList.add('compact-mode');
      if (this.app.btnInstantMinimize) this.app.btnInstantMinimize.innerHTML = '⤢ Expand';
    }

    while (this.app.instantIsPlaying && this.app.instantMoveIdx < this.app.instantSolveResult.moves.length) {
      await this.instantStepNext();
      if (this.app.instantMoveIdx < this.app.instantSolveResult.moves.length && this.app.instantIsPlaying) {
        const sp = parseInt(this.app.instantSpeedSelect ? this.app.instantSpeedSelect.value : 200, 10);
        const delay = Math.max(20, Math.floor(sp * 0.2));
        await new Promise(r => setTimeout(r, delay));
      }
    }

    this.app.instantIsPlaying = false;
    this.updateInstantPlayButton();
  }

  updateInstantPlayButton() {
    if (!this.app.btnInstantPlay) return;
    if (this.app.instantIsPlaying) {
      if (this.app.instantPlayIcon) this.app.instantPlayIcon.textContent = '⏸';
      if (this.app.instantPlayLabel) this.app.instantPlayLabel.textContent = 'Pause';
    } else {
      if (this.app.instantPlayIcon) this.app.instantPlayIcon.textContent = '▶';
      if (this.app.instantPlayLabel) this.app.instantPlayLabel.textContent = 'Animate Solve';
    }
  }

  async instantReset() {
    this.app.instantIsPlaying = false;
    this.updateInstantPlayButton();
    if (!this.app.instantSolveResult || !this.app.instantSolveResult.moves) return;

    const prevSpeed = this.app.cube.animationDuration;
    this.app.cube.setSpeed(60);
    while (this.app.instantMoveIdx > 0) {
      await this.instantStepPrev();
    }
    this.app.cube.setSpeed(prevSpeed);
  }

  async instantJumpToSolved() {
    this.app.instantIsPlaying = false;
    this.updateInstantPlayButton();
    if (!this.app.instantSolveResult || !this.app.instantSolveResult.moves) return;

    const prevSpeed = this.app.cube.animationDuration;
    this.app.cube.setSpeed(0);
    while (this.app.instantMoveIdx < this.app.instantSolveResult.moves.length) {
      await this.instantStepNext();
    }
    this.app.cube.setSpeed(prevSpeed);
    this.app.playback.showToast('Jumped to solved state');
  }

  recordMoveInHistory(parsed, rawMove) {
    if (!parsed) return;
    this.app.playback.recordMoveToHistory(parsed, { targetColor: 'Step', targetColorHex: '#10b981' });
  }

}

if (typeof window !== 'undefined') window.InstantSolveController = InstantSolveController;
