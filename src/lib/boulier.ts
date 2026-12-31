// Mode « Boulier seul » : tirage 1 à 90 pour cartons papier.
// Aucun joueur, aucun compte, aucun XP, badge, classement ni historique :
// le serveur ne publie que les numéros déjà sortis, jamais l'ordre futur.
import { ORIGINAL_NUMBER_EXPRESSIONS } from './originalVoice';
import type { LotoVoiceId } from './lotoVoices';
export type { LotoVoiceId };

export const BOULIER_MAX = 90;
export const BOULIER_DEFAULT_SPEED_SEC = 12;
export const BOULIER_MIN_SPEED_SEC = 5;
export const BOULIER_MAX_SPEED_SEC = 20;

export type BoulierMode = 'auto' | 'manual';
export type BoulierStatus = 'ready' | 'running' | 'paused' | 'stage' | 'finished';
export type BoulierStage = 'quine' | 'double' | 'carton';
export type BoulierVoiceTarget = 'phone' | 'tv' | 'off';

export interface BoulierVoiceEvent {
  id: string;
  kind: 'number' | 'stage';
  number?: number;
  stage?: BoulierStage;
  target: BoulierVoiceTarget;
  at: number;
  // Voix figée au moment de l'événement : changer de voix pendant
  // l'annonce ne l'interrompt pas, effet au prochain numéro.
  voiceStyle?: LotoVoiceId;
  relanceIndex?: number | null;
}

export interface BoulierPublicState {
  id: string;
  generation: number;
  version: number;
  status: BoulierStatus;
  mode: BoulierMode;
  speedSec: number;
  voiceEnabled: boolean;
  voiceStyle: LotoVoiceId;
  voiceTarget: BoulierVoiceTarget;
  tvListenEnabled: boolean;
  drawnNumbers: number[];
  currentNumber: number | null;
  remainingCount: number;
  nextDrawAt: number | null;
  pausedRemainingMs: number | null;
  stage: BoulierStage | null;
  stageAt: number | null;
  voiceEvent: BoulierVoiceEvent | null;
  createdAt: number;
  updatedAt: number;
  serverNow: number;
}

export function normalizeBoulierSpeedSec(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return BOULIER_DEFAULT_SPEED_SEC;
  return Math.min(BOULIER_MAX_SPEED_SEC, Math.max(BOULIER_MIN_SPEED_SEC, Math.round(value)));
}

export function boulierExpression(number: number | null): string {
  if (number == null) return '';
  return ORIGINAL_NUMBER_EXPRESSIONS[number] || '';
}

export function boulierStageLabel(stage: BoulierStage | null): string {
  if (stage === 'quine') return 'Quine !';
  if (stage === 'double') return 'Double quine !';
  if (stage === 'carton') return 'Carton plein !';
  return '';
}

/** Couleur par dizaine, comme les boules colorées des exemples validés. */
export function boulierBallTone(number: number): number {
  return Math.min(8, Math.max(0, Math.floor((number - 1) / 10)));
}

export type BoulierAction =
  | { type: 'start' }
  | { type: 'draw' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'set-mode'; mode: BoulierMode }
  | { type: 'set-speed'; speedSec: number }
  | { type: 'set-voice'; enabled: boolean }
  | { type: 'set-voice-style'; voiceStyle: LotoVoiceId }
  | { type: 'repeat' }
  | { type: 'stage'; stage: BoulierStage }
  | { type: 'restart' };
