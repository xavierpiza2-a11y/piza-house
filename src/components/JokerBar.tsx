import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Player, Room, UserProfile, isBingoType, isNumberGameType } from '../types';
import { getMyJokerState, useJoker as apiUseJoker } from '../lib/api';
import { MAX_JOKERS_PER_GAME, SELECTION_JOKERS, SHOP_JOKERS, applicableJokersForGame, cleanJokersUsed } from '../lib/shop';
import {
  JOKER_FALLBACK,
  JOKER_ORDER,
  inventoryCount,
  itemDesc,
  itemEmoji,
  itemId,
  itemName,
  jokerImage,
  normalizeCatalog,
} from './Cosmetics';

// ── Jokers en partie ────────────────────────────────────────────────
// Règles affichées : compte connecté uniquement, max 3 jokers de types différents par partie,
// l'hôte peut désactiver les jokers pour la salle. L'état privé
// (réponse éliminée par l'indice…) est récupéré via getMyJokerState
// à l'entrée et à chaque changement de manche/phase, pour la reprise
// après déconnexion. L'état public minimal vient de room.players.

export interface JokerContext {
  /** Blind Test : déjà répondu cette manche */
  answered?: boolean;
  /** Bingo musical : tentative déjà posée cette manche */
  attempted?: boolean;
  /** Compteur général à 0 (hors bonus personnel) */
  expired?: boolean;
  /** Musique pas encore audible / pause : pas d'action de manche */
  blocked?: boolean;
}

interface PrivateJokerState {
  jokerUsed?: string | null;
  jokersUsed?: string[];
  jokersRemaining?: number;
  hintEliminated?: number | null;
  hintRound?: number | null;
  timeBonusUntil?: number | null;
  secondRound?: number | null;
  secondConsumedRound?: number | null;
  shieldRound?: number | null;
  shieldArmed?: boolean;
  doubleArmed?: boolean;
  souvenirCellId?: string | null;
  regridRound?: number | null;
  regridConsumedRound?: number | null;
}

function parsePrivateState(res: any): { state: PrivateJokerState; jokers?: any } {
  if (!res || typeof res !== 'object') return { state: {} };
  const s = res.jokerState ?? res.state ?? res;
  return {
    state: {
      jokerUsed: res.jokerUsed ?? s.jokerUsed ?? null,
      jokersUsed: cleanJokersUsed(res.jokersUsed ?? s.jokersUsed, res.jokerUsed ?? s.jokerUsed),
      jokersRemaining: res.jokersRemaining ?? s.jokersRemaining,
      hintEliminated: res.hintEliminated ?? s.hintEliminated ?? null,
      hintRound: s.hintRound ?? res.hintRound ?? null,
      timeBonusUntil: res.timeBonusUntil ?? s.timeBonusUntil ?? null,
      secondRound: s.secondRound ?? s.secondArmedRound ?? res.secondRound ?? null,
      secondConsumedRound: s.secondConsumedRound ?? res.secondConsumedRound ?? null,
      shieldRound: s.shieldRound ?? s.shieldFromRound ?? res.shieldRound ?? null,
      shieldArmed: !!(s.shieldArmed ?? res.shieldArmed),
      doubleArmed: !!(s.doubleArmed ?? res.doubleArmed),
      souvenirCellId: s.souvenirCellId ?? res.souvenirCellId ?? null,
      regridRound: s.regridRound ?? res.regridRound ?? null,
      regridConsumedRound: s.regridConsumedRound ?? res.regridConsumedRound ?? null,
    },
    jokers: res.jokers ?? res.profile?.jokers,
  };
}

const catalogMeta = () => {
  const map: Record<string, { name: string; emoji: string; desc: string }> = {};
  for (const item of normalizeCatalog(SHOP_JOKERS)) {
    const id = itemId(item);
    if (!id) continue;
    map[id] = {
      name: itemName(item),
      emoji: itemEmoji(item),
      desc: JOKER_FALLBACK[id]?.desc || itemDesc(item) || '',
    };
  }
  for (const id of JOKER_ORDER) {
    if (!map[id]) map[id] = { ...JOKER_FALLBACK[id] };
    if (!map[id].desc) map[id].desc = JOKER_FALLBACK[id]?.desc || '';
  }
  return map;
};

export function useMyJoker(opts: {
  room: Room;
  roomCode: string;
  player: Player;
  profile: UserProfile | null;
  context?: JokerContext;
  onJokersChange?: (jokers: any) => void;
}) {
  const { room, roomCode, player, profile, context = {}, onJokersChange } = opts;
  const me: any = room.players?.[player.id];
  const jokersEnabled = (room as any).jokersEnabled !== false;
  const connected = !!profile && !!me && !me.guest;

  const [priv, setPriv] = useState<PrivateJokerState>({});
  const [localUsed, setLocalUsed] = useState<string[]>([]);
  const [localInventory, setLocalInventory] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>('');
  const [secondConsumedRound, setSecondConsumedRound] = useState<number | null>(null);
  const [regridConsumedRound, setRegridConsumedRound] = useState<number | null>(null);
  // Joker en attente de choix de case (rattrapage / souvenir / échange) :
  // rien n'est consommé tant que la case n'est pas choisie.
  const [selecting, setSelecting] = useState<string | null>(null);
  const [echelleHint, setEchelleHint] = useState<string>('');
  const [now, setNow] = useState(() => Date.now());
  const fetchSeq = useRef(0);

  const inventory = localInventory ?? (profile as any)?.jokers;
  const publicState: PrivateJokerState = me?.jokerState || {};
  const jokersUsed: string[] = cleanJokersUsed(
    [...localUsed, ...(priv.jokersUsed || []), ...((me?.jokersUsed as string[]) || [])],
    priv.jokerUsed || me?.jokerUsed
  );
  const jokerUsed: string | null = jokersUsed[jokersUsed.length - 1] || null;
  const jokersRemaining = Math.max(0, MAX_JOKERS_PER_GAME - jokersUsed.length);

  const timeBonusUntil = priv.timeBonusUntil ?? publicState.timeBonusUntil ?? null;
  const bonusLeft = timeBonusUntil ? Math.max(0, (timeBonusUntil - now) / 1000) : 0;

  // Compteur personnel du bonus : re-rendu régulier tant qu'il court,
  // pour garder réponses/tampons actifs après le 0 du compteur général.
  useEffect(() => {
    if (!timeBonusUntil || timeBonusUntil <= Date.now()) return;
    const interval = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(interval);
  }, [timeBonusUntil]);

  const refresh = useCallback(async () => {
    if (!connected || !jokersEnabled) return;
    const seq = ++fetchSeq.current;
    try {
      const res: any = await getMyJokerState(roomCode, player.id);
      if (seq !== fetchSeq.current || !res) return;
      const parsed = parsePrivateState(res);
      setPriv(parsed.state);
      if (parsed.jokers) {
        setLocalInventory(parsed.jokers);
        onJokersChange?.(parsed.jokers);
      }
    } catch {
      /* état privé indisponible : l'état public de la salle suffit */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, jokersEnabled, roomCode, player.id]);

  // Entrée en partie, reconnexion, changement de manche ou de phase
  useEffect(() => {
    refresh();
  }, [refresh, room.currentQ, room.phase]);

  const hintRound = priv.hintRound ?? publicState.hintRound ?? null;
  const hintEliminated =
    priv.hintEliminated != null && (hintRound == null || hintRound === room.currentQ)
      ? priv.hintEliminated
      : null;

  const secondRound = priv.secondRound ?? publicState.secondRound ?? null;
  const secondAvailable =
    secondRound === room.currentQ &&
    secondConsumedRound !== room.currentQ &&
    priv.secondConsumedRound !== room.currentQ;
  const regridRound = priv.regridRound ?? publicState.regridRound ?? null;
  const regridAvailable =
    regridRound === room.currentQ &&
    regridConsumedRound !== room.currentQ &&
    priv.regridConsumedRound !== room.currentQ;
  const souvenirCellId =
    (priv.souvenirCellId !== undefined ? priv.souvenirCellId : publicState.souvenirCellId) || null;
  const shieldRound = priv.shieldRound ?? publicState.shieldRound ?? null;
  // Backend : bouclier armé = jokerState public vide ; shieldRound
  // n'apparaît qu'à la révélation de la manche protégée.
  const shieldActive =
    jokersUsed.includes('shield') && (!!priv.shieldArmed || shieldRound == null);
  const shieldProtectedRound = jokersUsed.includes('shield') ? shieldRound : null;
  const doubleArmed =
    jokersUsed.includes('double') && !!(priv.doubleArmed || publicState.doubleArmed || localUsed.includes('double'));

  const isBlind = room.gameType === 'blindtest' || room.gameType === 'blind_survie';
  const isMusicalBingo = isBingoType(room.gameType) && !isNumberGameType(room.gameType);
  const inMusic = room.phase === 'music';
  const inReveal = room.phase === 'reveal';
  const timeOk = !context.expired || bonusLeft > 0;

  const usable = (id: string): boolean => {
    if (!connected || !jokersEnabled || busy) return false;
    if (jokersUsed.includes(id) || jokersUsed.length >= MAX_JOKERS_PER_GAME) return false;
    if (inventoryCount(inventory, id) <= 0) return false;
    switch (id) {
      case 'hint':
        return isBlind && inMusic && !context.answered && timeOk && !context.blocked;
      case 'time':
        return (
          (isBlind || isMusicalBingo) &&
          inMusic &&
          !context.answered &&
          !context.attempted &&
          timeOk &&
          !context.blocked
        );
      case 'second':
        return isMusicalBingo && inMusic && timeOk && !context.blocked;
      case 'catchup':
        return isMusicalBingo && (inReveal || room.phase === 'interlude' || (inMusic && room.currentQ > 0));
      case 'regrid':
        return isMusicalBingo && inMusic && !!context.attempted && timeOk && !context.blocked;
      case 'souvenir':
        return isMusicalBingo && (inMusic || inReveal || room.phase === 'interlude' || room.phase === 'lobby');
      case 'swap':
        return isMusicalBingo && room.currentQ * 2 < room.questions.length;
      case 'shield':
        return (isBlind || isMusicalBingo) && (inMusic || inReveal || room.phase === 'lobby');
      case 'echelle_hint': case 'echelle_swap': case 'echelle_second':
        return room.gameType==='echelle_piza' && room.echelle?.stage==='ranking' && room.echelle.captainId===player.id;
      case 'double':
        return room.phase === 'lobby' || inMusic || inReveal;
      default:
        return false;
    }
  };

  // Seuls les jokers utilisables dans ce mode sont affichés.
  const applicableIds = applicableJokersForGame(room.gameType);
  const usableIds = applicableIds.filter(usable);
  // Pastilles toujours visibles pour un joueur connecté : stock à 0,
  // joker non utilisable ici ou jokers désactivés par l'hôte = grisé.
  // Légende : rangée jokers absente. Éliminé spectateur : idem.
  const visible = connected
    && !(room.gameType === 'blind_survie' && room.survieDifficulty === 'legende')
    && !(room.gameType === 'blind_survie' && room.survie && !room.survie.players[player.id]?.alive);

  const doUse = async (id: string, cellId?: string) => {
    if (busy || jokersUsed.includes(id) || jokersUsed.length >= MAX_JOKERS_PER_GAME) return;
    // Rattrapage / souvenir / échange : premier tap = mode choix de
    // case, le joker n'est consommé qu'au tap sur la case choisie.
    if ((SELECTION_JOKERS as string[]).includes(id) && !cellId) {
      setSelecting((prev) => (prev === id ? null : id));
      setError('');
      return;
    }
    setBusy(id);
    setError('');
    try {
      const res: any = await apiUseJoker(roomCode, player.id, id as any, cellId);
      if (!res || res.ok === false) {
        setError(
          (res && (res.error || res.message)) ||
            'Joker refusé pour le moment, réessaie dans un instant.',
        );
        return;
      }
      setSelecting(null);
      if(res.echelleHint) setEchelleHint(res.echelleHint);
      setLocalUsed((prev) => cleanJokersUsed([...prev, ...((res.jokersUsed as string[]) || []), id]));
      const parsed = parsePrivateState(res);
      setPriv((prev) => ({
        ...prev,
        ...parsed.state,
        jokerUsed: id,
        jokersUsed: cleanJokersUsed([...(prev.jokersUsed || []), ...((res.jokersUsed as string[]) || []), id]),
        hintEliminated:
          res.hintEliminated ?? parsed.state.hintEliminated ?? prev.hintEliminated,
        hintRound: id === 'hint' ? room.currentQ : parsed.state.hintRound ?? prev.hintRound,
        timeBonusUntil:
          res.timeBonusUntil ?? parsed.state.timeBonusUntil ?? prev.timeBonusUntil,
        secondRound: id === 'second' ? room.currentQ : parsed.state.secondRound ?? prev.secondRound,
        regridRound: id === 'regrid' ? room.currentQ : parsed.state.regridRound ?? prev.regridRound,
        souvenirCellId: id === 'souvenir' ? (cellId ?? null) : parsed.state.souvenirCellId ?? prev.souvenirCellId,
        shieldRound: id === 'shield' ? room.currentQ : parsed.state.shieldRound ?? prev.shieldRound,
        doubleArmed: id === 'double' ? true : parsed.state.doubleArmed,
      }));
      const nextInventory =
        res.jokers ??
        parsed.jokers ??
        (inventory
          ? { ...inventory, [id]: Math.max(0, inventoryCount(inventory, id) - 1) }
          : inventory);
      if (nextInventory) {
        setLocalInventory(nextInventory);
        onJokersChange?.(nextInventory);
      }
      setNow(Date.now());
      refresh();
    } catch {
      setError('Joker refusé pour le moment, réessaie dans un instant.');
    } finally {
      setBusy(null);
    }
  };

  return {
    visible,
    jokersEnabled,
    connected,
    inventory,
    jokerUsed,
    jokersUsed,
    jokersRemaining,
    usableIds,
    applicableIds,
    busy,
    error,
    doUse,
    hintEliminated,
    timeBonusUntil,
    bonusLeft,
    secondAvailable,
    secondConsumed: secondConsumedRound === room.currentQ || priv.secondConsumedRound === room.currentQ,
    markSecondConsumed: () => setSecondConsumedRound(room.currentQ),
    regridAvailable,
    regridConsumed: regridConsumedRound === room.currentQ || priv.regridConsumedRound === room.currentQ,
    markRegridConsumed: () => setRegridConsumedRound(room.currentQ),
    souvenirCellId,
    echelleHint,
    selecting,
    cancelSelection: () => setSelecting(null),
    useOnCell: (cellId: string) => { if (selecting) void doUse(selecting, cellId); },
    shieldActive,
    shieldProtectedRound,
    doubleArmed,
    context,
    meta: catalogMeta(),
    refresh,
  };
}

export type JokerController = ReturnType<typeof useMyJoker>;

export const JokerBar: React.FC<{ joker: JokerController }> = ({ joker }) => {
  if (!joker.visible) return null;
  const activeEffects = [
    joker.doubleArmed ? '✨ Étoiles doublées' : null,
    joker.bonusLeft > 0 ? `⏱️ Temps bonus ${Math.ceil(joker.bonusLeft)} s` : null,
    joker.secondAvailable && !joker.secondConsumed ? '🔁 Seconde chance prête' : null,
    joker.regridAvailable && !joker.regridConsumed ? '🔄 Seconde grille : retapez une case' : null,
    joker.souvenirCellId ? '📌 Tampon souvenir posé' : null,
    joker.shieldActive ? '🛡️ Bouclier actif' : null,
  ].filter(Boolean) as string[];
  const usedNames = joker.jokersUsed.map((id) => joker.meta[id]?.name || id);
  const selectingName = joker.selecting ? joker.meta[joker.selecting]?.name || joker.selecting : null;
  const status = joker.selecting
    ? `🃏 ${selectingName} : ${joker.selecting==='echelle_hint'?'tape le joueur à éclairer':joker.selecting==='echelle_swap'?'tape les deux joueurs à échanger':`tape la case de ta grille${joker.selecting === 'catchup' ? ' que tu avais oubliée' : joker.selecting === 'souvenir' ? ' à marquer' : ' à échanger'}`}`
    : joker.error
    ? `⚠️ ${joker.error}`
    : !joker.jokersEnabled
      ? '🚫 Jokers désactivés par l’hôte'
      : joker.busy
        ? '⏳ Joker en cours…'
        : joker.jokersUsed.length
          ? `🃏 ${joker.jokersUsed.length}/${Math.min(3, joker.applicableIds.length)} joker${joker.applicableIds.length > 1 ? 's' : ''} utilisé${joker.jokersUsed.length > 1 ? 's' : ''} (${usedNames.join(', ')})${activeEffects.length ? ` — ${activeEffects.join(' · ')}` : ''}`
          : joker.applicableIds.length <= 1
            ? '🃏 Joker utilisable ici : Étoiles doublées'
            : '🃏 Jusqu’à 3 jokers, types différents';

  return (
    <section
      className={`joker-pills-wrap ${joker.jokersEnabled ? '' : 'jokers-off'}`}
      aria-label="Tes jokers utilisables dans ce mode, un tap pour activer"
    >
      <div className="joker-pills" role="group" aria-label="Pastilles jokers">
        {joker.applicableIds.map((id) => {
          const meta = joker.meta[id];
          const qty = inventoryCount(joker.inventory, id);
          const isUsed = joker.jokersUsed.includes(id);
          const isUsable = joker.usableIds.includes(id);
          const img = jokerImage(id);
          const state = isUsed
            ? 'used'
            : !joker.jokersEnabled
              ? 'host-off'
              : qty <= 0
                ? 'empty'
                : isUsable
                  ? 'available'
                  : 'unavailable';
          return (
            <button
              key={id}
              type="button"
              className={`joker-pill state-${state} ${id === 'double' && joker.doubleArmed ? 'pulse' : ''} ${joker.busy === id ? 'busy' : ''} ${joker.selecting === id ? 'selecting' : ''}`}
              disabled={!isUsable}
              title={`${meta?.name || id} — ${meta?.desc || ''} (×${qty})`}
              aria-label={`${meta?.name || id}, ${qty} en stock${isUsed ? ', déjà utilisé dans cette partie' : isUsable ? ', un tap pour activer' : ', non utilisable pour le moment'}`}
              onClick={() => joker.doUse(id)}
            >
              {img ? (
                <img
                  src={img}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="joker-pill-img"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              ) : null}
              <span className="joker-pill-emoji" aria-hidden="true">{meta?.emoji}</span>
              <span className="joker-pill-qty" aria-hidden="true">×{qty}</span>
              {isUsed && <span className="joker-pill-check" aria-hidden="true">✓</span>}
            </button>
          );
        })}
      </div>
      {status && (
        <div className={`joker-pill-status ${joker.error && !joker.selecting ? 'error' : ''}`} role={joker.error && !joker.selecting ? 'alert' : 'status'}>
          {status}
          {joker.selecting && (
            <button type="button" className="joker-select-cancel" onClick={joker.cancelSelection}>
              Annuler
            </button>
          )}
        </div>
      )}
    </section>
  );
};
