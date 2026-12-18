// Détection de secousse : on démarre quand ça secoue, on lâche quand ça s'arrête.
//   onStart()            → début de secousse
//   onShake(intensity)   → pendant (0..1)
//   onRelease(energy)    → la secousse s'est arrêtée : on lance les dés

const START = 14;     // m/s² d'accélération (hors gravité) pour démarrer
const KEEP = 7;       // en dessous pendant CALM_MS → relâché
const CALM_MS = 260;

export class ShakeDetector {
  constructor({ onStart, onShake, onRelease }) {
    Object.assign(this, { onStart, onShake, onRelease });
    this.active = false;   // on écoute ?
    this.shaking = false;
    this.lastStrong = 0;
    this.energy = 0;
    this.supported = 'DeviceMotionEvent' in window;
    this.granted = false;
    this._g = null;
    this._handler = (e) => this._onMotion(e);
  }

  /** À appeler depuis un geste utilisateur (obligatoire sur iOS). */
  async requestPermission() {
    if (!this.supported) return false;
    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission();
        this.granted = r === 'granted';
      } else this.granted = true;
    } catch { this.granted = false; }
    if (this.granted) window.addEventListener('devicemotion', this._handler);
    return this.granted;
  }

  arm() { this.active = true; this.shaking = false; this.energy = 0; }
  disarm() { this.active = false; this.shaking = false; }

  _onMotion(e) {
    if (!this.active) return;
    let mag;
    const a = e.acceleration;
    if (a && a.x != null) {
      mag = Math.hypot(a.x, a.y, a.z);
    } else {
      const g = e.accelerationIncludingGravity;
      if (!g || g.x == null) return;
      // filtre passe-haut maison pour retirer la gravité
      if (!this._g) this._g = { x: g.x, y: g.y, z: g.z };
      const k = 0.85;
      this._g.x = k * this._g.x + (1 - k) * g.x;
      this._g.y = k * this._g.y + (1 - k) * g.y;
      this._g.z = k * this._g.z + (1 - k) * g.z;
      mag = Math.hypot(g.x - this._g.x, g.y - this._g.y, g.z - this._g.z);
    }
    const now = performance.now();
    if (!this.shaking) {
      if (mag > START) {
        this.shaking = true;
        this.lastStrong = now;
        this.energy = 0;
        this.onStart?.();
      }
      return;
    }
    if (mag > KEEP) this.lastStrong = now;
    const intensity = Math.min(1, mag / 35);
    this.energy += intensity;
    this.onShake?.(intensity);
    if (now - this.lastStrong > CALM_MS) {
      this.shaking = false;
      this.onRelease?.(this.energy);
    }
  }
}
