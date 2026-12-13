/**
 * Controller for Physical Cube Rebuilder (3D painter and 2D net).
 */
class RebuilderController {
  constructor(app) {
    this.app = app;
  }

  // =========================================================================
  // Physical Cube Rebuilder (3D Painter & 2D Net) Logic
  // =========================================================================
  openRebuilder() {
    if (!this.app.rebuilderModal) return;
    const typeNames = {
      cube2: '2×2 Pocket Cube',
      cube3: '3×3 Standard Cube',
      cube4: '4×4 Rubik\'s Revenge',
      cube3x3x4: '3×3×4 Articulated Cuboid',
      mirror: 'Mirror / Bump Cube',
      fisher: 'Tony Fisher 45° Cube',
      mixup: 'WitEden & Oskar Mixup 3×3'
    };
    const reg = (typeof puzzleRegistry !== 'undefined') ? puzzleRegistry.get(this.app.currentType) : null;
    if (this.app.rebuilderPuzzleTypePill) {
      this.app.rebuilderPuzzleTypePill.textContent = (reg && reg.name) ? reg.name : (typeNames[this.app.currentType] || `${this.app.currentSize}×${this.app.currentSize}`);
    }

    const [Nx, Ny, Nz] = this.app.playback.getCubeDimensions();
    const expected = {
      U: Nx * Nz, D: Nx * Nz,
      F: Nx * Ny, B: Nx * Ny,
      R: Nz * Ny, L: Nz * Ny
    };
    const isNetValid = this.app.rebuilderNet && ['U', 'D', 'F', 'B', 'R', 'L'].every(f => this.app.rebuilderNet[f] && this.app.rebuilderNet[f].length === expected[f]);
    if (!isNetValid) {
      this.app.rebuilderNet = this.app.cube.getFaceletMap();
    }

    this.renderRebuilderPalette();
    this.renderRebuilderNet();
    this.validateRebuilderNet();

    // Initialize 3D Painter if not created yet
    if (!this.app.rebuilder3DPainter && this.app.rebuilder3DCanvasWrap) {
      this.app.rebuilder3DPainter = new Rebuilder3DPainter(
        this.app.rebuilder3DCanvasWrap,
        (face, idx) => {
          if (!this.app.rebuilderNet) return;
          this.app.rebuilderNet[face][idx] = this.app.rebuilderActiveBrush;
          if (this.app.rebuilder3DPainter) {
            this.app.rebuilder3DPainter.updateFacelet(face, idx, this.app.rebuilderActiveBrush);
          }
          if (this.app.cubeUnfoldedNet) {
            const tile = this.app.cubeUnfoldedNet.querySelector(`.facelet-tile[data-face="${face}"][data-index="${idx}"]`);
            if (tile) {
              const th = this.app.cube ? this.app.cube.theme : {};
              tile.style.backgroundColor = th[this.app.rebuilderActiveBrush] || '#666';
            }
          }
          this.validateRebuilderNet();
        }
      );
    }

    if (this.app.rebuilder3DPainter) {
      this.app.rebuilder3DPainter.build(this.app.currentSize, this.app.cube ? this.app.cube.theme : null, this.app.rebuilderNet, this.app.currentType);
    }

    this.app.rebuilderModal.classList.remove('hidden');
    setTimeout(() => {
      if (this.app.rebuilder3DPainter) this.app.rebuilder3DPainter.resize();
    }, 60);
  }

  renderRebuilderPalette() {
    if (!this.app.rebuilderPalettePills) return;
    this.app.rebuilderPalettePills.innerHTML = '';

    const th = this.app.cube ? this.app.cube.theme : {
      U: '#F7F8FA', D: '#FFD500', F: '#009E48', B: '#0046AD', R: '#C41230', L: '#FF5500'
    };

    const paletteDefs = [
      { id: 'U', name: 'White (U)', hex: th.U || '#F7F8FA' },
      { id: 'D', name: 'Yellow (D)', hex: th.D || '#FFD500' },
      { id: 'F', name: 'Green (F)', hex: th.F || '#009E48' },
      { id: 'B', name: 'Blue (B)', hex: th.B || '#0046AD' },
      { id: 'R', name: 'Red (R)', hex: th.R || '#C41230' },
      { id: 'L', name: 'Orange (L)', hex: th.L || '#FF5500' }
    ];

    paletteDefs.forEach(p => {
      const btn = document.createElement('button');
      btn.className = `palette-brush-btn ${this.app.rebuilderActiveBrush === p.id ? 'active' : ''}`;
      btn.dataset.brush = p.id;
      btn.innerHTML = `
        <span class="swatch-dot" style="background: ${p.hex};"></span>
        <span>${p.name}</span>
        <span class="palette-count-badge" id="brush-count-${p.id}">0</span>
      `;
      btn.addEventListener('click', () => {
        this.app.rebuilderActiveBrush = p.id;
        this.app.rebuilderPalettePills.querySelectorAll('.palette-brush-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
      this.app.rebuilderPalettePills.appendChild(btn);
    });
  }

  renderRebuilderNet() {
    if (!this.app.cubeUnfoldedNet) return;
    this.app.cubeUnfoldedNet.innerHTML = '';
    const [Nx, Ny, Nz] = this.app.playback.getCubeDimensions();

    const th = this.app.cube ? this.app.cube.theme : {
      U: '#F7F8FA', D: '#FFD500', F: '#009E48', B: '#0046AD', R: '#C41230', L: '#FF5500'
    };

    const faceNames = {
      U: 'U (Top)',
      L: 'L (Left)',
      F: 'F (Front)',
      R: 'R (Right)',
      B: 'B (Back)',
      D: 'D (Bottom)'
    };

    const faceGridDims = {
      U: { cols: Nx, rows: Nz },
      D: { cols: Nx, rows: Nz },
      F: { cols: Nx, rows: Ny },
      B: { cols: Nx, rows: Ny },
      R: { cols: Nz, rows: Ny },
      L: { cols: Nz, rows: Ny }
    };

    const faces = ['U', 'L', 'F', 'R', 'B', 'D'];

    faces.forEach(face => {
      const card = document.createElement('div');
      card.className = 'net-face-card';
      card.dataset.face = face;

      const title = document.createElement('div');
      title.className = 'net-face-title';
      title.textContent = faceNames[face];
      card.appendChild(title);

      const fDims = faceGridDims[face] || { cols: this.app.currentSize, rows: this.app.currentSize };
      const totalTiles = fDims.cols * fDims.rows;

      const grid = document.createElement('div');
      grid.className = 'facelet-grid';
      grid.style.gridTemplateColumns = `repeat(${fDims.cols}, 26px)`;
      grid.style.gridTemplateRows = `repeat(${fDims.rows}, 26px)`;

      for (let i = 0; i < totalTiles; i++) {
        const tile = document.createElement('div');
        tile.className = 'facelet-tile';
        tile.dataset.face = face;
        tile.dataset.index = i;

        const val = (this.app.rebuilderNet && this.app.rebuilderNet[face]) ? this.app.rebuilderNet[face][i] : face;
        tile.style.backgroundColor = th[val] || '#666';

        tile.addEventListener('click', () => {
          if (!this.app.rebuilderNet) return;
          this.app.rebuilderNet[face][i] = this.app.rebuilderActiveBrush;
          tile.style.backgroundColor = th[this.app.rebuilderActiveBrush] || '#666';
          if (this.app.rebuilder3DPainter) {
            this.app.rebuilder3DPainter.updateFacelet(face, i, this.app.rebuilderActiveBrush);
          }
          this.validateRebuilderNet();
        });

        grid.appendChild(tile);
      }

      card.appendChild(grid);
      this.app.cubeUnfoldedNet.appendChild(card);
    });
  }

  validateRebuilderNet() {
    if (!this.app.rebuilderNet) return false;
    const [Nx, Ny, Nz] = this.app.playback.getCubeDimensions();

    const expectedPerFace = {
      U: Nx * Nz,
      D: Nx * Nz,
      F: Nx * Ny,
      B: Nx * Ny,
      R: Nz * Ny,
      L: Nz * Ny
    };

    const counts = { U: 0, D: 0, F: 0, B: 0, R: 0, L: 0 };
    for (const f of ['U', 'D', 'F', 'B', 'R', 'L']) {
      const arr = this.app.rebuilderNet[f] || [];
      for (const val of arr) {
        if (counts[val] !== undefined) counts[val]++;
      }
    }

    for (const f of ['U', 'D', 'F', 'B', 'R', 'L']) {
      const el = document.getElementById(`brush-count-${f}`);
      const targetCount = expectedPerFace[f];
      if (el) {
        const c = counts[f];
        el.textContent = `${c}/${targetCount}`;
        el.style.color = c === targetCount ? '#34d399' : (c > targetCount ? '#ef4444' : '#f59e0b');
      }
    }

    let isValid = true;
    const diffs = [];
    for (const f of ['U', 'D', 'F', 'B', 'R', 'L']) {
      const targetCount = expectedPerFace[f];
      if (counts[f] !== targetCount) {
        isValid = false;
        const diff = counts[f] - targetCount;
        diffs.push(`${f}: ${counts[f]}/${targetCount} (${diff > 0 ? '+' : ''}${diff})`);
      }
    }

    if (this.app.rebuilderStatusBanner && this.app.rebuilderStatusText) {
      if (isValid) {
        this.app.rebuilderStatusBanner.className = 'rebuilder-status-banner valid';
        this.app.rebuilderStatusBanner.querySelector('.status-icon').textContent = '✓';
        this.app.rebuilderStatusText.textContent = `Valid Puzzle State: stickers balanced!`;
        if (this.app.rebuilderStatusDetails) {
          this.app.rebuilderStatusDetails.textContent = 'All faces mathematically balanced. Ready to apply to 3D and solve.';
        }
      } else {
        this.app.rebuilderStatusBanner.className = 'rebuilder-status-banner invalid';
        this.app.rebuilderStatusBanner.querySelector('.status-icon').textContent = '!';
        this.app.rebuilderStatusText.textContent = `Imbalanced Stickers`;
        if (this.app.rebuilderStatusDetails) {
          this.app.rebuilderStatusDetails.textContent = diffs.join(' • ');
        }
      }
    }

    return isValid;
  }

  rebuilderReadFrom3D() {
    this.app.rebuilderNet = this.app.cube.getFaceletMap();
    this.renderRebuilderNet();
    this.validateRebuilderNet();
    if (this.app.rebuilder3DPainter) {
      this.app.rebuilder3DPainter.build(this.app.currentSize, this.app.cube ? this.app.cube.theme : null, this.app.rebuilderNet, this.app.currentType);
    }
    this.app.playback.showToast('Loaded current 3D cube stickers into 2D net!');
  }

  rebuilderResetSolved() {
    const [Nx, Ny, Nz] = this.app.playback.getCubeDimensions();
    this.app.rebuilderNet = {
      U: Array(Nx * Nz).fill('U'),
      D: Array(Nx * Nz).fill('D'),
      F: Array(Nx * Ny).fill('F'),
      B: Array(Nx * Ny).fill('B'),
      R: Array(Nz * Ny).fill('R'),
      L: Array(Nz * Ny).fill('L')
    };
    this.renderRebuilderNet();
    this.validateRebuilderNet();
    if (this.app.rebuilder3DPainter) {
      this.app.rebuilder3DPainter.build(this.app.currentSize, this.app.cube ? this.app.cube.theme : null, this.app.rebuilderNet, this.app.currentType);
    }
    this.app.playback.showToast('Net reset to solved cube pattern');
  }

  rebuilderClear() {
    const [Nx, Ny, Nz] = this.app.playback.getCubeDimensions();
    this.app.rebuilderNet = {
      U: Array(Nx * Nz).fill('U'),
      D: Array(Nx * Nz).fill('U'),
      F: Array(Nx * Ny).fill('U'),
      B: Array(Nx * Ny).fill('U'),
      R: Array(Nz * Ny).fill('U'),
      L: Array(Nz * Ny).fill('U')
    };
    this.renderRebuilderNet();
    this.validateRebuilderNet();
    if (this.app.rebuilder3DPainter) {
      this.app.rebuilder3DPainter.build(this.app.currentSize, this.app.cube ? this.app.cube.theme : null, this.app.rebuilderNet, this.app.currentType);
    }
    this.app.playback.showToast('Cleared net stickers to blank white');
  }

  rebuilderApplyTo3D(andOpenSolver = false) {
    if (!this.app.rebuilderNet) return;
    this.app.cube.applyFaceletMap(this.app.rebuilderNet);

    this.app.history = [{
      index: 0,
      raw: 'Rebuild',
      name: 'Physical Cube Reconstructed',
      targetColor: 'White',
      targetColorHex: this.app.cube ? this.app.cube.theme.U : '#F7F8FA',
      snapshot: this.app.cube.saveSnapshot(),
      timestamp: Date.now()
    }];
    this.app.historyPointer = 0;
    this.app.playback.renderChessHistory();

    if (this.app.rebuilderModal) {
      this.app.rebuilderModal.classList.add('hidden');
    }

    this.app.playback.showToast('Physical Cube net projected to 3D simulator!');

    if (andOpenSolver) {
      setTimeout(() => this.app.guide.openSolverGuide(), 200);
    }
  }

  // =========================================================================
  // Instant Solve (Least Moves / Optimal Algorithm) Controller
  // =========================================================================
}

if (typeof window !== 'undefined') window.RebuilderController = RebuilderController;
