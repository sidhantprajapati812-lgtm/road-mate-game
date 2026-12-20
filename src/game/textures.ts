import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface GameTextures {
  road: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  buildings: THREE.CanvasTexture[];
  shieldHex: THREE.CanvasTexture;
  hazard: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createGameTextures(): GameTextures {
  // 1. Asphalt Road Texture (512x1024 seamless tile)
  const [rc, rctx] = makeCanvas(512, 1024);
  rctx.fillStyle = '#252932';
  rctx.fillRect(0, 0, 512, 1024);

  // Subtle asphalt aggregate grain
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 1024;
    const v = 28 + Math.floor(Math.random() * 34);
    rctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    rctx.fillRect(x, y, Math.random() < 0.7 ? 2 : 3, 2);
  }

  // Dark tire wear streaks in 3 lanes (center X: 96, 256, 416)
  const laneCenters = [100, 256, 412];
  for (const cx of laneCenters) {
    const grad = rctx.createLinearGradient(cx - 56, 0, cx + 56, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.28, 'rgba(8,10,14,0.34)');
    grad.addColorStop(0.5, 'rgba(0,0,0,0.06)');
    grad.addColorStop(0.72, 'rgba(8,10,14,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    rctx.fillStyle = grad;
    rctx.fillRect(cx - 56, 0, 112, 1024);
  }

  // Shoulder gutter edges (warm dust tint)
  const leftEdge = rctx.createLinearGradient(0, 0, 38, 0);
  leftEdge.addColorStop(0, 'rgba(90,78,68,0.45)');
  leftEdge.addColorStop(1, 'rgba(0,0,0,0)');
  rctx.fillStyle = leftEdge;
  rctx.fillRect(0, 0, 38, 1024);

  const rightEdge = rctx.createLinearGradient(512, 0, 474, 0);
  rightEdge.addColorStop(0, 'rgba(90,78,68,0.45)');
  rightEdge.addColorStop(1, 'rgba(0,0,0,0)');
  rctx.fillStyle = rightEdge;
  rctx.fillRect(474, 0, 38, 1024);

  // Outer solid yellow/amber curb lines
  rctx.fillStyle = '#d99a32';
  rctx.fillRect(18, 0, 9, 1024);
  rctx.fillRect(485, 0, 9, 1024);

  // Dashed crisp lane dividers separating 3 main lanes
  rctx.fillStyle = 'rgba(238, 241, 246, 0.85)';
  for (let y = 24; y < 1024; y += 128) {
    rctx.fillRect(172, y, 8, 66);
    rctx.fillRect(332, y, 8, 66);
  }

  // Subtle horizontal expansion crack
  rctx.strokeStyle = 'rgba(10,12,16,0.45)';
  rctx.lineWidth = 2;
  rctx.beginPath();
  rctx.moveTo(0, 512);
  rctx.lineTo(140, 515);
  rctx.lineTo(310, 509);
  rctx.lineTo(512, 513);
  rctx.stroke();

  const road = configureTexture(rc, 1, 2, true);

  // Road Roughness Map (makes tire tracks & rain puddles subtly gleam in sunset!)
  const [rrc, rrctx] = makeCanvas(256, 512);
  rrctx.fillStyle = '#b4b4b4';
  rrctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 4000; i++) {
    const v = 135 + Math.floor(Math.random() * 80);
    rrctx.fillStyle = `rgb(${v},${v},${v})`;
    rrctx.fillRect(Math.random() * 256, Math.random() * 512, 3, 3);
  }
  // Subtle damp specular patches
  for (let p = 0; p < 5; p++) {
    const px = 40 + Math.random() * 176;
    const py = Math.random() * 512;
    const rad = 28 + Math.random() * 44;
    const g = rrctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, 'rgba(35,35,35,0.85)');
    g.addColorStop(1, 'rgba(180,180,180,0)');
    rrctx.fillStyle = g;
    rrctx.beginPath();
    rrctx.arc(px, py, rad, 0, Math.PI * 2);
    rrctx.fill();
  }
  const roadRoughness = configureTexture(rrc, 1, 2, false);

  // 2. Sidewalk concrete slab tiles
  const [sc, sctx] = makeCanvas(256, 256);
  sctx.fillStyle = '#7e7975';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const v = 108 + Math.floor(Math.random() * 44);
    sctx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
    sctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  sctx.strokeStyle = 'rgba(42, 38, 36, 0.55)';
  sctx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    sctx.beginPath();
    sctx.moveTo(0, y);
    sctx.lineTo(256, y);
    sctx.stroke();
  }
  for (let x = 0; x <= 256; x += 64) {
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x, 256);
    sctx.stroke();
  }
  const sidewalk = configureTexture(sc, 1, 8, true);

  // 3. Building Facades (3 distinct architectural styles reflecting golden hour)
  const buildings: THREE.CanvasTexture[] = [];

  const facadeStyles = [
    // Style A: Modern glass curtain tower (slate-blue reflecting golden sunset + warm lit interior offices)
    { base: '#344156', mullion: '#1e2837', litA: '#f8c373', litB: '#9ec4e8', litC: '#495a73', cols: 8, rows: 14, litProb: 0.42 },
    // Style B: Warm sunset terracotta / sandstone mid-rise
    { base: '#7f5747', mullion: '#5e3c30', litA: '#ffcf86', litB: '#51637e', litC: '#3a4252', cols: 6, rows: 10, litProb: 0.36 },
    // Style C: Modern concrete civic building with cool teal glass strips
    { base: '#6e737c', mullion: '#4f545d', litA: '#ffe1a8', litB: '#6d9cb8', litC: '#2f3d4c', cols: 5, rows: 12, litProb: 0.48 },
  ];

  for (const st of facadeStyles) {
    const [bc, bctx] = makeCanvas(512, 768);
    bctx.fillStyle = st.base;
    bctx.fillRect(0, 0, 512, 768);

    // Subtle vertical facade weathering gradient
    const g = bctx.createLinearGradient(0, 0, 0, 768);
    g.addColorStop(0, 'rgba(255, 210, 150, 0.14)');
    g.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(12, 16, 28, 0.45)');
    bctx.fillStyle = g;
    bctx.fillRect(0, 0, 512, 768);

    const cw = 512 / st.cols;
    const ch = 768 / st.rows;
    const padX = 7;
    const padY = 9;

    for (let r = 0; r < st.rows; r++) {
      // Concrete horizontal floor ledge
      bctx.fillStyle = st.mullion;
      bctx.fillRect(0, r * ch, 512, 5);

      for (let c = 0; c < st.cols; c++) {
        const rnd = Math.random();
        let winCol = st.litC;
        if (r === st.rows - 1) {
          // Ground floor storefront warmly glowing
          winCol = Math.random() < 0.75 ? '#f5b96c' : st.litB;
        } else if (rnd < st.litProb * 0.55) {
          winCol = st.litA;
        } else if (rnd < st.litProb) {
          winCol = st.litB;
        }
        const x = c * cw + padX;
        const y = r * ch + padY;
        const w = cw - padX * 2;
        const h = ch - padY * 1.6;

        bctx.fillStyle = winCol;
        bctx.fillRect(x, y, w, h);

        // Diagonal sunset glass reflection glint
        bctx.fillStyle = 'rgba(255, 232, 198, 0.18)';
        bctx.beginPath();
        bctx.moveTo(x, y);
        bctx.lineTo(x + w * 0.65, y);
        bctx.lineTo(x, y + h * 0.65);
        bctx.closePath();
        bctx.fill();

        // Dark frame outline
        bctx.strokeStyle = 'rgba(18,22,30,0.55)';
        bctx.lineWidth = 2;
        bctx.strokeRect(x, y, w, h);
      }
    }

    buildings.push(configureTexture(bc, 1, 1, true));
  }

  // 4. Tactical Kinetic Hex Shield Texture (with glowing frame)
  const [hc, hctx] = makeCanvas(512, 512);
  hctx.clearRect(0, 0, 512, 512);

  // Soft translucent cyan interior wash
  const sg = hctx.createRadialGradient(256, 256, 40, 256, 256, 280);
  sg.addColorStop(0, 'rgba(72, 232, 255, 0.16)');
  sg.addColorStop(0.72, 'rgba(28, 178, 255, 0.34)');
  sg.addColorStop(1, 'rgba(130, 245, 255, 0.92)');
  hctx.fillStyle = sg;
  hctx.fillRect(0, 0, 512, 512);

  // Hex lattice
  const r = 30;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  hctx.strokeStyle = 'rgba(155, 245, 255, 0.72)';
  hctx.lineWidth = 2.6;

  for (let row = -1; row < 512 / dy + 2; row++) {
    for (let col = -1; col < 512 / dx + 2; col++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
      hctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i;
        const px = cx + r * Math.cos(ang);
        const py = cy + r * Math.sin(ang);
        if (i === 0) hctx.moveTo(px, py);
        else hctx.lineTo(px, py);
      }
      hctx.closePath();
      hctx.stroke();
    }
  }

  // Crisp glowing outer border
  hctx.strokeStyle = '#aef9ff';
  hctx.lineWidth = 18;
  hctx.strokeRect(9, 9, 494, 494);

  // Center tactical chevron emblem
  hctx.strokeStyle = 'rgba(220, 252, 255, 0.85)';
  hctx.lineWidth = 8;
  hctx.beginPath();
  hctx.moveTo(192, 232);
  hctx.lineTo(256, 286);
  hctx.lineTo(320, 232);
  hctx.stroke();

  const shieldHex = configureTexture(hc, 1, 1, true);
  shieldHex.wrapS = THREE.ClampToEdgeWrapping;
  shieldHex.wrapT = THREE.ClampToEdgeWrapping;

  // 5. Road Barricade Hazard Stripes
  const [hzc, hzctx] = makeCanvas(256, 128);
  hzctx.fillStyle = '#f2ede6';
  hzctx.fillRect(0, 0, 256, 128);
  hzctx.fillStyle = '#e04f26';
  for (let x = -128; x < 384; x += 64) {
    hzctx.beginPath();
    hzctx.moveTo(x, 128);
    hzctx.lineTo(x + 32, 128);
    hzctx.lineTo(x + 96, 0);
    hzctx.lineTo(x + 64, 0);
    hzctx.closePath();
    hzctx.fill();
  }
  const hazard = configureTexture(hzc, 1, 1, true);

  // 6. Soft Glow Sprite for particles, sparks & flares
  const [gc, gctx] = makeCanvas(128, 128);
  const gg = gctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  gg.addColorStop(0, 'rgba(255,255,255,1)');
  gg.addColorStop(0.28, 'rgba(255,255,255,0.75)');
  gg.addColorStop(0.65, 'rgba(255,255,255,0.18)');
  gg.addColorStop(1, 'rgba(255,255,255,0)');
  gctx.fillStyle = gg;
  gctx.fillRect(0, 0, 128, 128);
  const glowSprite = new THREE.CanvasTexture(gc);
  glowSprite.needsUpdate = true;

  return {
    road,
    roadRoughness,
    sidewalk,
    buildings,
    shieldHex,
    hazard,
    glowSprite,
    dispose: () => {
      road.dispose();
      roadRoughness.dispose();
      sidewalk.dispose();
      buildings.forEach((b) => b.dispose());
      shieldHex.dispose();
      hazard.dispose();
      glowSprite.dispose();
    },
  };
}
