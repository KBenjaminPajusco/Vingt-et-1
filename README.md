# Vingt-et-1 🎲🚽

Le **21 aux dés**, jeu à boire, en web app pour téléphone (PWA installable, marche hors ligne).
On se passe le téléphone, on le **secoue**, les dés roulent en 3D avec de la vraie physique
sur un tapis de poker, et **Monsieur Chasse**, croupier-toilette, commente la partie.

## Règles

- On lance **2 dés**. Le score, c’est les deux dés collés, **le plus grand d’abord** : 5 et 2 → **52**.
- **Double** : ça rajoute des gorgées dans le pot (par défaut la valeur du dé : double 4 → +4), et on relance.
- Sinon c’est la **battle** : il faut faire **plus** que le joueur d’avant.
  - Réussi → le joueur suivant doit battre ton score.
  - Raté (ou égalité) → tu bois tout le pot, le pot revient à sa valeur de départ, et le suivant repart de zéro.
- **Le 21 est le roi** : il bat tout.

Tout ça se règle dans « Règles & réglages » sur l’écran d’accueil (pot de départ, valeur des doubles,
21 imbattable, égalité, etc.).

## Jouer

1. Ajouter les prénoms, lancer la partie.
2. « Passe le téléphone à … » → le joueur appuie sur « C’est moi ».
3. Secouer le téléphone puis arrêter : les dés partent. Sans capteur, on maintient le bouton puis on lâche.

Sur iPhone, le navigateur demande l’autorisation d’accéder aux mouvements au premier « C’est moi » :
il faut accepter pour que la secousse marche. La secousse demande aussi que le site soit servi en **HTTPS**.

## Installer

- **Android / Chrome** : menu → « Installer l’application » (ou le bouton qui apparaît sur l’accueil).
- **iPhone / Safari** : Partager → « Sur l’écran d’accueil ».

## Développement

Aucun build : HTML, CSS et modules JS servis tels quels.

```sh
python3 -m http.server 8000   # puis http://localhost:8000
```

- `js/game.js` : règles (logique pure, sans DOM)
- `js/scene.js` : scène Three.js, tapis, dés et physique (cannon-es)
- `js/croupier.js` : Monsieur Chasse (modèle et expressions)
- `js/shake.js` : détection de secousse (DeviceMotion)
- `js/audio.js` : sons synthétisés (WebAudio) et voix (speechSynthesis)
- `sw.js` : cache hors ligne. **Incrémenter `VERSION`** à chaque mise en ligne.
- `vendor/` : three.js r187 et cannon-es (licence MIT), minifiés.

Pour l’héberger en HTTPS, n’importe quel hébergeur statique fait l’affaire (GitHub Pages, Netlify, Cloudflare Pages…).

Buvez avec modération.
