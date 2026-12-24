import * as THREE from 'three';
import type { GameTextures } from './textures';

export interface PlayerRig {
  root: THREE.Group;
  skateboard: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  shieldPivot: THREE.Group;
  shieldEnergyField: THREE.Mesh;
  shieldFrame: THREE.Mesh;
  shieldMat: THREE.MeshBasicMaterial;
  shieldFlashLight: THREE.PointLight;
  boostFlames: THREE.Mesh[];
  boostCoreMat: THREE.MeshStandardMaterial;
  boostFillBar: THREE.Mesh;
  shieldBackBar: THREE.Mesh;
  boostLight: THREE.PointLight;
  bodyMaterials: THREE.MeshStandardMaterial[];
}

export interface ThiefRig {
  root: THREE.Group;

  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  duffel: THREE.Group;
  gunGroup: THREE.Group;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  laserLine: THREE.Mesh;
  laserMat: THREE.MeshBasicMaterial;
  headAnchor: THREE.Object3D;
}


// Lightweight rounded geometry helper for ROAD MATE
function makeRoundedPart(
  width: number,
  height: number,
  depth: number,
  material: THREE.Material,
  radius = 0.06
): THREE.Mesh {
  const shape = new THREE.Shape();
  const r = Math.min(radius, width / 2, height / 2);

  shape.moveTo(-width / 2 + r, -height / 2);
  shape.lineTo(width / 2 - r, -height / 2);
  shape.quadraticCurveTo(width / 2, -height / 2, width / 2, -height / 2 + r);
  shape.lineTo(width / 2, height / 2 - r);
  shape.quadraticCurveTo(width / 2, height / 2, width / 2 - r, height / 2);
  shape.lineTo(-width / 2 + r, height / 2);
  shape.quadraticCurveTo(-width / 2, height / 2, -width / 2, height / 2 - r);
  shape.lineTo(-width / 2, -height / 2 + r);
  shape.quadraticCurveTo(-width / 2, -height / 2, -width / 2 + r, -height / 2);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: r * 0.35,
    bevelThickness: r * 0.35,
    curveSegments: 3,
  });

  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();

  return new THREE.Mesh(geometry, material);
}

function enableShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

export function buildPlayerRig(textures: GameTextures): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({ color: '#1b2b42', roughness: 0.55, metalness: 0.15 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#29d2f5', roughness: 0.35, metalness: 0.4, emissive: '#0c7fa6', emissiveIntensity: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#cfd8e4', roughness: 0.72, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#d8a684', roughness: 0.68 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#f3f5f8', roughness: 0.5 });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#ffad38', roughness: 0.6 });
  const gearMat = new THREE.MeshStandardMaterial({ color: '#2c3340', roughness: 0.45, metalness: 0.65 });
  const boostCoreMat = new THREE.MeshStandardMaterial({
    color: '#ffb740',
    emissive: '#ff8a14',
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.3,
  });

  // Hip/Torso pivot
  const torso = new THREE.Group();
  torso.position.y = 1.02;
  body.add(torso);

  // Chest jacket
  // Natural tapered human torso
  const chestGeo = new THREE.SphereGeometry(1, 16, 12);
  const chest = new THREE.Mesh(chestGeo, jacketMat);
  chest.scale.set(0.29, 0.34, 0.19);
  chest.position.set(0, 0.34, 0);
  torso.add(chest);

  // Rounded shoulder transitions
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 10),
      jacketMat
    );
    shoulder.scale.set(1, 0.9, 0.9);
    shoulder.position.set(side * 0.25, 0.52, 0);
    torso.add(shoulder);
  }

  // Tactical waist belt
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.205, 0.17, 0.11, 20, 1),
    gearMat
  );
  belt.position.y = 0.04;
  torso.add(belt);

  // Shoulder cyan stripes
  const stripeGeo = new THREE.SphereGeometry(1, 12, 8);
  const stripeL = new THREE.Mesh(stripeGeo, trimMat);
  stripeL.scale.set(0.13, 0.035, 0.17);
  stripeL.position.set(-0.23, 0.57, -0.015);
  torso.add(stripeL);

  const stripeR = stripeL.clone();
  stripeR.position.x = 0.23;
  torso.add(stripeR);

  // Diegetic tactical backpack (Shield gauge + Booster thruster core!)
  const pack = makeRoundedPart(0.36, 0.44, 0.18, gearMat, 0.07);
  pack.position.set(0, 0.32, 0.21);
  torso.add(pack);

  // Diegetic Shield Integrity bar (left vertical cyan strip on pack)
  const shBackBg = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.32, 0.03),
    new THREE.MeshBasicMaterial({ color: '#0a1929' })
  );
  shBackBg.position.set(-0.09, 0.32, 0.305);
  torso.add(shBackBg);

  const shieldBackBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.3, 0.036),
    new THREE.MeshBasicMaterial({ color: '#45ecff' })
  );
  shieldBackBar.position.set(-0.09, 0.32, 0.312);
  torso.add(shieldBackBar);

  // Diegetic Fast Booster Charge bar (right vertical amber strip on pack — visually fills during 30s recovery!)
  const boBackBg = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.32, 0.03),
    new THREE.MeshBasicMaterial({ color: '#261708' })
  );
  boBackBg.position.set(0.09, 0.32, 0.305);
  torso.add(boBackBg);

  const boostFillBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, 0.3, 0.036),
    new THREE.MeshBasicMaterial({ color: '#ffb938' })
  );
  boostFillBar.position.set(0.09, 0.32, 0.312);
  torso.add(boostFillBar);

  // Twin Booster thruster nozzles & dynamic flame cones
  const boostFlames: THREE.Mesh[] = [];
  const nozzleGeo = new THREE.CylinderGeometry(0.048, 0.065, 0.14, 10);
  const flameGeo = new THREE.ConeGeometry(0.075, 0.65, 10);
  flameGeo.rotateX(Math.PI); // point backward/down
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#ffaa28',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  [-0.1, 0.1].forEach((nx) => {
    const noz = new THREE.Mesh(nozzleGeo, gearMat);
    noz.position.set(nx, 0.1, 0.24);
    noz.rotation.x = 0.55;
    torso.add(noz);

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), boostCoreMat);
    core.position.set(nx, 0.05, 0.27);
    torso.add(core);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(nx, -0.18, 0.45);
    flame.rotation.x = 0.55;
    flame.visible = false;
    torso.add(flame);
    boostFlames.push(flame);
  });

  const boostLight = new THREE.PointLight('#ff9d2e', 0, 8);
  boostLight.position.set(0, 0.2, 0.65);
  torso.add(boostLight);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const skull = makeRoundedPart(0.27, 0.29, 0.27, skinMat, 0.08);
  skull.position.y = 0.16;
  head.add(skull);

  const hair = makeRoundedPart(0.29, 0.13, 0.3, hairMat, 0.055);
  hair.position.set(0, 0.28, 0.02);
  head.add(hair);

  // Tactical visor/eyewear glint facing forward (-Z)
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.07, 0.06),
    new THREE.MeshStandardMaterial({ color: '#39e7ff', emissive: '#1bc2e6', emissiveIntensity: 0.9, roughness: 0.1, metalness: 0.8 })
  );
  visor.position.set(0, 0.18, -0.13);
  head.add(visor);

  // Right Arm (EMPTY — strictly NO gun!)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.32, 0.52, 0);
  torso.add(rightArm);

  const rUpper = makeRoundedPart(0.14, 0.32, 0.14, jacketMat, 0.055);
  rUpper.position.y = -0.15;
  rightArm.add(rUpper);

  const rForearm = makeRoundedPart(0.12, 0.28, 0.12, skinMat, 0.045);
  rForearm.position.set(0, -0.36, -0.05);
  rForearm.rotation.x = -0.6;
  rightArm.add(rForearm);

  const rFist = makeRoundedPart(0.11, 0.11, 0.11, gearMat, 0.045);
  rFist.position.set(0, -0.44, -0.18);
  rightArm.add(rFist);

  // Left Arm (carries tactical Road Mate Shield!)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.32, 0.52, 0);
  torso.add(leftArm);

  const lUpper = makeRoundedPart(0.14, 0.32, 0.14, jacketMat, 0.055);
  lUpper.position.y = -0.15;
  leftArm.add(lUpper);

  const leftForearm = new THREE.Group();
  leftForearm.position.set(0, -0.28, 0);
  leftArm.add(leftForearm);

  const lFore = makeRoundedPart(0.13, 0.28, 0.13, gearMat, 0.045);
  lFore.position.set(0, -0.12, -0.04);
  leftForearm.add(lFore);

  // Shield emitter mount on torso/front so deployment visually expands right in front of the man!
  const shieldPivot = new THREE.Group();
  shieldPivot.position.set(-0.36, 0.26, -0.18);
  torso.add(shieldPivot);

  const shieldMat = new THREE.MeshBasicMaterial({
    map: textures.shieldHex,
    color: '#6ff0ff',
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Curved cylindrical arc shield (covers front of runner cleanly!)
  const shieldGeo = new THREE.CylinderGeometry(1.05, 1.05, 1.65, 20, 1, true, Math.PI - 0.88, 1.76);
  const shieldEnergyField = new THREE.Mesh(shieldGeo, shieldMat);
  shieldEnergyField.position.set(0, 0, 0.35);
  shieldPivot.add(shieldEnergyField);

  // Crisp glowing top & bottom rim arcs sharing exact arc geometry with shieldEnergyField
  const rimGeo = new THREE.CylinderGeometry(1.055, 1.055, 0.055, 24, 1, true, Math.PI - 0.88, 1.76);
  const rimMat = new THREE.MeshBasicMaterial({
    color: '#c8fbff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const topRim = new THREE.Mesh(rimGeo, rimMat);
  topRim.position.set(0, 0.81, 0);
  shieldEnergyField.add(topRim);

  const botRim = new THREE.Mesh(rimGeo, rimMat);
  botRim.position.set(0, -0.81, 0);
  shieldEnergyField.add(botRim);

  // Subtle side emitter edge struts
  const sideGeo = new THREE.BoxGeometry(0.055, 1.66, 0.055);
  [-0.88, 0.88].forEach((ang) => {
    const strut = new THREE.Mesh(sideGeo, rimMat);
    strut.position.set(Math.sin(Math.PI + ang) * 1.055, 0, Math.cos(Math.PI + ang) * 1.055);
    shieldEnergyField.add(strut);
  });

  // Metallic projector core grip on shield face
  const shieldFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.52, 0.08),
    new THREE.MeshStandardMaterial({ color: '#1b2638', emissive: '#1cc8f0', emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.8 })
  );
  shieldFrame.position.set(0, 0, -0.66);
  shieldPivot.add(shieldFrame);

  const shieldFlashLight = new THREE.PointLight('#45efff', 0, 7);
  shieldFlashLight.position.set(0, 0.1, -0.85);
  shieldPivot.add(shieldFlashLight);

  // Articulated Legs
  const makeLeg = (xSign: number) => {
    const leg = new THREE.Group();
    leg.position.set(xSign * 0.14, 0.98, 0);
    body.add(leg);

    const thigh = makeRoundedPart(0.18, 0.48, 0.19, pantsMat, 0.055);
    thigh.position.y = -0.22;
    leg.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.46, 0);
    leg.add(knee);

    const shin = makeRoundedPart(0.15, 0.44, 0.16, pantsMat, 0.05);
    shin.position.y = -0.22;
    knee.add(shin);

    const shoe = makeRoundedPart(0.17, 0.12, 0.31, shoeMat, 0.045);
    shoe.position.set(0, -0.45, -0.06);
    knee.add(shoe);

    const sole = makeRoundedPart(0.18, 0.04, 0.32, soleMat, 0.015);
    sole.position.set(0, -0.5, -0.06);
    knee.add(sole);

    return { leg, knee };
  };

  // ROAD MATE - Hidden skateboard attached to player
  const skateboard = new THREE.Group();
  skateboard.visible = false;

  const deckMat = new THREE.MeshStandardMaterial({
    color: '#cfd8e4',
    metalness: 0.85,
    roughness: 0.25,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: '#ffd34e',
    metalness: 0.7,
    roughness: 0.25,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: '#252b35',
    metalness: 0.35,
    roughness: 0.55,
  });

  const deck = makeRoundedPart(0.48, 0.07, 1.05, deckMat, 0.035);
  skateboard.add(deck);

  const edge = makeRoundedPart(0.5, 0.025, 0.92, edgeMat, 0.012);
  edge.position.y = -0.035;
  skateboard.add(edge);

  for (const x of [-0.19, 0.19]) {
    for (const z of [-0.34, 0.34]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, 0.07, 12),
        wheelMat
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, -0.09, z);
      skateboard.add(wheel);
    }
  }

  skateboard.position.set(0, 0.12, 0.02);
  root.add(skateboard);

  const L = makeLeg(-1);
  const R = makeLeg(1);

  enableShadows(root);
  // Don't cast shadows from additive shield/flames
  shieldEnergyField.castShadow = false;
  shieldEnergyField.receiveShadow = false;
  boostFlames.forEach((f) => {
    f.castShadow = false;
    f.receiveShadow = false;
  });

  return {
    root,
    skateboard,
    body,
    torso,
    head,
    leftArm,
    leftForearm,
    rightArm,
    leftLeg: L.leg,
    leftKnee: L.knee,
    rightLeg: R.leg,
    rightKnee: R.knee,
    shieldPivot,
    shieldEnergyField,
    shieldFrame,
    shieldMat,
    shieldFlashLight,
    boostFlames,
    boostCoreMat,
    boostFillBar,
    shieldBackBar,
    boostLight,
    bodyMaterials: [jacketMat, pantsMat, skinMat, shoeMat],
  };
}

export function buildThiefRig(): ThiefRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({ color: '#c42e35', roughness: 0.62, metalness: 0.1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#22262e', roughness: 0.72 });
  const beanieMat = new THREE.MeshStandardMaterial({ color: '#14171d', roughness: 0.9 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#c69374', roughness: 0.7 });
  const duffelMat = new THREE.MeshStandardMaterial({ color: '#e6a825', roughness: 0.52, metalness: 0.18 });
  const strapMat = new THREE.MeshStandardMaterial({ color: '#2a2218', roughness: 0.8 });
  const gunMat = new THREE.MeshStandardMaterial({ color: '#2a2f3a', roughness: 0.28, metalness: 0.88 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#ff5252', emissive: '#e02424', emissiveIntensity: 0.7 });

  const torso = new THREE.Group();
  torso.position.y = 1.02;
  body.add(torso);

  // Natural curved thief torso
  const chest = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    jacketMat
  );
  chest.scale.set(0.29, 0.34, 0.19);
  chest.position.set(0, 0.34, 0);
  torso.add(chest);

  // Rounded shoulders
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 10),
      jacketMat
    );
    shoulder.position.set(side * 0.25, 0.52, 0);
    torso.add(shoulder);
  }

  const stripe = makeRoundedPart(0.51, 0.08, 0.31, accentMat, 0.035);
  stripe.position.y = 0.42;
  torso.add(stripe);

  // Slung Golden Loot Duffel Bag on Thief's back!
  const duffel = new THREE.Group();
  duffel.position.set(-0.04, 0.3, 0.25);
  duffel.rotation.z = 0.48;
  torso.add(duffel);

  const bagBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.62, 24), duffelMat);
  bagBody.rotation.z = Math.PI / 2;
  duffel.add(bagBody);

  const bagStrap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.06, 24), strapMat);
  bagStrap1.rotation.z = Math.PI / 2;
  bagStrap1.position.x = -0.18;
  duffel.add(bagStrap1);
  const bagStrap2 = bagStrap1.clone();
  bagStrap2.position.x = 0.18;
  duffel.add(bagStrap2);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const skull = makeRoundedPart(0.26, 0.28, 0.26, skinMat, 0.075);
  skull.position.y = 0.15;
  head.add(skull);

  // Dark bandit mask covering lower face
  const mask = makeRoundedPart(0.275, 0.13, 0.275, beanieMat, 0.045);
  mask.position.y = 0.09;
  head.add(mask);

  // Knit beanie
  const beanie = makeRoundedPart(0.29, 0.14, 0.29, beanieMat, 0.055);
  beanie.position.y = 0.27;
  head.add(beanie);

  const headAnchor = new THREE.Object3D();
  headAnchor.position.set(0, 0.62, 0);
  head.add(headAnchor);

  // Left arm (normal running swing)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.31, 0.5, 0);
  torso.add(leftArm);
  const lUpper = makeRoundedPart(0.14, 0.3, 0.14, jacketMat, 0.045);
  lUpper.position.y = -0.14;
  leftArm.add(lUpper);
  const lFore = makeRoundedPart(0.12, 0.28, 0.12, darkMat, 0.04);
  lFore.position.set(0, -0.34, -0.04);
  lFore.rotation.x = -0.5;
  leftArm.add(lFore);

  // Right arm (holds the GUN and swings backward when aiming!)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.31, 0.5, 0);
  torso.add(rightArm);

  const rUpper = makeRoundedPart(0.14, 0.3, 0.14, jacketMat, 0.045);
  rUpper.position.y = -0.14;
  rightArm.add(rUpper);

  const rFore = makeRoundedPart(0.12, 0.28, 0.12, darkMat, 0.04);
  rFore.position.set(0, -0.35, -0.04);
  rightArm.add(rFore);

  // Detailed Tactical Pistol/Gun held in thief's right hand (barrel points along local -Y when arm hangs, so rotating arm -PI/2 aims directly behind toward +Z player!)
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0, -0.5, 0.04);
  // Orient gun so local +Z points along arm (-Y), meaning when arm rotates -90deg X, barrel aims straight back at player!
  gunGroup.rotation.x = Math.PI / 2;
  rightArm.add(gunGroup);

  const gunGrip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.19, 0.085), darkMat);
  gunGrip.position.set(0, -0.06, -0.02);
  gunGrip.rotation.x = 0.2;
  gunGroup.add(gunGrip);

  const gunSlide = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.095, 0.36), gunMat);
  gunSlide.position.set(0, 0.05, 0.1);
  gunGroup.add(gunSlide);

  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.18, 8), gunMat);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.05, 0.3);
  gunGroup.add(gunBarrel);

  // Fiery Muzzle Flash burst cone
  const flashGeo = new THREE.ConeGeometry(0.24, 0.78, 8);
  flashGeo.rotateX(Math.PI / 2);
  const muzzleFlash = new THREE.Mesh(
    flashGeo,
    new THREE.MeshBasicMaterial({
      color: '#ffcf5c',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  muzzleFlash.position.set(0, 0.05, 0.68);
  muzzleFlash.visible = false;
  gunGroup.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight('#ff9a2e', 0, 14);
  muzzleLight.position.set(0, 0.05, 0.54);
  gunGroup.add(muzzleLight);

  // Dummy laserLine kept on rig interface (actual beam rendered cleanly in world space by engine!)
  const laserMat = new THREE.MeshBasicMaterial({
    color: '#ff2b2b',
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserLine = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 6), laserMat);
  laserLine.visible = false;

  // Articulated legs
  const makeLeg = (xSign: number) => {
    const leg = new THREE.Group();
    leg.position.set(xSign * 0.14, 0.98, 0);
    body.add(leg);

    const thigh = makeRoundedPart(0.18, 0.48, 0.19, darkMat, 0.055);
    thigh.position.y = -0.22;
    leg.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.46, 0);
    leg.add(knee);

    const shin = makeRoundedPart(0.15, 0.44, 0.16, darkMat, 0.05);
    shin.position.y = -0.22;
    knee.add(shin);

    const shoe = makeRoundedPart(0.17, 0.12, 0.3, jacketMat, 0.055);
    shoe.position.set(0, -0.45, -0.06);
    knee.add(shoe);

    return { leg, knee };
  };

  const L = makeLeg(-1);
  const R = makeLeg(1);

  enableShadows(root);
  muzzleFlash.castShadow = false;
  laserLine.castShadow = false;

  return {
    root,
    body,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg: L.leg,
    leftKnee: L.knee,
    rightLeg: R.leg,
    rightKnee: R.knee,
    duffel,
    gunGroup,
    muzzleFlash,
    muzzleLight,
    laserLine,
    laserMat,
    headAnchor,
  };
}

export function buildBarricade(textures: GameTextures): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: '#39404b', roughness: 0.55, metalness: 0.6 });
  const boardMat = new THREE.MeshStandardMaterial({ map: textures.hazard, roughness: 0.55 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: '#ff7a1f', emissive: '#ff5200', emissiveIntensity: 1.4 });

  // Jumpable road barricade (~1.05m tall, ~2.6m wide)
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.48, 0.16), boardMat);
  board.position.y = 0.72;
  g.add(board);

  [-1.02, 1.02].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.96, 0.14), metalMat);
    leg.position.set(lx, 0.48, 0);
    g.add(leg);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.64), metalMat);
    foot.position.set(lx, 0.04, 0);
    g.add(foot);

    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 8), beaconMat);
    light.position.set(lx, 1.01, 0);
    g.add(light);
  });

  enableShadows(g);
  return g;
}

export function buildCar(colorHex: string, isVan = false): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.34, metalness: 0.52 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1b2738', roughness: 0.15, metalness: 0.8 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#181a1f', roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#c4cad4', roughness: 0.3, metalness: 0.8 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#ff3434', emissive: '#e01616', emissiveIntensity: 1.5 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#fff3cf', emissive: '#ffd782', emissiveIntensity: 0.9 });

  if (isVan) {
    const hull = makeRoundedPart(2.1, 1.65, 4.6, bodyMat, 0.22);
    hull.position.y = 1.15;
    g.add(hull);
    const wind = makeRoundedPart(1.92, 0.62, 0.9, glassMat, 0.10);
    wind.position.set(0, 1.55, -1.78);
    g.add(wind);
    const rearGlass = makeRoundedPart(1.6, 0.52, 0.08, glassMat, 0.07);
    rearGlass.position.set(0, 1.52, 2.29);
    g.add(rearGlass);
  } else {
    const base = makeRoundedPart(1.96, 0.66, 4.35, bodyMat, 0.16);
    base.position.y = 0.66;
    g.add(base);
    const cabin = makeRoundedPart(1.74, 0.62, 2.25, bodyMat, 0.16);
    cabin.position.set(0, 1.24, 0.18);
    g.add(cabin);
    const glass = makeRoundedPart(1.78, 0.46, 2.02, glassMat, 0.09);
    glass.position.set(0, 1.24, 0.18);
    g.add(glass);
  }

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 24, 1);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 24, 1);
  rimGeo.rotateZ(Math.PI / 2);

  [
    [-0.95, 0.36, -1.35],
    [0.95, 0.36, -1.35],
    [-0.95, 0.36, 1.35],
    [0.95, 0.36, 1.35],
  ].forEach(([wx, wy, wz]) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, wy, wz);
    g.add(w);
    const r = new THREE.Mesh(rimGeo, rimMat);
    r.position.set(wx, wy, wz);
    g.add(r);
  });

  // Glowing tail lights facing the runner (+Z)!
  [-0.68, 0.68].forEach((tx) => {
    const tl = makeRoundedPart(0.36, 0.16, 0.08, tailMat, 0.035);
    tl.position.set(tx, isVan ? 0.78 : 0.74, isVan ? 2.3 : 2.18);
    g.add(tl);

    const hl = makeRoundedPart(0.34, 0.16, 0.08, headMat, 0.035);
    hl.position.set(tx, isVan ? 0.78 : 0.7, isVan ? -2.3 : -2.18);
    g.add(hl);
  });

  // Roof taxi sign for yellow cars
  if (colorHex.toLowerCase() === '#e6a825') {
    const signMat = new THREE.MeshStandardMaterial({
      color: '#fff3d1',
      emissive: '#ffcf5c',
      emissiveIntensity: 0.7
    });
    const sign = makeRoundedPart(0.65, 0.18, 0.26, signMat, 0.055);
    sign.position.set(0, 1.62, 0.18);
    g.add(sign);
  }

  enableShadows(g);
  return g;
}

export function buildShieldPickup(): THREE.Group {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.46, 0),
    new THREE.MeshStandardMaterial({
      color: '#4deeff',
      emissive: '#10c8e8',
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.9,
      roughness: 0.15,
      metalness: 0.5,
    })
  );
  g.add(outer);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.055, 8, 24),
    new THREE.MeshBasicMaterial({ color: '#9cf7ff' })
  );
  g.add(ring);
  return g;
}

export function buildSkateboardGiftBox(): THREE.Group {
  const g = new THREE.Group();

  const silver = new THREE.MeshStandardMaterial({
    color: '#aebbc8',
    metalness: 0.9,
    roughness: 0.22,
  });

  const gold = new THREE.MeshStandardMaterial({
    color: '#ffd34e',
    emissive: '#ffb800',
    emissiveIntensity: 1.3,
    metalness: 0.65,
    roughness: 0.2,
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.7, 0.75),
    silver
  );
  g.add(body);

  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.16, 0.85),
    silver
  );
  lid.position.y = 0.43;
  g.add(lid);

  const ribbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.88, 0.87),
    gold
  );
  g.add(ribbon);

  const topRibbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.97, 0.14, 0.16),
    gold
  );
  topRibbon.position.y = 0.53;
  g.add(topRibbon);

  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.035, 8, 28),
    new THREE.MeshBasicMaterial({ color: '#ffe477' })
  );
  glow.rotation.x = Math.PI / 2;
  glow.position.y = -0.38;
  g.add(glow);

  return g;
}

export function buildCoinPickup(): THREE.Group {
  const g = new THREE.Group();

  const gold = new THREE.MeshStandardMaterial({
    color: '#ffd700',
    emissive: '#ffb800',
    emissiveIntensity: 1.1,
    metalness: 0.85,
    roughness: 0.2,
  });

  const coin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.13, 32),
    gold
  );
  coin.rotation.x = Math.PI / 2;
  g.add(coin);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.035, 8, 32),
    new THREE.MeshBasicMaterial({ color: '#fff2a6' })
  );
  ring.position.z = 0.075;
  g.add(ring);

  return g;
}
