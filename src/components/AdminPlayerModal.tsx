import React, { useEffect, useMemo, useState } from 'react';
import { UserProfile } from '../types';
import { BADGES, DESIGN_AVATARS, levelFor } from '../lib/constants';
import { AvatarDisplay } from './AvatarDisplay';
import { SHOP_COSMETICS, SHOP_JOKERS } from '../lib/shop';
import {
  AdminJournalEntryClient,
  getAdminJournal,
  giftAdminUser,
  resendAdminVerification,
  resetAdminPassword,
  verifyAdminEmailManually,
} from '../lib/api';

// Refonte Modifier le joueur (validée par Xavier le 1er janvier 2027) :
// résumé + accordéons directs + inventaire cherchable + barre fixe des
// changements en attente. Enregistrement différé en un seul appel atomique
// journalisé (voir App.handleAdminSavePlayer) ; cadeau et sécurité restent
// immédiats, avec motif et confirmation du prénom exact, inchangés.

export interface AdminPlayerSaveOptions {
  baseline: UserProfile;
  confirmName: string;
  reason: string;
}

interface AdminPlayerModalProps {
  onClose: () => void;
  player: UserProfile | null;
  onSave: (updated: UserProfile, options: AdminPlayerSaveOptions) => Promise<UserProfile>;
}

type Section = 'compte' | 'points' | 'offrir' | 'inventaire' | 'securite' | 'journal';
type InvKind = 'avatars' | 'badges' | 'cosmetiques' | 'jokers';
type InvFilter = 'tous' | 'possedes' | 'a-debloquer';

const clone = (p: UserProfile): UserProfile => ({
  ...p,
  xp: p.xp || 0,
  stars: p.stars || 0,
  unlockedAvatars: [...(p.unlockedAvatars || [])],
  badges: [...(p.badges || [])],
  unlockedCosmetics: [...(p.unlockedCosmetics || [])],
  jokers: { ...(p.jokers || {}) } as UserProfile['jokers'],
});

const fmt = (n: number) => n.toLocaleString('fr-FR');

export const AdminPlayerModal: React.FC<AdminPlayerModalProps> = ({ onClose, player, onSave }) => {
  const [baseline, setBaseline] = useState<UserProfile | null>(null);
  const [editData, setEditData] = useState<UserProfile | null>(null);
  const [open, setOpen] = useState<Section | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [renameConfirm, setRenameConfirm] = useState('');
  const [editReason, setEditReason] = useState('');
  const [showPending, setShowPending] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [bulkConfirm, setBulkConfirm] = useState<string | null>(null);
  const [invKind, setInvKind] = useState<InvKind>('avatars');
  const [invFilter, setInvFilter] = useState<InvFilter>('tous');
  const [invSearch, setInvSearch] = useState('');
  const [giftType, setGiftType] = useState<'stars' | 'joker' | 'cosmetic' | 'avatar'>('stars');
  const [giftAmount, setGiftAmount] = useState(50);
  const [giftItemId, setGiftItemId] = useState(SHOP_JOKERS[0]?.id || '');
  const [giftReason, setGiftReason] = useState('');
  const [giftConfirm, setGiftConfirm] = useState('');
  const [securityConfirm, setSecurityConfirm] = useState('');
  const [securityReason, setSecurityReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [journal, setJournal] = useState<AdminJournalEntryClient[]>([]);

  useEffect(() => {
    if (!player) return;
    const base = clone(player);
    setBaseline(base);
    setEditData(clone(player));
    setOpen(null);
    setError(''); setMessage(''); setRenameConfirm(''); setEditReason('');
    setShowPending(false); setConfirmClose(false); setBulkConfirm(null);
    setInvKind('avatars'); setInvFilter('tous'); setInvSearch('');
    setGiftType('stars'); setGiftAmount(50); setGiftItemId(SHOP_JOKERS[0]?.id || '');
    setGiftReason(''); setGiftConfirm(''); setSecurityConfirm(''); setSecurityReason('');
    setTemporaryPassword('');
    let cancelled = false;
    getAdminJournal(player.uid).then((entries) => { if (!cancelled) setJournal(entries); });
    return () => { cancelled = true; };
  }, [player]);

  const pending = useMemo(() => {
    if (!baseline || !editData) return [] as string[];
    const parts: string[] = [];
    if (editData.name.trim() !== baseline.name) parts.push(`Prénom « ${baseline.name} » → « ${editData.name.trim() || '…'} »`);
    if ((editData.xp || 0) !== (baseline.xp || 0)) parts.push(`XP ${fmt(baseline.xp || 0)} → ${fmt(editData.xp || 0)}`);
    if ((editData.stars || 0) !== (baseline.stars || 0)) parts.push(`Étoiles ${fmt(baseline.stars || 0)} → ${fmt(editData.stars || 0)}`);
    const diff = (label: string, a: string[] = [], b: string[] = []) => {
      const added = b.filter((x) => !a.includes(x)).length;
      const removed = a.filter((x) => !b.includes(x)).length;
      if (added) parts.push(`${label} : +${added} débloqué${added > 1 ? 's' : ''}`);
      if (removed) parts.push(`${label} : −${removed} retiré${removed > 1 ? 's' : ''}`);
    };
    diff('Avatars', baseline.unlockedAvatars, editData.unlockedAvatars);
    diff('Badges', baseline.badges, editData.badges);
    diff('Cosmétiques', baseline.unlockedCosmetics, editData.unlockedCosmetics);
    const jokerIds = new Set([...Object.keys(baseline.jokers || {}), ...Object.keys(editData.jokers || {})]);
    for (const id of jokerIds) {
      const before = (baseline.jokers as any)?.[id] || 0;
      const after = (editData.jokers as any)?.[id] || 0;
      if (before !== after) parts.push(`Joker ${SHOP_JOKERS.find((j) => j.id === id)?.name || id} : ${before} → ${after}`);
    }
    return parts;
  }, [baseline, editData]);

  if (!player || !baseline || !editData) return null;

  const lvl = levelFor(editData.xp, player.progression?.levelFloor);
  const baseLvl = levelFor(baseline.xp, player.progression?.levelFloor);
  const renamed = editData.name.trim() !== baseline.name;
  const lowered = (editData.xp || 0) < (baseline.xp || 0) || (editData.stars || 0) < (baseline.stars || 0);
  const [lowerConfirmed, setLowerConfirmed] = [bulkConfirm === 'lower', (v: boolean) => setBulkConfirm(v ? 'lower' : null)];

  const refreshJournal = async () => setJournal(await getAdminJournal(player.uid));

  const requestClose = () => {
    if (pending.length > 0 && !confirmClose) { setConfirmClose(true); return; }
    onClose();
  };

  const applyImmediate = (user: any) => {
    if (!user) return;
    const next = clone({ ...baseline, ...user });
    setBaseline(next);
    setEditData((prev) => prev ? clone({
      ...prev,
      stars: user.stars ?? prev.stars,
      unlockedAvatars: user.unlockedAvatars || prev.unlockedAvatars,
      unlockedCosmetics: user.unlockedCosmetics || prev.unlockedCosmetics,
      jokers: user.jokers || prev.jokers,
      emailVerified: user.emailVerified ?? prev.emailVerified,
      emailVerifiedAt: user.emailVerifiedAt ?? prev.emailVerifiedAt,
    }) : prev);
  };

  const handleSave = async () => {
    if (!pending.length) return;
    if (renamed && renameConfirm !== baseline.name) {
      setOpen('compte');
      setError(`Pour renommer, tape exactement l’ancien prénom « ${baseline.name} » dans la section Compte.`);
      return;
    }
    if (lowered && !lowerConfirmed) {
      setBulkConfirm('lower');
      setError('Baisse XP ou étoiles : confirme-la dans la barre du bas avant d’enregistrer.');
      return;
    }
    setSaving(true); setError(''); setMessage('');
    try {
      const saved = await onSave({ ...editData, name: editData.name.trim() }, {
        baseline, confirmName: renameConfirm, reason: editReason.trim(),
      });
      const next = clone(saved);
      setBaseline(next); setEditData(clone(saved));
      setRenameConfirm(''); setEditReason(''); setBulkConfirm(null); setConfirmClose(false);
      setMessage('Modifications enregistrées et journalisées (avant → après).');
      await refreshJournal();
    } catch (err: any) {
      setError(err?.message || 'Enregistrement impossible.');
    } finally { setSaving(false); }
  };

  const handleGift = async () => {
    if (giftConfirm.trim() !== baseline.name || !giftReason.trim()) return;
    setBusy(true); setError(''); setMessage('');
    const result = await giftAdminUser(player.uid, {
      type: giftType,
      amount: giftType === 'stars' || giftType === 'joker' ? giftAmount : undefined,
      itemId: giftType === 'stars' ? undefined : giftItemId,
      reason: giftReason.trim(),
      confirmName: giftConfirm.trim(),
    });
    setBusy(false);
    if (!result.ok) { setError(result.error || 'Cadeau refusé.'); return; }
    applyImmediate(result.data?.user);
    setMessage(`${result.data?.detail || 'Cadeau offert.'} Motif enregistré dans le journal.`);
    setGiftReason(''); setGiftConfirm('');
    await refreshJournal();
  };

  const handleResetPassword = async () => {
    if (securityConfirm.trim() !== baseline.name) return;
    setBusy(true); setError(''); setMessage(''); setTemporaryPassword('');
    const result = await resetAdminPassword(player.uid, securityConfirm.trim(), securityReason.trim() || 'Réinitialisation demandée');
    setBusy(false);
    if (!result.ok) { setError(result.error || 'Réinitialisation refusée.'); return; }
    setTemporaryPassword(result.data?.temporaryPassword || '');
    setMessage('Mot de passe réinitialisé. Les anciennes sessions de ce joueur sont déconnectées.');
    setSecurityConfirm('');
    await refreshJournal();
  };

  const handleResendVerification = async () => {
    setBusy(true); setError(''); setMessage('');
    const result = await resendAdminVerification(player.uid, securityReason.trim() || 'Renvoi demandé');
    setBusy(false);
    if (!result.ok) { setError(result.error || 'Renvoi refusé.'); return; }
    setMessage(result.data?.message || 'E-mail de vérification renvoyé.');
    await refreshJournal();
  };

  const handleVerifyManually = async () => {
    if (securityConfirm.trim() !== baseline.name) return;
    setBusy(true); setError(''); setMessage('');
    const result = await verifyAdminEmailManually(player.uid, securityConfirm.trim(), securityReason.trim() || 'Validation manuelle');
    setBusy(false);
    if (!result.ok) { setError(result.error || 'Validation refusée.'); return; }
    applyImmediate(result.data?.user);
    setMessage('Adresse e-mail validée manuellement. Action enregistrée dans le journal.');
    setSecurityConfirm('');
    await refreshJournal();
  };

  const toggleList = (field: 'unlockedAvatars' | 'badges' | 'unlockedCosmetics', id: string) => {
    setEditData((prev) => {
      if (!prev) return prev;
      const list = prev[field] || [];
      return { ...prev, [field]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] };
    });
  };

  const bulk = (kind: InvKind, unlockAll: boolean) => {
    const key = `${kind}-${unlockAll ? 'all' : 'none'}`;
    if (bulkConfirm !== key) { setBulkConfirm(key); return; }
    setBulkConfirm(null);
    setEditData((prev) => {
      if (!prev) return prev;
      if (kind === 'avatars') return { ...prev, unlockedAvatars: unlockAll ? Object.keys(DESIGN_AVATARS) : [] };
      if (kind === 'badges') return { ...prev, badges: unlockAll ? BADGES.map((b) => b.id) : [] };
      if (kind === 'cosmetiques') return { ...prev, unlockedCosmetics: unlockAll ? SHOP_COSMETICS.map((c) => c.id) : [] };
      return prev;
    });
  };

  const invItems = (() => {
    const q = invSearch.trim().toLowerCase();
    const match = (name: string, owned: boolean) =>
      (!q || name.toLowerCase().includes(q)) &&
      (invFilter === 'tous' || (invFilter === 'possedes') === owned);
    if (invKind === 'avatars') return Object.values(DESIGN_AVATARS)
      .map((a) => ({ id: a.id, name: a.name, desc: a.desc, icon: '', svg: a.svg(26), owned: (editData.unlockedAvatars || []).includes(a.id), field: 'unlockedAvatars' as const }))
      .filter((i) => match(i.name, i.owned));
    if (invKind === 'badges') return BADGES
      .map((b) => ({ id: b.id, name: b.name, desc: b.desc, icon: b.icon, svg: '', owned: (editData.badges || []).includes(b.id), field: 'badges' as const }))
      .filter((i) => match(i.name, i.owned));
    if (invKind === 'cosmetiques') return SHOP_COSMETICS
      .map((c) => ({ id: c.id, name: c.name, desc: c.desc, icon: c.icon, svg: '', owned: (editData.unlockedCosmetics || []).includes(c.id), field: 'unlockedCosmetics' as const }))
      .filter((i) => match(i.name, i.owned));
    return [];
  })();

  const sectionHead = (id: Section, title: string, summary: string) => (
    <button type="button" className={`admin-player-acc-head${open === id ? ' is-open' : ''}`}
      aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
      <span className="admin-player-acc-title">{title}</span>
      <span className="admin-player-acc-summary">{summary}</span>
      <span aria-hidden="true">{open === id ? '▾' : '▸'}</span>
    </button>
  );

  const giftTypes: Array<{ id: typeof giftType; label: string }> = [
    { id: 'stars', label: '⭐ Étoiles' }, { id: 'joker', label: '🃏 Joker' },
    { id: 'cosmetic', label: '🎨 Cosmétique' }, { id: 'avatar', label: '🎭 Avatar' },
  ];

  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) requestClose(); }}>
      <div className="modal-box admin-player-modal max-w-[500px] max-h-[92vh] p-4">
        <div className="admin-player-scroll">
          <div className="modal-title text-center mb-3 text-lg font-black">⚙️ Modifier le joueur</div>

          <div className="admin-player-head">
            <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-black/20">
              <AvatarDisplay player={editData} size={48} />
            </div>
            <div className="admin-player-head-text">
              <div className="font-black text-base">{editData.name}</div>
              <div className="text-xs opacity-75">{editData.email}</div>
              <div className="text-xs font-extrabold mt-0.5">{lvl.icon} {lvl.name} (Niveau {lvl.level})</div>
            </div>
            <button type="button" className="btn-sm btn-ghost admin-player-close" onClick={requestClose} aria-label="Fermer">✕</button>
          </div>

          <div className="admin-player-cards">
            <div><strong>{player.stats?.games || 0}</strong><span>Parties</span></div>
            <div><strong>{fmt(editData.xp || 0)}</strong><span>XP</span></div>
            <div><strong>{fmt(editData.stars || 0)}</strong><span>Étoiles</span></div>
            <div><strong>{(editData.unlockedAvatars || []).length}</strong><span>Avatars</span></div>
          </div>

          {error && <div className="admin-alert admin-alert-error">{error}</div>}
          {message && <div className="admin-alert admin-alert-ok">{message}</div>}

          {sectionHead('compte', '👤 Compte', renamed ? `« ${baseline.name} » → « ${editData.name.trim()} »` : baseline.name)}
          {open === 'compte' && (
            <div className="admin-player-acc-body">
              <label className="admin-label" htmlFor="admin-player-name">Prénom du joueur</label>
              <input id="admin-player-name" className="inp" value={editData.name} maxLength={60}
                onChange={(e) => setEditData({ ...editData, name: e.target.value })} />
              {renamed && (
                <>
                  <label className="admin-label" htmlFor="rename-confirm">
                    Confirmation du renommage : tape exactement {baseline.name}
                  </label>
                  <input id="rename-confirm" className="inp" value={renameConfirm} autoComplete="off"
                    onChange={(e) => setRenameConfirm(e.target.value)} />
                </>
              )}
              <div className="admin-account-meta">
                <span>Parties jouées : <strong>{player.stats?.games || 0}</strong></span>
                <span>Dernière connexion : <strong>{player.lastLoginAt ? new Date(player.lastLoginAt).toLocaleString('fr-FR') : 'inconnue'}</strong></span>
                <span>Compte créé : <strong>{player.createdAt ? new Date(player.createdAt).toLocaleDateString('fr-FR') : 'inconnue'}</strong></span>
                {editData.emailVerified === false
                  ? <span className="admin-badge is-warning">E-mail en attente de vérification</span>
                  : <span className="admin-badge">E-mail vérifié{editData.emailVerifiedAt ? ` le ${new Date(editData.emailVerifiedAt).toLocaleDateString('fr-FR')}` : ''}</span>}
                {player.isTestAccount && <span className="admin-badge is-warning">Compte de test possible</span>}
              </div>
            </div>
          )}

          {sectionHead('points', '✨ XP et étoiles', `${fmt(editData.xp || 0)} XP · ${fmt(editData.stars || 0)} ⭐`)}
          {open === 'points' && (
            <div className="admin-player-acc-body">
              {([
                { label: 'XP Total', field: 'xp' as const, steps: [100, 500, 2000] },
                { label: 'Étoiles ⭐', field: 'stars' as const, steps: [50, 100, 500] },
              ]).map(({ label, field, steps }) => (
                <div key={field} className="admin-player-points">
                  <label className="admin-label" htmlFor={`admin-${field}`}>{label}</label>
                  <input id={`admin-${field}`} type="number" min={0} className="inp" value={editData[field] || 0}
                    onChange={(e) => setEditData({ ...editData, [field]: Math.max(0, parseInt(e.target.value, 10) || 0) })} />
                  <div className="admin-player-steps">
                    {steps.map((s) => (
                      <button key={`m${s}`} type="button" className="btn-sm btn-ghost"
                        onClick={() => setEditData((p) => p ? { ...p, [field]: Math.max(0, (p[field] || 0) - s) } : p)}>−{s >= 1000 ? `${s / 1000}k` : s}</button>
                    ))}
                    {steps.map((s) => (
                      <button key={`p${s}`} type="button" className="btn-sm btn-ghost"
                        onClick={() => setEditData((p) => p ? { ...p, [field]: (p[field] || 0) + s } : p)}>+{s >= 1000 ? `${s / 1000}k` : s}</button>
                    ))}
                  </div>
                  {(editData[field] || 0) !== (baseline[field] || 0) && (
                    <div className="admin-player-preview">{fmt(baseline[field] || 0)} → {fmt(editData[field] || 0)}</div>
                  )}
                </div>
              ))}
              {lvl.level !== baseLvl.level && (
                <div className="admin-player-preview">Niveau {baseLvl.level} → {lvl.level} ({lvl.name})</div>
              )}
            </div>
          )}

          {sectionHead('offrir', '🎁 Offrir', 'Action immédiate, journalisée')}
          {open === 'offrir' && (
            <div className="admin-player-acc-body">
              <p className="text-sm opacity-80">Action immédiate, journalisée avec motif. Elle ne passe pas par Enregistrer.</p>
              <div className="admin-player-grid2" role="group" aria-label="Type de cadeau">
                {giftTypes.map((t) => (
                  <button key={t.id} type="button" aria-pressed={giftType === t.id}
                    className={`btn-sm ${giftType === t.id ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => {
                      setGiftType(t.id);
                      if (t.id === 'joker') setGiftItemId(SHOP_JOKERS[0]?.id || '');
                      if (t.id === 'cosmetic') setGiftItemId(SHOP_COSMETICS[0]?.id || '');
                      if (t.id === 'avatar') setGiftItemId(Object.keys(DESIGN_AVATARS)[0] || '');
                    }}>{t.label}</button>
                ))}
              </div>
              {(giftType === 'stars' || giftType === 'joker') && (
                <>
                  <label className="admin-label" htmlFor="gift-amount">Quantité</label>
                  <input id="gift-amount" type="number" min={1} max={giftType === 'stars' ? 10000 : 20} className="inp"
                    value={giftAmount} onChange={(e) => setGiftAmount(parseInt(e.target.value, 10) || 0)} />
                </>
              )}
              {giftType !== 'stars' && (
                <>
                  <label className="admin-label" htmlFor="gift-item">
                    {giftType === 'joker' ? 'Joker' : giftType === 'cosmetic' ? 'Cosmétique' : 'Avatar'}
                  </label>
                  <select id="gift-item" className="inp" value={giftItemId} onChange={(e) => setGiftItemId(e.target.value)}>
                    {giftType === 'joker' && SHOP_JOKERS.map((j) => (
                      <option key={j.id} value={j.id}>{j.name} (stock : {(editData.jokers as any)?.[j.id] || 0})</option>
                    ))}
                    {giftType === 'cosmetic' && SHOP_COSMETICS.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}{(editData.unlockedCosmetics || []).includes(c.id) ? ' (déjà possédé)' : ''}</option>
                    ))}
                    {giftType === 'avatar' && Object.values(DESIGN_AVATARS).map((a) => (
                      <option key={a.id} value={a.id}>{a.name}{(editData.unlockedAvatars || []).includes(a.id) ? ' (déjà possédé)' : ''}</option>
                    ))}
                  </select>
                </>
              )}
              <label className="admin-label" htmlFor="gift-reason">Motif</label>
              <input id="gift-reason" className="inp" value={giftReason} maxLength={240}
                onChange={(e) => setGiftReason(e.target.value)} placeholder="Ex. compensation après un bug" />
              <label className="admin-label" htmlFor="gift-confirm">Confirmation : tape exactement {baseline.name}</label>
              <input id="gift-confirm" className="inp" value={giftConfirm} autoComplete="off"
                onChange={(e) => setGiftConfirm(e.target.value)} />
              <button type="button" className="btn btn-primary w-full mt-3"
                disabled={busy || giftConfirm.trim() !== baseline.name || !giftReason.trim()}
                onClick={() => void handleGift()}>
                {busy ? 'Enregistrement…' : 'Offrir avec motif'}
              </button>
            </div>
          )}

          {sectionHead('inventaire', '🎒 Inventaire',
            `${(editData.unlockedAvatars || []).length} avatars · ${(editData.badges || []).length} badges · ${(editData.unlockedCosmetics || []).length} cosmétiques`)}
          {open === 'inventaire' && (
            <div className="admin-player-acc-body">
              <label className="admin-label" htmlFor="inv-search">Rechercher</label>
              <input id="inv-search" className="inp" value={invSearch} placeholder="Nom de l’article…"
                onChange={(e) => setInvSearch(e.target.value)} />
              <div className="admin-player-grid4" role="group" aria-label="Type d’article">
                {([
                  { id: 'avatars', label: 'Avatars' }, { id: 'badges', label: 'Badges' },
                  { id: 'cosmetiques', label: 'Cosmétiques' }, { id: 'jokers', label: 'Jokers' },
                ] as Array<{ id: InvKind; label: string }>).map((t) => (
                  <button key={t.id} type="button" aria-pressed={invKind === t.id}
                    className={`btn-sm ${invKind === t.id ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => { setInvKind(t.id); setBulkConfirm(null); }}>{t.label}</button>
                ))}
              </div>
              {invKind !== 'jokers' && (
                <>
                  <div className="admin-player-grid3" role="group" aria-label="Filtre">
                    {([
                      { id: 'tous', label: 'Tous' }, { id: 'possedes', label: 'Possédés' },
                      { id: 'a-debloquer', label: 'À débloquer' },
                    ] as Array<{ id: InvFilter; label: string }>).map((t) => (
                      <button key={t.id} type="button" aria-pressed={invFilter === t.id}
                        className={`btn-sm ${invFilter === t.id ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => setInvFilter(t.id)}>{t.label}</button>
                    ))}
                  </div>
                  <div className="admin-player-grid2">
                    <button type="button" className="btn-sm btn-ghost" onClick={() => bulk(invKind, true)}>
                      {bulkConfirm === `${invKind}-all` ? 'Confirmer : tout débloquer ?' : 'Tout débloquer 🔓'}
                    </button>
                    <button type="button" className="btn-sm btn-ghost" onClick={() => bulk(invKind, false)}>
                      {bulkConfirm === `${invKind}-none` ? 'Confirmer : tout retirer ?' : 'Tout retirer 🔒'}
                    </button>
                  </div>
                  <div className="admin-player-inv-list">
                    {invItems.map((item) => (
                      <div key={item.id} className="admin-player-inv-row">
                        {item.svg
                          ? <span className="admin-player-inv-icon" dangerouslySetInnerHTML={{ __html: item.svg }} />
                          : <span className="admin-player-inv-icon">{item.icon}</span>}
                        <span className="admin-player-inv-text">
                          <strong>{item.name}</strong>
                          <small>{item.desc}</small>
                        </span>
                        <button type="button"
                          className={`btn-sm admin-player-inv-btn ${item.owned ? 'btn-danger' : 'btn-primary'}`}
                          onClick={() => toggleList(item.field, item.id)}>
                          {item.owned ? '❌ Retirer' : '➕ Débloquer'}
                        </button>
                      </div>
                    ))}
                    {invItems.length === 0 && <p className="text-sm opacity-75">Aucun article ne correspond.</p>}
                  </div>
                </>
              )}
              {invKind === 'jokers' && (
                <div className="admin-player-inv-list">
                  {SHOP_JOKERS.filter((j) => !invSearch.trim() || j.name.toLowerCase().includes(invSearch.trim().toLowerCase())).map((j) => {
                    const stock = (editData.jokers as any)?.[j.id] || 0;
                    const setStock = (next: number) => setEditData((p) => p
                      ? { ...p, jokers: { ...(p.jokers || {}), [j.id]: Math.max(0, Math.min(999, next)) } as UserProfile['jokers'] }
                      : p);
                    return (
                      <div key={j.id} className="admin-player-inv-row">
                        <span className="admin-player-inv-icon">{j.icon}</span>
                        <span className="admin-player-inv-text"><strong>{j.name}</strong><small>Stock : {stock}</small></span>
                        <span className="admin-player-joker-btns">
                          <button type="button" className="btn-sm btn-ghost" aria-label={`Retirer un ${j.name}`} onClick={() => setStock(stock - 1)}>−1</button>
                          <button type="button" className="btn-sm btn-ghost" aria-label={`Ajouter un ${j.name}`} onClick={() => setStock(stock + 1)}>+1</button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {sectionHead('securite', '🔐 Sécurité', editData.emailVerified === false ? 'E-mail en attente' : 'E-mail vérifié')}
          {open === 'securite' && (
            <div className="admin-player-acc-body">
              <p className="text-sm opacity-80">Actions immédiates, journalisées, comme avant.</p>
              <label className="admin-label" htmlFor="security-reason">Motif (optionnel)</label>
              <input id="security-reason" className="inp" value={securityReason} maxLength={240}
                onChange={(e) => setSecurityReason(e.target.value)} />
              <label className="admin-label" htmlFor="security-confirm">Confirmation : tape exactement {baseline.name}</label>
              <input id="security-confirm" className="inp" value={securityConfirm} autoComplete="off"
                onChange={(e) => setSecurityConfirm(e.target.value)} />
              {editData.emailVerified === false && (
                <>
                  <button type="button" className="btn btn-secondary w-full mt-3" disabled={busy}
                    onClick={() => void handleResendVerification()}>
                    Renvoyer l’e-mail de vérification
                  </button>
                  <button type="button" className="btn btn-primary w-full mt-2"
                    disabled={busy || securityConfirm.trim() !== baseline.name}
                    onClick={() => void handleVerifyManually()}>
                    Valider manuellement l’adresse e-mail
                  </button>
                </>
              )}
              <div className="admin-password-reset">
                <div className="font-extrabold">Mot de passe oublié</div>
                <p className="text-sm opacity-80">
                  Génère un mot de passe temporaire à transmettre au joueur. Il ne s’affiche qu’ici, une seule fois, et les anciennes sessions sont déconnectées.
                </p>
                {player.isAdmin ? (
                  <p className="text-sm opacity-80">Le mot de passe administrateur se change dans la configuration du serveur.</p>
                ) : (
                  <button type="button" className="btn btn-secondary w-full mt-2"
                    disabled={busy || securityConfirm.trim() !== baseline.name}
                    onClick={() => void handleResetPassword()}>
                    Réinitialiser le mot de passe
                  </button>
                )}
                {temporaryPassword && (
                  <div className="admin-temporary-password">
                    <span>Mot de passe temporaire</span>
                    <strong>{temporaryPassword}</strong>
                    <button type="button" className="btn-sm btn-secondary"
                      onClick={() => void navigator.clipboard?.writeText(temporaryPassword)}>Copier</button>
                  </div>
                )}
              </div>
            </div>
          )}

          {sectionHead('journal', '🧾 Journal récent', journal.length ? `${journal.length} entrée${journal.length > 1 ? 's' : ''}` : 'Aucune entrée')}
          {open === 'journal' && (
            <div className="admin-player-acc-body">
              {journal.slice(0, 20).map((entry) => (
                <div key={entry.id} className="admin-journal-entry">
                  <div>{entry.detail}</div>
                  <div className="text-xs opacity-70">
                    {new Date(entry.at).toLocaleString('fr-FR')} · motif : {entry.reason}
                  </div>
                </div>
              ))}
              {journal.length === 0 && <p className="text-sm opacity-75">Aucune action admin journalisée pour ce joueur.</p>}
            </div>
          )}
        </div>

        <div className="admin-player-bar">
          {confirmClose && pending.length > 0 ? (
            <>
              <div className="admin-player-bar-text">
                {pending.length} changement{pending.length > 1 ? 's' : ''} non enregistré{pending.length > 1 ? 's' : ''}. Fermer quand même ?
              </div>
              <div className="admin-player-grid2">
                <button type="button" className="btn btn-secondary" onClick={() => setConfirmClose(false)}>Rester</button>
                <button type="button" className="btn btn-danger" onClick={onClose}>Fermer sans enregistrer</button>
              </div>
            </>
          ) : (
            <>
              <button type="button" className="admin-player-bar-text admin-player-pending-btn"
                aria-expanded={showPending} onClick={() => setShowPending(!showPending)}>
                {pending.length === 0
                  ? 'Aucun changement en attente'
                  : `${pending.length} changement${pending.length > 1 ? 's' : ''} en attente ${showPending ? '▾' : '▸'}`}
              </button>
              {showPending && pending.length > 0 && (
                <ul className="admin-player-pending-list">
                  {pending.map((p) => <li key={p}>{p}</li>)}
                </ul>
              )}
              {pending.length > 0 && (
                <input className="inp admin-player-reason" value={editReason} maxLength={240}
                  placeholder="Motif (optionnel, journalisé)"
                  onChange={(e) => setEditReason(e.target.value)} />
              )}
              {lowered && pending.length > 0 && (
                <label className="admin-player-lower">
                  <input type="checkbox" checked={lowerConfirmed}
                    onChange={(e) => setLowerConfirmed(e.target.checked)} />
                  Je confirme la baisse XP ou étoiles ({fmt(baseline.xp || 0)} → {fmt(editData.xp || 0)} XP, {fmt(baseline.stars || 0)} → {fmt(editData.stars || 0)} ⭐)
                </label>
              )}
              <div className="admin-player-grid2">
                <button type="button" className="btn btn-secondary" onClick={requestClose}>Annuler</button>
                <button type="button" className="btn btn-primary" disabled={saving || pending.length === 0}
                  onClick={() => void handleSave()}>
                  {saving ? '⏳ Enregistrement…' : '💾 Enregistrer'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
