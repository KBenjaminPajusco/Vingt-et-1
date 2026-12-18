import { GameScene } from './scene.js';
import { ShakeDetector } from './shake.js';
import { sfx, voice } from './audio.js';
import { createGame, applyRoll, nextPlayer, currentPlayer, DEFAULT_SETTINGS } from './game.js';

const $ = (s) => document.querySelector(s);
const LS_PREFS = 'v21.prefs', LS_GAME = 'v21.game';
const DICE_CHARS = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

// ---------- état ----------
let prefs = loadJSON(LS_PREFS) || { players: [], settings: { ...DEFAULT_SETTINGS, potStart: 2 }, sound: true, voice: true };
let game = null;
let state = 'setup'; // setup | pass | ready | holding | rolling | result
let motionAsked = false;
let wakeLock = null;

const scene = new GameScene($('#scene'));
const croupier = scene.croupier;

const shake = new ShakeDetector({
  onStart: () => { if (state === 'ready') beginHold(); },
  onShake: (i) => { if (state === 'holding') scene.feedHold(i); },
  onRelease: () => { if (state === 'holding') roll(); },
});

sfx.setEnabled(prefs.sound);
voice.setEnabled(prefs.voice);

// ---------- croupier qui parle ----------
let bubbleTimer = 0;
function say(text, expr) {
  const b = $('#bubble');
  b.textContent = text;
  b.classList.remove('hidden');
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  const d = voice.say(text.replace(/[🍺🚽🎲👑💦]/gu, ''));
  croupier.talk(d);
  if (expr) croupier.setExpression(expr, d + 1);
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => b.classList.add('hidden'), Math.max(2600, d * 1000 + 1200));
}
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------- écran d'accueil ----------
function renderPlayers() {
  const ul = $('#players');
  ul.innerHTML = '';
  prefs.players.forEach((name, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="ord">${i + 1}.</span><span class="n"></span>
      <button data-a="up" aria-label="Monter">↑</button><button data-a="del" aria-label="Retirer">✕</button>`;
    li.querySelector('.n').textContent = name;
    li.querySelector('[data-a=up]').onclick = () => { if (i > 0) { [prefs.players[i - 1], prefs.players[i]] = [prefs.players[i], prefs.players[i - 1]]; savePrefs(); renderPlayers(); } };
    li.querySelector('[data-a=del]').onclick = () => { prefs.players.splice(i, 1); savePrefs(); renderPlayers(); };
    ul.appendChild(li);
  });
  $('#btn-start').disabled = prefs.players.length < 2;
  $('#btn-start').textContent = prefs.players.length < 2 ? 'Ajoute au moins 2 joueurs' : `Lancer la partie (${prefs.players.length} joueurs)`;
  $('#btn-start').style.opacity = prefs.players.length < 2 ? 0.5 : 1;
}

$('#add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#add-name');
  const n = inp.value.trim();
  if (n && prefs.players.length < 16) {
    prefs.players.push(n);
    savePrefs(); renderPlayers();
  }
  inp.value = '';
  inp.focus();
});

function bindSettings() {
  const s = prefs.settings;
  $('#opt-pot').value = String(s.potStart);
  $('#opt-double').value = s.doubleMode;
  $('#opt-21').checked = s.twentyOneKing;
  $('#opt-tie').checked = s.tieLoses;
  $('#opt-pass').value = String(s.passAdds);
  $('#opt-sound').checked = prefs.sound;
  $('#opt-voice').checked = prefs.voice;
  const read = () => {
    prefs.settings = {
      potStart: +$('#opt-pot').value,
      doubleMode: $('#opt-double').value,
      twentyOneKing: $('#opt-21').checked,
      tieLoses: $('#opt-tie').checked,
      passAdds: +$('#opt-pass').value,
    };
    setSound($('#opt-sound').checked);
    setVoice($('#opt-voice').checked);
    savePrefs();
  };
  ['#opt-pot', '#opt-double', '#opt-21', '#opt-tie', '#opt-pass', '#opt-sound', '#opt-voice'].forEach((id) => $(id).addEventListener('change', read));
  $('#menu-sound').addEventListener('change', (e) => setSound(e.target.checked));
  $('#menu-voice').addEventListener('change', (e) => setVoice(e.target.checked));
}
function setSound(v) { prefs.sound = v; sfx.setEnabled(v); $('#opt-sound').checked = v; $('#menu-sound').checked = v; savePrefs(); }
function setVoice(v) { prefs.voice = v; voice.setEnabled(v); $('#opt-voice').checked = v; $('#menu-voice').checked = v; savePrefs(); }

$('#btn-start').addEventListener('click', async () => {
  if (prefs.players.length < 2) return;
  await unlockEverything();
  game = createGame(prefs.players, prefs.settings);
  saveGame();
  say('Bienvenue au Vingt-et-1 ! Faites vos jeux, et vos gorgées. 🚽', 'happy');
  croupier.flush(); sfx.flush();
  setTimeout(() => goPass(), 400);
});

$('#btn-resume').addEventListener('click', async () => {
  const saved = loadJSON(LS_GAME);
  if (!saved) return;
  await unlockEverything();
  game = saved;
  say(`On reprend ! ${currentPlayer(game).name}, c'est à toi.`, 'sly');
  goPass();
});

// ---------- flux de jeu ----------
function show(id, on) { $(id).classList.toggle('hidden', !on); }

function updateHud() {
  if (!game) return;
  const p = currentPlayer(game);
  $('#pill-player').textContent = `🎲 ${p.name}`;
  $('#pill-beat').textContent = game.toBeat ? `À battre : ${game.toBeat.score}` : 'Rien à battre';
  $('#pill-pot').textContent = `🍺 ${game.pot}`;
}
function bumpPot() { const el = $('#pill-pot'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

function goPass() {
  state = 'pass';
  shake.disarm();
  scene.cancelHold();
  ['#setup', '#result', '#rollbar', '#menu'].forEach((id) => show(id, false));
  show('#topbar', true);
  updateHud();
  const p = currentPlayer(game);
  $('#pass-name').textContent = p.name;
  const info = game.toBeat
    ? `Tu dois faire plus que <b>${game.toBeat.score}</b><br><span style="opacity:.7">(score de ${esc(game.toBeat.by)})</span>`
    : `Pas de score à battre :<br>fais ce que tu veux !`;
  $('#pass-info').innerHTML = `<div class="phone-anim">📱</div><br>${info}<br>Dans le pot : <b>${game.pot}</b> gorgée${game.pot > 1 ? 's' : ''}`;
  show('#pass', true);
}

$('#btn-me').addEventListener('click', async () => {
  await unlockEverything();
  show('#pass', false);
  goReady(true);
});

function goReady(announce) {
  state = 'ready';
  updateHud();
  show('#result', false);
  show('#rollbar', true);
  $('#shake-hint').textContent = shake.granted
    ? '📳 Secoue le téléphone… et arrête pour lancer !'
    : '👇 Maintiens le bouton, puis lâche pour lancer';
  shake.arm();
  if (announce) {
    const p = currentPlayer(game);
    if (game.toBeat) say(pick([
      `À toi ${p.name} ! Faut battre ${game.toBeat.score}.`,
      `${p.name}, ${game.toBeat.score} à battre. Le pot est à ${game.pot}.`,
      `Allez ${p.name}, fais mieux que ${game.toBeat.score} !`,
    ]), 'sly');
    else say(pick([
      `${p.name}, rien à battre. Lance tranquille.`,
      `À toi ${p.name}, la voie est libre !`,
    ]), 'happy');
  }
}

function beginHold() {
  state = 'holding';
  scene.startHold();
  $('#btn-hold').classList.add('holding');
  $('#btn-hold').textContent = 'Lâche pour lancer !';
}

// Bouton « maintiens pour secouer » (secours si pas d'accéléromètre)
let holdFeed = 0;
const holdBtn = $('#btn-hold');
holdBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (state !== 'ready') return;
  holdBtn.setPointerCapture?.(e.pointerId);
  beginHold();
  clearInterval(holdFeed);
  holdFeed = setInterval(() => scene.feedHold(0.5 + Math.random() * 0.5), 50);
});
const releaseHold = () => {
  clearInterval(holdFeed);
  if (state === 'holding') roll();
};
holdBtn.addEventListener('pointerup', releaseHold);
holdBtn.addEventListener('pointercancel', releaseHold);
holdBtn.addEventListener('contextmenu', (e) => e.preventDefault());

async function roll() {
  state = 'rolling';
  shake.disarm();
  clearInterval(holdFeed);
  holdBtn.classList.remove('holding');
  holdBtn.textContent = 'Maintiens pour secouer';
  show('#rollbar', false);
  const [a, b] = await scene.throwDice();
  const ev = applyRoll(game, a, b);
  saveGame();
  showResult(ev, a, b);
}

function showResult(ev, a, b) {
  state = 'result';
  updateHud();
  croupier.lookAt(null);
  const card = $('#result');
  card.className = 'card';
  $('#result-dice').textContent = `${DICE_CHARS[Math.max(a, b)]} ${DICE_CHARS[Math.min(a, b)]}`;
  const next = game.players[(game.current + 1) % game.players.length].name;
  const btn = $('#btn-next');

  if (ev.type === 'double') {
    card.classList.add('double');
    $('#result-score').textContent = `DOUBLE ${ev.face} !`;
    $('#result-text').innerHTML = `+${ev.added} dans le pot → <b>${ev.pot}</b> gorgées.<br>Relance !`;
    btn.textContent = 'Relancer';
    btn.onclick = () => goReady(false);
    croupier.jump(1.2); croupier.setExpression('shocked', 2.5);
    sfx.double(); bumpPot(); flash('rgba(111,211,255,.45)');
    vibrate([60, 40, 60]);
    say(pick([
      `Double ${ev.face} ! Plus ${ev.added} dans le pot, relance !`,
      `Oh le double ${ev.face} ! Le pot monte à ${ev.pot} !`,
      `Double ! Ça fait ${ev.pot} gorgées en jeu. Encore !`,
    ]), 'shocked');
  } else if (ev.type === 'beat') {
    $('#result-score').textContent = ev.score;
    const vs = ev.prev ? `Plus que ${ev.prev.score}, ça passe !` : 'Premier score posé.';
    $('#result-text').innerHTML = `${vs}<br>${esc(next)} devra faire plus que <b>${ev.score}</b>.`;
    btn.textContent = `Passer le tel à ${next}`;
    btn.onclick = () => { nextPlayer(game); saveGame(); goPass(); };
    if (ev.king) {
      croupier.jump(1.5); croupier.setExpression('happy', 3);
      sfx.king(); flash('rgba(243,199,90,.5)');
      vibrate([80, 50, 80, 50, 160]);
      say(`VINGT-ET-UN ! Le roi ! Bon courage ${next} !`, 'happy');
      $('#result-text').innerHTML = `${ev.prev ? `Plus que ${ev.prev.score}, ` : ''}<b>le 21, c’est le roi !</b><br>${esc(next)} ne peut pas faire mieux… seuls les doubles font encore monter le pot.`;
    } else {
      croupier.setExpression('happy', 2);
      sfx.win(); vibrate(40);
      say(pick([
        `${ev.score} ! ${ev.prev ? 'Ça passe.' : 'Joli.'} ${next}, à toi de faire mieux.`,
        `${ev.score}, propre. ${next}, prépare ta gorge.`,
        `Ça passe avec ${ev.score} ! Le pot reste à ${game.pot}.`,
      ]), 'happy');
    }
  } else {
    card.classList.add('fail');
    $('#result-score').textContent = ev.score;
    const why = ev.reason === 'tie' ? `Égalité avec ${ev.prev.score}, il fallait faire plus !` : `Contre ${ev.prev.score}… raté !`;
    $('#result-text').innerHTML = `${why}<br><span class="drink">${esc(ev.player)} boit ${ev.drank} gorgée${ev.drank > 1 ? 's' : ''} 🍺</span><br><span style="opacity:.7;font-size:.9rem">${esc(next)} repart de zéro.</span>`;
    btn.textContent = `Passer le tel à ${next}`;
    btn.onclick = () => { nextPlayer(game); saveGame(); goPass(); };
    croupier.laugh(1.8); croupier.flush();
    sfx.fail(); setTimeout(() => sfx.flush(), 900);
    flash('rgba(216,40,58,.45)'); vibrate([200, 80, 200]);
    say(pick([
      `${ev.score} contre ${ev.prev.score}… Allez, ${ev.drank} gorgées, cul sec !`,
      `Ha ha ! Raté ! ${ev.player}, tu bois ${ev.drank}.`,
      `Oh non… ${ev.drank} gorgées pour ${ev.player}. Tire la chasse !`,
    ]), 'laugh');
  }
  show('#result', true);
}

// ---------- menu ----------
$('#btn-menu').addEventListener('click', () => {
  renderScores();
  $('#menu-sound').checked = prefs.sound;
  $('#menu-voice').checked = prefs.voice;
  show('#menu', true);
});
$('#btn-close-menu').addEventListener('click', () => show('#menu', false));
$('#btn-quit').addEventListener('click', () => {
  if (!confirm('Arrêter la partie et revenir à l’accueil ?')) return;
  localStorage.removeItem(LS_GAME);
  game = null; state = 'setup';
  shake.disarm(); scene.cancelHold();
  ['#menu', '#topbar', '#rollbar', '#result', '#pass', '#bubble'].forEach((id) => show(id, false));
  show('#btn-resume', false);
  show('#setup', true);
});

function renderScores() {
  const rows = [...game.players].sort((x, y) => y.drunk - x.drunk);
  const max = rows[0]?.drunk || 0;
  $('#scores').innerHTML = `<tr><th>Joueur</th><th>🍺 bues</th><th>Doubles</th><th>Battles</th></tr>` +
    rows.map((p) => `<tr class="${p.drunk && p.drunk === max ? 'lead' : ''}"><td>${esc(p.name)}</td><td class="num">${p.drunk}</td><td class="num">${p.doubles}</td><td class="num">${p.wins}</td></tr>`).join('') +
    `<tr><td colspan="4" style="opacity:.7">Pot actuel : ${game.pot} · Tour ${game.round}</td></tr>`;
}

// ---------- utilitaires ----------
async function unlockEverything() {
  sfx.unlock();
  if (!motionAsked) {
    motionAsked = true;
    await shake.requestPermission();
  }
  requestWakeLock();
}
async function requestWakeLock() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { /* refusé */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && game) requestWakeLock(); });

function flash(color) {
  const f = document.createElement('div');
  f.className = 'flash'; f.style.background = color;
  document.body.appendChild(f);
  setTimeout(() => f.remove(), 700);
}
function vibrate(p) { try { navigator.vibrate?.(p); } catch { /* */ } }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function savePrefs() { localStorage.setItem(LS_PREFS, JSON.stringify(prefs)); }
function saveGame() { if (game) localStorage.setItem(LS_GAME, JSON.stringify(game)); }

// ---------- démarrage ----------
renderPlayers();
bindSettings();
if (loadJSON(LS_GAME)) show('#btn-resume', true);

// Astuce d'installation
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
if (!isStandalone) {
  $('#install-tip').textContent = isIOS
    ? '📲 Pour l’installer : bouton Partager → « Sur l’écran d’accueil ».'
    : '📲 Pour l’installer : menu du navigateur → « Installer l’application ».';
}
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); deferredPrompt = e;
  const tip = $('#install-tip');
  tip.innerHTML = '<button class="big alt" id="btn-install">📲 Installer l’appli</button>';
  $('#btn-install').onclick = async () => { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; tip.textContent = ''; };
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
