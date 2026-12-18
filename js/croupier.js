// « Monsieur Chasse » : croupier-toilette original.
// Une tête chauve qui sort d'une cuvette, visière verte de croupier, nœud pap',
// moustache, et deux gants blancs flottants. Expressions dessinées sur un canvas.
import * as THREE from 'three';

const FACE_W = 1024, FACE_H = 512;

export class Croupier {
  constructor() {
    this.group = new THREE.Group();
    this.expression = 'idle';   // idle | happy | shocked | laugh | sly
    this.talking = 0;           // secondes restantes de parole
    this.bounce = 0;            // énergie de saut
    this.shakeHead = 0;
    this.lookTarget = null;
    this._lastFaceKey = '';

    const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xf7f7f4, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.18 });

    // Socle + cuvette (lathe)
    const prof = [
      [0.0, 0], [0.55, 0], [0.6, 0.06], [0.5, 0.25], [0.48, 0.55], [0.62, 0.85],
      [0.82, 1.1], [0.95, 1.32], [0.98, 1.42], [0.86, 1.44], [0.8, 1.38],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), porcelain.clone());
    bowl.material.side = THREE.DoubleSide;
    bowl.scale.set(1, 1, 1.18);
    bowl.castShadow = true;
    this.group.add(bowl);

    // Eau sombre au fond (pour la profondeur)
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.78, 40), new THREE.MeshStandardMaterial({ color: 0x5fb4d8, roughness: 0.05, metalness: 0.2 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = 1.2; water.scale.set(1, 1.18, 1);
    this.group.add(water);

    // Lunette
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.09, 16, 48), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.6 }));
    seat.rotation.x = Math.PI / 2; seat.scale.set(1, 1.18, 1);
    seat.position.y = 1.5;
    this.group.add(seat);

    // Réservoir + abattant relevé
    const tank = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.3, 0.55), porcelain);
    tank.position.set(0, 1.95, -1.25);
    tank.castShadow = true;
    this.group.add(tank);
    const tankLid = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.64), porcelain);
    tankLid.position.set(0, 2.66, -1.25);
    this.group.add(tankLid);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 12), chrome);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(-0.75, 2.3, -0.95);
    this.handle = handle;
    this.group.add(handle);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.1, 40), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, clearcoat: 0.6 }));
    lid.scale.set(1, 1, 1.18);
    lid.rotation.x = Math.PI / 2 - 0.12;
    lid.position.set(0, 2.35, -0.9);
    this.group.add(lid);

    // ---- Tête ----
    this.head = new THREE.Group();
    this.head.position.set(0, 1.85, 0.05);
    this.group.add(this.head);

    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = FACE_W; this.faceCanvas.height = FACE_H;
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 32), new THREE.MeshStandardMaterial({ map: this.faceTex, roughness: 0.55 }));
    skull.scale.set(1, 1.12, 1);
    skull.castShadow = true;
    this.head.add(skull);

    // Cou qui plonge dans la cuvette
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 1.0, 24), new THREE.MeshStandardMaterial({ color: 0xf0c49c, roughness: 0.6 }));
    neck.position.y = -0.25;
    this.head.add(neck);

    // Col de chemise + nœud pap'
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.4, 0.18, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    collar.position.y = -0.62;
    this.head.add(collar);
    const bowMat = new THREE.MeshStandardMaterial({ color: 0xb0101e, roughness: 0.4 });
    const bow = new THREE.Group();
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.28, 4), bowMat);
      wing.rotation.z = s * Math.PI / 2;
      wing.position.x = s * 0.13;
      bow.add(wing);
    }
    bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), bowMat));
    bow.position.set(0, -0.62, 0.4);
    this.head.add(bow);

    // Visière verte de croupier
    const visorMat = new THREE.MeshPhysicalMaterial({ color: 0x1ec46a, transparent: true, opacity: 0.6, roughness: 0.2, side: THREE.DoubleSide, transmission: 0.2 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.645, 0.645, 0.12, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x0f7a3e, side: THREE.DoubleSide }));
    band.position.y = 0.42;
    band.scale.set(1, 1, 1.02);
    this.head.add(band);
    const brim = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.95, 40, 1, Math.PI * 1.15, Math.PI * 0.7), visorMat);
    brim.rotation.x = -Math.PI / 2 + 0.12;
        brim.position.set(0, 0.42, 0.05);
    this.head.add(brim);

    // Gants flottants
    this.gloves = [-1, 1].map((s) => {
      const g = new THREE.Group();
      const glove = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), glove);
      palm.scale.set(1, 0.8, 0.55);
      g.add(palm);
      for (let f = 0; f < 3; f++) {
        const fin = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.14, 4, 8), glove);
        fin.position.set(-0.11 + f * 0.11, 0.2, 0);
        g.add(fin);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.1, 4, 8), glove);
      thumb.position.set(s * -0.2, 0.02, 0); thumb.rotation.z = s * 1.1;
      g.add(thumb);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 20), glove);
      cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.18;
      g.add(cuff);
      g.position.set(s * 1.45, 1.9, 0.7);
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      g.userData.side = s;
      this.group.add(g);
      return g;
    });

    this.group.scale.setScalar(1.2);
    this._drawFace(0, 0);
  }

  // ---------- API ----------
  setExpression(e, seconds = 2.5) {
    this.expression = e;
    this._exprUntil = performance.now() + seconds * 1000;
  }
  talk(seconds) { this.talking = Math.max(this.talking, seconds); }
  jump(power = 1) { this.bounce = Math.max(this.bounce, power); }
  laugh(seconds = 1.6) { this.shakeHead = seconds; this.setExpression('laugh', seconds + 0.4); }
  flush() { this._flushT = 0.6; }
  lookAt(obj) { this.lookTarget = obj; }

  // ---------- boucle ----------
  update(dt, t, camera) {
    if (this._exprUntil && performance.now() > this._exprUntil) { this.expression = 'idle'; this._exprUntil = 0; }
    this.talking = Math.max(0, this.talking - dt);
    this.bounce = Math.max(0, this.bounce - dt * 0.9);
    this.shakeHead = Math.max(0, this.shakeHead - dt);

    // Tête : respiration + saut hors de la cuvette
    const hop = this.bounce > 0 ? Math.abs(Math.sin(t * 9)) * this.bounce * 0.7 : 0;
    this.head.position.y = 1.85 + Math.sin(t * 2) * 0.05 + hop;
    let ry = Math.sin(t * 0.7) * 0.15, rx = 0;
    if (this.lookTarget) {
      const p = this.group.worldToLocal(this.lookTarget.getWorldPosition(new THREE.Vector3()));
      ry = THREE.MathUtils.clamp(Math.atan2(p.x, p.z), -0.7, 0.7);
      rx = THREE.MathUtils.clamp(Math.atan2(1.8 - p.y, p.z) * 0.6 - 0.45, -0.6, 0.1);
    } else {
      rx = -0.6; // tête relevée vers la caméra (qui regarde d'en haut)
    }
    if (this.shakeHead > 0) ry += Math.sin(t * 30) * 0.18;
    this.head.rotation.y += (ry - this.head.rotation.y) * Math.min(1, dt * 8);
    this.head.rotation.x += (rx - this.head.rotation.x) * Math.min(1, dt * 8);
    this.head.rotation.z = Math.sin(t * 1.3) * 0.05 + (this.shakeHead > 0 ? Math.sin(t * 22) * 0.12 : 0);

    // Gants
    this.gloves.forEach((g, i) => {
      const s = g.userData.side;
      const wave = this.bounce > 0.1 || this.expression === 'happy' ? Math.sin(t * 14 + i) * 0.35 : 0;
      g.position.y = 1.9 + Math.sin(t * 2.2 + i * 1.7) * 0.12 + hop * 0.6 + Math.abs(wave) * 0.6;
      g.position.x = s * (1.45 + Math.sin(t * 1.4 + i) * 0.06);
      g.rotation.z = s * (-0.25 + wave);
      g.rotation.x = -0.4 + Math.sin(t * 1.8 + i) * 0.1;
    });

    // Chasse d'eau
    if (this._flushT > 0) {
      this._flushT -= dt;
      this.handle.rotation.x = -0.6;
    } else this.handle.rotation.x = 0;

    // Bouche : ouverture selon la parole
    const mouth = this.talking > 0 ? (0.35 + 0.65 * Math.abs(Math.sin(t * 17)) * (0.6 + 0.4 * Math.sin(t * 5.3))) : 0;
    const blink = (t % 3.7) < 0.12 ? 1 : 0;
    const key = `${this.expression}|${mouth.toFixed(1)}|${blink}`;
    if (key !== this._lastFaceKey) {
      this._lastFaceKey = key;
      this._drawFace(mouth, blink);
    }
  }

  _drawFace(mouth, blink) {
    const g = this.faceCanvas.getContext('2d');
    const W = FACE_W, H = FACE_H;
    // Peau
    const sk = g.createLinearGradient(0, 0, 0, H);
    sk.addColorStop(0, '#f6cfa8'); sk.addColorStop(0.6, '#f0c096'); sk.addColorStop(1, '#d79f78');
    g.fillStyle = sk; g.fillRect(0, 0, W, H);
    // Reflet de crâne chauve
    const shine = g.createRadialGradient(W * 0.25, H * 0.12, 4, W * 0.25, H * 0.12, 120);
    shine.addColorStop(0, 'rgba(255,255,255,0.6)'); shine.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = shine; g.fillRect(0, 0, W, H * 0.4);

    // Le visage est centré en u = 0.25 (face +z de la sphère).
    const cx = W * 0.25, cy = H * 0.52;
    const e = this.expression;

    // Joues
    g.fillStyle = 'rgba(240,110,110,0.35)';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 70, cy + 40, 30, 18, 0, 0, Math.PI * 2); g.fill(); }

    // Yeux
    const eyeY = cy - 30, eyeDX = 42;
    for (const s of [-1, 1]) {
      const x = cx + s * eyeDX;
      if (blink || e === 'laugh') {
        g.strokeStyle = '#2a1a10'; g.lineWidth = 6; g.lineCap = 'round';
        g.beginPath();
        if (e === 'laugh') { g.moveTo(x - 16, eyeY + 4); g.lineTo(x, eyeY - 8); g.lineTo(x + 16, eyeY + 4); }
        else { g.moveTo(x - 16, eyeY); g.lineTo(x + 16, eyeY); }
        g.stroke();
        continue;
      }
      const big = e === 'shocked' ? 1.35 : 1;
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(x, eyeY, 19 * big, 23 * big, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#3a2416'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#2b1606';
      const px = e === 'sly' ? s * 6 + 6 : 0;
      g.beginPath(); g.arc(x + px, eyeY + 3, (e === 'shocked' ? 7 : 10), 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(x + px + 3, eyeY - 1, 3, 0, Math.PI * 2); g.fill();
    }

    // Sourcils
    g.strokeStyle = '#3a2416'; g.lineWidth = 9; g.lineCap = 'round';
    for (const s of [-1, 1]) {
      const x = cx + s * eyeDX;
      let tilt = 0, lift = 0;
      if (e === 'shocked') lift = -16;
      if (e === 'sly') tilt = s * 8;
      if (e === 'happy' || e === 'laugh') lift = -6;
      g.beginPath();
      g.moveTo(x - 20, eyeY - 34 + lift - tilt);
      g.lineTo(x + 20, eyeY - 34 + lift + tilt);
      g.stroke();
    }

    // Nez
    g.fillStyle = '#e0a07a';
    g.beginPath(); g.ellipse(cx, cy + 8, 16, 20, 0, 0, Math.PI * 2); g.fill();

    // Moustache en guidon
    g.fillStyle = '#3a2416';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx, cy + 30);
      g.quadraticCurveTo(cx + s * 40, cy + 18, cx + s * 66, cy + 34);
      g.quadraticCurveTo(cx + s * 80, cy + 26, cx + s * 78, cy + 14);
      g.quadraticCurveTo(cx + s * 86, cy + 40, cx + s * 60, cy + 46);
      g.quadraticCurveTo(cx + s * 30, cy + 48, cx, cy + 38);
      g.fill();
    }

    // Bouche
    const my = cy + 66;
    let open = mouth;
    if (e === 'shocked') open = Math.max(open, 0.8);
    if (e === 'laugh') open = Math.max(open, 0.7);
    g.fillStyle = '#5a1010';
    g.strokeStyle = '#3a1010'; g.lineWidth = 4;
    if (open > 0.05) {
      g.beginPath();
      if (e === 'shocked') g.ellipse(cx, my + 6, 16, 12 + open * 14, 0, 0, Math.PI * 2);
      else g.ellipse(cx, my, 34, 6 + open * 22, 0, 0, Math.PI);
      g.fill();
      // langue
      g.fillStyle = '#e05a6a';
      g.beginPath(); g.ellipse(cx, my + 6 + open * 14, 16, 6 + open * 4, 0, 0, Math.PI * 2); g.fill();
      // dent en or (classe de croupier)
      if (e !== 'shocked') { g.fillStyle = '#f2c230'; g.fillRect(cx + 6, my, 10, 10); g.fillStyle = '#fff'; g.fillRect(cx - 14, my, 10, 10); }
    } else {
      g.beginPath();
      if (e === 'happy' || e === 'idle') { g.arc(cx, my - 14, 30, 0.2 * Math.PI, 0.8 * Math.PI); }
      else if (e === 'sly') { g.moveTo(cx - 26, my); g.quadraticCurveTo(cx + 10, my + 6, cx + 30, my - 10); }
      else { g.moveTo(cx - 24, my); g.lineTo(cx + 24, my); }
      g.stroke();
    }
    this.faceTex.needsUpdate = true;
  }
}
