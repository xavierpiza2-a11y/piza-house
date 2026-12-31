import React, { useCallback, useEffect, useState } from 'react';
import {
  AdminEventsPayload,
  createAdminEvent,
  deleteAdminEvent,
  getAdminEvents,
  lsDel,
  lsGet,
  lsSet,
  updateAdminEvent,
} from '../lib/api';
import { AppEvent, EVENT_PREVIEW_KEY, EVENT_REFRESH_EVENT, EVENT_THEMES, EventManualMode, EventTheme, eventStateSentence, eventThemeMeta } from '../lib/events';
import { backgroundImageForEvent, gameImageForEvent, logoImageForEvent } from '../lib/assets3d';
import { AdminAccordion } from './AdminAccordion';

const statusLabel: Record<string, string> = {
  active: '🟢 Actif maintenant',
  scheduled: '🗓️ Programmé',
  ended: '🏁 Terminé',
  disabled: '⏸️ Désactivé manuellement',
  standby: '🟡 En attente de priorité',
};

const toLocalInput = (at: number | null) => {
  if (!at) return '';
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (value: string) => (value ? new Date(value).getTime() : null);
const fmt = (at: number | null) =>
  at ? new Date(at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

interface Draft {
  id?: string;
  name: string;
  theme: EventTheme;
  startsAt: string;
  endsAt: string;
  manual: EventManualMode;
  priority: number;
  toggles: AppEvent['toggles'];
}

const emptyDraft = (): Draft => ({
  name: '',
  theme: 'generique',
  startsAt: '',
  endsAt: '',
  manual: 'auto',
  priority: 0,
  toggles: { theme: true, animation: true, shop: true, categories: true },
});

export const AdminEventsPanel: React.FC = () => {
  const [data, setData] = useState<AdminEventsPayload | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(() => lsGet<AppEvent>(EVENT_PREVIEW_KEY)?.id || null);

  const load = useCallback(async () => setData(await getAdminEvents()), []);
  useEffect(() => { load(); }, [load]);

  const refreshRealEvent = () => {
    lsDel(EVENT_PREVIEW_KEY);
    setPreviewId(null);
    window.dispatchEvent(new CustomEvent(EVENT_REFRESH_EVENT));
  };

  const act = async (fn: () => Promise<{ ok: boolean; error?: string; data?: AdminEventsPayload }>) => {
    setBusy(true); setError('');
    const result = await fn();
    setBusy(false);
    if (!result.ok) { setError(result.error || 'Action impossible.'); return false; }
    if (result.data) setData(result.data); else await load();
    // Toute action admin efface l'aperçu local et applique
    // immédiatement l'événement réel, sans attendre une minute.
    refreshRealEvent();
    return true;
  };

  const saveDraft = async () => {
    if (!draft) return;
    const payload: Partial<AppEvent> = {
      name: draft.name.trim(),
      theme: draft.theme,
      startsAt: fromLocalInput(draft.startsAt),
      endsAt: fromLocalInput(draft.endsAt),
      manual: draft.manual,
      priority: draft.priority,
      toggles: draft.toggles,
      collectionSlug: draft.theme === 'noel' || draft.theme === 'saint-valentin' || draft.theme === 'paques' || draft.theme === 'halloween' || draft.theme === 'ete' || draft.theme === 'anniversaire' ? draft.theme : null,
      categorySlug: draft.theme === 'noel' || draft.theme === 'saint-valentin' || draft.theme === 'paques' || draft.theme === 'halloween' || draft.theme === 'ete' || draft.theme === 'anniversaire' ? draft.theme : null,
    };
    const ok = await act(() => draft.id ? updateAdminEvent(draft.id, payload) : createAdminEvent(payload));
    if (ok) setDraft(null);
  };

  const preview = (event: AppEvent) => {
    lsSet(EVENT_PREVIEW_KEY, event);
    setPreviewId(event.id);
    window.dispatchEvent(new CustomEvent(EVENT_REFRESH_EVENT));
  };
  const clearPreview = () => refreshRealEvent();

  const setManualMode = (event: AppEvent, mode: EventManualMode) => {
    if (mode === event.manual) return;
    const now = Date.now();
    const inDates = (event.startsAt === null || now >= event.startsAt) && (event.endsAt === null || now < event.endsAt)
      && (event.startsAt !== null || event.endsAt !== null);
    const message = mode === 'on'
      ? `Activer « ${event.name} » maintenant ? Les dates seront ignorées jusqu’au retour en mode dates.`
      : mode === 'off'
        ? `Désactiver « ${event.name} » manuellement ? Les dates seront ignorées et les objets achetés resteront conservés.`
        : `Repasser « ${event.name} » selon les dates ? ${inDates ? 'Il redeviendra actif immédiatement car nous sommes dans ses dates.' : 'Il suivra ses dates de début et de fin.'}`;
    if (confirm(message)) act(() => updateAdminEvent(event.id, { manual: mode }));
  };

  return (
    <div>
      <div className="admin-section">
        <div className="admin-section-title">🎉 Événements</div>
        <p className="text-xs text-white/70 mb-3">
          Dates en heure de Paris (Europe/Paris). Activation manuelle prioritaire sur les dates ;
          en cas de chevauchement, la priorité la plus haute gagne, un seul thème visuel à la fois.
          L’événement contrôle la vente et l’affichage : les articles déjà achetés restent conservés,
          équipables et visibles après la fin.
        </p>
        <p className="text-xs text-amber-200/90 mb-3">
          Limite téléphone : le thème dans l’application change dès l’ouverture, sans réinstaller.
          L’icône déjà installée sur l’écran d’accueil Android/iOS n’est pas garantie de changer
          sans réinstallation.
        </p>
{error && <div className="text-sm text-red-300 mb-3">{error}</div>}
        {previewId && (
          <div className="event-preview-admin-note" role="status">
            👁️ Aperçu local actif sur cet appareil uniquement — ce n’est pas l’événement réel.
            Toute action ci-dessous efface l’aperçu et applique l’événement réel immédiatement.
          </div>
        )}
        <div className="flex flex-wrap gap-2 mb-3">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => setDraft(emptyDraft())}>
            ＋ Nouvel événement
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={clearPreview}>
            👁️ Quitter l’aperçu
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={load}>🔄 Actualiser</button>
        </div>

        {!data ? (
          <div className="text-white/70 text-center py-5">Chargement des événements…</div>
        ) : data.events.length === 0 ? (
          <div className="text-white/70 text-center py-5">Aucun événement. Crée le premier avec le bouton ci-dessus.</div>
        ) : data.events.map((event) => (
          <div key={event.id} className="a-item">
            <div className="text-3xl">{eventThemeMeta(event.theme).emoji}</div>
            <div className="a-item-info">
              <div className="a-item-name">{event.name} <span className="text-xs">{statusLabel[event.status]}</span></div>
              <div className="a-item-meta">
                Thème {eventThemeMeta(event.theme).label} · priorité {event.priority} · mode {event.manual === 'auto' ? 'dates' : event.manual === 'on' ? 'manuel activé' : 'manuel désactivé'}
                <br /><strong>{eventStateSentence(event, data.activeId)}</strong>
                {previewId === event.id && <><br />👁️ Aperçu local actif sur cet appareil.</>}
                <br />Du {fmt(event.startsAt)} au {fmt(event.endsAt)}
                <br />{[
                  event.toggles.theme && 'thème',
                  event.toggles.animation && 'animation',
                  event.toggles.shop && 'boutique',
                  event.toggles.categories && 'catégories',
                ].filter(Boolean).join(' · ') || 'aucun élément activé'}
              </div>
              {previewId === event.id && (event.theme === 'noel' || event.theme === 'saint-valentin' || event.theme === 'paques' || event.theme === 'halloween' || event.theme === 'ete' || event.theme === 'anniversaire') && (() => { const previewEvent = { ...event, toggles: { ...event.toggles, theme: true } }; return (
                <div className="event-preview-assets" aria-label={`Aperçu local du logo, des pastilles et des fonds ${event.name}`}>
                  <img className="event-preview-logo" src={logoImageForEvent(previewEvent)} alt={`Logo Piza-House ${event.name}`} />
                  <div className="event-preview-games">
                    {['blindtest','bingo_classique','bingo_express','bingo_defi','bingo_original','loto_traditionnel','echelle_piza'].map((gameType) => (
                      <img key={gameType} src={gameImageForEvent(gameType, previewEvent)} alt="" aria-hidden="true" loading="lazy" decoding="async" />
                    ))}
                  </div>
                  <div className="event-preview-backgrounds">
                    {(['menu','blindtest','quiz','arcade'] as const).map((kind) => (
                      <img key={kind} src={backgroundImageForEvent(kind, previewEvent)} alt="" aria-hidden="true" loading="lazy" decoding="async" />
                    ))}
                  </div>
                  <span>👁️ Aperçu local · logo, pastilles et fonds {event.name}</span>
                </div>
              ); })()}
              <div className="pack-actions">
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => preview(event)}>👁️ Aperçu</button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setDraft({
                  id: event.id, name: event.name, theme: event.theme,
                  startsAt: toLocalInput(event.startsAt), endsAt: toLocalInput(event.endsAt),
                  manual: event.manual, priority: event.priority, toggles: { ...event.toggles },
                })}>✏️ Modifier</button>
                <div className="event-mode-switch" role="group" aria-label={`Mode d’activation de ${event.name}`}>
                  {([
                    ['auto', '🗓️ Selon les dates'],
                    ['on', '▶️ Activé maintenant'],
                    ['off', '⏸️ Désactivé'],
                  ] as [EventManualMode, string][]).map(([mode, label]) => (
                    <button key={mode} type="button" disabled={busy || event.manual === mode}
                      aria-pressed={event.manual === mode}
                      className={`event-mode-btn${event.manual === mode ? ' is-current' : ''}`}
                      onClick={() => setManualMode(event, mode)}>
                      {label}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn btn-danger btn-sm" disabled={busy}
                  onClick={() => {
                    const typed = prompt(`Supprimer l’événement « ${event.name} » ?\n\nTape exactement ce nom pour confirmer :`);
                    if (typed === event.name) act(() => deleteAdminEvent(event.id, typed));
                    else if (typed !== null) alert('Confirmation refusée, rien n’a été supprimé.');
                  }}>
                  🗑️ Supprimer
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {draft && (
        <div className="admin-accordions">
        <AdminAccordion
          key={draft.id || 'nouvel-evenement'}
          defaultOpen
          icon={draft.id ? '✏️' : '＋'}
          title={draft.id ? 'Modifier l’événement' : 'Nouvel événement'}
          detail="Dates, activation, priorité et éléments activés"
        >
          <label className="text-xs font-black">Nom
            <input className="inp" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Ex. Noël, Halloween…" />
          </label>
          <label className="text-xs font-black">Thème
            <select className="inp" value={draft.theme} onChange={(e) => setDraft({ ...draft, theme: e.target.value as EventTheme })}>
              {EVENT_THEMES.map((theme) => <option key={theme.id} value={theme.id}>{theme.emoji} {theme.label}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-xs font-black">Début (Paris)
              <input className="inp" type="datetime-local" value={draft.startsAt} onChange={(e) => setDraft({ ...draft, startsAt: e.target.value })} />
            </label>
            <label className="text-xs font-black">Fin (Paris)
              <input className="inp" type="datetime-local" value={draft.endsAt} onChange={(e) => setDraft({ ...draft, endsAt: e.target.value })} />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-xs font-black">Activation
              <select className="inp" value={draft.manual} onChange={(e) => setDraft({ ...draft, manual: e.target.value as EventManualMode })}>
                <option value="auto">Selon les dates</option>
                <option value="on">Manuelle : activé maintenant</option>
                <option value="off">Manuelle : désactivé</option>
              </select>
            </label>
            <label className="text-xs font-black">Priorité (chevauchement)
              <input className="inp" type="number" min={-100} max={100} value={draft.priority}
                onChange={(e) => setDraft({ ...draft, priority: Number(e.target.value) || 0 })} />
            </label>
          </div>
          <div className="flex flex-wrap gap-3 my-3">
            {([
              ['theme', 'Thème visuel'],
              ['animation', 'Animation'],
              ['shop', 'Boutique'],
              ['categories', 'Catégories playlists'],
            ] as const).map(([key, label]) => (
              <label key={key} className="text-sm font-bold flex items-center gap-2">
                <input type="checkbox" checked={draft.toggles[key]}
                  onChange={(e) => setDraft({ ...draft, toggles: { ...draft.toggles, [key]: e.target.checked } })} />
                {label}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !draft.name.trim()} onClick={saveDraft}>💾 Enregistrer</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setDraft(null)}>Annuler</button>
          </div>
        </AdminAccordion>
        </div>
      )}
    </div>
  );
};
