import * as THREE from 'three';

/** Operational paint is an annotation of the same versioned rules used by the
 * controller. Paint never becomes a physical collision object. Barricades are
 * placed wholly inside the authored keepout volume. No external assets required.
 */
const UP = new THREE.Vector3(0, 1, 0);
const COLOR = { paint: 0xe2c56d, white: 0xe6e4cf, dark: 0x303a3d, orange: 0xc97c3f };

function geometry(view, key, factory) {
  const pool = view.materials.geometries;
  if (!pool.has(key)) pool.set(key, factory());
  return pool.get(key);
}
function material(view, key, parameters) {
  const pool = view.materials.materials;
  if (!pool.has(key)) pool.set(key, new THREE.MeshStandardMaterial(parameters));
  return pool.get(key);
}
function paintMaterial(view, color, opacity = .88) {
  return material(view, `operation-paint:${color}:${opacity}`, {
    color, roughness: .9, metalness: 0, transparent: opacity < 1, opacity,
    depthWrite: opacity >= 1, side: THREE.DoubleSide,
  });
}

/** A single mesh per paint colour, irrespective of hatch/stripe count. */
function paintBatch(view, parent, pieces, color) {
  if (!pieces.length) return;
  const unit = geometry(view, 'operation-unit-box', () => new THREE.BoxGeometry(1, 1, 1));
  const mesh = new THREE.InstancedMesh(unit, paintMaterial(view, color), pieces.length);
  const q = new THREE.Quaternion(), m = new THREE.Matrix4();
  pieces.forEach((piece, i) => {
    q.setFromAxisAngle(UP, piece.angle || 0);
    m.compose(new THREE.Vector3(piece.x, .036, piece.z), q,
      new THREE.Vector3(piece.width, .004, piece.depth));
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingBox(); mesh.computeBoundingSphere();
  mesh.userData.operationalPaint = true;
  parent.add(mesh);
}

function signMaterial(view, title, detail, keepout = false) {
  const key = `operation-sign:${title}:${detail}:${keepout}`;
  if (view.materials.materials.has(key)) return view.materials.materials.get(key);
  if (typeof document === 'undefined') return paintMaterial(view, COLOR.paint);
  const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = keepout ? '#d9b85e' : '#334b57'; ctx.fillRect(0, 0, 768, 256);
  ctx.strokeStyle = keepout ? '#2c383d' : '#dce4df'; ctx.lineWidth = 7; ctx.strokeRect(12, 12, 744, 232);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = keepout ? '#26343c' : '#f1eee1';
  ctx.font = '600 78px "PingFang SC","Microsoft YaHei",Arial,sans-serif';
  ctx.fillText(title, 384, 104, 696);
  ctx.font = '500 37px "PingFang SC","Microsoft YaHei",Arial,sans-serif';
  ctx.fillText(detail, 384, 190, 696);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4; view.materials.textures?.push(texture);
  return material(view, key, { map: texture, roughness: .86, metalness: .02, side: THREE.DoubleSide });
}

function sign(view, parent, title, detail, x, y, z, width, height, keepout, floor) {
  const plane = geometry(view, `operation-sign-plane:${width}:${height}`, () => new THREE.PlaneGeometry(width, height));
  const mesh = new THREE.Mesh(plane, signMaterial(view, title, detail, keepout));
  mesh.position.set(x, y, z); if (floor) mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true; parent.add(mesh); return mesh;
}

function outline(zone) {
  const [x, z] = zone.center, [sx, sz] = zone.size, width = .065;
  return [-1, 1].flatMap(side => [
    { x: x + side * (sx / 2 - width / 2), z, width, depth: sz },
    { x, z: z + side * (sz / 2 - width / 2), width: sx, depth: width },
  ]);
}

/** Clipped hatch segments are computed analytically in the rectangle; no
 * stripes protrude into traversable space or imply extra collision geometry.
 */
export function keepoutHatch(zone, gap = .52) {
  const [cx, cz] = zone.center, [sx, sz] = zone.size, hx = sx / 2 - .12, hz = sz / 2 - .12;
  const segments = [];
  for (let c = -hx - hz; c <= hx + hz; c += gap) {
    const start = Math.max(-hx, -hz - c), end = Math.min(hx, hz - c);
    if (end - start < .12) continue;
    // z = x + c. A small inset includes the finite line thickness at its ends.
    const a = start + .04, b = end - .04;
    segments.push({ x: cx + (a + b) / 2, z: cz + (a + b) / 2 + c,
      width: (b - a) * Math.SQRT2, depth: .065, angle: -Math.PI / 4 });
  }
  return segments;
}

export function buildOperationalLayers(view, world) {
  if (!world.operations?.zones?.length) return null;
  const group = new THREE.Group(); group.name = 'industrial-operating-rules';
  const zoneObjects = new Map(), volumes = new Map();
  for (const zone of world.operations.zones) {
    const parent = new THREE.Group(); parent.name = 'operational-zone-' + zone.id;
    parent.userData.entity = { kind: 'operation', id: zone.id, name: zone.name, zone };
    group.add(parent); zoneObjects.set(zone.id, parent);
    const [x, z] = zone.center, [sx, sz] = zone.size;
    const keepout = zone.kind === 'keepout';
    const tint = new THREE.Mesh(geometry(view, `operation-plane:${sx}:${sz}`, () => new THREE.PlaneGeometry(sx, sz)),
      paintMaterial(view, keepout ? COLOR.orange : 0x9ab0b6, keepout ? .11 : .045));
    tint.rotation.x = -Math.PI / 2; tint.position.set(x, .031, z); parent.add(tint);
    paintBatch(view, parent, outline(zone).concat(keepout ? keepoutHatch(zone) : []), COLOR.paint);
    if (!keepout) {
      const width = Math.min(2.4, sx - .35), height = Math.min(.8, sz - .3);
      sign(view, parent, `${zone.speedLimit.toFixed(2)} m/s`, '作业限速 · 全高度', x, .044, z, width, height, false, true);
      // Painted approach markings have no blocking volume. Their data-bound
      // placement makes the controlled crossing readable at an on-site scale.
      if (zone.id === 'CROSSING') {
        const crossing = [];
        for (const side of [-1, 1]) for (let i = 0; i < 4; i++)
          crossing.push({ x: x + side * Math.min(sx * .29, 9) + (i - 1.5) * .42,
            z, width: .22, depth: Math.max(.25, sz - .45) });
        paintBatch(view, parent, crossing, COLOR.white);
      }
    } else {
      sign(view, parent, '检修禁入', '全高度规则 · 非实体墙', x, .044, z,
        Math.min(2.2, sx - .5), Math.min(.7, sz - .5), true, true);
      const edgeGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, world.height, sz));
      const volume = new THREE.LineSegments(edgeGeometry,
        new THREE.LineDashedMaterial({ color: COLOR.paint, dashSize: .18, gapSize: .12, transparent: true, opacity: .72 }));
      volume.position.set(x, world.height / 2, z); volume.computeLineDistances();
      volume.visible = false; parent.add(volume); volumes.set(zone.id, volume);
    }
    view.hitObjects?.push(parent);
  }
  view.content.add(group);
  return { group, zoneObjects, volumes,
    setVisible(value) { group.visible = Boolean(value); },
    highlight(id, showVolume) { for (const [key, volume] of volumes) volume.visible = Boolean(showVolume && key === id); },
  };
}

/** Visible barricades fit the keepout footprint. The planner reserves the
 * entire height; a low physical barricade is not the collision envelope itself.
 */
export function buildIndustrialKeepout(view, obstacle, parent) {
  if (obstacle.type !== 'keepout') return false;
  const { x, z, sx, sz } = obstacle;
  const group = new THREE.Group(); group.name = 'maintenance-barricade'; parent.add(group);
  const r = Math.min(.13, sx / 8, sz / 8), coneHeight = .49;
  const cone = geometry(view, 'operation-cone', () => new THREE.CylinderGeometry(.025, r, coneHeight, 20));
  const band = geometry(view, 'operation-cone-band', () => new THREE.CylinderGeometry(.055, .076, .10, 20));
  for (const dx of [-sx / 2 + .23, sx / 2 - .23]) for (const dz of [-sz / 2 + .23, sz / 2 - .23]) {
    const body = new THREE.Mesh(cone, paintMaterial(view, COLOR.orange, 1));
    body.position.set(x + dx, .285, z + dz); body.castShadow = true; group.add(body);
    const stripe = new THREE.Mesh(band, paintMaterial(view, COLOR.white, 1));
    stripe.position.set(x + dx, .34, z + dz); stripe.castShadow = true; group.add(stripe);
    view.box(group, x + dx, .025, z + dz, .31, .05, .31, COLOR.dark, .015);
  }
  const railWidth = Math.min(1.9, sx - .6), railZ = z + sz / 2 - .27;
  for (const side of [-1, 1]) {
    const postX = x + side * railWidth * .40;
    view.box(group, postX, .36, railZ, .055, .72, .055, 0x8d9a9e, .008, .6);
    view.box(group, postX, .026, railZ, .23, .052, .42, COLOR.dark, .015);
  }
  view.box(group, x, .63, railZ, railWidth, .29, .055, COLOR.paint, .012);
  sign(view, group, '检修中 · 禁止通行', 'MAINTENANCE / KEEP OUT', x, .63, railZ + .029,
    railWidth - .05, .25, true, false);
  return true;
}

export function operationalSelection(world, id) {
  const zone = world.operations?.zones.find(zone => zone.id === id);
  if (!zone) return null;
  const [x, z] = zone.center, [sx, sz] = zone.size;
  const obstacle = world.obstacles.find(obstacle => obstacle.operationalKeepout && obstacle.id === id);
  return {
    name: zone.name, position: [x, 0, z], size: [sx, 0, sz],
    reference: '规则区域地面中心 / X–Z 覆盖范围',
    source: `${world.operations.basis} ${zone.kind === 'keepout' ? '禁入体积参与路径与包络检查，锥桶只表示边界。' : '限速参与控制器约束；地面标线本身不构成障碍。'}`,
    operation: { id, kind: zone.kind, speedLimit: zone.speedLimit ?? null,
      profile: world.operations.profile, appliesTo: '设备参考点的地面投影；全高度', researchOnly: true },
    bounds: { min: [x - sx / 2, .03, z - sz / 2], max: [x + sx / 2, .04, z + sz / 2] },
    planningBounds: obstacle ? { center: [x, obstacle.h / 2, z], size: [sx, obstacle.h, sz],
      min: [x - sx / 2, 0, z - sz / 2], max: [x + sx / 2, obstacle.h, z + sz / 2] } : null,
  };
}
