import * as THREE from 'three';

/**
 * Generates a subtle procedural bark albedo + roughness feel using CanvasTexture
 * so the Hero Oak Tree starter looks organic right out of the box with zero external files.
 */
function makeBarkAlbedoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5c4636';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 160; i++) {
    const x = (i * 19) % 256;
    const w = 2 + (i % 5);
    const shade = i % 3 === 0 ? '#423125' : i % 3 === 1 ? '#6e5642' : '#4f3b2c';
    ctx.fillStyle = shade;
    ctx.globalAlpha = 0.45 + (i % 4) * 0.1;
    ctx.fillRect(x, 0, w, 256);
  }
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#2d4a2b';
  ctx.fillRect(0, 195, 256, 61);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds a grounded multi-part procedural Hero Oak Tree (static non-rigged) so users
 * can test Extrude, bark sculpting, and Subdivide → Normal Map baking right away.
 */
export function buildSculptStarterHeroTree(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'HeroOakTree';

  const barkTex = makeBarkAlbedoTexture();
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: barkTex,
    roughness: 0.9,
    metalness: 0.02,
  });

  const mossMat = new THREE.MeshStandardMaterial({
    color: 0x3b6b3a,
    roughness: 0.92,
    metalness: 0.0,
  });

  const foliageDeepMat = new THREE.MeshStandardMaterial({
    color: 0x2f6841,
    roughness: 0.72,
    metalness: 0.0,
  });
  const foliageSunMat = new THREE.MeshStandardMaterial({
    color: 0x4f8e4d,
    roughness: 0.64,
    metalness: 0.02,
  });

  // 1. Primary silhouette: tapered fluted trunk (high segment density for clean carving & Extrude)
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.48, 2.35, 28, 18, false);
  const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const y = tPos.getY(i);
    const z = tPos.getZ(i);
    const ang = Math.atan2(z, x);
    const hNorm = (y + 1.175) / 2.35;
    const flute = 1 + Math.sin(ang * 5) * (0.14 * (1 - hNorm)) + Math.sin(y * 3.1 + ang * 2) * 0.04;
    const flare = hNorm < 0.25 ? 1 + (0.25 - hNorm) * 1.45 : 1;
    tPos.setX(i, x * flute * flare + Math.sin(hNorm * Math.PI) * 0.07);
    tPos.setZ(i, z * flute * flare);
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.name = 'TreeTrunk';
  trunk.position.y = 1.175;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // 2. Secondary forked boughs
  const branchSpecs = [
    { pos: [-0.28, 1.95, 0.14], rot: [0.22, 0.4, 0.72], rTop: 0.09, rBot: 0.18, h: 1.05 },
    { pos: [0.32, 1.88, -0.1], rot: [-0.15, -0.35, -0.68], rTop: 0.08, rBot: 0.16, h: 0.98 },
    { pos: [0.05, 2.02, 0.3], rot: [0.62, 0.12, -0.1], rTop: 0.07, rBot: 0.14, h: 0.88 },
  ];
  branchSpecs.forEach((b, idx) => {
    const bGeo = new THREE.CylinderGeometry(b.rTop, b.rBot, b.h, 16, 10);
    const bMesh = new THREE.Mesh(bGeo, barkMat);
    bMesh.name = `TreeBranch_${idx + 1}`;
    bMesh.position.set(b.pos[0], b.pos[1], b.pos[2]);
    bMesh.rotation.set(b.rot[0], b.rot[1], b.rot[2]);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    group.add(bMesh);
  });

  // 3. Root collar moss pillow (accent detail)
  const mossGeo = new THREE.SphereGeometry(0.56, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  mossGeo.scale(1.18, 0.32, 1.12);
  const moss = new THREE.Mesh(mossGeo, mossMat);
  moss.name = 'RootMoss';
  moss.position.y = 0.01;
  moss.receiveShadow = true;
  group.add(moss);

  // 4. Sculptable layered canopy clusters
  const crownSpecs = [
    { pos: [0, 2.75, 0], r: 0.96, sx: 1.18, sy: 0.86, sz: 1.1, mat: foliageDeepMat },
    { pos: [-0.62, 2.48, 0.28], r: 0.68, sx: 1.12, sy: 0.84, sz: 1.0, mat: foliageSunMat },
    { pos: [0.68, 2.42, -0.22], r: 0.64, sx: 1.08, sy: 0.82, sz: 1.05, mat: foliageSunMat },
    { pos: [0.16, 3.05, -0.18], r: 0.62, sx: 1.05, sy: 0.8, sz: 1.0, mat: foliageSunMat },
    { pos: [0.12, 2.42, 0.62], r: 0.56, sx: 1.0, sy: 0.78, sz: 0.95, mat: foliageDeepMat },
  ];
  crownSpecs.forEach((c, idx) => {
    const cGeo = new THREE.SphereGeometry(c.r, 22, 16);
    cGeo.scale(c.sx, c.sy, c.sz);
    const cMesh = new THREE.Mesh(cGeo, c.mat);
    cMesh.name = `CanopyCluster_${idx + 1}`;
    cMesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
    cMesh.castShadow = true;
    cMesh.receiveShadow = true;
    group.add(cMesh);
  });

  return group;
}

/**
 * Builds a grounded multi-part Mossy Boulder prop starter (static non-rigged) ideal for
 * extruding rock ledges, carving crevices, and baking crisp normal-map detail.
 */
export function buildSculptStarterBoulder(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'MossyBoulder';

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7c8287,
    roughness: 0.88,
    metalness: 0.04,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x5c636a,
    roughness: 0.78,
    metalness: 0.08,
  });
  const mossMat = new THREE.MeshStandardMaterial({
    color: 0x4b7f48,
    roughness: 0.94,
    metalness: 0.0,
  });

  const mainGeo = new THREE.IcosahedronGeometry(0.95, 4);
  const mPos = mainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < mPos.count; i++) {
    const x = mPos.getX(i);
    const y = mPos.getY(i);
    const z = mPos.getZ(i);
    const bump = 1 + Math.sin(x * 3.2) * 0.09 + Math.cos(z * 2.9) * 0.08 + Math.sin(y * 4.1) * 0.06;
    mPos.setXYZ(i, x * bump * 1.15, Math.max(-0.56, y * bump * 0.78), z * bump * 0.96);
  }
  mainGeo.computeVertexNormals();
  const mainMesh = new THREE.Mesh(mainGeo, stoneMat);
  mainMesh.name = 'MainBoulder';
  mainMesh.position.y = 0.44;
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  group.add(mainMesh);

  const sideGeo = new THREE.IcosahedronGeometry(0.48, 3);
  sideGeo.scale(1.22, 0.7, 0.95);
  const sideMesh = new THREE.Mesh(sideGeo, slateMat);
  sideMesh.name = 'SideStone';
  sideMesh.position.set(0.76, 0.24, 0.34);
  sideMesh.castShadow = true;
  sideMesh.receiveShadow = true;
  group.add(sideMesh);

  const mossGeo = new THREE.SphereGeometry(0.58, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48);
  mossGeo.scale(1.12, 0.22, 0.95);
  const mossMesh = new THREE.Mesh(mossGeo, mossMat);
  mossMesh.name = 'BoulderMossCap';
  mossMesh.position.set(-0.08, 0.96, 0.02);
  mossMesh.castShadow = true;
  mossMesh.receiveShadow = true;
  group.add(mossMesh);

  return group;
}
