import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  advanceBoulierAuto,
  applyBoulierAction,
  authorizeBoulierController,
  closeBoulierSession,
  emptyBoulierState,
  normalizeBoulierState,
  openBoulierSession,
  publicBoulierState,
} from '../src/server/boulier';
import {
  claimTvPairing,
  collectTvToken,
  createTvPairing,
  emptyTvPairingState,
  resolveTvState,
  setTvListenEnabled,
  tvListenEnabledForPresence,
  updateHostBoulierPresence,
  updateHostPresence,
} from '../src/server/tvPairing';

const NOW = 1_800_000_000_000;
const PRESENCE = 'presence-hash-xavier';

function seededRandom(seed = 42) {
  let s = seed >>> 0;
  return (size: number) => {
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) {
      s = (s * 1664525 + 1013904223) >>> 0;
      out[i] = (s >>> 24) & 0xff;
    }
    return out;
  };
}

function opened(now = NOW) {
  return openBoulierSession(emptyBoulierState(), PRESENCE, { now, randomBytes: seededRandom() });
}

describe('Boulier seul — session légère sans joueurs', () => {
  test('défauts validés : automatique, 12 s, voix activée, prêt sans numéro futur public', () => {
    const { session } = opened();
    const pub = publicBoulierState(session, { now: NOW });
    expect(pub.status).toBe('ready');
    expect(pub.mode).toBe('auto');
    expect(pub.speedSec).toBe(12);
    expect(pub.voiceEnabled).toBe(true);
    expect(pub.voiceTarget).toBe('phone');
    expect(pub.drawnNumbers).toEqual([]);
    expect(pub.currentNumber).toBeNull();
    expect(pub.remainingCount).toBe(90);
    expect(JSON.stringify(pub)).not.toContain('sequence');
    expect(session.sequence).toHaveLength(90);
    expect(new Set(session.sequence).size).toBe(90);
    expect(Math.min(...session.sequence)).toBe(1);
    expect(Math.max(...session.sequence)).toBe(90);
  });

  test('démarrage tire immédiatement, puis auto à échéance sans doublon ni rafale', () => {
    const start = opened();
    const started = applyBoulierAction(start.state, start.session.id, { type: 'start' }, { now: NOW })!;
    expect(started.session.drawnCount).toBe(1);
    expect(started.session.nextDrawAt).toBe(NOW + 12_000);
    expect(started.session.voiceEvent?.target).toBe('phone');

    const early = advanceBoulierAuto(started.state, started.session.id, { now: NOW + 11_999 })!;
    expect(early.advanced).toBe(false);
    expect(early.session.drawnCount).toBe(1);

    const due = advanceBoulierAuto(started.state, started.session.id, { now: NOW + 60_000 })!;
    expect(due.advanced).toBe(true);
    expect(due.session.drawnCount).toBe(2);
    expect(due.session.nextDrawAt).toBe(NOW + 72_000);
    const pub = publicBoulierState(due.session, { now: NOW + 60_000 });
    expect(new Set(pub.drawnNumbers).size).toBe(2);
    expect(pub.drawnNumbers).toEqual(due.session.sequence.slice(0, 2));
  });

  test('pause fige le reste, reprise, manuel, vitesse bornée 5 à 20 s', () => {
    const start = opened();
    let outcome = applyBoulierAction(start.state, start.session.id, { type: 'start' }, { now: NOW })!;
    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'pause' }, { now: NOW + 5000 })!;
    expect(outcome.session.status).toBe('paused');
    expect(outcome.session.pausedRemainingMs).toBe(7000);
    expect(advanceBoulierAuto(outcome.state, outcome.session.id, { now: NOW + 60_000 })!.advanced).toBe(false);

    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'resume' }, { now: NOW + 60_000 })!;
    expect(outcome.session.nextDrawAt).toBe(NOW + 67_000);

    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'set-speed', speedSec: 99 }, { now: NOW + 60_000 })!;
    expect(outcome.session.speedSec).toBe(20);
    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'set-speed', speedSec: 1 }, { now: NOW + 60_000 })!;
    expect(outcome.session.speedSec).toBe(5);

    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'set-mode', mode: 'manual' }, { now: NOW + 60_000 })!;
    expect(outcome.session.nextDrawAt).toBeNull();
    const before = outcome.session.drawnCount;
    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'draw' }, { now: NOW + 61_000 })!;
    expect(outcome.session.drawnCount).toBe(before + 1);
    expect(outcome.session.nextDrawAt).toBeNull();
  });

  test('répéter, étapes en pause avec annonce, reprise et recommencer', () => {
    const start = opened();
    let outcome = applyBoulierAction(start.state, start.session.id, { type: 'start' }, { now: NOW })!;
    const current = outcome.session.sequence[0];
    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'repeat' }, { now: NOW + 1000 })!;
    expect(outcome.session.voiceEvent).toMatchObject({ kind: 'number', number: current, target: 'phone' });

    for (const stage of ['quine', 'double', 'carton'] as const) {
      outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'stage', stage }, { now: NOW + 2000 })!;
      expect(outcome.session.status).toBe('stage');
      expect(outcome.session.stage).toBe(stage);
      expect(outcome.session.nextDrawAt).toBeNull();
      expect(outcome.session.voiceEvent).toMatchObject({ kind: 'stage', stage });
      outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'resume' }, { now: NOW + 3000 })!;
      expect(outcome.session.status).toBe('running');
      expect(outcome.session.stage).toBeNull();
    }

    const generation = outcome.session.generation;
    outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'restart' }, {
      now: NOW + 4000,
      randomBytes: seededRandom(7),
    })!;
    expect(outcome.session.generation).toBe(generation + 1);
    expect(outcome.session.status).toBe('ready');
    expect(outcome.session.drawnCount).toBe(0);
    expect(outcome.session.voiceEvent).toBeNull();
  });

  test('source vocale unique : TV si écoute signalée, sinon téléphone, coupée si voix off', () => {
    const start = opened();
    const onTv = applyBoulierAction(start.state, start.session.id, { type: 'start' }, {
      now: NOW,
      tvListenEnabled: true,
    })!;
    expect(onTv.session.voiceEvent?.target).toBe('tv');
    expect(publicBoulierState(onTv.session, { now: NOW, tvListenEnabled: true }).voiceTarget).toBe('tv');
    expect(publicBoulierState(onTv.session, { now: NOW, tvListenEnabled: false }).voiceTarget).toBe('phone');

    const muted = applyBoulierAction(onTv.state, onTv.session.id, { type: 'set-voice', enabled: false }, { now: NOW + 1 })!;
    expect(publicBoulierState(muted.session, { now: NOW, tvListenEnabled: true }).voiceTarget).toBe('off');
  });

  test('reprise même présence, jeton renouvelé, autorisation et fermeture', () => {
    const first = opened();
    const resumed = openBoulierSession(first.state, PRESENCE, { now: NOW + 1000, randomBytes: seededRandom(9) });
    expect(resumed.resumed).toBe(true);
    expect(resumed.session.id).toBe(first.session.id);
    expect(resumed.controllerToken).not.toBe(first.controllerToken);
    expect(authorizeBoulierController(resumed.session, PRESENCE, resumed.controllerToken)).toBe(true);
    expect(authorizeBoulierController(resumed.session, PRESENCE, first.controllerToken)).toBe(false);
    expect(authorizeBoulierController(resumed.session, 'autre-presence', resumed.controllerToken)).toBe(false);
    expect(JSON.stringify(resumed.state)).not.toContain(resumed.controllerToken);

    const closed = closeBoulierSession(resumed.state, resumed.session.id, { now: NOW + 2000 });
    expect(closed.sessions[resumed.session.id]).toBeUndefined();
  });

  test('90 tirages uniques puis terminé, normalize écarte les sessions cassées', () => {
    const start = opened();
    let outcome = applyBoulierAction(start.state, start.session.id, { type: 'set-mode', mode: 'manual' }, { now: NOW })!;
    for (let i = 0; i < 90; i += 1) {
      outcome = applyBoulierAction(outcome.state, outcome.session.id, { type: 'draw' }, { now: NOW + i })!;
    }
    expect(outcome.session.status).toBe('finished');
    expect(outcome.session.drawnCount).toBe(90);
    expect(new Set(publicBoulierState(outcome.session).drawnNumbers).size).toBe(90);

    const dirty = JSON.parse(JSON.stringify(outcome.state));
    dirty.sessions.cassée = { id: 'cassée', sequence: [1, 1] };
    const cleaned = normalizeBoulierState(dirty);
    expect(Object.keys(cleaned.sessions)).toEqual([outcome.session.id]);
  });
});

describe('Boulier seul — TV appairée', () => {
  test('la présence publie le Boulier, une salle publiée le remplace, écoute fraîche seulement', () => {
    let state = updateHostBoulierPresence(emptyTvPairingState(), 'host-1', 'boulier_abc', { now: NOW }).state;
    expect(state.hostPresence['host-1']).toMatchObject({ roomCode: null, boulierSessionId: 'boulier_abc' });

    state = updateHostPresence(state, 'host-1', 'abc12', { now: NOW + 1000 }).state;
    expect(state.hostPresence['host-1'].roomCode).toBe('ABC12');
    expect(state.hostPresence['host-1'].boulierSessionId).toBeUndefined();

    const created = createTvPairing(state, { now: NOW, randomBytes: seededRandom(3) });
    const claimed = claimTvPairing(created.state, created.code, 'host-1', { now: NOW + 1 });
    if (!claimed.ok) throw new Error('claim');
    const collected = collectTvToken(claimed.state, created.pairingId, created.secret, {
      now: NOW + 2,
      randomBytes: seededRandom(4),
    });
    if (!collected.ok) throw new Error('collect');

    let tvState = updateHostBoulierPresence(collected.state, 'host-1', 'boulier_xyz', { now: NOW + 3 }).state;
    expect(resolveTvState(tvState, collected.token, { now: NOW + 4 })).toMatchObject({
      roomCode: null,
      boulierSessionId: 'boulier_xyz',
    });
    expect(tvListenEnabledForPresence(tvState, 'host-1', { now: NOW + 4 })).toBe(false);
    tvState = setTvListenEnabled(tvState, collected.token, true, { now: NOW + 5 }).state;
    expect(tvListenEnabledForPresence(tvState, 'host-1', { now: NOW + 6 })).toBe(true);
    expect(tvListenEnabledForPresence(tvState, 'host-1', { now: NOW + 40_000 })).toBe(false);
    tvState = setTvListenEnabled(tvState, collected.token, false, { now: NOW + 7 }).state;
    expect(tvListenEnabledForPresence(tvState, 'host-1', { now: NOW + 8 })).toBe(false);
  });
});

describe('Boulier seul — intégration interface', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

  test('troisième pastille uniquement dans le menu Loto, pas de tuile accueil', () => {
    const entry = read('src/components/screens/GameEntryScreen.tsx');
    expect(entry).toContain("entryGame === 'loto_traditionnel' && onBoulier");
    expect(entry).toContain('Boulier seul');
    expect(entry).toContain('Cartons papier · voix · TV possible');
    expect(read('src/components/screens/HomeScreen.tsx')).not.toContain('Boulier seul');
  });

  test('écran plein écran, boules 3D, grille accordéon, TV et cache v29', () => {
    const component = read('src/components/Boulier.tsx');
    for (const label of ['Démarrer le tirage', 'Tirer maintenant', 'Répéter', 'Automatique', 'Manuel', 'Quine', 'Double quine', 'Carton plein', 'Numéros sortis', 'TvBoulierScreen']) {
      expect(component).toContain(label);
    }
    const css = read('src/index.css');
    expect(css).toContain('.boulier-ball.is-gold');
    expect(css).toContain('.boulier-ball-disc');
    expect(css).toContain('.boulier-tv-stage');
    expect(read('public/sw.js')).toContain('piza-house-static-v29');
  });


  test('étapes en première vue téléphone, avant réglages, boule réduite mais lisible', () => {
    const component = read('src/components/Boulier.tsx');
    const primary = component.indexOf('boulier-primary-controls');
    const stages = component.indexOf('boulier-stages');
    const secondary = component.indexOf('boulier-secondary-controls');
    const settings = component.indexOf('boulier-settings');
    expect(primary).toBeGreaterThan(-1);
    expect(stages).toBeGreaterThan(primary);
    expect(stages).toBeLessThan(secondary);
    expect(stages).toBeLessThan(settings);
    const css = read('src/index.css');
    expect(css).toContain('.boulier-ball-big { --ball-size: min(44vw, 184px);');
    expect(css).toContain('.boulier-stage-buttons { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }');
    expect(css).not.toContain('.boulier-stage-buttons { grid-template-columns: 1fr; }');
  });

  test('TV Panasonic : panneau entier, grille 1 à 90 bornée en hauteur, libellés et voix sans recouvrement', () => {
    const component = read('src/components/Boulier.tsx');
    expect(component).toContain('boulier-tv-side-title');
    expect(component).toContain('boulier-tv-grid-title');
    const css = read('src/index.css');
    expect(css).toContain('grid-template-rows: auto auto auto minmax(0, 1fr);');
    expect(css).toContain('grid-template-rows: repeat(9, minmax(0, 1fr));');
    expect(css).toContain('width: min(100%, calc(var(--u) * 3.15));');
    expect(css).toContain('.boulier-ball-tv-recent { --ball-size: calc(var(--u) * 4.6); }');
    expect(css).toContain('padding-right: calc(var(--u) * 5.4);');
    expect(css).toContain('overflow: hidden;');
  });

  test('aucun XP, badge, classement ni historique dans le moteur Boulier', () => {
    const server = read('src/server/boulier.ts');
    const routes = read('src/server/routes.ts');
    const boulierRoutes = routes.slice(routes.indexOf("apiRouter.post('/boulier/session'"), routes.indexOf("apiRouter.get('/playlist-categories'"));
    for (const forbidden of ['saveUser', 'mutateUser', 'evaluateBadges', 'historyEntryFromRoom', 'saveRoom']) {
      expect(boulierRoutes).not.toContain(forbidden);
    }
    expect(server).not.toContain('players');
  });
});
