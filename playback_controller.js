/**
 * Controller for input validation, timeline, playback, move history, saved states, toasts.
 */
class PlaybackController {
  constructor(app) {
    this.app = app;
  }

  validateAndPreviewInput() {
    const text = this.app.notationInput.value;
    const result = this.app.engine.parse(text);

    if (!text.trim()) {
      this.app.inputStatus.innerHTML = '<span class="status-hint">Enter moves separated by spaces (e.g. R U R\' U\')</span>';
      this.renderTimeline([]);
      this.app.btnRun.disabled = true;
      return;
    }

    if (!result.valid) {
      this.app.inputStatus.innerHTML = `<span class="status-error">${result.error}</span>`;
      this.app.btnRun.disabled = true;
      this.renderTimeline([]);
      return;
    }

    const count = result.moves.length;
    this.app.inputStatus.innerHTML = `<span class="status-success">✓ ${count} valid move${count === 1 ? '' : 's'} detected</span>`;
    this.app.btnRun.disabled = (count === 0);

    if (!this.app.isPlaying) {
      this.app.moveQueue = result.moves;
      this.app.currentStepIndex = 0;
      this.renderTimeline(this.app.moveQueue);
      this.updateProgress();
    }
  }

  renderTimeline(moves) {
    this.app.timelineContainer.innerHTML = '';
    if (!moves || moves.length === 0) {
      this.app.timelineContainer.innerHTML = '<div class="timeline-empty">Moves timeline will appear here...</div>';
      return;
    }

    moves.forEach((move, idx) => {
      const chip = document.createElement('div');
      chip.className = 'move-chip';
      chip.id = `move-chip-${idx}`;
      chip.textContent = move.raw;
      chip.title = `Move ${idx + 1}: ${move.name}`;

      if (idx < this.app.currentStepIndex) {
        chip.classList.add('completed');
      } else if (idx === this.app.currentStepIndex) {
        chip.classList.add('current');
      }

      chip.addEventListener('click', () => {
        if (!this.app.isPlaying) {
          this.jumpToStep(idx);
        }
      });

      this.app.timelineContainer.appendChild(chip);
    });
  }

  updateTimelineHighlights() {
    const chips = this.app.timelineContainer.querySelectorAll('.move-chip');
    chips.forEach((chip, idx) => {
      chip.classList.remove('completed', 'current', 'animating');
      if (idx < this.app.currentStepIndex) {
        chip.classList.add('completed');
      } else if (idx === this.app.currentStepIndex) {
        chip.classList.add('current');
        if (this.app.isPlaying) {
          chip.classList.add('animating');
        }
        chip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
    this.updateProgress();
  }

  updateProgress() {
    const total = this.app.moveQueue.length;
    const current = this.app.currentStepIndex;
    const pct = total === 0 ? 0 : Math.round((current / total) * 100);

    if (this.app.progressFill) {
      this.app.progressFill.style.width = `${pct}%`;
    }
    if (this.app.progressText) {
      this.app.progressText.textContent = total === 0 ? '0 / 0' : `${current} / ${total} moves (${pct}%)`;
    }
  }

  startSequenceExecution() {
    const text = this.app.notationInput.value;
    const parsed = this.app.engine.parse(text);

    if (!parsed.valid || parsed.moves.length === 0) {
      this.showToast('Please enter a valid sequence of moves first.');
      return;
    }

    this.app.moveQueue = parsed.moves;
    this.app.currentStepIndex = 0;
    this.renderTimeline(this.app.moveQueue);
    this.resumeOrStartPlayback();
  }

  resumeOrStartPlayback() {
    if (this.app.cube.isAnimating) return;
    if (this.app.moveQueue.length === 0) {
      this.startSequenceExecution();
      return;
    }

    if (this.app.currentStepIndex >= this.app.moveQueue.length) {
      this.app.currentStepIndex = 0;
    }

    this.app.isPlaying = true;
    this.app.isPaused = false;
    this.updatePlayPauseButton();
    this.updateTimelineHighlights();
    this.runPlaybackLoop();
  }

  async runPlaybackLoop() {
    while (this.app.isPlaying && this.app.currentStepIndex < this.app.moveQueue.length) {
      const move = this.app.moveQueue[this.app.currentStepIndex];
      this.updateTimelineHighlights();

      try {
        const resolved = await this.app.cube.executeMove(move);
        this.recordMoveToHistory(move, resolved);
        this.app.currentStepIndex++;
        this.updateTimelineHighlights();
      } catch (err) {
        console.error('Error executing move:', err);
        this.pausePlayback();
        break;
      }
    }

    if (this.app.currentStepIndex >= this.app.moveQueue.length) {
      this.app.isPlaying = false;
      this.app.isPaused = false;
      this.updatePlayPauseButton();
      this.updateTimelineHighlights();
      this.showToast('Sequence finished!');
    }
  }

  recordMoveToHistory(move, resolved) {
    const snapshot = this.app.cube.saveSnapshot();
    const entry = {
      index: this.app.historyPointer + 1,
      raw: move.raw,
      name: move.name,
      targetColor: resolved ? resolved.targetColor : 'White',
      targetColorHex: resolved ? resolved.targetColorHex : '#F7F8FA',
      snapshot,
      timestamp: Date.now()
    };

    if (this.app.historyMode === 'branch') {
      if (this.app.historyPointer < this.app.history.length - 1) {
        this.app.history = this.app.history.slice(0, this.app.historyPointer + 1);
      }
      this.app.history.push(entry);
      this.app.historyPointer = this.app.history.length - 1;
    } else {
      this.app.history.splice(this.app.historyPointer + 1, 0, entry);
      this.app.historyPointer++;
      for (let i = 0; i < this.app.history.length; i++) {
        this.app.history[i].index = i;
      }
    }

    this.renderChessHistory();
  }

  jumpToHistoryStep(index) {
    if (this.app.cube.isAnimating) return;
    if (index < 0 || index >= this.app.history.length) return;

    if (this.app.isPlaying) {
      this.pausePlayback();
    }

    const state = this.app.history[index];
    this.app.cube.restoreSnapshot(state.snapshot);
    this.app.historyPointer = index;

    this.updateChessHighlight();
    this.showToast(index === 0 ? 'Jumped to Solved State' : `Jumped to Move ${index}: ${state.raw}`);
  }

  renderChessHistory() {
    if (!this.app.chessTableBody) return;
    this.app.chessTableBody.innerHTML = '';

    const totalMoves = this.app.history.length - 1;
    if (this.app.headerHistoryCount) {
      this.app.headerHistoryCount.textContent = totalMoves;
    }
    if (this.app.historyStepBadge) {
      this.app.historyStepBadge.textContent = `Move ${this.app.historyPointer} / ${totalMoves}`;
    }

    for (let i = 1; i <= totalMoves; i += 2) {
      const moveNum = Math.ceil(i / 2);
      const moveA = this.app.history[i];
      const moveB = (i + 1 <= totalMoves) ? this.app.history[i + 1] : null;

      const row = document.createElement('div');
      row.className = 'chess-row';

      const numSpan = document.createElement('span');
      numSpan.className = 'chess-num';
      numSpan.textContent = `${moveNum}.`;
      row.appendChild(numSpan);

      const cellA = document.createElement('button');
      cellA.className = 'chess-cell';
      cellA.dataset.idx = i;
      cellA.innerHTML = `
        <span class="cell-dot" style="background:${moveA.targetColorHex};"></span>
        <span class="cell-notation">${moveA.raw}</span>
      `;
      cellA.addEventListener('click', () => this.jumpToHistoryStep(i));
      row.appendChild(cellA);

      if (moveB) {
        const cellB = document.createElement('button');
        cellB.className = 'chess-cell';
        cellB.dataset.idx = i + 1;
        cellB.innerHTML = `
          <span class="cell-dot" style="background:${moveB.targetColorHex};"></span>
          <span class="cell-notation">${moveB.raw}</span>
        `;
        cellB.addEventListener('click', () => this.jumpToHistoryStep(i + 1));
        row.appendChild(cellB);
      } else {
        const emptyCell = document.createElement('div');
        emptyCell.className = 'chess-cell empty-cell';
        row.appendChild(emptyCell);
      }

      this.app.chessTableBody.appendChild(row);
    }

    this.updateChessHighlight();
  }

  updateChessHighlight() {
    const totalMoves = this.app.history.length - 1;
    if (this.app.historyStepBadge) {
      this.app.historyStepBadge.textContent = `Move ${this.app.historyPointer} / ${totalMoves}`;
    }

    if (this.app.chessRowStart) {
      this.app.chessRowStart.classList.toggle('active', this.app.historyPointer === 0);
    }

    const cells = this.app.chessTableBody ? this.app.chessTableBody.querySelectorAll('.chess-cell:not(.empty-cell)') : [];
    cells.forEach(cell => {
      const idx = parseInt(cell.dataset.idx, 10);
      cell.classList.remove('active-step', 'past-step', 'future-step');

      if (idx === this.app.historyPointer) {
        cell.classList.add('active-step');
        cell.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (idx < this.app.historyPointer) {
        cell.classList.add('past-step');
      } else {
        cell.classList.add('future-step');
      }
    });
  }

  saveCurrentState(name) {
    const currentMovesStr = this.app.history.slice(1, this.app.historyPointer + 1).map(m => m.raw).join(' ');
    const stateName = name || `State at step ${this.app.historyPointer}`;

    const newState = {
      id: 'state_' + Date.now(),
      name: stateName,
      puzzleType: this.app.currentType,
      cubeSize: this.app.currentSize,
      stepIndex: this.app.historyPointer,
      notation: currentMovesStr || '(Solved Initial)',
      snapshot: this.app.cube.saveSnapshot(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    this.app.savedStates.unshift(newState);
    this.saveStatesToStorage();
    this.renderSavedStatesList();

    if (this.app.tabBtnStates) {
      this.app.tabBtnStates.click();
    }
    this.showToast(`Saved state: "${stateName}"`);
  }

  renderSavedStatesList() {
    if (!this.app.savedStatesList) return;
    this.app.savedStatesList.innerHTML = '';

    if (this.app.savedStatesCount) {
      this.app.savedStatesCount.textContent = this.app.savedStates.length;
    }

    if (this.app.savedStates.length === 0) {
      this.app.savedStatesList.innerHTML = '<div class="saved-states-empty">No saved states yet. Click "Save" to bookmark a position!</div>';
      return;
    }

    this.app.savedStates.forEach(st => {
      const card = document.createElement('div');
      card.className = 'state-item';

      const typeLabel = st.puzzleType || `${st.cubeSize}×${st.cubeSize}`;

      card.innerHTML = `
        <div class="state-item-header">
          <span class="state-item-name">${this.escapeHtml(st.name)}</span>
          <span class="state-item-size">${typeLabel}</span>
        </div>
        <div class="state-item-seq" title="${this.escapeHtml(st.notation)}">${this.escapeHtml(st.notation)}</div>
        <div class="state-item-meta">
          <span>Step ${st.stepIndex}</span>
          <span>${st.timestamp}</span>
        </div>
        <div class="state-item-actions">
          <button class="state-btn restore" data-id="${st.id}">Restore</button>
          <button class="state-btn copy" data-id="${st.id}">Copy</button>
          <button class="state-btn delete" data-id="${st.id}"></button>
        </div>
      `;

      card.querySelector('.state-btn.restore').addEventListener('click', () => {
        this.restoreSavedState(st);
      });

      card.querySelector('.state-btn.copy').addEventListener('click', () => {
        navigator.clipboard.writeText(st.notation).then(() => {
          this.showToast(`Copied notation for "${st.name}"!`);
        });
      });

      card.querySelector('.state-btn.delete').addEventListener('click', () => {
        if (confirm(`Delete saved state "${st.name}"?`)) {
          this.deleteSavedState(st.id);
        }
      });

      this.app.savedStatesList.appendChild(card);
    });
  }

  restoreSavedState(state) {
    if (this.app.cube.isAnimating) return;

    const targetType = state.puzzleType || (state.cubeSize === 2 ? 'cube2' : (state.cubeSize === 4 ? 'cube4' : 'cube3'));
    if (targetType !== this.app.currentType || state.cubeSize !== this.app.currentSize) {
      this.app.currentSize = state.cubeSize;
      this.app.currentType = targetType;
      this.app.engine.setSize(state.cubeSize, targetType);
      this.app.cube.setSize(state.cubeSize, targetType);
      this.app.sizeButtons.forEach(b => {
        const isMatch = (b.dataset.type === targetType);
        b.classList.toggle('active', isMatch);
      });
      this.app.updatePresetsDropdown();
      this.app.updateKeypadForPuzzle();
    }

    this.app.cube.restoreSnapshot(state.snapshot);

    this.app.initHistory();
    if (state.notation && state.notation !== '(Solved Initial)') {
      const parsed = this.app.engine.parse(state.notation);
      if (parsed.valid) {
        parsed.moves.forEach(m => {
          this.app.history.push({
            index: this.app.history.length,
            raw: m.raw,
            name: m.name,
            targetColor: 'White',
            targetColorHex: '#F7F8FA',
            snapshot: state.snapshot,
            timestamp: Date.now()
          });
        });
        this.app.historyPointer = this.app.history.length - 1;
        this.app.notationInput.value = state.notation;
        this.validateAndPreviewInput();
      }
    }

    this.renderChessHistory();
    this.showToast(`Restored state: "${state.name}"`);
  }

  deleteSavedState(id) {
    this.app.savedStates = this.app.savedStates.filter(s => s.id !== id);
    this.saveStatesToStorage();
    this.renderSavedStatesList();
    this.showToast('Saved state deleted.');
  }

  exportStatesJSON() {
    if (this.app.savedStates.length === 0) {
      this.showToast('No saved states to export.');
      return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.app.savedStates, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", dataStr);
    dlAnchor.setAttribute("download", `cubesim_saved_states_${Date.now()}.json`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
    this.showToast('Saved states exported to JSON file!');
  }

  handleImportStatesFile(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target.result);
        if (Array.isArray(imported)) {
          this.app.savedStates = [...imported, ...this.app.savedStates];
          this.saveStatesToStorage();
          this.renderSavedStatesList();
          this.showToast(`Successfully imported ${imported.length} saved state(s)!`);
        } else {
          this.showToast('Invalid JSON file format.');
        }
      } catch (err) {
        console.error(err);
        this.showToast('Failed to parse JSON file.');
      }
      this.app.importStatesFile.value = '';
    };
    reader.readAsText(file);
  }

  loadSavedStatesFromStorage() {
    try {
      const raw = localStorage.getItem('cubesim_saved_states');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  saveStatesToStorage() {
    try {
      localStorage.setItem('cubesim_saved_states', JSON.stringify(this.app.savedStates));
    } catch (e) {
      console.warn('Storage limit reached or unavailable', e);
    }
  }

  escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  pausePlayback() {
    this.app.isPlaying = false;
    this.app.isPaused = true;
    this.updatePlayPauseButton();
    this.updateTimelineHighlights();
  }

  stopPlayback() {
    this.app.isPlaying = false;
    this.app.isPaused = false;
    this.app.currentStepIndex = 0;
    this.updatePlayPauseButton();
    this.updateTimelineHighlights();
  }

  async stepNext() {
    if (this.app.cube.isAnimating) return;
    if (this.app.currentStepIndex >= this.app.moveQueue.length) {
      this.showToast('At the end of sequence.');
      return;
    }

    this.app.isPlaying = false;
    this.updatePlayPauseButton();

    const move = this.app.moveQueue[this.app.currentStepIndex];
    this.updateTimelineHighlights();

    try {
      const resolved = await this.app.cube.executeMove(move);
      this.recordMoveToHistory(move, resolved);
      this.app.currentStepIndex++;
      this.updateTimelineHighlights();
    } catch (err) {
      console.error(err);
    }
  }

  async stepPrev() {
    if (this.app.cube.isAnimating) return;
    if (this.app.currentStepIndex <= 0) {
      this.showToast('At the start of sequence.');
      return;
    }

    this.app.isPlaying = false;
    this.updatePlayPauseButton();

    this.app.currentStepIndex--;
    const forwardMove = this.app.moveQueue[this.app.currentStepIndex];
    
    const inverseRaw = this.app.engine.invertToken(forwardMove.raw);
    const inverseMove = this.app.engine.parseToken(inverseRaw);

    if (inverseMove) {
      try {
        const resolved = await this.app.cube.executeMove(inverseMove);
        this.recordMoveToHistory(inverseMove, resolved);
        this.updateTimelineHighlights();
      } catch (err) {
        console.error(err);
      }
    }
  }

  async jumpToStep(targetIndex) {
    if (this.app.cube.isAnimating || this.app.isPlaying) return;
    if (targetIndex === this.app.currentStepIndex) return;

    while (this.app.currentStepIndex < targetIndex) {
      await this.stepNext();
    }
    while (this.app.currentStepIndex > targetIndex) {
      await this.stepPrev();
    }
  }

  async executeScramble() {
    this.stopPlayback();
    const scrambleStr = this.app.engine.generateScramble();
    this.app.notationInput.value = scrambleStr;
    this.validateAndPreviewInput();

    const parsed = this.app.engine.parse(scrambleStr);
    if (!parsed.valid) return;

    const prevSpeed = this.app.cube.animationDuration;
    this.app.cube.setSpeed(75);

    this.app.moveQueue = parsed.moves;
    this.app.currentStepIndex = 0;
    this.app.isPlaying = true;
    this.updatePlayPauseButton();

    this.showToast(`Scrambling ${this.app.currentType.toUpperCase()}...`);
    await this.runPlaybackLoop();

    this.app.cube.setSpeed(prevSpeed);
  }

  updatePlayPauseButton() {
    if (!this.app.btnPlayPause) return;
    if (this.app.isPlaying) {
      this.app.btnPlayPause.innerHTML = '<span class="icon">⏸</span> Pause';
      this.app.btnPlayPause.classList.add('playing');
    } else {
      this.app.btnPlayPause.innerHTML = '<span class="icon">▶</span> Play';
      this.app.btnPlayPause.classList.remove('playing');
    }
  }

  showToast(msg) {
    const existing = document.querySelector('.toast-banner');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast-banner';
    toast.textContent = msg;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 300);
    }, 2400);
  }

  getCubeDimensions() {
    if (this.app.cube && this.app.cube.dimensions) {
      const d = this.app.cube.dimensions;
      if (Array.isArray(d)) return [d[0] || this.app.currentSize, d[1] || this.app.currentSize, d[2] || this.app.currentSize];
      return [d.x || this.app.currentSize, d.y || this.app.currentSize, d.z || this.app.currentSize];
    }
    const reg = (typeof puzzleRegistry !== 'undefined') ? puzzleRegistry.get(this.app.currentType) : null;
    if (reg && reg.dimensions) {
      return [reg.dimensions[0], reg.dimensions[1], reg.dimensions[2]];
    }
    return [this.app.currentSize, this.app.currentSize, this.app.currentSize];
  }

}

if (typeof window !== 'undefined') window.PlaybackController = PlaybackController;
