// Scène 3D : tapis de poker, dés physiques (cannon-es), croupier.
import * as THREE from 'three';
import * as CANNON from '../vendor/cannon-es.js';
import { Croupier } from './croupier.js';
import { sfx } from './audio.js';

const DIE = 0.9;                 // taille d'un dé
const TABLE = { w: 5.4, d: 7.6 }; // tapis (x, z)

// Faces des dés : ordre des groupes BoxGeometry = +x, -x, +y, -y, +z, -z.
// Faces opposées = 7.
const FACE_VALUES = [1, 6, 2, 5, 3, 4];
const FACE_NORMALS = [
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
];

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0a10);
    this.scene.fog = new THREE.Fog(0x0b0a10, 14, 30);

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    this.camTarget = new THREE.Vector3(0, 0.4, -0.9);

    this._buildLights();
    this._buildTable();
    this._buildPhysics();
    this._buildDice();

    this.croupier = new Croupier();
    this.croupier.group.position.set(0, 0.1, -TABLE.d / 2 - 1.3);
    this.scene.add(this.croupier.group);

    this.mode = 'idle';      // idle | holding | rolling | settled
    this.holdEnergy = 0;
    this.timer = new THREE.Timer();
    this._resize();
    window.addEventListener('resize', () => this._resize());
    this.renderer.setAnimationLoop(() => this._tick());
  }

  // ---------- construction ----------
  _buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff2dd, 0x1a1020, 0.55));
    const key = new THREE.SpotLight(0xfff0d0, 120, 30, Math.PI / 4.2, 0.5, 1.6);
    key.position.set(1.5, 11, 3);
    key.target.position.set(0, 0, -0.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0004;
    key.shadow.camera.near = 4; key.shadow.camera.far = 20;
    this.scene.add(key, key.target);
    const rim = new THREE.PointLight(0x66aaff, 14, 14);
    rim.position.set(-3, 4, -6);
    this.scene.add(rim);
    const warm = new THREE.PointLight(0xff8844, 8, 12);
    warm.position.set(3.5, 3, -5);
    this.scene.add(warm);
  }

  _buildTable() {
    // Feutrine
    const tex = new THREE.CanvasTexture(makeFeltCanvas());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const felt = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE.w, TABLE.d),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 })
    );
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    this.scene.add(felt);

    // Bordure en bois capitonnée
    const outer = roundedRectShape(TABLE.w + 1.1, TABLE.d + 1.1, 0.9);
    const inner = roundedRectShape(TABLE.w, TABLE.d, 0.4);
    outer.holes.push(inner);
    const railGeo = new THREE.ExtrudeGeometry(outer, { depth: 0.38, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 4, curveSegments: 16 });
    railGeo.rotateX(-Math.PI / 2);
    const rail = new THREE.Mesh(railGeo, new THREE.MeshStandardMaterial({ color: 0x3a160c, roughness: 0.35, metalness: 0.1 }));
    rail.position.y = -0.02;
    rail.castShadow = true; rail.receiveShadow = true;
    this.scene.add(rail);

    // Pied / socle sombre
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE.w + 1.6, 1.5, TABLE.d + 1.6),
      new THREE.MeshStandardMaterial({ color: 0x140806, roughness: 0.8 })
    );
    base.position.y = -0.8;
    this.scene.add(base);

    // Sol
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x1a0f14, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.55;
    this.scene.add(floor);

    // Jetons décoratifs
    const chipColors = [0xd02030, 0x2050d0, 0xf0f0f0, 0x101010, 0x20a040];
    for (let s = 0; s < 3; s++) {
      const n = 3 + Math.floor(Math.random() * 6);
      const x = TABLE.w / 2 - 0.55, z = -TABLE.d / 2 + 0.7 + s * 0.75;
      for (let i = 0; i < n; i++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.09, 24), chipMaterial(chipColors[(s + i) % chipColors.length]));
        c.position.set(x + (Math.random() - 0.5) * 0.04, 0.045 + i * 0.092, z);
        c.rotation.y = Math.random() * 6;
        c.castShadow = true;
        this.scene.add(c);
      }
    }
  }

  _buildPhysics() {
    const w = this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -32, 0) });
    w.allowSleep = true;
    w.broadphase = new CANNON.NaiveBroadphase();
    w.solver.iterations = 14;
    this.matDice = new CANNON.Material('dice');
    const matFloor = new CANNON.Material('floor');
    const matWall = new CANNON.Material('wall');
    w.addContactMaterial(new CANNON.ContactMaterial(this.matDice, matFloor, { friction: 0.32, restitution: 0.42 }));
    w.addContactMaterial(new CANNON.ContactMaterial(this.matDice, matWall, { friction: 0.05, restitution: 0.7 }));
    w.addContactMaterial(new CANNON.ContactMaterial(this.matDice, this.matDice, { friction: 0.1, restitution: 0.5 }));

    const floor = new CANNON.Body({ mass: 0, material: matFloor, shape: new CANNON.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    w.addBody(floor);

    const hw = TABLE.w / 2, hd = TABLE.d / 2;
    const wall = (x, z, ry) => {
      const b = new CANNON.Body({ mass: 0, material: matWall, shape: new CANNON.Plane() });
      b.position.set(x, 0, z);
      b.quaternion.setFromEuler(0, ry, 0);
      w.addBody(b);
    };
    wall(-hw, 0, Math.PI / 2);   // gauche, normale +x
    wall(hw, 0, -Math.PI / 2);   // droite
    wall(0, -hd, 0);             // fond, normale +z
    wall(0, hd, Math.PI);        // devant
    const ceil = new CANNON.Body({ mass: 0, material: matWall, shape: new CANNON.Plane() });
    ceil.position.set(0, 9, 0);
    ceil.quaternion.setFromEuler(Math.PI / 2, 0, 0);
    w.addBody(ceil);
  }

  _buildDice() {
    const geo = roundedBoxGeometry(DIE, 0.14, 6);
    const mats = FACE_VALUES.map((v) => {
      const t = new THREE.CanvasTexture(makeFaceCanvas(v));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.28, metalness: 0.0, emissive: 0x000000 });
    });
    this.dice = [];
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(geo, mats.map((m) => m.clone()));
      mesh.castShadow = true;
      this.scene.add(mesh);
      const body = new CANNON.Body({
        mass: 1, material: this.matDice,
        shape: new CANNON.Box(new CANNON.Vec3(DIE / 2, DIE / 2, DIE / 2)),
        sleepSpeedLimit: 0.18, sleepTimeLimit: 0.35,
        linearDamping: 0.08, angularDamping: 0.12,
      });
      body.addEventListener('collide', (e) => {
        if (this.mode !== 'rolling') return;
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (v > 1.2) sfx.clack(Math.min(1, v / 14));
      });
      this.world.addBody(body);
      this.dice.push({ mesh, body });
    }
    this._parkDice();
  }

  _parkDice() {
    this.dice.forEach((d, i) => {
      d.body.position.set(i ? 0.7 : -0.7, DIE / 2, 1.2);
      d.body.quaternion.setFromEuler(0, i ? 0.4 : -0.3, 0);
      d.body.velocity.setZero(); d.body.angularVelocity.setZero();
      d.body.sleep();
      d.mesh.position.copy(d.body.position);
      d.mesh.quaternion.copy(d.body.quaternion);
    });
  }

  // ---------- API ----------
  /** Le joueur commence à secouer : les dés sont « dans la main ». */
  startHold() {
    if (this.mode === 'rolling') return;
    this.mode = 'holding';
    this.holdEnergy = 0;
    this._highlight(false);
    this.croupier.lookAt(null);
  }

  /** intensité 0..1 reçue pendant la secousse */
  feedHold(intensity) {
    if (this.mode !== 'holding') return;
    this.holdEnergy = Math.min(3, this.holdEnergy + intensity * 0.12);
    if (intensity > 0.25 && Math.random() < 0.35) sfx.rattle(intensity);
  }

  cancelHold() {
    if (this.mode === 'holding') { this.mode = 'idle'; this._parkDice(); }
  }

  /** Lâche les dés. Résout avec [a, b]. */
  throwDice() {
    return new Promise((resolve) => {
      const power = 0.75 + Math.min(1, this.holdEnergy / 2) * 0.6;
      this.mode = 'rolling';
      this._resolve = resolve;
      this._rollTime = 0;
      this._stillTime = 0;
      this._nudges = 0;
      this.dice.forEach((d, i) => {
        const b = d.body;
        b.wakeUp();
        b.position.set((i ? 0.55 : -0.55) + rnd(0.3), 2.4 + rnd(0.4), TABLE.d / 2 - 0.9);
        b.quaternion.setFromEuler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
        b.velocity.set(rnd(3) - (i ? 1 : -1) * 0.6, 2 + Math.random() * 3, -(11 + Math.random() * 6) * power);
        b.angularVelocity.set(rnd(25) * power, rnd(25) * power, rnd(25) * power);
      });
      this.croupier.lookAt(this.dice[0].mesh);
      sfx.whoosh();
    });
  }

  _readDie(d) {
    const q = d.mesh.quaternion;
    let best = -2, val = 1;
    FACE_NORMALS.forEach((n, i) => {
      const y = n.clone().applyQuaternion(q).y;
      if (y > best) { best = y; val = FACE_VALUES[i]; }
    });
    return { val, up: best };
  }

  _highlight(on) {
    this.dice.forEach((d) => d.mesh.material.forEach((m) => m.emissive.setHex(on ? 0x332200 : 0x000000)));
  }

  // ---------- boucle ----------
  _tick() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 1 / 20);
    const t = this.timer.getElapsed();

    if (this.mode === 'holding') {
      // Dés tenus au-dessus du tapis, qui s'agitent selon l'énergie
      const shake = 0.05 + this.holdEnergy * 0.18;
      this.dice.forEach((d, i) => {
        d.mesh.position.set((i ? 0.55 : -0.55) + Math.sin(t * 31 + i) * shake, 2.3 + Math.sin(t * 23 + i * 2) * shake, TABLE.d / 2 - 1.1 + Math.cos(t * 27 + i) * shake);
        d.mesh.rotation.x += dt * (3 + this.holdEnergy * 14);
        d.mesh.rotation.y += dt * (2 + this.holdEnergy * 11);
      });
    } else if (this.mode === 'rolling') {
      this.world.step(1 / 120, dt, 8);
      this.dice.forEach((d) => { d.mesh.position.copy(d.body.position); d.mesh.quaternion.copy(d.body.quaternion); });
      this._rollTime += dt;
      const still = this.dice.every((d) => d.body.velocity.length() < 0.12 && d.body.angularVelocity.length() < 0.2);
      this._stillTime = still ? this._stillTime + dt : 0;
      if (this._stillTime > 0.35 || this._rollTime > 7) {
        const reads = this.dice.map((d) => this._readDie(d));
        const cocked = reads.findIndex((r) => r.up < 0.93);
        if (cocked >= 0 && this._nudges < 4) {
          // dé cassé (appuyé contre un bord) : petite pichenette
          this._nudges++;
          const b = this.dice[cocked].body;
          b.wakeUp();
          b.velocity.set(rnd(2), 4, rnd(2));
          b.angularVelocity.set(rnd(8), rnd(8), rnd(8));
          this._stillTime = 0;
        } else {
          this.mode = 'settled';
          this._highlight(true);
          const res = reads.map((r) => r.val);
          const r = this._resolve; this._resolve = null;
          r && r(res);
        }
      }
    }

    this.croupier.update(dt, t, this.camera);

    // Légère respiration de la caméra
    this.camera.position.x = this.camBase.x + Math.sin(t * 0.3) * 0.08;
    this.camera.position.y = this.camBase.y + Math.sin(t * 0.4) * 0.05;
    this.camera.lookAt(this.camTarget);
    this.renderer.render(this.scene, this.camera);
  }

  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // On cadre pour que la largeur du tapis + le croupier tiennent en portrait.
    const portrait = aspect < 1;
    this.camera.fov = portrait ? THREE.MathUtils.clamp(50 / Math.max(aspect, 0.42) * 0.62, 50, 72) : 45;
    this.camBase = portrait ? new THREE.Vector3(0, 10.2, 7.4) : new THREE.Vector3(0, 8.2, 8.4);
    this.camera.position.copy(this.camBase);
    this.camera.updateProjectionMatrix();
  }
}

// ---------- helpers ----------
function rnd(a) { return (Math.random() * 2 - 1) * a; }

function roundedBoxGeometry(size, radius, seg) {
  const g = new THREE.BoxGeometry(size, size, size, seg, seg, seg);
  const pos = g.attributes.position, nor = g.attributes.normal;
  const h = size / 2, inner = h - radius;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.set(THREE.MathUtils.clamp(v.x, -inner, inner), THREE.MathUtils.clamp(v.y, -inner, inner), THREE.MathUtils.clamp(v.z, -inner, inner));
    n.subVectors(v, c);
    if (n.lengthSq() < 1e-9) n.fromBufferAttribute(nor, i); else n.normalize();
    v.copy(c).addScaledVector(n, radius);
    pos.setXYZ(i, v.x, v.y, v.z);
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

function makeFaceCanvas(value) {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S * 0.4, S * 0.35, 10, S / 2, S / 2, S * 0.75);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(1, '#e9e4da');
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  const P = {
    1: [[.5, .5]], 2: [[.27, .27], [.73, .73]], 3: [[.25, .25], [.5, .5], [.75, .75]],
    4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]],
    5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]],
    6: [[.27, .23], [.73, .23], [.27, .5], [.73, .5], [.27, .77], [.73, .77]],
  }[value];
  const r = value === 1 ? S * 0.13 : S * 0.085;
  for (const [x, y] of P) {
    const pg = g.createRadialGradient(x * S - r * 0.3, y * S - r * 0.3, 1, x * S, y * S, r);
    const col = value === 1 ? ['#ff4a4a', '#a00010'] : ['#3a3a3a', '#050505'];
    pg.addColorStop(0, col[0]); pg.addColorStop(1, col[1]);
    g.fillStyle = pg;
    g.beginPath(); g.arc(x * S, y * S, r, 0, Math.PI * 2); g.fill();
  }
  return c;
}

function makeFeltCanvas() {
  const W = 1024, H = Math.round(1024 * TABLE.d / TABLE.w);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(W / 2, H * 0.55, 50, W / 2, H / 2, H * 0.7);
  grad.addColorStop(0, '#1f8a4c'); grad.addColorStop(1, '#0a4224');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // grain de feutrine
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  // liseré doré
  g.strokeStyle = 'rgba(240,200,90,0.75)';
  g.lineWidth = 6;
  roundRectPath(g, 40, 40, W - 80, H - 80, 70); g.stroke();
  g.lineWidth = 2;
  roundRectPath(g, 58, 58, W - 116, H - 116, 56); g.stroke();
  // titre
  g.save();
  g.translate(W / 2, H * 0.36);
  g.fillStyle = 'rgba(245,210,110,0.85)';
  g.font = 'bold 120px Georgia, serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('VINGT-ET-1', 0, 0);
  g.font = 'italic 38px Georgia, serif';
  g.fillStyle = 'rgba(245,210,110,0.6)';
  g.fillText('Le double remplit le pot · Fais plus que l’autre', 0, 90);
  g.restore();
  // zone de lancer
  g.strokeStyle = 'rgba(255,255,255,0.18)';
  g.setLineDash([18, 14]); g.lineWidth = 4;
  g.beginPath(); g.ellipse(W / 2, H * 0.66, W * 0.32, H * 0.15, 0, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  // petits symboles
  g.font = '64px serif'; g.fillStyle = 'rgba(245,210,110,0.5)';
  g.textAlign = 'center';
  ['♠', '♥', '♣', '♦'].forEach((s, i) => g.fillText(s, W * (0.2 + i * 0.2), H * 0.9));
  return c;
}

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

const chipCache = new Map();
function chipMaterial(color) {
  if (chipCache.has(color)) return chipCache.get(color);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
  chipCache.set(color, m);
  return m;
}
