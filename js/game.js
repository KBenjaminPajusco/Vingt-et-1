// Logique pure du jeu « 21 » aux dés — aucune dépendance au DOM ni à la 3D.
//
// Règles (configurables dans `settings`) :
//  - On lance 2 dés. Le score = concaténation, plus grand dé en premier (5 et 2 → 52).
//  - Double : on ajoute des gorgées au pot et on relance (le double ne compte pas comme score).
//  - Sinon : battle contre le joueur d'avant, il faut faire STRICTEMENT plus.
//      * réussi → le joueur suivant devra battre ton score.
//      * raté   → tu bois le pot, le pot revient à sa valeur de départ,
//                 et le joueur suivant repart de zéro (rien à battre).
//  - Option : le 21 est imbattable (c'est le nom du jeu après tout).

export const DEFAULT_SETTINGS = {
  potStart: 1,          // gorgées dans le pot au départ / après qu'on l'a bu
  doubleMode: 'face',   // 'face' : un double 4 ajoute 4 gorgées · 'one' : +1 gorgée · 'two': +2
  twentyOneKing: true,  // le 21 bat tout
  tieLoses: true,       // égalité = perdu (il faut faire PLUS)
  passAdds: 0,          // gorgées ajoutées au pot à chaque battle réussi
};

export function scoreOf(a, b) {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return hi * 10 + lo;
}

export function isDouble(a, b) { return a === b; }

// Valeur de rang pour comparer deux scores.
export function rankOf(score, settings) {
  if (settings.twentyOneKing && score === 21) return 1000;
  return score;
}

export function doubleSips(face, settings) {
  if (settings.doubleMode === 'one') return 1;
  if (settings.doubleMode === 'two') return 2;
  return face;
}

export function createGame(names, settings = {}) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  return {
    settings: s,
    players: names.map((name) => ({ name, drunk: 0, wins: 0, doubles: 0 })),
    current: 0,
    toBeat: null,        // { score, by } ou null
    pot: s.potStart,
    turnRolls: [],       // lancers du joueur courant dans ce tour
    log: [],
    round: 1,
  };
}

/**
 * Applique un lancer pour le joueur courant.
 * Retourne un événement décrivant ce qui s'est passé :
 *  { type: 'double', face, added, pot }
 *  { type: 'beat', score, prev, pot }
 *  { type: 'fail', score, prev, drank, reason }
 */
export function applyRoll(game, a, b) {
  const s = game.settings;
  const p = game.players[game.current];
  game.turnRolls.push([a, b]);

  if (isDouble(a, b)) {
    const added = doubleSips(a, s);
    game.pot += added;
    p.doubles++;
    const ev = { type: 'double', face: a, added, pot: game.pot, player: p.name };
    game.log.push(ev);
    return ev;
  }

  const score = scoreOf(a, b);
  const prev = game.toBeat;
  let ok;
  if (!prev) ok = true;
  else {
    const r = rankOf(score, s), pr = rankOf(prev.score, s);
    ok = r > pr || (!s.tieLoses && r === pr);
  }

  if (ok) {
    game.pot += s.passAdds;
    p.wins++;
    const ev = { type: 'beat', score, prev, pot: game.pot, player: p.name, king: s.twentyOneKing && score === 21 };
    game.toBeat = { score, by: p.name };
    game.log.push(ev);
    return ev;
  }

  const drank = game.pot;
  p.drunk += drank;
  const reason = rankOf(score, s) === rankOf(prev.score, s) ? 'tie' : 'lower';
  const ev = { type: 'fail', score, prev, drank, reason, player: p.name };
  game.pot = s.potStart;
  game.toBeat = null;
  game.log.push(ev);
  return ev;
}

// Passe au joueur suivant (à appeler après un 'beat' ou un 'fail').
export function nextPlayer(game) {
  game.current = (game.current + 1) % game.players.length;
  if (game.current === 0) game.round++;
  game.turnRolls = [];
}

export function currentPlayer(game) { return game.players[game.current]; }
