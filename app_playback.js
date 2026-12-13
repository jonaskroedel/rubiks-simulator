/**
 * CubeApp methods: input validation, timeline, playback, move history, saved states, toasts.
 */
installMethods(CubeApp, class {
  validateAndPreviewInput() {
    const text = this.notationInput.value;
    const result = this.engine.parse(text);

    if (!text.trim()) {
      this.inputStatus.innerHTML = '<span class="status-hint">Enter moves separated by spaces (e.g. R U R\' U\')</span>';
      this.renderTimeline([]);
      this.btnRun.disabled = true;
      return;
    }

    if (!result.valid) {
      this.inputStatus.innerHTML = `<span class="status-error">${result.error}</span>`;
      this.btnRun.disabled = true;
      this.renderTimeline([]);
      return;
    }

    const count = result.moves.length;
    this.inputStatus.innerHTML = `<span class="status-success">✓ ${count} valid move${count === 1 ? '' : 's'} detected</span>`;
    this.btnRun.disabled = (count === 0);

    if (!this.isPlaying) {
      this.moveQueue = result.moves;
      this.currentStepIndex = 0;
      this.renderTimeline(this.moveQueue);
      this.updateProgress();
    }
  }

  renderTimeline(moves) {
    this.timelineContainer.innerHTML = '';
    if (!moves || moves.length === 0) {
      this.timelineContainer.innerHTML = '<div class="timeline-empty">Moves timeline will appear here...</div>';
      return;
    }

    moves.forEach((move, idx) => {
      const chip = document.createElement('div');
      chip.className = 'move-chip';
      chip.id = `move-chip-${idx}`;
      chip.textContent = move.raw;
      chip.title = `Move ${idx + 1}: ${move.name}`;

      if (idx < this.currentStepIndex) {
        chip.classList.add('completed');
      } else if (idx === this.currentStepIndex) {
        chip.classList.add('current');
      }

      chip.addEventListener('click', () => {
        if (!this.isPlaying) {
          this.jumpToStep(idx);
        }
      });

      this.timelineContainer.appendChild(chip);
    });
  }

  updateTimelineHighlights() {
    const chips = this.timelineContainer.querySelectorAll('.move-chip');
    chips.forEach((chip, idx) => {
      chip.classList.remove('completed', 'current', 'animating');
      if (idx < this.currentStepIndex) {
        chip.classList.add('completed');
      } else if (idx === this.currentStepIndex) {
        chip.classList.add('current');
        if (this.isPlaying) {
          chip.classList.add('animating');
        }
        chip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
    this.updateProgress();
  }

  updateProgress() {
    const total = this.moveQueue.length;
    const current = this.currentStepIndex;
    const pct = total === 0 ? 0 : Math.round((current / total) * 100);

    if (this.progressFill) {
      this.progressFill.style.width = `${pct}%`;
    }
    if (this.progressText) {
      this.progressText.textContent = total === 0 ? '0 / 0' : `${current} / ${total} moves (${pct}%)`;
    }
  }

  startSequenceExecution() {
    const text = this.notationInput.value;
    const parsed = this.engine.parse(text);

    if (!parsed.valid || parsed.moves.length === 0) {
      this.showToast('Please enter a valid sequence of moves first.');
      return;
    }

    this.moveQueue = parsed.moves;
    this.currentStepIndex = 0;
    this.renderTimeline(this.moveQueue);
    this.resumeOrStartPlayback();
  }

  resumeOrStartPlayback() {
    if (this.cube.isAnimating) return;
    if (this.moveQueue.length === 0) {
      this.startSequenceExecution();
      return;
    }

    if (this.currentStepIndex >= this.moveQueue.length) {
      this.currentStepIndex = 0;
    }

    this.isPlaying = true;
    this.isPaused = false;
    this.updatePlayPauseButton();
    this.updateTimelineHighlights();
    this.runPlaybackLoop();
  }

  async runPlaybackLoop() {
    while (this.isPlaying && this.currentStepIndex < this.moveQueue.length) {
      const move = this.moveQueue[this.currentStepIndex];
      this.updateTimelineHighlights();

      try {
        const resolved = await this.cube.executeMove(move);
        this.recordMoveToHistory(move, resolved);
        this.currentStepIndex++;
        this.updateTimelineHighlights();
      } catch (err) {
        console.error('Error executing move:', err);
        this.pausePlayback();
        break;
      }
    }

    if (this.currentStepIndex >= this.moveQueue.length) {
      this.isPlaying = false;
      this.isPaused = false;
      this.updatePlayPauseButton();
      this.updateTimelineHighlights();
      this.showToast('Sequence finished!');
    }
  }

  recordMoveToHistory(move, resolved) {
    const snapshot = this.cube.saveSnapshot();
    const entry = {
      index: this.historyPointer + 1,
      raw: move.raw,
      name: move.name,
      targetColor: resolved ? resolved.targetColor : 'White',
      targetColorHex: resolved ? resolved.targetColorHex : '#F7F8FA',
      snapshot,
      timestamp: Date.now()
    };

    if (this.historyMode === 'branch') {
      if (this.historyPointer < this.history.length - 1) {
        this.history = this.history.slice(0, this.historyPointer + 1);
      }
      this.history.push(entry);
      this.historyPointer = this.history.length - 1;
    } else {
      this.history.splice(this.historyPointer + 1, 0, entry);
      this.historyPointer++;
      for (let i = 0; i < this.history.length; i++) {
        this.history[i].index = i;
      }
    }

    this.renderChessHistory();
  }

  jumpToHistoryStep(index) {
    if (this.cube.isAnimating) return;
    if (index < 0 || index >= this.history.length) return;

    if (this.isPlaying) {
      this.pausePlayback();
    }

    const state = this.history[index];
    this.cube.restoreSnapshot(state.snapshot);
    this.historyPointer = index;

    this.updateChessHighlight();
    this.showToast(index === 0 ? 'Jumped to Solved State' : `Jumped to Move ${index}: ${state.raw}`);
  }

  renderChessHistory() {
    if (!this.chessTableBody) return;
    this.chessTableBody.innerHTML = '';

    const totalMoves = this.history.length - 1;
    if (this.headerHistoryCount) {
      this.headerHistoryCount.textContent = totalMoves;
    }
    if (this.historyStepBadge) {
      this.historyStepBadge.textContent = `Move ${this.historyPointer} / ${totalMoves}`;
    }

    for (let i = 1; i <= totalMoves; i += 2) {
      const moveNum = Math.ceil(i / 2);
      const moveA = this.history[i];
      const moveB = (i + 1 <= totalMoves) ? this.history[i + 1] : null;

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

      this.chessTableBody.appendChild(row);
    }

    this.updateChessHighlight();
  }

  updateChessHighlight() {
    const totalMoves = this.history.length - 1;
    if (this.historyStepBadge) {
      this.historyStepBadge.textContent = `Move ${this.historyPointer} / ${totalMoves}`;
    }

    if (this.chessRowStart) {
      this.chessRowStart.classList.toggle('active', this.historyPointer === 0);
    }

    const cells = this.chessTableBody ? this.chessTableBody.querySelectorAll('.chess-cell:not(.empty-cell)') : [];
    cells.forEach(cell => {
      const idx = parseInt(cell.dataset.idx, 10);
      cell.classList.remove('active-step', 'past-step', 'future-step');

      if (idx === this.historyPointer) {
        cell.classList.add('active-step');
        cell.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (idx < this.historyPointer) {
        cell.classList.add('past-step');
      } else {
        cell.classList.add('future-step');
      }
    });
  }

  saveCurrentState(name) {
    const currentMovesStr = this.history.slice(1, this.historyPointer + 1).map(m => m.raw).join(' ');
    const stateName = name || `State at step ${this.historyPointer}`;

    const newState = {
      id: 'state_' + Date.now(),
      name: stateName,
      puzzleType: this.currentType,
      cubeSize: this.currentSize,
      stepIndex: this.historyPointer,
      notation: currentMovesStr || '(Solved Initial)',
      snapshot: this.cube.saveSnapshot(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    this.savedStates.unshift(newState);
    this.saveStatesToStorage();
    this.renderSavedStatesList();

    if (this.tabBtnStates) {
      this.tabBtnStates.click();
    }
    this.showToast(`Saved state: "${stateName}"`);
  }

  renderSavedStatesList() {
    if (!this.savedStatesList) return;
    this.savedStatesList.innerHTML = '';

    if (this.savedStatesCount) {
      this.savedStatesCount.textContent = this.savedStates.length;
    }

    if (this.savedStates.length === 0) {
      this.savedStatesList.innerHTML = '<div class="saved-states-empty">No saved states yet. Click "Save" to bookmark a position!</div>';
      return;
    }

    this.savedStates.forEach(st => {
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

      this.savedStatesList.appendChild(card);
    });
  }

  restoreSavedState(state) {
    if (this.cube.isAnimating) return;

    const targetType = state.puzzleType || (state.cubeSize === 2 ? 'cube2' : (state.cubeSize === 4 ? 'cube4' : 'cube3'));
    if (targetType !== this.currentType || state.cubeSize !== this.currentSize) {
      this.currentSize = state.cubeSize;
      this.currentType = targetType;
      this.engine.setSize(state.cubeSize, targetType);
      this.cube.setSize(state.cubeSize, targetType);
      this.sizeButtons.forEach(b => {
        const isMatch = (b.dataset.type === targetType);
        b.classList.toggle('active', isMatch);
      });
      this.updatePresetsDropdown();
      this.updateKeypadForPuzzle();
    }

    this.cube.restoreSnapshot(state.snapshot);

    this.initHistory();
    if (state.notation && state.notation !== '(Solved Initial)') {
      const parsed = this.engine.parse(state.notation);
      if (parsed.valid) {
        parsed.moves.forEach(m => {
          this.history.push({
            index: this.history.length,
            raw: m.raw,
            name: m.name,
            targetColor: 'White',
            targetColorHex: '#F7F8FA',
            snapshot: state.snapshot,
            timestamp: Date.now()
          });
        });
        this.historyPointer = this.history.length - 1;
        this.notationInput.value = state.notation;
        this.validateAndPreviewInput();
      }
    }

    this.renderChessHistory();
    this.showToast(`Restored state: "${state.name}"`);
  }

  deleteSavedState(id) {
    this.savedStates = this.savedStates.filter(s => s.id !== id);
    this.saveStatesToStorage();
    this.renderSavedStatesList();
    this.showToast('Saved state deleted.');
  }

  exportStatesJSON() {
    if (this.savedStates.length === 0) {
      this.showToast('No saved states to export.');
      return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.savedStates, null, 2));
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
          this.savedStates = [...imported, ...this.savedStates];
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
      this.importStatesFile.value = '';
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
      localStorage.setItem('cubesim_saved_states', JSON.stringify(this.savedStates));
    } catch (e) {
      console.warn('Storage limit reached or unavailable', e);
    }
  }

  escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  pausePlayback() {
    this.isPlaying = false;
    this.isPaused = true;
    this.updatePlayPauseButton();
    this.updateTimelineHighlights();
  }

  stopPlayback() {
    this.isPlaying = false;
    this.isPaused = false;
    this.currentStepIndex = 0;
    this.updatePlayPauseButton();
    this.updateTimelineHighlights();
  }

  async stepNext() {
    if (this.cube.isAnimating) return;
    if (this.currentStepIndex >= this.moveQueue.length) {
      this.showToast('At the end of sequence.');
      return;
    }

    this.isPlaying = false;
    this.updatePlayPauseButton();

    const move = this.moveQueue[this.currentStepIndex];
    this.updateTimelineHighlights();

    try {
      const resolved = await this.cube.executeMove(move);
      this.recordMoveToHistory(move, resolved);
      this.currentStepIndex++;
      this.updateTimelineHighlights();
    } catch (err) {
      console.error(err);
    }
  }

  async stepPrev() {
    if (this.cube.isAnimating) return;
    if (this.currentStepIndex <= 0) {
      this.showToast('At the start of sequence.');
      return;
    }

    this.isPlaying = false;
    this.updatePlayPauseButton();

    this.currentStepIndex--;
    const forwardMove = this.moveQueue[this.currentStepIndex];
    
    const inverseRaw = this.engine.invertToken(forwardMove.raw);
    const inverseMove = this.engine.parseToken(inverseRaw);

    if (inverseMove) {
      try {
        const resolved = await this.cube.executeMove(inverseMove);
        this.recordMoveToHistory(inverseMove, resolved);
        this.updateTimelineHighlights();
      } catch (err) {
        console.error(err);
      }
    }
  }

  async jumpToStep(targetIndex) {
    if (this.cube.isAnimating || this.isPlaying) return;
    if (targetIndex === this.currentStepIndex) return;

    while (this.currentStepIndex < targetIndex) {
      await this.stepNext();
    }
    while (this.currentStepIndex > targetIndex) {
      await this.stepPrev();
    }
  }

  async executeScramble() {
    this.stopPlayback();
    const scrambleStr = this.engine.generateScramble();
    this.notationInput.value = scrambleStr;
    this.validateAndPreviewInput();

    const parsed = this.engine.parse(scrambleStr);
    if (!parsed.valid) return;

    const prevSpeed = this.cube.animationDuration;
    this.cube.setSpeed(75);

    this.moveQueue = parsed.moves;
    this.currentStepIndex = 0;
    this.isPlaying = true;
    this.updatePlayPauseButton();

    this.showToast(`Scrambling ${this.currentType.toUpperCase()}...`);
    await this.runPlaybackLoop();

    this.cube.setSpeed(prevSpeed);
  }

  updatePlayPauseButton() {
    if (!this.btnPlayPause) return;
    if (this.isPlaying) {
      this.btnPlayPause.innerHTML = '<span class="icon">⏸</span> Pause';
      this.btnPlayPause.classList.add('playing');
    } else {
      this.btnPlayPause.innerHTML = '<span class="icon">▶</span> Play';
      this.btnPlayPause.classList.remove('playing');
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
    if (this.cube && this.cube.dimensions) {
      const d = this.cube.dimensions;
      if (Array.isArray(d)) return [d[0] || this.currentSize, d[1] || this.currentSize, d[2] || this.currentSize];
      return [d.x || this.currentSize, d.y || this.currentSize, d.z || this.currentSize];
    }
    const reg = (typeof puzzleRegistry !== 'undefined') ? puzzleRegistry.get(this.currentType) : null;
    if (reg && reg.dimensions) {
      return [reg.dimensions[0], reg.dimensions[1], reg.dimensions[2]];
    }
    return [this.currentSize, this.currentSize, this.currentSize];
  }

});
