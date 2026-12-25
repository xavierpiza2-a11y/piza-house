// Soundboard protocole v3 : diffusion à tous les appareils de la salle.
//
// Politique demandée par Xavier : le son est joué sur TOUS les
// téléphones en même temps (hôte et joueurs) et sur la TV si son
// écoute est activée. Le serveur envoie donc un seul événement
// sfx:trigger à toutes les connexions SSE de la salle, avec un délai
// de départ commun pour synchroniser les lectures. L'hôte ne joue pas
// localement au tap : il reçoit la même diffusion que les autres, ce
// qui supprime le doublon « lecture locale + diffusion reçue » sur son
// téléphone. Chaque appareil déduplique par identifiant (voir
// src/lib/audio.ts), y compris entre onglets du même navigateur.
//
// Ce module ne fait que le garde-fou serveur : anti-spam par salle et
// déduplication des identifiants (un double envoi du même tap ne
// rediffuse jamais).

export interface SoundboardTrigger {
  id: string;
  sound: string;
  volume: number;
  ts: number;
  protocol: 3;
  target: 'all';
  delayMs: number;
}

export const SOUNDBOARD_PROTOCOL = 3;
export const SOUNDBOARD_DELAY_MS = 350;
export const SOUNDBOARD_ANTI_SPAM_MS = 650;
const RECENT_WINDOW_MS = 30_000;

export class SoundboardGate {
  private recent = new Map<string, { trigger: SoundboardTrigger; at: number }>();
  private lastAcceptedAt = new Map<string, number>();

  private prune(now: number) {
    for (const [key, entry] of this.recent) {
      if (now - entry.at > RECENT_WINDOW_MS) this.recent.delete(key);
    }
  }

  begin(roomCode: string, input: { id: string; sound: string; volume: number }, now = Date.now()):
    | { kind: 'duplicate'; trigger: SoundboardTrigger }
    | { kind: 'spam' }
    | { kind: 'broadcast'; trigger: SoundboardTrigger } {
    this.prune(now);
    const room = roomCode.toUpperCase();
    const key = `${room}:${input.id}`;
    const recent = this.recent.get(key);
    if (recent) return { kind: 'duplicate', trigger: recent.trigger };
    const last = this.lastAcceptedAt.get(room) || 0;
    if (now - last < SOUNDBOARD_ANTI_SPAM_MS) return { kind: 'spam' };
    this.lastAcceptedAt.set(room, now);
    const trigger: SoundboardTrigger = {
      ...input, ts: now, protocol: SOUNDBOARD_PROTOCOL, target: 'all', delayMs: SOUNDBOARD_DELAY_MS,
    };
    this.recent.set(key, { trigger, at: now });
    return { kind: 'broadcast', trigger };
  }
}

export const soundboardGate = new SoundboardGate();
