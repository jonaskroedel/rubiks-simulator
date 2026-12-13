/**
 * Interactive 3D cube painter used by the Physical Cube Rebuilder.
 * Orbit, hover-highlight and click-to-paint directly on cubie faces.
 */
class Rebuilder3DPainter {
  constructor(containerElement, onFaceletPainted) {
    this.container = containerElement;
    this.onFaceletPainted = onFaceletPainted;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.cubeGroup = null;
    this.hoverReticle = null;
    this.cubies = [];
    this.faceletCubieMap = { U: [], D: [], F: [], B: [], R: [], L: [] };
    this.size = 3;
    this.theme = null;
    this.materialsCache = {};
    this.bodyMaterial = null;
    this.pointerDownPos = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.isInitialized = false;
  }

  initThree() {
    if (this.isInitialized) return;
    const w = this.container.clientWidth || 480;
    const h = this.container.clientHeight || 420;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.container.appendChild(this.renderer.domElement);

    if (window.THREE && window.THREE.OrbitControls) {
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.enablePan = false;
      this.controls.minDistance = 3.5;
      this.controls.maxDistance = 22;
    }

    const ambLight = new THREE.AmbientLight(0xffffff, 0.8);
    this.scene.add(ambLight);

    const dir1 = new THREE.DirectionalLight(0xffffff, 0.85);
    dir1.position.set(10, 15, 12);
    this.scene.add(dir1);

    const dir2 = new THREE.DirectionalLight(0xb0c4de, 0.45);
    dir2.position.set(-10, -12, -10);
    this.scene.add(dir2);

    this.cubeGroup = new THREE.Group();
    this.scene.add(this.cubeGroup);

    // Hover wireframe reticle
    const reticleGeo = new THREE.PlaneGeometry(0.92, 0.92);
    const edgesGeo = new THREE.EdgesGeometry(reticleGeo);
    this.hoverReticle = new THREE.LineSegments(
      edgesGeo,
      new THREE.LineBasicMaterial({ color: 0x00f0ff, linewidth: 3, depthTest: false })
    );
    this.hoverReticle.visible = false;
    this.hoverReticle.renderOrder = 999;
    this.scene.add(this.hoverReticle);

    this.bindPointerEvents();
    this.isInitialized = true;

    const renderLoop = () => {
      requestAnimationFrame(renderLoop);
      if (this.controls) this.controls.update();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    };
    renderLoop();
  }

  bindPointerEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointermove', (e) => {
      this.handlePointerMove(e);
    });

    dom.addEventListener('pointerup', (e) => {
      const dx = Math.abs(e.clientX - this.pointerDownPos.x);
      const dy = Math.abs(e.clientY - this.pointerDownPos.y);
      if (dx < 6 && dy < 6) {
        this.handlePointerClick(e);
      }
    });

    dom.addEventListener('pointerleave', () => {
      if (this.hoverReticle) this.hoverReticle.visible = false;
      dom.style.cursor = 'default';
    });
  }

  intersectFacelet(e) {
    if (!this.renderer || !this.camera) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.mouse, this.camera);

    const targetObjects = (this.stickerMeshes && this.stickerMeshes.length > 0) ? this.stickerMeshes : this.cubies;
    const intersects = this.raycaster.intersectObjects(targetObjects, true);
    if (intersects.length === 0) return null;

    const hit = intersects[0];
    const obj = hit.object;

    if (obj.userData && obj.userData.isStickerMesh) {
      const normal = hit.face ? hit.face.normal.clone().applyQuaternion(obj.getWorldQuaternion(new THREE.Quaternion())).normalize() : new THREE.Vector3(0, 1, 0);
      return {
        face: obj.userData.face,
        idx: obj.userData.idx,
        cubie: obj,
        normal,
        point: hit.point
      };
    }

    const cubie = obj;
    if (!cubie.userData) return null;

    const normal = hit.face.normal.clone().applyQuaternion(cubie.quaternion).normalize();

    let face = null;
    let localMatIdx = 0;
    if (normal.x > 0.6) { face = 'R'; localMatIdx = 0; }
    else if (normal.x < -0.6) { face = 'L'; localMatIdx = 1; }
    else if (normal.y > 0.6) { face = 'U'; localMatIdx = 2; }
    else if (normal.y < -0.6) { face = 'D'; localMatIdx = 3; }
    else if (normal.z > 0.6) { face = 'F'; localMatIdx = 4; }
    else if (normal.z < -0.6) { face = 'B'; localMatIdx = 5; }

    if (!face) return null;

    const Nx = this.dimensions ? this.dimensions.x : this.size;
    const Ny = this.dimensions ? this.dimensions.y : this.size;
    const Nz = this.dimensions ? this.dimensions.z : this.size;
    const gx = cubie.userData.gx;
    const gy = cubie.userData.gy;
    const gz = cubie.userData.gz;

    let idx = 0;
    if (face === 'U') idx = gz * Nx + gx;
    else if (face === 'D') idx = (Nz - 1 - gz) * Nx + gx;
    else if (face === 'F') idx = (Ny - 1 - gy) * Nx + gx;
    else if (face === 'B') idx = (Ny - 1 - gy) * Nx + (Nx - 1 - gx);
    else if (face === 'R') idx = (Ny - 1 - gy) * Nz + (Nz - 1 - gz);
    else if (face === 'L') idx = (Ny - 1 - gy) * Nz + gz;

    return { face, idx, cubie, localMatIdx, normal, point: hit.point };
  }

  handlePointerMove(e) {
    const hit = this.intersectFacelet(e);
    if (hit && this.hoverReticle) {
      this.hoverReticle.visible = true;
      const pos = hit.cubie.position.clone().add(hit.normal.clone().multiplyScalar(0.485));
      this.hoverReticle.position.copy(pos);
      this.hoverReticle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.normal);
      this.renderer.domElement.style.cursor = 'pointer';
    } else if (this.hoverReticle) {
      this.hoverReticle.visible = false;
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  handlePointerClick(e) {
    const hit = this.intersectFacelet(e);
    if (hit && this.onFaceletPainted) {
      this.onFaceletPainted(hit.face, hit.idx);
    }
  }

  getStickerMaterial(colorCode) {
    if (this.materialsCache[colorCode]) {
      return this.materialsCache[colorCode];
    }

    const th = this.theme || {
      U: '#F7F8FA', D: '#FFD500', F: '#009E48', B: '#0046AD', R: '#C41230', L: '#FF5500', body: '#121316'
    };
    const fillHex = th[colorCode] || '#999999';
    const bodyHex = th.body || '#121316';

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    // Body border
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 256, 256);

    // Rounded sticker
    const pad = 16;
    const rad = 24;
    const size = 256 - pad * 2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(pad, pad, size, size, rad);
    } else {
      ctx.rect(pad, pad, size, size);
    }
    ctx.fillStyle = fillHex;
    ctx.fill();

    // Subtle highlight sheen
    const grad = ctx.createLinearGradient(pad, pad, pad, pad + size * 0.45);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fill();

    const texture = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.28,
      metalness: 0.04
    });

    this.materialsCache[colorCode] = mat;
    return mat;
  }

  build(size = 3, theme = null, netFaces = null, puzzleType = 'cube3') {
    this.initThree();
    this.size = size;
    this.puzzleType = puzzleType;
    if (theme) {
      this.theme = theme;
      this.materialsCache = {};
    }

    const reg = (typeof puzzleRegistry !== 'undefined') ? puzzleRegistry.get(puzzleType) : null;
    let dims = [size, size, size];
    if (reg && reg.dimensions) {
      dims = reg.dimensions;
    } else if (puzzleType === 'cube3x3x4') {
      dims = [3, 4, 3];
    }
    const [Nx, Ny, Nz] = dims;
    this.dimensions = { x: Nx, y: Ny, z: Nz };

    const net = netFaces || {
      U: Array(Nx * Nz).fill('U'),
      D: Array(Nx * Nz).fill('D'),
      F: Array(Nx * Ny).fill('F'),
      B: Array(Nx * Ny).fill('B'),
      R: Array(Nz * Ny).fill('R'),
      L: Array(Nz * Ny).fill('L')
    };

    while (this.cubeGroup.children.length > 0) {
      const obj = this.cubeGroup.children[0];
      this.cubeGroup.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
    }

    this.cubies = [];
    this.stickerMeshes = [];
    this.faceletCubieMap = { U: [], D: [], F: [], B: [], R: [], L: [] };
    this.stickerMeshMap = { U: [], D: [], F: [], B: [], R: [], L: [] };

    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x121316,
      roughness: 0.6,
      metalness: 0.1
    });

    if (puzzleType === 'mirror') {
      this.buildMirror3D(net);
    } else if (puzzleType === 'fisher') {
      this.buildFisher3D(net);
    } else if (puzzleType === 'mixup') {
      this.buildMixup3D(net);
    } else if (reg && reg.isCuboid) {
      this.buildCuboid3D(Nx, Ny, Nz, net);
    } else {
      this.buildStandard3D(Nx, Ny, Nz, net);
    }

    const maxDim = Math.max(Nx, Ny, Nz);
    const distMap = { 2: 5.6, 3: 7.2, 4: 9.0 };
    const dist = distMap[maxDim] || (maxDim * 2.1 + 1.8);
    this.camera.position.set(dist * 0.75, dist * 0.65, dist * 0.95);
    this.camera.lookAt(0, 0, 0);
    if (this.controls) {
      this.controls.target.set(0, 0, 0);
      this.controls.update();
    }
  }

  buildMirror3D(net) {
    const Tx = [0.65, 1.0, 1.35];
    const Ty = [0.75, 1.0, 1.25];
    const Tz = [0.85, 1.0, 1.15];
    const Cx = [-0.5 - Tx[0] / 2, 0, 0.5 + Tx[2] / 2];
    const Cy = [-0.5 - Ty[0] / 2, 0, 0.5 + Ty[2] / 2];
    const Cz = [-0.5 - Tz[0] / 2, 0, 0.5 + Tz[2] / 2];

    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        for (let z = 0; z < 3; z++) {
          const isExt = (x === 0 || x === 2 || y === 0 || y === 2 || z === 0 || z === 2);
          if (!isExt) continue;

          const mats = [
            this.bodyMaterial, this.bodyMaterial, this.bodyMaterial,
            this.bodyMaterial, this.bodyMaterial, this.bodyMaterial
          ];

          const idxU = z * 3 + x;
          const idxD = (2 - z) * 3 + x;
          const idxF = (2 - y) * 3 + x;
          const idxB = (2 - y) * 3 + (2 - x);
          const idxR = (2 - y) * 3 + (2 - z);
          const idxL = (2 - y) * 3 + z;

          if (x === 2) mats[0] = this.getStickerMaterial(net.R ? net.R[idxR] : 'R');
          if (x === 0) mats[1] = this.getStickerMaterial(net.L ? net.L[idxL] : 'L');
          if (y === 2) mats[2] = this.getStickerMaterial(net.U ? net.U[idxU] : 'U');
          if (y === 0) mats[3] = this.getStickerMaterial(net.D ? net.D[idxD] : 'D');
          if (z === 2) mats[4] = this.getStickerMaterial(net.F ? net.F[idxF] : 'F');
          if (z === 0) mats[5] = this.getStickerMaterial(net.B ? net.B[idxB] : 'B');

          const geom = new THREE.BoxGeometry(Tx[x] - 0.04, Ty[y] - 0.04, Tz[z] - 0.04);
          const cubie = new THREE.Mesh(geom, mats);
          cubie.position.set(Cx[x], Cy[y], Cz[z]);
          cubie.userData = { gx: x, gy: y, gz: z, isMirror: true };

          if (x === 2) this.faceletCubieMap.R[idxR] = { cubie, matIdx: 0 };
          if (x === 0) this.faceletCubieMap.L[idxL] = { cubie, matIdx: 1 };
          if (y === 2) this.faceletCubieMap.U[idxU] = { cubie, matIdx: 2 };
          if (y === 0) this.faceletCubieMap.D[idxD] = { cubie, matIdx: 3 };
          if (z === 2) this.faceletCubieMap.F[idxF] = { cubie, matIdx: 4 };
          if (z === 0) this.faceletCubieMap.B[idxB] = { cubie, matIdx: 5 };

          this.cubies.push(cubie);
          this.cubeGroup.add(cubie);
        }
      }
    }
  }

  buildFisher3D(net) {
    const L = 1.5 * Math.SQRT2;

    const getFisherCellPolygon = (x0, z0) => {
      if (x0 === 0 && z0 === 0) return [[-0.48, -0.48], [0.48, -0.48], [0.48, 0.48], [-0.48, 0.48]];
      if (x0 === 1 && z0 === 0) return [[-0.5, -0.5], [-0.5, 0.5], [L - 1.5, 0.5], [L - 1.0, 0], [L - 1.5, -0.5]];
      if (x0 === -1 && z0 === 0) return [[0.5, 0.5], [0.5, -0.5], [-(L - 1.5), -0.5], [-(L - 1.0), 0], [-(L - 1.5), 0.5]];
      if (x0 === 0 && z0 === 1) return [[-0.5, -0.5], [0.5, -0.5], [0.5, L - 1.5], [0, L - 1.0], [-0.5, L - 1.5]];
      if (x0 === 0 && z0 === -1) return [[0.5, 0.5], [-0.5, 0.5], [-0.5, -(L - 1.5)], [0, -(L - 1.0)], [0.5, -(L - 1.5)]];
      if (x0 === 1 && z0 === 1) return [[-0.5, -0.5], [L - 1.5, -0.5], [-0.5, L - 1.5]];
      if (x0 === -1 && z0 === 1) return [[0.5, -0.5], [0.5, L - 1.5], [-(L - 1.5), -0.5]];
      if (x0 === -1 && z0 === -1) return [[0.5, 0.5], [-(L - 1.5), 0.5], [0.5, -(L - 1.5)]];
      if (x0 === 1 && z0 === -1) return [[-0.5, 0.5], [-0.5, -(L - 1.5)], [L - 1.5, 0.5]];
      return [];
    };

    const createPolygonShape = (pts, inset = 0) => {
      const shape = new THREE.Shape();
      if (pts.length < 3) return shape;
      if (inset === 0) {
        shape.moveTo(pts[0][0], -pts[0][1]);
        for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
        shape.closePath();
        return shape;
      }
      let cx = 0, cz = 0;
      for (const p of pts) { cx += p[0]; cz += p[1]; }
      cx /= pts.length; cz /= pts.length;
      const scale = Math.max(0.6, 1 - inset);
      shape.moveTo(cx + (pts[0][0] - cx) * scale, -(cz + (pts[0][1] - cz) * scale));
      for (let i = 1; i < pts.length; i++) shape.lineTo(cx + (pts[i][0] - cx) * scale, -(cz + (pts[i][1] - cz) * scale));
      shape.closePath();
      return shape;
    };

    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const isExt = (x !== 0 || y !== 0 || z !== 0);
          if (!isExt) continue;

          const group = new THREE.Group();
          const pts = getFisherCellPolygon(x, z);

          const bodyShape = createPolygonShape(pts, 0);
          const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: 0.93, bevelEnabled: false });
          bodyGeo.translate(0, 0, -0.465);
          bodyGeo.rotateX(-Math.PI / 2);
          const bodyMesh = new THREE.Mesh(bodyGeo, this.bodyMaterial);
          group.add(bodyMesh);

          const gx = x + 1;
          const gy = y + 1;
          const gz = z + 1;

          if (y === 1) {
            const idxU = gz * 3 + gx;
            const topShape = createPolygonShape(pts, 0.08);
            const topGeo = new THREE.ShapeGeometry(topShape);
            topGeo.rotateX(-Math.PI / 2);
            topGeo.translate(0, 0.485, 0);
            const topMesh = new THREE.Mesh(topGeo, this.getStickerMaterial(net.U ? net.U[idxU] : 'U'));
            topMesh.userData = { face: 'U', idx: idxU, isStickerMesh: true };
            this.stickerMeshes.push(topMesh);
            this.stickerMeshMap.U[idxU] = topMesh;
            group.add(topMesh);
          }

          if (y === -1) {
            const idxD = (2 - gz) * 3 + gx;
            const botShape = createPolygonShape(pts, 0.08);
            const botGeo = new THREE.ShapeGeometry(botShape);
            botGeo.rotateX(-Math.PI / 2);
            botGeo.translate(0, -0.485, 0);
            const botMesh = new THREE.Mesh(botGeo, this.getStickerMaterial(net.D ? net.D[idxD] : 'D'));
            botMesh.userData = { face: 'D', idx: idxD, isStickerMesh: true };
            this.stickerMeshes.push(botMesh);
            this.stickerMeshMap.D[idxD] = botMesh;
            group.add(botMesh);
          }

          for (let i = 0; i < pts.length; i++) {
            const p1 = pts[i];
            const p2 = pts[(i + 1) % pts.length];
            const mx = x + (p1[0] + p2[0]) / 2;
            const mz = z + (p1[1] + p2[1]) / 2;

            let wallFace = null;
            let normal = null;
            if (Math.abs(mx + mz - L) < 0.02) {
              wallFace = 'F'; normal = [1 / Math.SQRT2, 1 / Math.SQRT2];
            } else if (Math.abs(mx - mz - L) < 0.02) {
              wallFace = 'R'; normal = [1 / Math.SQRT2, -1 / Math.SQRT2];
            } else if (Math.abs(-mx - mz - L) < 0.02) {
              wallFace = 'B'; normal = [-1 / Math.SQRT2, -1 / Math.SQRT2];
            } else if (Math.abs(-mx + mz - L) < 0.02) {
              wallFace = 'L'; normal = [-1 / Math.SQRT2, 1 / Math.SQRT2];
            }

            if (wallFace && normal) {
              const dx = p2[0] - p1[0];
              const dz = p2[1] - p1[1];
              const len = Math.sqrt(dx * dx + dz * dz);
              if (len > 0.05) {
                let wallIdx = 0;
                if (wallFace === 'F') wallIdx = (2 - gy) * 3 + gx;
                else if (wallFace === 'B') wallIdx = (2 - gy) * 3 + (2 - gx);
                else if (wallFace === 'R') wallIdx = (2 - gy) * 3 + (2 - gz);
                else if (wallFace === 'L') wallIdx = (2 - gy) * 3 + gz;

                const margin = 0.035;
                const insetFactor = Math.min(0.2, margin / len);
                const s1x = p1[0] + dx * insetFactor;
                const s1z = p1[1] + dz * insetFactor;
                const s2x = p2[0] - dx * insetFactor;
                const s2z = p2[1] - dz * insetFactor;

                const wallOff = 0.015;
                const wallGeo = new THREE.BufferGeometry();
                const v1 = [s1x + normal[0] * wallOff, -0.44, s1z + normal[1] * wallOff];
                const v2 = [s2x + normal[0] * wallOff, -0.44, s2z + normal[1] * wallOff];
                const v3 = [s2x + normal[0] * wallOff,  0.44, s2z + normal[1] * wallOff];
                const v4 = [s1x + normal[0] * wallOff,  0.44, s1z + normal[1] * wallOff];

                const positions = new Float32Array([
                  v1[0], v1[1], v1[2], v2[0], v2[1], v2[2], v3[0], v3[1], v3[2],
                  v1[0], v1[1], v1[2], v3[0], v3[1], v3[2], v4[0], v4[1], v4[2]
                ]);
                wallGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
                wallGeo.computeVertexNormals();

                const stickerVal = (net[wallFace] && net[wallFace][wallIdx]) ? net[wallFace][wallIdx] : wallFace;
                const wallMesh = new THREE.Mesh(wallGeo, this.getStickerMaterial(stickerVal));
                wallMesh.userData = { face: wallFace, idx: wallIdx, isStickerMesh: true };
                this.stickerMeshes.push(wallMesh);
                this.stickerMeshMap[wallFace][wallIdx] = wallMesh;
                group.add(wallMesh);
              }
            }
          }

          group.position.set(x * 1.0, y * 1.0, z * 1.0);
          group.userData = { gx, gy, gz, isFisher: true };
          this.cubies.push(group);
          this.cubeGroup.add(group);
        }
      }
    }
  }

  buildMixup3D(net) {
    const S = 3.0 / (2 + Math.SQRT2);
    const M = S * Math.SQRT2;
    const T = [S, M, S];
    const C = [-M / 2 - S / 2, 0, M / 2 + S / 2];
    const gap = 0.035;

    const coreGeo = new THREE.SphereGeometry(M * 0.72, 32, 32);
    const coreMesh = new THREE.Mesh(coreGeo, this.bodyMaterial);
    this.cubeGroup.add(coreMesh);

    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        for (let z = 0; z < 3; z++) {
          const isExt = (x === 0 || x === 2 || y === 0 || y === 2 || z === 0 || z === 2);
          if (!isExt) continue;

          const mats = [
            this.bodyMaterial, this.bodyMaterial, this.bodyMaterial,
            this.bodyMaterial, this.bodyMaterial, this.bodyMaterial
          ];

          const idxU = z * 3 + x;
          const idxD = (2 - z) * 3 + x;
          const idxF = (2 - y) * 3 + x;
          const idxB = (2 - y) * 3 + (2 - x);
          const idxR = (2 - y) * 3 + (2 - z);
          const idxL = (2 - y) * 3 + z;

          if (x === 2) mats[0] = this.getStickerMaterial(net.R ? net.R[idxR] : 'R');
          if (x === 0) mats[1] = this.getStickerMaterial(net.L ? net.L[idxL] : 'L');
          if (y === 2) mats[2] = this.getStickerMaterial(net.U ? net.U[idxU] : 'U');
          if (y === 0) mats[3] = this.getStickerMaterial(net.D ? net.D[idxD] : 'D');
          if (z === 2) mats[4] = this.getStickerMaterial(net.F ? net.F[idxF] : 'F');
          if (z === 0) mats[5] = this.getStickerMaterial(net.B ? net.B[idxB] : 'B');

          const cubieGeo = new THREE.BoxGeometry(T[x] - gap, T[y] - gap, T[z] - gap);
          const cubie = new THREE.Mesh(cubieGeo, mats);
          cubie.position.set(C[x], C[y], C[z]);
          cubie.userData = { gx: x, gy: y, gz: z, isMixup: true };

          if (x === 2) this.faceletCubieMap.R[idxR] = { cubie, matIdx: 0 };
          if (x === 0) this.faceletCubieMap.L[idxL] = { cubie, matIdx: 1 };
          if (y === 2) this.faceletCubieMap.U[idxU] = { cubie, matIdx: 2 };
          if (y === 0) this.faceletCubieMap.D[idxD] = { cubie, matIdx: 3 };
          if (z === 2) this.faceletCubieMap.F[idxF] = { cubie, matIdx: 4 };
          if (z === 0) this.faceletCubieMap.B[idxB] = { cubie, matIdx: 5 };

          this.cubies.push(cubie);
          this.cubeGroup.add(cubie);
        }
      }
    }
  }

  buildCuboid3D(Nx, Ny, Nz, net) {
    this.buildStandard3D(Nx, Ny, Nz, net);
  }

  buildStandard3D(Nx, Ny, Nz, net) {
    const offsetX = (Nx - 1) / 2;
    const offsetY = (Ny - 1) / 2;
    const offsetZ = (Nz - 1) / 2;
    const geom = new THREE.BoxGeometry(0.96, 0.96, 0.96);

    for (let x = 0; x < Nx; x++) {
      for (let y = 0; y < Ny; y++) {
        for (let z = 0; z < Nz; z++) {
          const isExt = (x === 0 || x === Nx - 1 || y === 0 || y === Ny - 1 || z === 0 || z === Nz - 1);
          if (!isExt) continue;

          const mats = [
            this.bodyMaterial, this.bodyMaterial, this.bodyMaterial,
            this.bodyMaterial, this.bodyMaterial, this.bodyMaterial
          ];

          const idxU = z * Nx + x;
          const idxD = (Nz - 1 - z) * Nx + x;
          const idxF = (Ny - 1 - y) * Nx + x;
          const idxB = (Ny - 1 - y) * Nx + (Nx - 1 - x);
          const idxR = (Ny - 1 - y) * Nz + (Nz - 1 - z);
          const idxL = (Ny - 1 - y) * Nz + z;

          if (x === Nx - 1) mats[0] = this.getStickerMaterial(net.R ? net.R[idxR] : 'R');
          if (x === 0)      mats[1] = this.getStickerMaterial(net.L ? net.L[idxL] : 'L');
          if (y === Ny - 1) mats[2] = this.getStickerMaterial(net.U ? net.U[idxU] : 'U');
          if (y === 0)      mats[3] = this.getStickerMaterial(net.D ? net.D[idxD] : 'D');
          if (z === Nz - 1) mats[4] = this.getStickerMaterial(net.F ? net.F[idxF] : 'F');
          if (z === 0)      mats[5] = this.getStickerMaterial(net.B ? net.B[idxB] : 'B');

          const cubie = new THREE.Mesh(geom, mats);
          cubie.position.set(x - offsetX, y - offsetY, z - offsetZ);
          cubie.userData = { gx: x, gy: y, gz: z };

          if (x === Nx - 1) this.faceletCubieMap.R[idxR] = { cubie, matIdx: 0 };
          if (x === 0)      this.faceletCubieMap.L[idxL] = { cubie, matIdx: 1 };
          if (y === Ny - 1) this.faceletCubieMap.U[idxU] = { cubie, matIdx: 2 };
          if (y === 0)      this.faceletCubieMap.D[idxD] = { cubie, matIdx: 3 };
          if (z === Nz - 1) this.faceletCubieMap.F[idxF] = { cubie, matIdx: 4 };
          if (z === 0)      this.faceletCubieMap.B[idxB] = { cubie, matIdx: 5 };

          this.cubies.push(cubie);
          this.cubeGroup.add(cubie);
        }
      }
    }
  }

  updateFacelet(face, idx, colorCode) {
    if (this.stickerMeshMap && this.stickerMeshMap[face] && this.stickerMeshMap[face][idx]) {
      this.stickerMeshMap[face][idx].material = this.getStickerMaterial(colorCode);
      return;
    }
    const item = (this.faceletCubieMap && this.faceletCubieMap[face]) ? this.faceletCubieMap[face][idx] : null;
    if (!item || !item.cubie) return;
    const mat = this.getStickerMaterial(colorCode);
    const mats = [...item.cubie.material];
    mats[item.matIdx] = mat;
    item.cubie.material = mats;
  }

  snapCamera(preset) {
    const distMap = { 2: 5.6, 3: 7.2, 4: 9.0 };
    const dist = distMap[this.size] || 7.2;
    const targets = {
      iso:    { x: dist * 0.75, y: dist * 0.65, z: dist * 0.95 },
      front:  { x: 0,           y: 0,           z: dist },
      back:   { x: 0,           y: 0,           z: -dist },
      top:    { x: 0,           y: dist,        z: 0.001 },
      bottom: { x: 0,           y: -dist,       z: 0.001 },
      right:  { x: dist,        y: 0,           z: 0 },
      left:   { x: -dist,       y: 0,           z: 0 }
    };
    const targetPos = targets[preset] || targets.iso;
    this.animateCameraTo(targetPos);
  }

  animateCameraTo(targetPos) {
    if (!this.camera) return;
    const startPos = this.camera.position.clone();
    const dest = new THREE.Vector3(targetPos.x, targetPos.y, targetPos.z);
    const startTime = performance.now();
    const duration = 280;

    const step = (now) => {
      const progress = Math.min((now - startTime) / duration, 1.0);
      const ease = progress < 0.5
        ? 2 * progress * progress
        : -1 + (4 - 2 * progress) * progress;

      this.camera.position.lerpVectors(startPos, dest, ease);
      this.camera.lookAt(0, 0, 0);
      if (this.controls) {
        this.controls.target.set(0, 0, 0);
      }

      if (progress < 1.0) {
        requestAnimationFrame(step);
      } else {
        this.camera.position.copy(dest);
        if (this.controls) this.controls.update();
      }
    };
    requestAnimationFrame(step);
  }

  resize() {
    if (!this.renderer || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}

if (typeof window !== 'undefined') window.Rebuilder3DPainter = Rebuilder3DPainter;
