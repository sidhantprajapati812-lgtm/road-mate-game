import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  GAME_CONFIG,
  type BoostState,
  type EndReason,
  type GameMode,
  type HudSnapshot,
  type PlayerRole,
  type PlayStyle,
} from './types';
import { createGameTextures, type GameTextures } from './textures';
import { SoundEngine } from './audio';
import { type NetMessage, type PeerNetwork } from './network';
import {
  buildBarricade,
  buildCar,
  buildCoinPickup,
  buildPlayerRig,
  buildShieldPickup,
  buildSkateboardGiftBox,
  buildThiefRig,
  type PlayerRig,
  type ThiefRig,
} from './models';

const CHUNK_LEN = 56;
const CHUNK_COUNT = 8;
const LANES = [-3.4, 0, 3.4];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Obstacle {
  mesh: THREE.Group;
  kind: 'barricade' | 'car' | 'van';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  hit: boolean;
}

interface Pickup {
  kind: 'shield' | 'skateboard' | 'coin' | 'key';
  mesh: THREE.Group;
  x: number;
  z: number;
  collected: boolean;
  phase: number;
}

interface Bullet {
  id: number;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  ricocheted: boolean;
}

interface Particle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface RoadChunk {
  index: number;
  group: THREE.Group;
  zStart: number;
  obstacles: Obstacle[];
  pickups: Pickup[];
}

export class ChaseGameEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private textures: GameTextures;
  private audio: SoundEngine;
  private playerRig: PlayerRig;
  private thiefRig: ThiefRig;
  private skyMesh: THREE.Mesh;

  private chunks: RoadChunk[] = [];
  private bullets: Bullet[] = [];
  private particles: Particle[] = [];
  private sharedBulletGeo = new THREE.CapsuleGeometry(0.065, 0.72, 4, 8);
  private sharedBulletMat = new THREE.MeshBasicMaterial({ color: '#ffae42' });
  private sharedRicochetMat = new THREE.MeshBasicMaterial({ color: '#6ff6ff' });

  // Loop state
  private rafId = 0;
  private lastTs = 0;
  private snapshotAccum = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  // Game State
  private mode: GameMode = 'title';
  private playStyle: PlayStyle = 'offline';
  private role: PlayerRole = 'runner'; // host/offline = 'runner' (P1 shield), guest = 'thief' (P2 gun)
  private endReason: EndReason = null;
  private winner: 'p1' | 'p2' | null = null;
  private level = 1;
  private bestLevel = 1;
  private bestTime: number | null = null;
  private elapsedTime = 0;
  private score = 0;
  private hitStopTimer = 0;
  private attractTime = 0;

  // Networking (PeerJS)
  private net: PeerNetwork | null = null;
  private netSyncAccum = 0;
  private worldSeed = 1337;
  private bulletSeq = 1;
  private remoteP1 = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    speed: 21.8,
    stridePhase: 0,
    shieldActive: false,
    shieldEnergy: 100,
    shieldBroken: false,
    boostState: 'ready' as BoostState,
    boostTimer: 0,
    stumbleTimer: 0,
    invulnTimer: 0,
  };
  private remoteP2 = {
    x: 0,
    y: 0,
    z: -34,
    vx: 0,
    speed: 21.6,
    stridePhase: 0,
    aiming: false,
    aimOffset: 0,
    stumbleTimer: 0,
  };

  // Player 1 (Man with Shield) Physics
  private playerX = 0;
  private playerVX = 0;
  private playerY = 0;
  private playerVY = 0;
  private playerZ = 0;
  private playerSpeed = 21.8;
  private stridePhase = 0;
  private lastStrideSign = 1;
  private invulnTimer = 0;
  private stumbleTimer = 0;
  private perfectMomentumTimer = 0;
  private armor = GAME_CONFIG.maxArmor;

  // Shield
  private shieldRequested = false;
  private shieldActive = false;
  private shieldEnergy = 100;
  private shieldBroken = false;
  private shieldRebootTimer = 0;
  private shieldRaiseTime = 0; // elapsed time since shield was pressed
  private shieldDeployAnim = 0; // 0 tucked -> 1 raised
  private shieldFlashTimer = 0;
  private shotsBlocked = 0;
  private perfectBlocks = 0;
  private shotsTaken = 0;

  // Fast Booster (strict 30s recovery!)
  private boostState: BoostState = 'ready';
  private boostTimer = 0;
  private boostsUsed = 0;

  // ROAD MATE Skateboard
  private skateboardAvailable = false;
  private skateboardActive = false;
  private skateboardTimer = 0;
  private readonly skateboardDuration = 120;
  private coins = 0;
  private keysCount = 0;
  private reviveCount = 0;
  private rentalTimeRemaining = 0;
  private rentalSaveTimer = 0;
  private skateboardCooldown = 0;
  private skateboardUpgradeLevel = 0;

  // Thief Physics & Gun (AI in offline, Player 2 in online!)
  private thiefX = 0;
  private thiefVX = 0;
  private thiefY = 0;
  private thiefVY = 0;
  private thiefSpeed = 21.6;
  private thiefTargetX = 0;
  private thiefZ = -GAME_CONFIG.startDistance;
  private thiefStride = 0;
  private thiefLastStrideSign = 1;
  private thiefStumbleTimer = 0;
  private thiefState: 'running' | 'aiming' | 'firing' = 'running';
  private thiefStateTimer = 2.6;
  private thiefAimDuration = 0.92;
  private thiefShotsRemaining = 0;
  private thiefShotInterval = 0;
  private thiefMuzzleTimer = 0;
  private thiefAimAnim = 0;

  // Player 2 Online Gun Controls
  private thiefAmmo = GAME_CONFIG.thiefMaxAmmo;
  private thiefReloading = false;
  private thiefReloadTimer = 0;
  private thiefFireCooldown = 0;
  private thiefShotsFired = 0;
  private thiefLookBack = false;
  private thiefAimHoldTimer = 0; // briefly keep aiming pose after a tap-shot
  private thiefAimOffset = 0; // -1..1 horizontal aim adjustment relative to runner
  private touchAim = false;

  // Camera FX
  private camShake = 0;
  private camFov = 58;
  private camPos = new THREE.Vector3(0, 4.1, 7.6);
  private camLook = new THREE.Vector3(0, 1.5, -14);

  // Events
  private eventText = '';
  private eventTone: 'cyan' | 'amber' | 'red' | 'emerald' = 'cyan';
  private eventSeq = 0;
  private hitFlashSeq = 0;
  private perfectFlashSeq = 0;

  // Input flags
  private keys = new Set<string>();
  private touchMoveDir = 0; // -1, 0, 1
  private touchShield = false;
  private rightMouseShield = false;
  private dragActive = false;
  private dragLastX = 0;
  private dragSteerOffset = 0;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundResize: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;

  private nextChunkIndex = 0;
  private tmpVec = new THREE.Vector3();

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;

    // Load local bests
    try {
      const savedLvl = Number(localStorage.getItem('aegis_best_level') || '1');
      const savedTime = localStorage.getItem('aegis_best_time');
      this.skateboardAvailable = localStorage.getItem('roadmate_skateboard_inventory') === '1';
      this.coins = Math.max(0, Number(localStorage.getItem('roadmate_coins') || '0'));
    this.keysCount = Math.max(0, Math.floor(Number(localStorage.getItem('roadmate_keys') || '0')));
      this.rentalTimeRemaining = Math.max(0, Number(localStorage.getItem('roadmate_rental_time') || '0'));
      this.skateboardUpgradeLevel = Math.max(0, Number(localStorage.getItem('roadmate_skateboard_upgrade') || '0'));
      if (savedLvl > 0) this.bestLevel = savedLvl;
      if (savedTime) this.bestTime = Number(savedTime);
    } catch {
      // ignore storage errors
    }

    this.sharedBulletGeo.rotateX(Math.PI / 2);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    // Scene & Atmospheric Fog (warm golden-rose dusk horizon blending road smoothly)
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#a87266', 0.0068);

    // Camera
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.2, 420);

    // Assets & Audio
    this.textures = createGameTextures();
    this.audio = new SoundEngine();

    // Sky Dome
    this.skyMesh = this.createSkyDome();
    this.scene.add(this.skyMesh);

    // Lighting — Golden Hour Key + Cool Twilight Hemisphere Bounce
    const hemi = new THREE.HemisphereLight('#8cb6e8', '#4d3a30', 0.92);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight('#ffbe78', 2.45);
    this.sunLight.position.set(-28, 34, -55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 160;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Cool silhouette rim light behind camera so the runner's jacket pops crisply!
    const rim = new THREE.DirectionalLight('#7cc7ff', 0.72);
    rim.position.set(16, 14, 24);
    this.scene.add(rim);

    // Characters
    this.playerRig = buildPlayerRig(this.textures);
    this.scene.add(this.playerRig.root);

    this.thiefRig = buildThiefRig();
    this.scene.add(this.thiefRig.root);
    // Add world-space laser beam geometry aligned cleanly along +Z from origin
    this.thiefRig.laserLine.geometry.dispose();
    const beamGeo = new THREE.CylinderGeometry(0.026, 0.026, 1, 6);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, 0.5);
    this.thiefRig.laserLine.geometry = beamGeo;
    this.scene.add(this.thiefRig.laserLine);

    // Build initial avenue
    this.resetWorld(1, 'title');

    // Events
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundResize = this.handleResize.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('resize', this.boundResize);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    el.addEventListener('contextmenu', this.boundContextMenu);

    // Start loop
    this.lastTs = performance.now();
    this.emitSnapshot();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(320, 24, 18);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#1f3354') },
        midColor: { value: new THREE.Color('#9f5e64') },
        horizonColor: { value: new THREE.Color('#f7b56b') },
        sunDir: { value: new THREE.Vector3(-0.08, 0.14, -1).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
          col = mix(col, topColor, smoothstep(0.24, 0.85, h));
          float sunDot = max(dot(normalize(vWorldDir), sunDir), 0.0);
          col += vec3(1.0, 0.86, 0.56) * pow(sunDot, 22.0) * 0.65;
          col += vec3(1.0, 0.96, 0.82) * pow(sunDot, 220.0) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  // Smooth S-shaped road center offset
  private getRoadCurve(z: number): number {
    return Math.sin(z * 0.025) * 4.0;
  }

  private buildChunk(chunkIndex: number, spawnProps: boolean): RoadChunk {
    const rng = mulberry32(this.worldSeed * 73856093 + chunkIndex * 19349663 + 17);
    const group = new THREE.Group();
    const zStart = -chunkIndex * CHUNK_LEN;
    group.position.z = zStart;

    // Smooth segmented S-curved road surface
    const roadGeometry = new THREE.PlaneGeometry(12.2, CHUNK_LEN, 1, 48);
    roadGeometry.rotateX(-Math.PI / 2);
    const roadPositions = roadGeometry.attributes.position;
    for (let i = 0; i < roadPositions.count; i++) {
      const localZ = roadPositions.getZ(i);
      roadPositions.setX(i, this.getRoadCurve(zStart + localZ));
    }
    roadPositions.needsUpdate = true;
    roadGeometry.computeVertexNormals();

    const roadMesh = new THREE.Mesh(
      roadGeometry,
      new THREE.MeshStandardMaterial({
        map: this.textures.road,
        roughnessMap: this.textures.roadRoughness,
        roughness: 0.38,
        metalness: 0.72,
      })
    );
    roadMesh.position.z = -CHUNK_LEN / 2;
    roadMesh.receiveShadow = true;
    group.add(roadMesh);

    // Crisp urban crosswalk zebra bars on every 2nd chunk
    if (chunkIndex % 2 === 0) {
      const xwMat = new THREE.MeshBasicMaterial({ color: '#eceff4', transparent: true, opacity: 0.72 });
      for (let sx = -4.6; sx <= 4.6; sx += 1.15) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 3.2), xwMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(sx + this.getRoadCurve(zStart - 4), 0.015, -4);
        group.add(bar);
      }
    }

    // Sidewalks + Curbs on both sides
    const swMat = new THREE.MeshStandardMaterial({ map: this.textures.sidewalk, roughness: 0.88 });
    const curbMat = new THREE.MeshStandardMaterial({ color: '#9c9690', roughness: 0.8 });

    [-1, 1].forEach((side) => {
      // Segmented curved curb
      const curbGeo = new THREE.BoxGeometry(0.45, 0.24, CHUNK_LEN, 1, 1, 48);
      const curbPos = curbGeo.attributes.position;
      for (let i = 0; i < curbPos.count; i++) {
        const z = curbPos.getZ(i);
        curbPos.setX(i, curbPos.getX(i) + side * 6.32 + this.getRoadCurve(zStart + z));
      }
      curbGeo.translate(0, 0, -CHUNK_LEN / 2);
      curbGeo.computeVertexNormals();
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.y = 0.12;
      curb.receiveShadow = true;
      group.add(curb);

      // Segmented curved sidewalk
      const swGeo = new THREE.BoxGeometry(7.2, 0.2, CHUNK_LEN, 1, 1, 48);
      const swPos = swGeo.attributes.position;
      for (let i = 0; i < swPos.count; i++) {
        const z = swPos.getZ(i);
        swPos.setX(i, swPos.getX(i) + side * 9.9 + this.getRoadCurve(zStart + z - CHUNK_LEN / 2));
      }
      swGeo.translate(0, 0, -CHUNK_LEN / 2);
      swGeo.computeVertexNormals();
      const sw = new THREE.Mesh(swGeo, swMat);
      sw.position.y = 0.1;
      sw.receiveShadow = true;
      group.add(sw);

      // Street lamps & trees
            // ROAD MATE - Silver Metallic Guardrails
      const railMat = new THREE.MeshStandardMaterial({
        color: '#aebbc8',
        metalness: 0.88,
        roughness: 0.24,
      });

      // Smooth segmented curved metallic guardrail
      const railGeo = new THREE.CylinderGeometry(0.13, 0.13, CHUNK_LEN, 10, 48);
      railGeo.rotateX(Math.PI / 2);
      const railPos = railGeo.attributes.position;
      for (let i = 0; i < railPos.count; i++) {
        const z = railPos.getZ(i);
        railPos.setX(i, railPos.getX(i) + side * 6.75 + this.getRoadCurve(zStart + z - CHUNK_LEN / 2));
      }
      railGeo.computeVertexNormals();

      railGeo.translate(0, 0, -CHUNK_LEN / 2);
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.y = 0.85;
      rail.castShadow = true;
      rail.receiveShadow = true;
      group.add(rail);for (let i = 0; i < 2; i++) {
        const lz = -12 - i * 28;
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6),
          new THREE.MeshStandardMaterial({ color: '#2b313d', roughness: 0.5, metalness: 0.7 })
        );
        pole.position.set(side * 6.75 + this.getRoadCurve(zStart + lz), 3.1, lz);
        pole.castShadow = true;
        group.add(pole);

        const arm = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 1.7, 8),
          new THREE.MeshStandardMaterial({ color: '#2b313d', roughness: 0.5, metalness: 0.7 })
        );
        arm.rotation.z = Math.PI / 2;
        arm.position.set(side * 5.95 + this.getRoadCurve(zStart + lz), 6.15, lz);
        group.add(arm);

        const lamp = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.15, 0.55, 12),
          new THREE.MeshBasicMaterial({ color: '#ffd996' })
        );
        lamp.rotation.z = Math.PI / 2;
        lamp.position.set(side * 5.35 + this.getRoadCurve(zStart + lz), 6.08, lz);
        group.add(lamp);

        // Stylized street tree between lamps
        const tz = lz - 14;
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.2, 2.4, 8),
          new THREE.MeshStandardMaterial({ color: '#5c4636', roughness: 0.9 })
        );
        trunk.position.set(side * 8.1 + this.getRoadCurve(zStart + tz), 1.3, tz);
        trunk.castShadow = true;
        group.add(trunk);

        const foliage = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.55, 1),
          new THREE.MeshStandardMaterial({
            color: (chunkIndex + i) % 2 === 0 ? '#5c7344' : '#7a7e44',
            roughness: 0.85,
          })
        );
        foliage.position.set(side * 8.1 + this.getRoadCurve(zStart + tz), 3.15, tz);
        foliage.scale.set(1, 0.88, 1);
        foliage.castShadow = true;
        group.add(foliage);
      }

      // Flanking Buildings (2–3 varied skyscrapers/mid-rises per chunk side!)
      let cursorZ = -1;
      while (cursorZ > -CHUNK_LEN + 2) {
        const bw = 9 + rng() * 8;
        const bd = 12 + rng() * 9;
        const bh = 16 + rng() * 28;
        const tex = this.textures.buildings[Math.floor(rng() * this.textures.buildings.length)];
        const bMat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.52,
          metalness: 0.25,
        });
        const realD = Math.min(bd, CHUNK_LEN - Math.abs(cursorZ) + 1);
        const bldg = new THREE.Mesh(
          new RoundedBoxGeometry(bw, bh, realD, 3, 0.22),
          bMat
        );
        bldg.position.set(side * (13.6 + bw / 2) + this.getRoadCurve(zStart + cursorZ - realD / 2), bh / 2 - 0.1, cursorZ - realD / 2);
        bldg.receiveShadow = true;
        group.add(bldg);

        // Warm rooftop edge parapet / AC unit
        const roofW = bw * 0.45;
        const roofH = 2.2;
        const roofD = realD * 0.35;
        const roofR = 0.16;

        const roofShape = new THREE.Shape();
        roofShape.moveTo(-roofW / 2 + roofR, -roofH / 2);
        roofShape.lineTo(roofW / 2 - roofR, -roofH / 2);
        roofShape.quadraticCurveTo(roofW / 2, -roofH / 2, roofW / 2, -roofH / 2 + roofR);
        roofShape.lineTo(roofW / 2, roofH / 2 - roofR);
        roofShape.quadraticCurveTo(roofW / 2, roofH / 2, roofW / 2 - roofR, roofH / 2);
        roofShape.lineTo(-roofW / 2 + roofR, roofH / 2);
        roofShape.quadraticCurveTo(-roofW / 2, roofH / 2, -roofW / 2, roofH / 2 - roofR);
        roofShape.lineTo(-roofW / 2, -roofH / 2 + roofR);
        roofShape.quadraticCurveTo(-roofW / 2, -roofH / 2, -roofW / 2 + roofR, -roofH / 2);

        const roofGeometry = new THREE.ExtrudeGeometry(roofShape, {
          depth: roofD,
          bevelEnabled: true,
          bevelSegments: 1,
          steps: 1,
          bevelSize: 0.06,
          bevelThickness: 0.06,
          curveSegments: 2,
        });
        roofGeometry.translate(0, 0, -roofD / 2);

        const roof = new THREE.Mesh(
          roofGeometry,
          new THREE.MeshStandardMaterial({ color: '#39404e', roughness: 0.75 })
        );
        roof.position.set(side * (13.6 + bw / 2) + this.getRoadCurve(zStart + cursorZ - realD / 2), bh + 1.0, cursorZ - realD / 2);
        group.add(roof);

        cursorZ -= realD + 1.5;
      }
    });

    // Overhead highway sign gantry every 3rd chunk for exhilarating speed parallax!
    if (chunkIndex > 0 && chunkIndex % 3 === 0) {
      const steel = new THREE.MeshStandardMaterial({ color: '#343c4a', roughness: 0.45, metalness: 0.7 });
      const gantryX = this.getRoadCurve(zStart - CHUNK_LEN * 0.5);
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 8.2, 0.45), steel);
      legL.position.set(-6.8 + gantryX, 4.1, -CHUNK_LEN * 0.5);
      group.add(legL);
      const legR = legL.clone();
      legR.position.x = 6.8 + gantryX;
      group.add(legR);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.5, 0.5), steel);
      beam.position.set(gantryX, 8.1, -CHUNK_LEN * 0.5);
      group.add(beam);

      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(7.4, 1.45, 0.22),
        new THREE.MeshStandardMaterial({ color: '#145a4c', roughness: 0.42, emissive: '#0c2e28', emissiveIntensity: 0.4 })
      );
      signBoard.position.set(gantryX, 8.1, -CHUNK_LEN * 0.5 + 0.32);
      group.add(signBoard);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(6.9, 0.16, 0.24),
        new THREE.MeshBasicMaterial({ color: '#ffe18f' })
      );
      stripe.position.set(gantryX, 7.6, -CHUNK_LEN * 0.5 + 0.34);
      group.add(stripe);
    }

    const obstacles: Obstacle[] = [];
    const pickups: Pickup[] = [];

    if (spawnProps && chunkIndex >= 1) {
      // Spawn 1 or 2 fair obstacle rows per chunk (guaranteed at least 1 completely open lane!)
      const rowPositions = chunkIndex === 1 ? [-36] : [-18, -42];
      const carPalette = ['#e6a825', '#2c689e', '#d6d9df', '#4e6357', '#b54a3b'];

      for (const rz of rowPositions) {
        // Deterministic Fisher-Yates shuffle so both online players see exact same obstacles
        const shuffledLanes = [...LANES];
        for (let k = shuffledLanes.length - 1; k > 0; k--) {
          const j = Math.floor(rng() * (k + 1));
          const tmp = shuffledLanes[k];
          shuffledLanes[k] = shuffledLanes[j];
          shuffledLanes[j] = tmp;
        }
        const blockProb = this.playStyle === 'online' ? 0.48 : Math.min(0.68, 0.36 + this.level * 0.08);
        const blockCount = rng() < blockProb ? 2 : 1;

        for (let b = 0; b < blockCount; b++) {
          const lx = shuffledLanes[b];
          const roll = rng();
          let mesh: THREE.Group;
          let kind: Obstacle['kind'];
          let halfW = 1.1;
          let halfD = 0.65;
          let height = 1.05;

          if (roll < 0.44) {
            kind = 'barricade';
            mesh = buildBarricade(this.textures);
            halfW = 1.2;
            halfD = 0.45;
            height = 1.05;
          } else if (roll < 0.78) {
            kind = 'car';
            const col = carPalette[Math.floor(rng() * carPalette.length)];
            mesh = buildCar(col, false);
            halfW = 1.0;
            halfD = 2.1;
            height = 1.55;
          } else {
            kind = 'van';
            mesh = buildCar('#e8edf2', true);
            halfW = 1.05;
            halfD = 2.25;
            height = 2.05;
          }

          mesh.position.set(lx + this.getRoadCurve(zStart + rz), 0, rz);
          group.add(mesh);

          obstacles.push({
            mesh,
            kind,
            x: lx,
            z: zStart + rz,
            halfW,
            halfD,
            height,
            hit: false,
          });
        }

        // Put a gleaming Shield Cell pickup in the open lane occasionally!
        if (rng() < 0.26) {
          const openLaneX = shuffledLanes[2];
          const pm = buildShieldPickup();
          pm.position.set(openLaneX + this.getRoadCurve(zStart + rz), 1.35, rz);
          group.add(pm);
          pickups.push({
            kind: 'shield',
            mesh: pm,
            x: openLaneX,
            z: zStart + rz,
            collected: false,
            phase: rng() * Math.PI * 2,
          });
        }
      }
    }
      // ROAD MATE Coin Trail
      if (spawnProps && chunkIndex >= 1) {
        const coinLane = LANES[Math.floor(rng() * LANES.length)];
        for (const coinZ of [-27, -30, -33]) {
          const coin = buildCoinPickup();
          coin.position.set(
            coinLane + this.getRoadCurve(zStart + coinZ),
            1.35,
            coinZ
          );
          group.add(coin);
          pickups.push({
            kind: 'coin',
            mesh: coin,
            x: coinLane,
            z: zStart + coinZ,
            collected: false,
            phase: rng() * Math.PI * 2,
          });
        }
      }

      // Rare ROAD MATE Skateboard Gift Box
      if (spawnProps && chunkIndex >= 6 && chunkIndex % 6 === 0 && rng() < 0.65) {
        const giftLane = LANES[Math.floor(rng() * LANES.length)];
        const giftZ = -CHUNK_LEN * 0.5;
        const giftKind: 'skateboard' | 'key' =
          (this.skateboardAvailable || this.skateboardActive || rng() < 0.5)
            ? 'key'
            : 'skateboard';
        const gift = buildSkateboardGiftBox();
        gift.position.set(giftLane + this.getRoadCurve(zStart + giftZ), 1.2, giftZ);
        group.add(gift);
        pickups.push({
          kind: giftKind,
          mesh: gift,
          x: giftLane,
          z: zStart + giftZ,
          collected: false,
          phase: rng() * Math.PI * 2,
        });
      }

    this.scene.add(group);
    return { index: chunkIndex, group, zStart, obstacles, pickups };
  }

  private saveEconomy(): void {
    try {
      localStorage.setItem('roadmate_coins', String(this.coins));
      localStorage.setItem('roadmate_rental_time', String(this.rentalTimeRemaining));
      localStorage.setItem('roadmate_skateboard_upgrade', String(this.skateboardUpgradeLevel));
    } catch {
      // Ignore storage errors
    }
  }

  private saveKeys(): void {
    try {
      localStorage.setItem('roadmate_keys', String(this.keysCount));
    } catch {
      // Ignore storage errors
    }
  }

  private saveSkateboardInventory(): void {
    try {
      localStorage.setItem("roadmate_skateboard_inventory", this.skateboardAvailable ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }

  private clearWorld(): void {
    for (const c of this.chunks) {
      this.scene.remove(c.group);
    }
    this.chunks = [];
    for (const b of this.bullets) {
      this.scene.remove(b.mesh);
    }
    this.bullets = [];
    for (const p of this.particles) {
      this.scene.remove(p.sprite);
    }
    this.particles = [];
  }

  private resetWorld(level: number, targetMode: GameMode): void {
    this.clearWorld();
    this.level = level;
    this.mode = targetMode;
    this.endReason = null;
    this.elapsedTime = 0;
    this.score = 0;
    this.reviveCount = 0;
    this.hitStopTimer = 0;

    // Player reset
    this.playerX = 0;
    this.playerVX = 0;
    this.playerY = 0;
    this.playerVY = 0;
    this.playerZ = 0;
    this.playerSpeed = 21.8;
    this.stridePhase = 0;
    this.lastStrideSign = 1;
    this.invulnTimer = 0;
    this.stumbleTimer = 0;
    this.perfectMomentumTimer = 0;
    this.armor = GAME_CONFIG.maxArmor;

    // Shield reset
    this.shieldRequested = false;
    this.shieldActive = false;
    this.shieldEnergy = 100;
    this.shieldBroken = false;
    this.shieldRebootTimer = 0;
    this.shieldDeployAnim = 0;
    this.shieldFlashTimer = 0;
    this.shotsBlocked = 0;
    this.perfectBlocks = 0;
    this.shotsTaken = 0;
    this.audio.setShieldHum(false);

    // Fast Booster starts READY (strict 30s recovery triggers after activation!)
    this.boostState = 'ready';
    this.boostTimer = 0;
    this.boostsUsed = 0;
    this.audio.setBoostHum(false);

    // Skateboard resets between matches; saved inventory is preserved.
    this.skateboardActive = false;
    this.skateboardTimer = 0;

    // Thief reset (starts visibly ahead down the boulevard!)
    const startGap =
      targetMode === 'title'
        ? 14
        : this.playStyle === 'online'
        ? GAME_CONFIG.onlineStartDistance
        : Math.min(46, GAME_CONFIG.startDistance + (level - 1) * 3);
    this.thiefX = 0;
    this.thiefVX = 0;
    this.thiefY = 0;
    this.thiefVY = 0;
    this.thiefSpeed = 21.6;
    this.thiefTargetX = 0;
    this.thiefZ = -startGap;
    this.thiefStride = 0;
    this.thiefLastStrideSign = 1;
    this.thiefStumbleTimer = 0;
    this.thiefState = 'running';
    this.thiefStateTimer = 2.4;
    this.thiefAimDuration = Math.max(0.66, 0.96 - (level - 1) * 0.06);
    this.thiefShotsRemaining = 0;
    this.thiefShotInterval = 0;
    this.thiefMuzzleTimer = 0;
    this.thiefAimAnim = 0;
    this.thiefAmmo = GAME_CONFIG.thiefMaxAmmo;
    this.thiefReloading = false;
    this.thiefReloadTimer = 0;
    this.thiefFireCooldown = 0;
    this.thiefShotsFired = 0;
    this.thiefLookBack = false;
    this.thiefAimHoldTimer = 0;
    this.thiefAimOffset = 0;
    this.touchAim = false;
    this.thiefRig.laserLine.visible = false;
    this.thiefRig.muzzleFlash.visible = false;
    this.thiefRig.muzzleLight.intensity = 0;

    this.winner = null;
    this.bulletSeq = 1;
    this.netSyncAccum = 0;
    this.remoteP1 = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      speed: 21.8,
      stridePhase: 0,
      shieldActive: false,
      shieldEnergy: 100,
      shieldBroken: false,
      boostState: 'ready',
      boostTimer: 0,
      stumbleTimer: 0,
      invulnTimer: 0,
    };
    this.remoteP2 = {
      x: 0,
      y: 0,
      z: -startGap,
      vx: 0,
      speed: 21.6,
      stridePhase: 0,
      aiming: false,
      aimOffset: 0,
      stumbleTimer: 0,
    };

    // Chunks
    this.nextChunkIndex = 0;
    for (let i = 0; i < CHUNK_COUNT; i++) {
      this.chunks.push(this.buildChunk(this.nextChunkIndex++, targetMode === 'playing'));
    }

    // Place camera appropriately for Thief or Runner immediately on frame 1
    if (targetMode === 'playing' && this.playStyle === 'online' && this.role === 'thief') {
      this.camPos.set(0, 4.1, this.thiefZ + 6.4);
      this.camLook.set(0, 1.5, this.thiefZ - 16);
    } else {
      this.camPos.set(0, 3.6, 7.4);
      this.camLook.set(0, 1.65, -14);
    }

    this.eventText = '';
    this.camShake = 0;
    this.syncTransforms(0);
    this.emitSnapshot();
  }

  // Public Controls called from React UI
  public attachNetwork(net: PeerNetwork | null): void {
    this.net = net;
  }

  public startGame(level = 1): void {
    this.audio.unlock();
    this.playStyle = 'offline';
    this.role = 'runner';
    this.worldSeed = Math.floor(Math.random() * 1_000_000);
    this.resetWorld(level, 'playing');
    this.triggerEvent('CHASE ENGAGED — CATCH THE THIEF!', 'amber');
  }

  public startOnlineMatch(role: PlayerRole, seed?: number): void {
    this.audio.unlock();
    this.playStyle = 'online';
    this.role = role;
    if (role === 'runner') {
      this.worldSeed = seed ?? Math.floor(Math.random() * 1_000_000);
      this.resetWorld(1, 'playing');
      this.net?.send({
        type: 'start',
        seed: this.worldSeed,
        startGap: GAME_CONFIG.onlineStartDistance,
      });
      this.triggerEvent('ONLINE MATCH — CATCH YOUR FRIEND!', 'amber');
    } else {
      this.worldSeed = seed ?? 1337;
      this.resetWorld(1, 'playing');
      this.triggerEvent('YOU ARE THE THIEF — ESCAPE & SHOOT!', 'red');
    }
  }

  public requestRematch(): void {
    if (this.playStyle !== 'online' || !this.net?.isConnected()) {
      this.startGame(1);
      return;
    }
    if (this.role === 'runner') {
      this.startOnlineMatch('runner');
    } else {
      this.net.send({ type: 'rematch' });
      this.triggerEvent('REMATCH REQUESTED…', 'amber');
      this.emitSnapshot();
    }
  }

  public returnToTitle(): void {
    this.playStyle = 'offline';
    this.role = 'runner';
    this.resetWorld(1, 'title');
  }

  public reviveWithKey(): void {
    const cost = ((this.reviveCount + 1) * (this.reviveCount + 2)) / 2;

    if (
      this.playStyle !== 'offline' ||
      this.mode !== 'gameover' ||
      this.keysCount < cost
    ) return;

    this.keysCount -= cost;
    this.reviveCount++;
    this.saveKeys();

    this.mode = 'playing';
    this.winner = null;
    this.endReason = null;

    this.armor = GAME_CONFIG.maxArmor;
    this.stumbleTimer = 0;
    this.invulnTimer = 3;
    this.camShake = 0;
    this.hitStopTimer = 0;

    this.shieldRequested = false;
    this.shieldActive = false;
    this.shieldEnergy = 100;
    this.shieldBroken = false;
    this.shieldRebootTimer = 0;
    this.shieldDeployAnim = 0;
    this.shieldFlashTimer = 0;
    this.audio.setShieldHum(false);

    this.audio.setBoostHum(false);
    this.thiefRig.laserLine.visible = false;
    this.thiefRig.muzzleFlash.visible = false;

    this.triggerEvent(`REVIVED! -${cost} KEY(S)`, 'emerald');
    this.emitSnapshot();
  }

  public handlePeerDisconnected(): void {
    if (this.playStyle === 'online' && this.mode === 'playing') {
      this.mode = 'gameover';
      this.endReason = 'disconnected';
      this.audio.setShieldHum(false);
      this.audio.setBoostHum(false);
      this.thiefRig.laserLine.visible = false;
      this.thiefRig.muzzleFlash.visible = false;
      this.triggerEvent('FRIEND DISCONNECTED', 'red');
      this.emitSnapshot();
    }
  }

  public handleNetMessage(msg: NetMessage): void {
    switch (msg.type) {
      case 'start':
        this.startOnlineMatch('thief', msg.seed);
        break;

      case 'p1_state':
        if (this.role === 'thief') {
          this.remoteP1.x = msg.x;
          this.remoteP1.y = msg.y;
          this.remoteP1.z = msg.z;
          this.remoteP1.vx = msg.vx;
          this.remoteP1.speed = msg.speed;
          this.remoteP1.stridePhase = msg.stridePhase;
          this.remoteP1.shieldActive = msg.shieldActive;
          this.remoteP1.shieldEnergy = msg.shieldEnergy;
          this.remoteP1.shieldBroken = msg.shieldBroken;
          this.remoteP1.boostState = msg.boostState;
          this.remoteP1.boostTimer = msg.boostTimer;
          this.remoteP1.stumbleTimer = msg.stumbleTimer;
          this.remoteP1.invulnTimer = msg.invulnTimer;
          this.armor = msg.armor;
          this.elapsedTime = msg.elapsedTime;
          this.score = msg.score;
          this.shotsBlocked = msg.shotsBlocked;
          this.perfectBlocks = msg.perfectBlocks;
          this.shotsTaken = msg.shotsTaken;
          this.boostsUsed = msg.boostsUsed;
          this.shieldActive = msg.shieldActive;
          this.shieldEnergy = msg.shieldEnergy;
          if (msg.skateboardAvailable !== undefined) this.skateboardAvailable = msg.skateboardAvailable;
          this.shieldBroken = msg.shieldBroken;
          this.boostState = msg.boostState;
          this.boostTimer = msg.boostTimer;
        }
        break;

      case 'p2_state':
        if (this.role === 'runner') {
          this.remoteP2.x = msg.x;
          this.remoteP2.y = msg.y;
          this.remoteP2.z = msg.z;
          this.remoteP2.vx = msg.vx;
          this.remoteP2.speed = msg.speed;
          this.remoteP2.stridePhase = msg.stridePhase;
          this.remoteP2.aiming = msg.aiming;
          this.remoteP2.aimOffset = msg.aimOffset;
          this.remoteP2.stumbleTimer = msg.stumbleTimer;
          this.thiefAmmo = msg.gunAmmo;
          this.thiefReloading = msg.reloading;
        }
        break;

      case 'bullet_fire':
        if (this.role === 'runner') {
          this.spawnBulletFromNet(msg.id, msg.startX, msg.startY, msg.startZ, msg.dirX, msg.dirY, msg.dirZ, msg.speed);
        }
        break;

      case 'bullet_event':
        if (this.role === 'thief') {
          const bIdx = this.bullets.findIndex((b) => b.id === msg.id);
          if (msg.outcome === 'ricochet' || msg.outcome === 'perfect') {
            if (bIdx !== -1) {
              const b = this.bullets[bIdx];
              b.ricocheted = true;
              b.mesh.material = this.sharedRicochetMat;
              b.pos.set(msg.x, msg.y, msg.z);
              b.vel.set(msg.sideKick ?? 12, 12, -24);
              b.mesh.lookAt(b.pos.clone().add(b.vel));
            }
            this.shieldFlashTimer = 0.25;
            this.audio.playShieldBlock(msg.outcome === 'perfect');
            this.spawnBurst(msg.x, msg.y, msg.z, msg.outcome === 'perfect' ? '#7efaff' : '#4deeff', 16, 7.5);
            this.triggerEvent(msg.outcome === 'perfect' ? 'PERFECT SHIELD BLOCK!' : 'BLOCKED BY SHIELD!', 'cyan');
          } else if (msg.outcome === 'hit') {
            if (bIdx !== -1) {
              this.scene.remove(this.bullets[bIdx].mesh);
              this.bullets.splice(bIdx, 1);
            }
            this.camShake = Math.max(this.camShake, 0.35);
            this.perfectFlashSeq++;
            this.audio.playHit();
            this.spawnBurst(msg.x, msg.y, msg.z, '#ff4d4d', 16, 6.5);
            if (typeof msg.armor === 'number') this.armor = msg.armor;
            this.triggerEvent('DIRECT HIT ON RUNNER!', 'emerald');
          } else if (msg.outcome === 'car') {
            if (bIdx !== -1) {
              this.scene.remove(this.bullets[bIdx].mesh);
              this.bullets.splice(bIdx, 1);
            }
            this.spawnBurst(msg.x, msg.y, msg.z, '#ffcf5c', 8, 4.5);
          }
        }
        break;

      case 'pickup_collect':
        if (this.role === 'thief') {
          const ch = this.chunks.find((c) => c.index === msg.chunkIdx);
          const pk = ch?.pickups[msg.pickupIdx];
          if (pk && !pk.collected) {
            pk.collected = true;
            pk.mesh.visible = false;
            this.spawnBurst(pk.x, 1.35, pk.z, '#4deeff', 12, 4.8);
          }
          this.armor = msg.armor;
          this.shieldEnergy = msg.shieldEnergy;
          if (msg.skateboardAvailable !== undefined) this.skateboardAvailable = msg.skateboardAvailable;
        }
        break;

      case 'match_event':
        this.triggerEvent(msg.text, msg.tone);
        break;

      case 'match_end':
        this.winner = msg.winner;
        this.endReason = msg.reason;
        this.elapsedTime = msg.elapsedTime;
        this.score = msg.score;
        this.shotsBlocked = msg.shotsBlocked;
        this.perfectBlocks = msg.perfectBlocks;
        this.boostsUsed = msg.boostsUsed;
        this.shotsTaken = msg.shotsTaken;
        // For Player 2 (Thief), victory is when winner === 'p2'
        this.mode = msg.winner === 'p2' ? 'victory' : 'gameover';
        this.audio.setShieldHum(false);
        this.audio.setBoostHum(false);
        this.thiefRig.laserLine.visible = false;
        this.thiefRig.muzzleFlash.visible = false;
        if (msg.winner === 'p2') {
          this.audio.playVictory();
        }
        this.emitSnapshot();
        break;

      case 'rematch':
        if (this.role === 'runner') {
          this.startOnlineMatch('runner');
        }
        break;

      case 'leave':
        this.handlePeerDisconnected();
        break;
    }
  }

  public nextLevel(): void {
    this.startGame(this.level + 1);
  }

  public togglePause(): void {
    if (this.playStyle === 'online') return; // No pausing live P2P chase!
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.audio.setShieldHum(false);
      this.audio.setBoostHum(false);
      this.emitSnapshot();
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.lastTs = performance.now();
      this.emitSnapshot();
    }
  }

  public toggleMute(): boolean {
    const m = this.audio.toggleMute();
    this.emitSnapshot();
    return m;
  }

  public activateBooster(): void {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (this.playStyle === 'online' && this.role === 'thief') return; // Only P1 Man has Booster!
    if (this.boostState !== 'ready') {
      if (this.boostState === 'recovering') {
        this.triggerEvent(`BOOSTER RECOVERING (${this.boostTimer.toFixed(1)}s)`, 'amber');
      }
      return;
    }
    this.boostState = 'active';
    this.boostTimer = GAME_CONFIG.boostDuration;
    this.boostsUsed++;
    this.camShake = Math.max(this.camShake, 0.25);
    this.audio.playBoostActivate();
    this.audio.setBoostHum(true);
    this.spawnBurst(this.playerX, this.playerY + 1.1, this.playerZ + 0.5, '#ffaa28', 16, 6.5);
    this.triggerEvent('FAST BOOSTER ENGAGED!', 'amber');
    if (this.playStyle === 'online') {
      this.net?.send({ type: 'match_event', text: 'RUNNER USED FAST BOOSTER!', tone: 'amber' });
    }
    this.emitSnapshot();
  }

  public purchaseSkateboardRental(): boolean {
    const rentalPrice = 500;
    if (this.coins < rentalPrice) {
      this.triggerEvent('NOT ENOUGH COINS!', 'amber');
      this.emitSnapshot();
      return false;
    }

    this.coins -= rentalPrice;
    this.rentalTimeRemaining += 7200;
    this.saveEconomy();
    this.triggerEvent('SKATEBOARD RENTAL +2 HOURS!', 'emerald');
    this.emitSnapshot();
    return true;
  }
    public purchaseSkateboardUpgrade(): boolean {
    if (this.rentalTimeRemaining <= 0) {
      this.triggerEvent('ACTIVE RENTAL REQUIRED!', 'amber');
      this.emitSnapshot();
      return false;
    }

    const prices = [200, 400, 600];
    if (this.skateboardUpgradeLevel >= 3) {
      this.triggerEvent('MAXIMUM UPGRADE REACHED!', 'amber');
      this.emitSnapshot();
      return false;
    }

    const price = prices[this.skateboardUpgradeLevel];

    if (this.coins < price) {
      this.triggerEvent('NOT ENOUGH COINS!', 'amber');
      this.emitSnapshot();
      return false;
    }

    this.coins -= price;
    this.skateboardUpgradeLevel++;
    this.saveEconomy();

    this.triggerEvent(
      `SKATEBOARD UPGRADE LEVEL ${this.skateboardUpgradeLevel}!`,
      'emerald'
    );
    this.emitSnapshot();
    return true;
  }
  public activateSkateboard(): void {
    if (this.mode !== "playing") return;
    if (this.playStyle === "online" && this.role === "thief") return;
    if (this.rentalTimeRemaining <= 0) {
      this.triggerEvent("SKATEBOARD RENTAL REQUIRED!", "amber");
      this.emitSnapshot();
      return;
    }
    if (this.skateboardActive || this.skateboardCooldown > 0) return;

    this.skateboardActive = true;
    this.skateboardTimer = this.skateboardDuration;
    this.triggerEvent("SKATEBOARD ACTIVATED!", "amber");
    this.emitSnapshot();
  }

  public setTouchMove(dir: number): void {
    this.touchMoveDir = dir;
  }

  public setTouchShield(down: boolean): void {
    this.audio.unlock();
    if (this.playStyle === 'online' && this.role === 'thief') return;
    if (down && !this.shieldRequested) {
      this.shieldRaiseTime = 0;
    }
    this.touchShield = down;
  }

  public setTouchAim(down: boolean): void {
    this.audio.unlock();
    if (this.playStyle !== 'online' || this.role !== 'thief') return;
    this.touchAim = down;
  }

  public triggerThiefShoot(): void {
    this.audio.unlock();
    if (this.mode !== 'playing' || this.playStyle !== 'online' || this.role !== 'thief') return;
    if (this.thiefReloading || this.thiefFireCooldown > 0) return;
    if (this.thiefAmmo <= 0) {
      this.startThiefReload();
      return;
    }

    // Fire shot directly back toward Player 1 + thief aim offset!
    this.thiefAimHoldTimer = 0.72;
    this.thiefAimAnim = 1;
    this.syncTransforms(0.016);
    this.thiefRig.root.updateMatrixWorld(true);
    const start = new THREE.Vector3();
    this.thiefRig.muzzleFlash.getWorldPosition(start);

    // Slight aim correction around player's X + thief horizontal aim adjustment
    const targetX = this.playerX + this.thiefAimOffset * 4.2;
    const target = new THREE.Vector3(targetX, this.playerY + 1.15, this.playerZ);
    const dir = target.sub(start).normalize();
    const speed = 46;
    const id = this.bulletSeq++;

    this.spawnBulletFromNet(id, start.x, start.y, start.z, dir.x, dir.y, dir.z, speed);
    this.net?.send({
      type: 'bullet_fire',
      id,
      startX: start.x,
      startY: start.y,
      startZ: start.z,
      dirX: dir.x,
      dirY: dir.y,
      dirZ: dir.z,
      speed,
    });

    this.thiefAmmo--;
    this.thiefShotsFired++;
    this.thiefFireCooldown = 0.28;
    this.camShake = Math.max(this.camShake, 0.14);

    if (this.thiefAmmo <= 0) {
      this.startThiefReload();
    }
    this.emitSnapshot();
  }

  private startThiefReload(): void {
    if (this.thiefReloading) return;
    this.thiefReloading = true;
    this.thiefReloadTimer = GAME_CONFIG.thiefReloadDuration;
    this.triggerEvent('RELOADING PISTOL…', 'amber');
  }

  public triggerJump(): void {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (this.playStyle === 'online' && this.role === 'thief') {
      if (this.thiefY <= 0.02) {
        this.thiefVY = 10.8;
        this.audio.playJump();
        this.spawnBurst(this.thiefX, 0.12, this.thiefZ, '#c8b8a4', 6, 3.0);
      }
      return;
    }
    if (this.playerY <= 0.02) {
      this.playerVY = 10.6;
      this.audio.playJump();
      this.spawnBurst(this.playerX, 0.12, this.playerZ, '#c8b8a4', 6, 3.0);
    }
  }

  private triggerEvent(text: string, tone: 'cyan' | 'amber' | 'red' | 'emerald'): void {
    this.eventText = text;
    this.eventTone = tone;
    this.eventSeq++;
  }

  // Event Listeners
  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (this.mode === 'playing') {
      if (this.playStyle === 'online' && this.role === 'thief') {
        if (code === 'Space' || code === 'KeyF' || code === 'KeyE') {
          this.triggerThiefShoot();
        }
        if (code === 'KeyR') {
          this.startThiefReload();
        }
      } else {
        if ((code === 'Space' || code === 'KeyS' || code === 'ArrowDown') && !this.keys.has(code)) {
          this.shieldRaiseTime = 0;
        }
        if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE' || code === 'KeyF') {
          this.activateBooster();
        }
      }
      if (code === 'KeyW' || code === 'ArrowUp') {
        this.triggerJump();
      }
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (this.mode === 'playing' || this.mode === 'paused') this.togglePause();
    }
    if (code === 'KeyM') {
      this.toggleMute();
    }
    this.keys.add(code);
    this.audio.unlock();
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePointerDown(e: PointerEvent): void {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (e.button === 2) {
      this.rightMouseShield = true;
      if (this.role === 'runner') {
        this.shieldRaiseTime = 0;
      }
      return;
    }
    if (this.playStyle === 'online' && this.role === 'thief') {
      // Clicking canvas fires pistol for Thief!
      this.triggerThiefShoot();
      return;
    }
    this.dragActive = true;
    this.dragLastX = e.clientX;
    this.dragSteerOffset = 0;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.mode !== 'playing') return;
    if (this.playStyle === 'online' && this.role === 'thief') {
      // Smooth horizontal aim offset based on pointer position across screen width
      const w = Math.max(1, window.innerWidth);
      const norm = (e.clientX / w) * 2 - 1; // -1..1
      // Invert sign slightly when looking backward so moving mouse left aims left on screen
      this.thiefAimOffset = THREE.MathUtils.clamp(-norm * 0.85, -1, 1);
      return;
    }
    if (!this.dragActive) return;
    const dx = e.clientX - this.dragLastX;
    this.dragLastX = e.clientX;
    this.dragSteerOffset = THREE.MathUtils.clamp(dx * 0.08, -1.6, 1.6);
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 2) {
      this.rightMouseShield = false;
    }
    this.dragActive = false;
    this.dragSteerOffset = 0;
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.glowSprite,
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      const startScale = 0.25 + Math.random() * 0.4;
      sprite.scale.setScalar(startScale);
      this.scene.add(sprite);

      const angle = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * 1.4;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        sprite,
        vel: new THREE.Vector3(Math.cos(angle) * sp, Math.abs(elev) * sp + 0.8, Math.sin(angle) * sp),
        life: 0,
        maxLife: 0.28 + Math.random() * 0.36,
        startScale,
        endScale: 0.04,
      });
    }
  }

  private spawnBulletFromNet(
    id: number,
    startX: number,
    startY: number,
    startZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    speed: number
  ): void {
    const start = new THREE.Vector3(startX, startY, startZ);
    const dir = new THREE.Vector3(dirX, dirY, dirZ).normalize();
    const mesh = new THREE.Mesh(this.sharedBulletGeo, this.sharedBulletMat);
    mesh.position.copy(start);
    mesh.lookAt(start.clone().add(dir));
    this.scene.add(mesh);

    this.bullets.push({
      id,
      mesh,
      pos: start.clone(),
      vel: dir.multiplyScalar(speed),
      age: 0,
      ricocheted: false,
    });

    this.thiefMuzzleTimer = 0.095;
    this.thiefRig.muzzleFlash.visible = true;
    this.thiefRig.muzzleLight.intensity = 6.5;
    const dist = start.distanceTo(new THREE.Vector3(this.playerX, this.playerY + 1.2, this.playerZ));
    this.audio.playGunshot(this.playStyle === 'online' && this.role === 'thief' ? 12 : dist);
  }

  private fireBullet(): void {
    this.thiefRig.root.updateMatrixWorld(true);
    const gunWorld = new THREE.Vector3();
    this.thiefRig.muzzleFlash.getWorldPosition(gunWorld);

    // Slight predictive aim toward player's lane with fair dodgeability
    const leadX = this.playerX + this.playerVX * 0.16;
    const spread = (Math.random() - 0.5) * 0.85;
    const target = new THREE.Vector3(leadX + spread, this.playerY + 1.15, this.playerZ);

    const bulletSpeed = 42 + (this.level - 1) * 4;
    const dir = target.sub(gunWorld).normalize();
    this.spawnBulletFromNet(this.bulletSeq++, gunWorld.x, gunWorld.y, gunWorld.z, dir.x, dir.y, dir.z, bulletSpeed);
  }

  private updateLaserBeam(opacity: number): void {
    this.thiefRig.root.updateMatrixWorld(true);
    const start = new THREE.Vector3();
    this.thiefRig.muzzleFlash.getWorldPosition(start);
    const targetX =
      this.playStyle === 'online' && this.role === 'thief'
        ? this.playerX + this.thiefAimOffset * 4.2
        : this.playerX + (this.playStyle === 'online' ? this.remoteP2.aimOffset * 4.2 : 0);
    const target = new THREE.Vector3(targetX, this.playerY + 1.25, this.playerZ - (this.shieldActive ? 0.6 : 0));
    const len = start.distanceTo(target);
    this.thiefRig.laserLine.position.copy(start);
    this.thiefRig.laserLine.lookAt(target);
    this.thiefRig.laserLine.scale.set(1, 1, Math.max(1, len));
    this.thiefRig.laserMat.opacity = opacity;
    this.thiefRig.laserLine.visible = true;
  }

  private loop = (ts: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(rawDt, 0.05);

    if (this.mode === 'title') {
      this.updateTitleAttract(dt);
    } else if (this.mode === 'playing') {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
      } else {
        this.updatePlaying(dt);
      }
    } else if (this.mode === 'victory' || this.mode === 'gameover') {
      this.updateParticles(dt);
      this.updateBullets(dt);
      this.updateEndCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);

    this.snapshotAccum += dt;
    if (this.snapshotAccum >= 0.05) {
      this.snapshotAccum = 0;
      this.emitSnapshot();
    }
  };

  private updateTitleAttract(dt: number): void {
    this.attractTime += dt;
    const cruise = 16.5;
    this.playerZ -= cruise * dt;
    this.thiefZ = this.playerZ - 11.5;
    this.playerX = Math.sin(this.attractTime * 0.7) * 1.4;
    this.thiefX = Math.sin(this.attractTime * 0.7 - 0.6) * 2.1;

    this.stridePhase += dt * 11.2;
    this.thiefStride += dt * 11.5;

    // Periodic cool shield peek & thief aim lock in live background!
    const cycle = this.attractTime % 7.0;
    const demoAim = cycle > 2.0 && cycle < 4.4;
    this.shieldDeployAnim = THREE.MathUtils.lerp(
      this.shieldDeployAnim,
      cycle > 2.2 && cycle < 4.6 ? 1 : 0.14,
      dt * 6
    );
    this.thiefAimAnim = THREE.MathUtils.lerp(this.thiefAimAnim, demoAim ? 1 : 0, dt * 6);

    this.recycleChunks(false);
    this.syncTransforms(dt);

    // Show crisp world-space laser sight aiming straight from thief gun to runner shield on title!
    if (demoAim && this.thiefAimAnim > 0.55) {
      this.updateLaserBeam(0.75);
    } else {
      this.thiefRig.laserLine.visible = false;
    }

    // Sweeping heroic golden-hour camera orbit showing both the armed thief and shield runner!
    const angle = Math.sin(this.attractTime * 0.28) * 0.42;
    const desiredPos = new THREE.Vector3(
      this.playerX + Math.sin(angle) * 5.8 + 1.8,
      3.15 + Math.sin(this.attractTime * 0.5) * 0.35,
      this.playerZ + 6.4
    );
    this.camPos.lerp(desiredPos, dt * 3);
    this.camLook.lerp(new THREE.Vector3(this.thiefX * 0.5, 1.5, this.playerZ - 9.0), dt * 4);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updatePlaying(dt: number): void {
    if (this.playStyle === 'online' && this.role === 'thief') {
      this.updatePlayingAsThief(dt);
      return;
    }

    this.elapsedTime += dt;

    // 1. Read player input
    let moveInput = this.touchMoveDir;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveInput -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveInput += 1;
    moveInput = THREE.MathUtils.clamp(moveInput, -1, 1);

    const wantsShield =
      this.keys.has('Space') ||
      this.keys.has('KeyS') ||
      this.keys.has('ArrowDown') ||
      this.rightMouseShield ||
      this.touchShield;

    if (wantsShield && !this.shieldRequested) {
      this.shieldRaiseTime = 0;
    }
    this.shieldRequested = wantsShield;

    // 2. Shield energy & reboot state
    if (this.shieldBroken) {
      this.shieldActive = false;
      this.shieldRebootTimer -= dt;
      if (this.shieldRebootTimer <= 0) {
        this.shieldBroken = false;
        this.shieldEnergy = 45;
        this.triggerEvent('SHIELD ONLINE', 'cyan');
      }
    } else if (wantsShield && this.shieldEnergy > 2) {
      this.shieldActive = true;
      this.shieldRaiseTime += dt;
      this.shieldEnergy = Math.max(0, this.shieldEnergy - GAME_CONFIG.shieldDrainPerSec * dt);
      if (this.shieldEnergy <= 0) {
        this.shieldBroken = true;
        this.shieldActive = false;
        this.shieldRebootTimer = GAME_CONFIG.shieldRebootDuration;
        this.audio.playShieldBreak();
        this.triggerEvent('SHIELD OVERLOADED — REBOOTING', 'red');
      }
    } else {
      this.shieldActive = false;
      this.shieldEnergy = Math.min(100, this.shieldEnergy + GAME_CONFIG.shieldRechargePerSec * dt);
    }

    this.audio.setShieldHum(this.shieldActive);
    this.shieldDeployAnim = THREE.MathUtils.lerp(this.shieldDeployAnim, this.shieldActive ? 1 : 0, dt * 14);
    this.shieldFlashTimer = Math.max(0, this.shieldFlashTimer - dt);

    // 3. Fast Booster State Machine (strict 30-second recovery!)
    if (this.boostState === 'active') {
      this.boostTimer -= dt;
      if (Math.random() < 0.7) {
        this.spawnBurst(
          this.playerX + (Math.random() - 0.5) * 0.35,
          this.playerY + 0.95,
          this.playerZ + 0.55,
          Math.random() < 0.5 ? '#ffaa28' : '#ffe17d',
          1,
          2.8
        );
      }
      if (this.boostTimer <= 0) {
        this.boostState = 'recovering';
        this.boostTimer = GAME_CONFIG.boostRecovery; // EXACT 30.0s recovery cooldown!
        this.audio.setBoostHum(false);
        this.triggerEvent('BOOSTER RECOVERY: 30s', 'amber');
      }
    } else if (this.boostState === 'recovering') {
      this.boostTimer -= dt;
      if (this.boostTimer <= 0) {
        this.boostTimer = 0;
        this.boostState = 'ready';
        this.audio.playBoostReady();
        this.triggerEvent('FAST BOOSTER READY [SHIFT]', 'emerald');
      }
    }

    // ROAD MATE Skateboard Ride Timer
    if (this.skateboardActive) {
      this.skateboardTimer = Math.max(0, this.skateboardTimer - dt);
      if (this.skateboardTimer <= 0) {
        this.skateboardActive = false;
        this.skateboardCooldown = 120;
        this.triggerEvent('SKATEBOARD TIME OVER! COOLDOWN: 2 MIN', 'amber');
      }
    }

    // ROAD MATE active-play rental and ride cooldown timers
    if (this.rentalTimeRemaining > 0) {
      this.rentalTimeRemaining = Math.max(0, this.rentalTimeRemaining - dt);
      this.rentalSaveTimer += dt;
      if (this.rentalSaveTimer >= 1) {
        this.rentalSaveTimer = 0;
        this.saveEconomy();
      }

      if (this.rentalTimeRemaining === 0) {
        this.skateboardActive = false;
        this.skateboardTimer = 0;
        this.skateboardAvailable = false;
        this.triggerEvent('SKATEBOARD RENTAL EXPIRED!', 'amber');
        this.saveEconomy();
      }
    }

    this.skateboardCooldown = Math.max(0, this.skateboardCooldown - dt);

    // 4. Player Forward Speed & Lateral Control
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    this.perfectMomentumTimer = Math.max(0, this.perfectMomentumTimer - dt);

    let targetSpeed = 21.8 + (this.level - 1) * 0.5;
        if (this.skateboardActive) {
      const speedBoost = [0, 0.05, 0.10, 0.15][this.skateboardUpgradeLevel];
      targetSpeed *= 1 + speedBoost;
    }
    if (this.shieldActive && this.perfectMomentumTimer <= 0) {
      targetSpeed *= 0.84; // Risk-reward: camping shield slows pursuit slightly
    }
    if (this.boostState === 'active') {
      targetSpeed += 10.6; // Blazing Fast Booster surge!
    }
    if (this.perfectMomentumTimer > 0) {
      targetSpeed += 2.8;
    }
    if (this.stumbleTimer > 0) {
      targetSpeed *= 0.62;
    }

    this.playerSpeed = THREE.MathUtils.lerp(this.playerSpeed, targetSpeed, dt * 6.5);
    this.playerZ -= this.playerSpeed * dt;

    // Lateral sprint steering
    const maxLatSpeed = this.boostState === 'active' ? 12.2 : 10.2;
    const desiredVX = moveInput * maxLatSpeed + (this.dragActive ? this.dragSteerOffset * 14 : 0);
    this.dragSteerOffset *= 0.78;
    this.playerVX = THREE.MathUtils.lerp(this.playerVX, desiredVX, dt * 13.5);
    this.playerX = THREE.MathUtils.clamp(
      this.playerX + this.playerVX * dt,
      -GAME_CONFIG.roadHalfWidth,
      GAME_CONFIG.roadHalfWidth
    );

    // Jump physics
    if (this.playerY > 0 || this.playerVY !== 0) {
      this.playerVY -= 28.5 * dt;
      this.playerY += this.playerVY * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.playerVY = 0;
        this.spawnBurst(this.playerX, 0.1, this.playerZ, '#b8a898', 5, 2.2);
      }
    }

    // Stride animation + synced footstep audio
    const strideRate = (this.playerSpeed / 21.8) * 13.5;
    if (this.playerY <= 0.02) {
      this.stridePhase += dt * strideRate;
      const curSign = Math.sin(this.stridePhase) >= 0 ? 1 : -1;
      if (curSign !== this.lastStrideSign) {
        this.lastStrideSign = curSign;
        this.audio.playFootstep(this.boostState === 'active');
        if (Math.random() < 0.55) {
          this.spawnBurst(this.playerX + curSign * 0.15, 0.08, this.playerZ + 0.15, '#c7b8a2', 1, 1.4);
        }
      }
    }

    // 5. Thief AI (offline) OR interpolate remote Player 2 (online)
    if (this.playStyle === 'online') {
      this.thiefX = THREE.MathUtils.lerp(this.thiefX, this.remoteP2.x, Math.min(1, dt * 15));
      this.thiefY = THREE.MathUtils.lerp(this.thiefY, this.remoteP2.y, Math.min(1, dt * 18));
      this.thiefZ = THREE.MathUtils.lerp(this.thiefZ, this.remoteP2.z, Math.min(1, dt * 15));
      this.thiefStride = this.remoteP2.stridePhase;
      this.thiefAimAnim = THREE.MathUtils.lerp(this.thiefAimAnim, this.remoteP2.aiming ? 1 : 0, dt * 12);
      this.thiefState = this.remoteP2.aiming ? 'aiming' : 'running';
      this.thiefMuzzleTimer = Math.max(0, this.thiefMuzzleTimer - dt);
      if (this.thiefMuzzleTimer <= 0) {
        this.thiefRig.muzzleFlash.visible = false;
        this.thiefRig.muzzleLight.intensity = 0;
      }
    } else {
      this.updateThiefAI(dt);
    }

    // 6. Recycle chunks & check collisions
    this.recycleChunks(true);
    this.checkObstaclesAndPickups(dt);
    this.updateBullets(dt);
    this.updateParticles(dt);

    // 7. Distance & Win/Loss evaluation
    const dist = this.playerZ - this.thiefZ;
    const urgency = THREE.MathUtils.clamp(1 - (dist - 10) / 50, 0, 1);
    this.audio.tickChaseBeat(dt, urgency, true);

    if (dist <= GAME_CONFIG.catchDistance) {
      // VICTORY — THIEF CAUGHT!
      this.mode = 'victory';
      this.winner = 'p1';
      this.endReason = 'caught';
      this.score += 1000 + Math.round(Math.max(0, 90 - this.elapsedTime) * 15);
      this.audio.setShieldHum(false);
      this.audio.setBoostHum(false);
      this.audio.playVictory();
      this.thiefRig.laserLine.visible = false;
      this.thiefRig.muzzleFlash.visible = false;
      this.spawnBurst(this.thiefX, 1.4, this.thiefZ, '#4deeff', 26, 8);
      this.spawnBurst(this.thiefX, 1.6, this.thiefZ, '#ffcf5c', 26, 9);

      if (this.playStyle === 'online') {
        this.net?.send({
          type: 'match_end',
          reason: 'caught',
          winner: 'p1',
          elapsedTime: this.elapsedTime,
          score: this.score,
          shotsBlocked: this.shotsBlocked,
          perfectBlocks: this.perfectBlocks,
          boostsUsed: this.boostsUsed,
          shotsTaken: this.shotsTaken,
        });
      }

      if (this.playStyle === 'offline' && this.level >= this.bestLevel) {
        this.bestLevel = this.level;
        try {
          localStorage.setItem('aegis_best_level', String(this.bestLevel));
        } catch {}
      }
      if (this.playStyle === 'offline' && (this.bestTime === null || this.elapsedTime < this.bestTime)) {
                 this.bestTime = this.elapsedTime;
        try {
          localStorage.setItem('aegis_best_time', this.bestTime.toFixed(2));
        } catch {}
      }
              if (this.playStyle === 'offline') {
        this.coins += 100;
        this.saveEconomy();
        this.triggerEvent('+100 COINS! LEVEL REWARD', 'emerald');
      }
      this.emitSnapshot();
      return;
    }

    if (dist >= GAME_CONFIG.maxDistance) {
      this.finishGameOver('escaped');
      return;
    }

    // Score increments slowly while closing gap
    this.score += Math.round(dt * 12);

    // Sync Host Player 1 state to Guest (~20 Hz)
    if (this.playStyle === 'online') {
      this.netSyncAccum += dt;
      if (this.netSyncAccum >= 0.05) {
        this.netSyncAccum = 0;
        this.net?.send({
          type: 'p1_state',
          x: this.playerX,
          y: this.playerY,
          z: this.playerZ,
          vx: this.playerVX,
          speed: this.playerSpeed,
          shieldActive: this.shieldActive,
          shieldEnergy: this.shieldEnergy,
          shieldBroken: this.shieldBroken,
          boostState: this.boostState,
          boostTimer: this.boostTimer,
          armor: this.armor,
          elapsedTime: this.elapsedTime,
          score: this.score,
          shotsBlocked: this.shotsBlocked,
          perfectBlocks: this.perfectBlocks,
          shotsTaken: this.shotsTaken,
          boostsUsed: this.boostsUsed,
          stridePhase: this.stridePhase,
          stumbleTimer: this.stumbleTimer,
          invulnTimer: this.invulnTimer,
        });
      }
    }

    this.syncTransforms(dt);
    if (this.thiefState === 'aiming') {
      const opacity =
        this.playStyle === 'online'
          ? 0.72 + Math.sin(this.elapsedTime * 36) * 0.2
          : 0.45 +
            (1 - Math.max(0, this.thiefStateTimer / this.thiefAimDuration)) *
              0.52 *
              (Math.sin(this.elapsedTime * 42) * 0.3 + 0.7);
      this.updateLaserBeam(opacity);
    } else {
      this.thiefRig.laserLine.visible = false;
    }
    this.updateChaseCamera(dt);
  }

  private updatePlayingAsThief(dt: number): void {
    // 1. Read Thief (Player 2) controls
    let moveInput = this.touchMoveDir;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveInput -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveInput += 1;
    // Flip horizontal steer when looking backward so left/right ALWAYS matches screen!
    const lookingBack =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.rightMouseShield || this.touchAim;
    this.thiefLookBack = lookingBack;
    if (lookingBack) {
      moveInput = -moveInput;
    }
    moveInput = THREE.MathUtils.clamp(moveInput, -1, 1);

    this.thiefFireCooldown = Math.max(0, this.thiefFireCooldown - dt);
    this.thiefAimHoldTimer = Math.max(0, this.thiefAimHoldTimer - dt);
    this.thiefMuzzleTimer = Math.max(0, this.thiefMuzzleTimer - dt);
    if (this.thiefMuzzleTimer <= 0) {
      this.thiefRig.muzzleFlash.visible = false;
      this.thiefRig.muzzleLight.intensity = 0;
    }

    if (this.thiefReloading) {
      this.thiefReloadTimer -= dt;
      if (this.thiefReloadTimer <= 0) {
        this.thiefReloading = false;
        this.thiefAmmo = GAME_CONFIG.thiefMaxAmmo;
        this.triggerEvent('PISTOL RELOADED!', 'emerald');
      }
    }

    const isAimingNow = lookingBack || this.thiefAimHoldTimer > 0;
    this.thiefAimAnim = THREE.MathUtils.lerp(this.thiefAimAnim, isAimingNow ? 1 : 0, dt * 13);
    this.thiefState = isAimingNow ? 'aiming' : 'running';

    // 2. Thief forward sprint & stumble physics
    this.thiefStumbleTimer = Math.max(0, this.thiefStumbleTimer - dt);
    let targetSpeed = 21.6;
    if (isAimingNow) targetSpeed -= 1.25;
    if (this.thiefStumbleTimer > 0) targetSpeed *= 0.62;
    this.thiefSpeed = THREE.MathUtils.lerp(this.thiefSpeed, targetSpeed, dt * 6.5);
    this.thiefZ -= this.thiefSpeed * dt;

    // Lateral sprint
    const desiredVX = moveInput * 10.6;
    this.thiefVX = THREE.MathUtils.lerp(this.thiefVX, desiredVX, dt * 13.5);
    this.thiefX = THREE.MathUtils.clamp(
      this.thiefX + this.thiefVX * dt,
      -GAME_CONFIG.roadHalfWidth,
      GAME_CONFIG.roadHalfWidth
    );

    // Jump physics
    if (this.thiefY > 0 || this.thiefVY !== 0) {
      this.thiefVY -= 28.5 * dt;
      this.thiefY += this.thiefVY * dt;
      if (this.thiefY <= 0) {
        this.thiefY = 0;
        this.thiefVY = 0;
        this.spawnBurst(this.thiefX, 0.1, this.thiefZ, '#b8a898', 5, 2.2);
      }
    }

    // Stride & footsteps
    if (this.thiefY <= 0.02) {
      this.thiefStride += dt * (this.thiefSpeed / 20) * 13.8;
      const curSign = Math.sin(this.thiefStride) >= 0 ? 1 : -1;
      if (curSign !== this.thiefLastStrideSign) {
        this.thiefLastStrideSign = curSign;
        this.audio.playFootstep(false);
      }
    }

    // Check Thief obstacle collisions (cars / barricades)
    const tRadius = 0.42;
    for (const chunk of this.chunks) {
      for (const ob of chunk.obstacles) {
        if (ob.hit) continue;
        if (Math.abs(this.thiefX - ob.x) < ob.halfW + tRadius && Math.abs(this.thiefZ - ob.z) < ob.halfD + 0.35) {
          if (ob.kind === 'barricade' && this.thiefY > 0.78) continue;
          ob.hit = true;
          this.thiefStumbleTimer = 0.78;
          this.camShake = Math.max(this.camShake, 0.35);
          this.audio.playHit();
          this.spawnBurst(this.thiefX, 1.0, this.thiefZ, '#ff9a3e', 10, 4.5);
          this.triggerEvent('CLIPPED OBSTACLE — SLOWED!', 'red');
        }
      }
    }

    // 3. Interpolate remote Player 1 (Man with Shield)
    this.playerX = THREE.MathUtils.lerp(this.playerX, this.remoteP1.x, Math.min(1, dt * 15));
    this.playerY = THREE.MathUtils.lerp(this.playerY, this.remoteP1.y, Math.min(1, dt * 18));
    this.playerZ = THREE.MathUtils.lerp(this.playerZ, this.remoteP1.z, Math.min(1, dt * 15));
    this.playerVX = this.remoteP1.vx;
    this.playerSpeed = this.remoteP1.speed;
    this.stridePhase = this.remoteP1.stridePhase;
    this.stumbleTimer = this.remoteP1.stumbleTimer;
    this.invulnTimer = this.remoteP1.invulnTimer;
    this.shieldDeployAnim = THREE.MathUtils.lerp(this.shieldDeployAnim, this.remoteP1.shieldActive ? 1 : 0, dt * 14);
    this.shieldFlashTimer = Math.max(0, this.shieldFlashTimer - dt);

    // 4. Recycle chunks around the Thief, simulate bullets & particles locally
    this.recycleChunks(true);
    this.updateBullets(dt);
    this.updateParticles(dt);

    const dist = Math.max(0, this.playerZ - this.thiefZ);
    const urgency = THREE.MathUtils.clamp(1 - (dist - 10) / 50, 0, 1);
    this.audio.tickChaseBeat(dt, urgency, true);

    // Send Guest Player 2 state to Host (~20 Hz)
    this.netSyncAccum += dt;
    if (this.netSyncAccum >= 0.05) {
      this.netSyncAccum = 0;
      this.net?.send({
        type: 'p2_state',
        x: this.thiefX,
        y: this.thiefY,
        z: this.thiefZ,
        vx: this.thiefVX,
        speed: this.thiefSpeed,
        aiming: isAimingNow,
        aimOffset: this.thiefAimOffset,
        gunAmmo: this.thiefAmmo,
        reloading: this.thiefReloading,
        stridePhase: this.thiefStride,
        stumbleTimer: this.thiefStumbleTimer,
      });
    }

    this.syncTransforms(dt);
    if (isAimingNow) {
      this.updateLaserBeam(0.8);
    } else {
      this.thiefRig.laserLine.visible = false;
    }
    this.updateChaseCamera(dt);
  }

  private updateThiefAI(dt: number): void {
    const dist = this.playerZ - this.thiefZ;
    let thiefSpeed = 21.4 + (this.level - 1) * 0.52;

    if (this.thiefState === 'aiming' || this.thiefState === 'firing') {
      thiefSpeed -= 1.35; // Turning backward to shoot costs him a touch of speed!
    }
    // Slight panic surge when player activates Fast Booster so chase stays dynamic
    if (this.boostState === 'active') {
      thiefSpeed += 2.1;
    }
    // Keep him fighting fiercely at close range!
    if (dist < 10) {
      thiefSpeed += 0.9;
    }

    this.thiefZ -= thiefSpeed * dt;
    this.thiefStride += dt * (thiefSpeed / 20) * 13.8;

    // Obstacle avoidance for thief so he looks agile
    let dangerLane = -99;
    for (const chunk of this.chunks) {
      for (const ob of chunk.obstacles) {
        const dz = this.thiefZ - ob.z;
        if (dz > 2 && dz < 14 && Math.abs(this.thiefX - ob.x) < 1.5) {
          dangerLane = ob.x;
          break;
        }
      }
    }
    if (dangerLane > -50) {
      const safeChoices = LANES.filter((l) => Math.abs(l - dangerLane) > 1.8);
      this.thiefTargetX = safeChoices[Math.floor(Math.random() * safeChoices.length)] ?? 0;
    } else if (Math.random() < dt * 0.55) {
      this.thiefTargetX = LANES[Math.floor(Math.random() * LANES.length)];
    }

    this.thiefX = THREE.MathUtils.lerp(this.thiefX, this.thiefTargetX, dt * 4.2);

    // Firing State Machine (Thief uses gun; Player CANNOT use gun!)
    this.thiefStateTimer -= dt;
    this.thiefMuzzleTimer = Math.max(0, this.thiefMuzzleTimer - dt);
    if (this.thiefMuzzleTimer <= 0) {
      this.thiefRig.muzzleFlash.visible = false;
      this.thiefRig.muzzleLight.intensity = 0;
    }

    if (this.thiefState === 'running') {
      this.thiefAimAnim = THREE.MathUtils.lerp(this.thiefAimAnim, 0, dt * 7);
      this.thiefRig.laserLine.visible = false;
      if (this.thiefStateTimer <= 0 && dist > 6.5 && dist < 66) {
        this.thiefState = 'aiming';
        this.thiefAimDuration = Math.max(0.62, 0.94 - (this.level - 1) * 0.06);
        this.thiefStateTimer = this.thiefAimDuration;
        this.audio.playAimWarning();
      }
    } else if (this.thiefState === 'aiming') {
      this.thiefAimAnim = THREE.MathUtils.lerp(this.thiefAimAnim, 1, dt * 10);
      if (this.thiefStateTimer <= 0) {
        this.thiefState = 'firing';
        // Close range or higher levels fire double/triple taps!
        const shots = dist < 18 || this.level >= 2 ? (Math.random() < 0.45 ? 3 : 2) : Math.random() < 0.55 ? 2 : 1;
        this.thiefShotsRemaining = shots;
        this.thiefShotInterval = 0;
      }
    } else if (this.thiefState === 'firing') {
      this.thiefAimAnim = 1;
      this.thiefRig.laserLine.visible = false;
      this.thiefShotInterval -= dt;
      if (this.thiefShotInterval <= 0 && this.thiefShotsRemaining > 0) {
        this.fireBullet();
        this.thiefShotsRemaining--;
        this.thiefShotInterval = Math.max(0.24, 0.36 - (this.level - 1) * 0.025);
      }
      if (this.thiefShotsRemaining <= 0 && this.thiefShotInterval <= 0.06) {
        this.thiefState = 'running';
        const cooldown = dist < 16 ? 1.5 : 2.5;
        this.thiefStateTimer = Math.max(1.2, cooldown - (this.level - 1) * 0.18) + Math.random() * 1.1;
      }
    }
  }

  private checkObstaclesAndPickups(dt: number): void {
    const pRadius = 0.42;

    for (const chunk of this.chunks) {
      // Pickups
      for (let pi = 0; pi < chunk.pickups.length; pi++) {
        const pk = chunk.pickups[pi];
        if (pk.collected) continue;
        pk.phase += dt * 3.5;
        pk.mesh.rotation.y += dt * 2.2;
        pk.mesh.position.y = 1.35 + Math.sin(pk.phase) * 0.18;

        const dx = Math.abs(this.playerX - pk.x);
        const dz = Math.abs(this.playerZ - pk.z);
        if (dx < 1.15 && dz < 1.25) {
          if (pk.kind === 'skateboard' && (this.skateboardAvailable || this.skateboardActive)) {
            continue;
          }

          pk.collected = true;
          pk.mesh.visible = false;

          if (pk.kind === 'coin') {
            this.coins += 10;
            this.saveEconomy();
            this.triggerEvent('+10 COINS!', 'emerald');
            this.score += 50;
            this.spawnBurst(pk.x, 1.35, pk.z, '#ffd700', 12, 5.0);
          } else if (pk.kind === 'shield') {
            this.shieldBroken = false;
            this.shieldEnergy = Math.min(100, this.shieldEnergy + 35);

            if (this.armor < GAME_CONFIG.maxArmor) {
              this.armor++;
              this.triggerEvent('+1 ARMOR & SHIELD CHARGED!', 'emerald');
            } else {
              this.triggerEvent('+35% SHIELD ENERGY!', 'cyan');
            }

            this.score += 180;
            this.spawnBurst(pk.x, 1.35, pk.z, '#4deeff', 14, 5.2);
          } else if (pk.kind === 'skateboard') {
            this.skateboardAvailable = true;
            this.saveSkateboardInventory();
            this.triggerEvent('SKATEBOARD STORED — TAP SKATE TO USE!', 'amber');
            this.score += 250;
            this.spawnBurst(pk.x, 1.35, pk.z, '#ffd34e', 18, 5.5);
          } else if (pk.kind === 'key') {
            this.keysCount += 1;
            this.saveKeys();
            this.triggerEvent('+1 KEY! SAVED TO WALLET', 'emerald');
            this.score += 250;
            this.spawnBurst(pk.x, 1.35, pk.z, '#4deeff', 18, 5.5);
          }

          this.audio.playPickup();

          if (this.playStyle === 'online') {
            this.net?.send({
              type: 'pickup_collect',
              chunkIdx: chunk.index,
              pickupIdx: pi,
              armor: this.armor,
              shieldEnergy: this.shieldEnergy,
              skateboardAvailable: this.skateboardAvailable,
            });
          }
        }
      }

      // Obstacles
      for (const ob of chunk.obstacles) {
        if (ob.hit) continue;
        const dx = Math.abs(this.playerX - ob.x);
        const dz = Math.abs(this.playerZ - ob.z);
        if (dx < ob.halfW + pRadius && dz < ob.halfD + 0.35) {
          // Player can jump cleanly over low barricades!
          if (ob.kind === 'barricade' && this.playerY > 0.78) {
            continue;
          }
          ob.hit = true;

          if (this.skateboardActive) {
            this.skateboardActive = false;
            this.skateboardTimer = 0;
            this.skateboardCooldown = 120;
            this.triggerEvent('SKATEBOARD BROKE! COOLDOWN: 2 MIN', 'amber');
          }

          if (this.invulnTimer <= 0) {
            this.applyPlayerDamage(ob.kind === 'barricade' ? 'CLIPPED BARRICADE!' : 'COLLISION — LOST GROUND!');
          } else {
            this.stumbleTimer = 0.55;
          }
          this.spawnBurst(this.playerX, 1.0, this.playerZ, '#ff9a3e', 12, 5.0);
        }
      }
    }
  }

  private applyPlayerDamage(message: string): void {
    this.armor--;
    this.shotsTaken++;
    this.stumbleTimer = 0.9;
    this.invulnTimer = 1.4;
    this.camShake = Math.max(this.camShake, 0.58);
    this.hitFlashSeq++;
    this.audio.playHit();
    this.triggerEvent(message, 'red');

    if (this.armor <= 0) {
      this.finishGameOver('shot');
    }
  }

  private finishGameOver(reason: EndReason): void {
    this.mode = 'gameover';
    this.winner = 'p2';
    this.endReason = reason;
    this.audio.setShieldHum(false);
    this.audio.setBoostHum(false);
    this.thiefRig.laserLine.visible = false;
    this.thiefRig.muzzleFlash.visible = false;
    if (this.playStyle === 'online' && this.role === 'runner') {
      this.net?.send({
        type: 'match_end',
        reason,
        winner: 'p2',
        elapsedTime: this.elapsedTime,
        score: this.score,
        shotsBlocked: this.shotsBlocked,
        perfectBlocks: this.perfectBlocks,
        boostsUsed: this.boostsUsed,
        shotsTaken: this.shotsTaken,
      });
    }
    this.emitSnapshot();
  }

  private updateBullets(dt: number): void {
    const isAuthoritative = this.playStyle === 'offline' || this.role === 'runner';

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.age += dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);

      // Trail sparks
      if (Math.random() < 0.35) {
        this.spawnBurst(b.pos.x, b.pos.y, b.pos.z, b.ricocheted ? '#6df5ff' : '#ffaa42', 1, 1.0);
      }

      if (!b.ricocheted && this.mode === 'playing' && isAuthoritative) {
        const dz = b.pos.z - this.playerZ;
        const dx = Math.abs(b.pos.x - this.playerX);

        // Shield deflection check (front arc slightly ahead of player!)
        if (this.shieldActive && dz >= -1.55 && dz <= 0.45 && dx <= 1.32) {
          b.ricocheted = true;
          b.mesh.material = this.sharedRicochetMat;
          const isPerfect = this.shieldRaiseTime <= GAME_CONFIG.perfectBlockWindow;
          const sideKick = (b.pos.x >= this.playerX ? 1 : -1) * (10 + Math.random() * 8);
          b.vel.set(sideKick, 11 + Math.random() * 5, -24);
          b.mesh.lookAt(b.pos.clone().add(b.vel));

          this.shotsBlocked++;
          this.shieldFlashTimer = 0.25;
          this.camShake = Math.max(this.camShake, isPerfect ? 0.32 : 0.16);
          this.hitStopTimer = isPerfect ? 0.042 : 0.02;
          this.audio.playShieldBlock(isPerfect);

          if (isPerfect) {
            this.perfectBlocks++;
            this.perfectMomentumTimer = 1.15;
            this.shieldEnergy = Math.min(100, this.shieldEnergy + 18);
            this.score += 250;
            this.perfectFlashSeq++;
            this.triggerEvent('PERFECT BLOCK! +SURGE', 'cyan');
            this.spawnBurst(b.pos.x, b.pos.y, b.pos.z, '#7efaff', 20, 9.0);
          } else {
            this.shieldEnergy = Math.max(0, this.shieldEnergy - 14);
            this.score += 100;
            this.triggerEvent('BULLET DEFLECTED', 'cyan');
            this.spawnBurst(b.pos.x, b.pos.y, b.pos.z, '#4deeff', 12, 6.2);
          }
          if (this.playStyle === 'online') {
            this.net?.send({
              type: 'bullet_event',
              id: b.id,
              outcome: isPerfect ? 'perfect' : 'ricochet',
              x: b.pos.x,
              y: b.pos.y,
              z: b.pos.z,
              sideKick,
              shieldEnergy: this.shieldEnergy,
            });
          }
          continue;
        }

        // Unshielded player hit check
        if (dz >= -0.48 && dz <= 0.58 && dx <= 0.68 && Math.abs(b.pos.y - (this.playerY + 1.15)) <= 1.25) {
          this.scene.remove(b.mesh);
          this.bullets.splice(i, 1);
          if (this.invulnTimer <= 0) {
            this.applyPlayerDamage('HIT! RAISE SHIELD [SPACE]');
            this.spawnBurst(this.playerX, this.playerY + 1.2, this.playerZ, '#ff4d4d', 14, 6.0);
            if (this.playStyle === 'online') {
              this.net?.send({
                type: 'bullet_event',
                id: b.id,
                outcome: 'hit',
                x: this.playerX,
                y: this.playerY + 1.2,
                z: this.playerZ,
                armor: this.armor,
              });
            }
          }
          continue;
        }

        // Bullets can also spark/stop against parked cars & vans (tactical cover!)
        let hitCar = false;
        for (const chunk of this.chunks) {
          for (const ob of chunk.obstacles) {
            if (ob.kind === 'barricade') continue;
            if (
              Math.abs(b.pos.x - ob.x) <= ob.halfW + 0.1 &&
              Math.abs(b.pos.z - ob.z) <= ob.halfD + 0.1 &&
              b.pos.y <= ob.height
            ) {
              this.spawnBurst(b.pos.x, b.pos.y, b.pos.z, '#ffcf5c', 8, 4.5);
              hitCar = true;
              if (this.playStyle === 'online') {
                this.net?.send({
                  type: 'bullet_event',
                  id: b.id,
                  outcome: 'car',
                  x: b.pos.x,
                  y: b.pos.y,
                  z: b.pos.z,
                });
              }
              break;
            }
          }
          if (hitCar) break;
        }
        if (hitCar) {
          this.scene.remove(b.mesh);
          this.bullets.splice(i, 1);
          continue;
        }
      }

      if (b.age > 3.2 || b.pos.z > this.playerZ + 20 || b.pos.y > 40) {
        this.scene.remove(b.mesh);
        this.bullets.splice(i, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.sprite);
        (p.sprite.material as THREE.SpriteMaterial).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.vel.y -= 4.5 * dt;
      const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.setScalar(sc);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 1 - t;
    }
  }

  private recycleChunks(spawnProps: boolean): void {
    // Keep chunks covering BOTH characters (from rear-most player + margin!)
    const rearZ = Math.max(this.playerZ, this.thiefZ + 12);
    while (this.chunks.length > 0 && this.chunks[0].zStart - CHUNK_LEN > rearZ + 24) {
      const old = this.chunks.shift()!;
      this.scene.remove(old.group);
      this.chunks.push(this.buildChunk(this.nextChunkIndex++, spawnProps));
    }
  }

  private syncTransforms(dt: number): void {
    // Keep sky dome and shadow light anchored smoothly to the local player
    const anchorX = this.playStyle === 'online' && this.role === 'thief' ? this.thiefX : this.playerX;
    const anchorZ = this.playStyle === 'online' && this.role === 'thief' ? this.thiefZ : this.playerZ;
    this.skyMesh.position.set(anchorX, 0, anchorZ);
    this.sunLight.position.set(anchorX - 28, 34, anchorZ - 55);
    this.sunLight.target.position.set(anchorX, 0, anchorZ - 20);
    this.sunLight.target.updateMatrixWorld();

    // Player root & banking
    this.playerRig.root.position.set(this.playerX + this.getRoadCurve(this.playerZ), this.playerY, this.playerZ);
    this.playerRig.skateboard.visible = this.skateboardActive;
    const leanZ = -this.playerVX * 0.025;
    const forwardLean = this.boostState === 'active' ? -0.34 : -0.18;
    this.playerRig.body.rotation.z = THREE.MathUtils.lerp(this.playerRig.body.rotation.z, leanZ, Math.max(dt * 10, 0.2));
    this.playerRig.torso.rotation.x = THREE.MathUtils.lerp(this.playerRig.torso.rotation.x, forwardLean, Math.max(dt * 10, 0.2));

    // Invulnerability blink
    if (this.invulnTimer > 0) {
      this.playerRig.body.visible = Math.floor(this.invulnTimer * 16) % 2 === 0;
    } else {
      this.playerRig.body.visible = true;
    }

    // Running limb cycle
    const sp = Math.sin(this.stridePhase);
    const cp = Math.cos(this.stridePhase);
    const amp = this.playerY > 0.05 ? 0.45 : this.boostState === 'active' ? 1.15 : 0.92;
    this.playerRig.leftLeg.rotation.x = sp * amp;
    this.playerRig.rightLeg.rotation.x = -sp * amp;
    this.playerRig.leftKnee.rotation.x = Math.max(0, -cp * 0.85);
    this.playerRig.rightKnee.rotation.x = Math.max(0, cp * 0.85);
    this.playerRig.rightArm.rotation.x = sp * amp * 0.95;

    // Slight energetic bob
    this.playerRig.body.position.y = this.playerY > 0.05 ? 0 : Math.abs(cp) * 0.1;

    // Shield deployment visual animation (tucked left forearm -> big glowing protective wall!)
    const s = this.shieldDeployAnim;
    this.playerRig.leftArm.rotation.x = THREE.MathUtils.lerp(-sp * amp * 0.9, -1.15, s);
    this.playerRig.leftArm.rotation.z = THREE.MathUtils.lerp(0, 0.45, s);
    this.playerRig.shieldPivot.position.set(
      THREE.MathUtils.lerp(-0.42, 0.0, s),
      THREE.MathUtils.lerp(0.24, 0.28, s),
      THREE.MathUtils.lerp(-0.08, -0.34, s)
    );
    const shScale = THREE.MathUtils.lerp(0.28, 1.08, s);
    this.playerRig.shieldEnergyField.scale.set(shScale, shScale, shScale);
    this.playerRig.shieldEnergyField.visible = !this.shieldBroken && s > 0.04;
    this.playerRig.shieldMat.opacity = THREE.MathUtils.lerp(0.2, 0.86, s) + (this.shieldFlashTimer > 0 ? 0.4 : 0);
    this.playerRig.shieldMat.color.set(this.shieldFlashTimer > 0 ? '#ffffff' : this.shieldEnergy < 25 ? '#ff7373' : '#6ff0ff');
    this.playerRig.shieldFlashLight.intensity = this.shieldFlashTimer > 0 ? 6.5 : this.shieldActive ? 1.8 : 0;

    // Diegetic backpack gauges (Shield cyan strip + Booster amber strip refilling during 30s recovery!)
    const shRatio = Math.max(0.02, this.shieldEnergy / 100);
    this.playerRig.shieldBackBar.scale.y = shRatio;
    this.playerRig.shieldBackBar.position.y = 0.17 + shRatio * 0.15;

    let boostRatio = 1;
    if (this.boostState === 'active') {
      boostRatio = Math.max(0.04, this.boostTimer / GAME_CONFIG.boostDuration);
      this.playerRig.boostFlames.forEach((f) => {
        f.visible = true;
        f.scale.set(1, 0.85 + Math.random() * 0.55, 1);
      });
      this.playerRig.boostLight.intensity = 5.0 + Math.random() * 2.5;
      this.playerRig.boostCoreMat.emissiveIntensity = 3.2;
    } else if (this.boostState === 'recovering') {
      boostRatio = Math.max(0.04, 1 - this.boostTimer / GAME_CONFIG.boostRecovery);
      this.playerRig.boostFlames.forEach((f) => (f.visible = false));
      this.playerRig.boostLight.intensity = 0;
      this.playerRig.boostCoreMat.emissiveIntensity = 0.25 + boostRatio * 0.8;
    } else {
      boostRatio = 1;
      this.playerRig.boostFlames.forEach((f) => (f.visible = false));
      this.playerRig.boostLight.intensity = 0.8;
      this.playerRig.boostCoreMat.emissiveIntensity = 1.9;
    }
    this.playerRig.boostFillBar.scale.y = boostRatio;
    this.playerRig.boostFillBar.position.y = 0.17 + boostRatio * 0.15;

    // Thief transforms & over-the-shoulder aiming pose (including jump Y!)
    this.thiefRig.root.position.set(this.thiefX + this.getRoadCurve(this.thiefZ), this.thiefY, this.thiefZ);
    const tsp = Math.sin(this.thiefStride);
    const tcp = Math.cos(this.thiefStride);
    this.thiefRig.body.position.y = this.thiefY > 0.05 ? 0 : Math.abs(tcp) * 0.1;
    const tAmp = this.thiefY > 0.05 ? 0.45 : 0.96;
    this.thiefRig.leftLeg.rotation.x = tsp * tAmp;
    this.thiefRig.rightLeg.rotation.x = -tsp * tAmp;
    this.thiefRig.leftKnee.rotation.x = Math.max(0, -tcp * 0.85);
    this.thiefRig.rightKnee.rotation.x = Math.max(0, tcp * 0.85);
    this.thiefRig.leftArm.rotation.x = tsp * 0.88;
    this.thiefRig.duffel.rotation.x = Math.sin(this.thiefStride * 2) * 0.08;
    if (this.playStyle === 'online') {
      const tLean = -this.thiefVX * 0.025;
      this.thiefRig.body.rotation.z = THREE.MathUtils.lerp(this.thiefRig.body.rotation.z, tLean, Math.max(dt * 10, 0.2));
    }

    // Twist upper torso & aim gun straight back (+Z) over right shoulder toward chasing player!
    const a = this.thiefAimAnim;
    this.thiefRig.torso.rotation.y = THREE.MathUtils.lerp(0, 0.82, a);
    this.thiefRig.head.rotation.y = THREE.MathUtils.lerp(0, 1.42, a);
    // Negative X rotation swings hanging arm backward toward +Z (toward the pursuer!)
    this.thiefRig.rightArm.rotation.x = THREE.MathUtils.lerp(-tsp * 0.88, -1.52, a);
    this.thiefRig.rightArm.rotation.z = THREE.MathUtils.lerp(0, 0.25, a);
    if (a > 0.5) {
      this.thiefRig.gunGroup.rotation.z = THREE.MathUtils.clamp((this.playerX - this.thiefX) * 0.05, -0.35, 0.35);
    } else {
      this.thiefRig.gunGroup.rotation.z = 0;
    }
  }

  private updateChaseCamera(dt: number): void {
    const isThief = this.playStyle === 'online' && this.role === 'thief';
    const targetFov = isThief
      ? this.thiefLookBack
        ? 52
        : 60
      : this.boostState === 'active'
      ? 74
      : this.shieldActive
      ? 54
      : 58;
    this.camFov = THREE.MathUtils.lerp(this.camFov, targetFov, dt * 6);
    this.camera.fov = this.camFov;
    this.camera.updateProjectionMatrix();

    const shakeMag = this.camShake;
    this.camShake = Math.max(0, this.camShake - dt * 2.4);
    const sx = (Math.random() - 0.5) * shakeMag;
    const sy = (Math.random() - 0.5) * shakeMag;

    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;

    if (isThief) {
      if (this.thiefLookBack) {
        // Over-the-shoulder aiming camera looking backward straight at pursuing Man!
        desiredPos = new THREE.Vector3(
          this.thiefX + this.getRoadCurve(this.thiefZ) + 1.05 + sx,
          2.65 + this.thiefY * 0.45 + sy,
          this.thiefZ - 4.8
        );
        desiredLook = new THREE.Vector3(
          this.playerX + this.getRoadCurve(this.playerZ) + this.thiefAimOffset * 4.2,
          1.45 + this.playerY * 0.25,
          this.playerZ + 1.5
        );
      } else {
        // Crisp forward chase camera behind Thief so obstacles ahead are crystal clear!
        desiredPos = new THREE.Vector3(
          this.thiefX * 0.65 + this.getRoadCurve(this.thiefZ) + sx,
          3.95 + this.thiefY * 0.45 + sy,
          this.thiefZ + 7.2
        );
        desiredLook = new THREE.Vector3(this.thiefX * 0.45 + this.getRoadCurve(this.thiefZ - 17), 1.45 + this.thiefY * 0.2, this.thiefZ - 17);
      }
    } else {
      desiredPos = new THREE.Vector3(
        this.playerX * 0.62 + this.getRoadCurve(this.playerZ) + sx,
        3.55 + this.playerY * 0.45 + sy,
        this.playerZ + (this.boostState === 'active' ? 6.5 : 7.4)
      );
      desiredLook = new THREE.Vector3(
        THREE.MathUtils.lerp(this.playerX + this.getRoadCurve(this.playerZ - 14), this.thiefX + this.getRoadCurve(this.playerZ - 14), 0.45),
        1.65 + this.playerY * 0.25,
        this.playerZ - 14
      );
    }

    const posRate = isThief && this.thiefLookBack ? 11 : 9;
    this.camPos.lerp(desiredPos, Math.min(1, dt * posRate));
    this.camLook.lerp(desiredLook, Math.min(1, dt * 12));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateEndCamera(dt: number): void {
    this.attractTime += dt;
    const orbit = this.attractTime * 0.55;
    const cx = this.endReason === 'caught' ? this.thiefX : this.playerX;
    const cz = this.endReason === 'caught' ? this.thiefZ : this.playerZ;
    const desired = new THREE.Vector3(cx + Math.sin(orbit) * 6.5, 3.2, cz + Math.cos(orbit) * 6.5);
    this.camPos.lerp(desired, dt * 4);
    this.camLook.lerp(new THREE.Vector3(cx, 1.35, cz), dt * 6);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private emitSnapshot(): void {
    const isThief = this.playStyle === 'online' && this.role === 'thief';

    // Project opponent marker to normalized screen coordinates
    if (isThief) {
      this.playerRig.head.getWorldPosition(this.tmpVec);
      this.tmpVec.y += 0.65;
    } else {
      this.thiefRig.headAnchor.getWorldPosition(this.tmpVec);
    }
    this.tmpVec.project(this.camera);
    const visible = this.tmpVec.z >= -1 && this.tmpVec.z <= 1;
    const markerX = THREE.MathUtils.clamp((this.tmpVec.x + 1) * 0.5, 0.08, 0.92);
    const markerY = THREE.MathUtils.clamp((-this.tmpVec.y + 1) * 0.5, 0.12, 0.85);

    const dist = Math.max(0, this.playerZ - this.thiefZ);
    const dangerRatio =
      this.thiefState === 'aiming'
        ? THREE.MathUtils.clamp(1 - this.thiefStateTimer / this.thiefAimDuration, 0, 1)
        : this.thiefState === 'firing'
        ? 1
        : 0;

    this.onSnapshot({
      mode: this.mode,
      playStyle: this.playStyle,
      role: this.role,
      roomCode: this.net?.getRoomCode() || '',
      endReason: this.endReason,
      winner: this.winner,
      level: this.level,
      distance: dist,
      maxDistance: GAME_CONFIG.maxDistance,
      speedKmh: Math.round((isThief ? this.thiefSpeed : this.playerSpeed) * 2.15),
      elapsedTime: this.elapsedTime,
      armor: this.armor,
      maxArmor: GAME_CONFIG.maxArmor,
      score: this.score,

      boostState: this.boostState,
      boostTimer: Math.max(0, this.boostTimer),
      boostDuration: GAME_CONFIG.boostDuration,
      boostRecovery: GAME_CONFIG.boostRecovery,
      boostsUsed: this.boostsUsed,
      skateboardAvailable: this.skateboardAvailable,
      skateboardActive: this.skateboardActive,
      skateboardTimer: Math.max(0, this.skateboardTimer),
      coins: this.coins,
      keys: this.keysCount,
      reviveCost: ((this.reviveCount + 1) * (this.reviveCount + 2)) / 2,
      rentalTimeRemaining: this.rentalTimeRemaining,
      skateboardCooldown: this.skateboardCooldown,
      skateboardUpgradeLevel: this.skateboardUpgradeLevel,

      shieldActive: this.shieldActive,
      shieldEnergy: this.shieldEnergy,
      shieldBroken: this.shieldBroken,
      shieldRebootTimer: Math.max(0, this.shieldRebootTimer),
      shotsBlocked: this.shotsBlocked,
      perfectBlocks: this.perfectBlocks,
      shotsTaken: this.shotsTaken,

      thiefAmmo: this.thiefAmmo,
      thiefMaxAmmo: GAME_CONFIG.thiefMaxAmmo,
      thiefReloading: this.thiefReloading,
      thiefReloadTimer: Math.max(0, this.thiefReloadTimer),
      thiefLookBack: this.thiefLookBack,
      thiefShotsFired: this.thiefShotsFired,
      thiefAimOffset: this.thiefAimOffset,
      runnerLaneNorm: THREE.MathUtils.clamp(this.playerX / GAME_CONFIG.roadHalfWidth, -1, 1),

      eventText: this.eventText,
      eventTone: this.eventTone,
      eventSeq: this.eventSeq,
      hitFlashSeq: this.hitFlashSeq,
      perfectFlashSeq: this.perfectFlashSeq,
      muted: this.audio.isMuted(),

      thiefAiming: this.thiefState === 'aiming' || this.thiefState === 'firing',
      thiefMarker: {
        visible: visible && this.mode === 'playing' && (!isThief || this.thiefLookBack),
        x: markerX,
        y: markerY,
        aiming: isThief ? this.shieldActive : this.thiefState === 'aiming',
        firing: isThief ? this.boostState === 'active' : this.thiefState === 'firing',
        dangerRatio,
      },
      bestLevel: this.bestLevel,
      bestTime: this.bestTime,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('resize', this.boundResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    el.removeEventListener('contextmenu', this.boundContextMenu);

    this.audio.dispose();
    this.textures.dispose();
    this.thiefRig.laserLine.geometry.dispose();
    this.thiefRig.laserMat.dispose();
    this.sharedBulletGeo.dispose();
    this.sharedBulletMat.dispose();
    this.sharedRicochetMat.dispose();
    this.renderer.dispose();
    if (el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }
}
