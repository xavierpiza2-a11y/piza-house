import React, { useState, useEffect } from 'react';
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

interface AdminPlayerModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: UserProfile | null;
  onSave: (updated: UserProfile) => Promise<void>;
}

export const AdminPlayerModal: React.FC<AdminPlayerModalProps> = ({ isOpen, onClose, player, onSave }) => {
  const [editData, setEditData] = useState<UserProfile>(() => player ? { ...player } : {
    uid: '',
    name: '',
    avatar: 'avatar_rockstar',
    xp: 0,
    stars: 0,
    unlockedAvatars: [],
    badges: [],
  });
  const [saving, setSaving] = useState(false);
  const [giftType, setGiftType] = useState<'stars' | 'joker' | 'cosmetic' | 'avatar'>('stars');
  const [giftAmount, setGiftAmount] = useState(50);
  const [giftItemId, setGiftItemId] = useState(SHOP_JOKERS[0]?.id || '');
  const [giftReason, setGiftReason] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftMessage, setGiftMessage] = useState('');
  const [giftError, setGiftError] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [journal, setJournal] = useState<AdminJournalEntryClient[]>([]);

  useEffect(() => {
    if (player) {
      setGiftType('stars');
      setGiftAmount(50);
      setGiftItemId(SHOP_JOKERS[0]?.id || '');
      setGiftReason('');
      setConfirmName('');
      setGiftMessage('');
      setGiftError('');
      setTemporaryPassword('');
      setEditData({
        ...player,
        xp: player.xp || 0,
        stars: player.stars || 0,
        unlockedAvatars: Array.isArray(player.unlockedAvatars) ? [...player.unlockedAvatars] : [],
        badges: Array.isArray(player.badges) ? [...player.badges] : [],
      });
    }
  }, [player]);

  useEffect(() => {
    if (!isOpen || !player) return;
    let cancelled = false;
    getAdminJournal(player.uid).then((entries) => {
      if (!cancelled) setJournal(entries);
    });
    return () => { cancelled = true; };
  }, [isOpen, player]);

  if (!isOpen || !player) return null;

  const lvl = levelFor(editData.xp, player.progression?.levelFloor);

  const addXp = (amount: number) => {
    setEditData((prev) => ({ ...prev, xp: Math.max(0, (prev.xp || 0) + amount) }));
  };

  const addStars = (amount: number) => {
    setEditData((prev) => ({ ...prev, stars: Math.max(0, (prev.stars || 0) + amount) }));
  };

  const toggleAvatar = (avId: string) => {
    setEditData((prev) => {
      const avatars = prev.unlockedAvatars || [];
      const exists = avatars.includes(avId);
      return {
        ...prev,
        unlockedAvatars: exists ? avatars.filter((a) => a !== avId) : [...avatars, avId],
      };
    });
  };

  const setAllAvatars = (unlockAll: boolean) => {
    setEditData((prev) => ({
      ...prev,
      unlockedAvatars: unlockAll ? Object.keys(DESIGN_AVATARS) : [],
    }));
  };

  const toggleBadge = (badgeId: string) => {
    setEditData((prev) => {
      const badges = prev.badges || [];
      const exists = badges.includes(badgeId);
      return {
        ...prev,
        badges: exists ? badges.filter((b) => b !== badgeId) : [...badges, badgeId],
      };
    });
  };

  const setAllBadges = (unlockAll: boolean) => {
    setEditData((prev) => ({
      ...prev,
      badges: unlockAll ? BADGES.map((b) => b.id) : [],
    }));
  };

  const refreshJournal = async () => {
    setJournal(await getAdminJournal(player.uid));
  };

  const handleGift = async () => {
    if (confirmName.trim() !== player.name || !giftReason.trim()) return;
    setGiftBusy(true);
    setGiftError('');
    setGiftMessage('');
    const result = await giftAdminUser(player.uid, {
      type: giftType,
      amount: giftType === 'stars' || giftType === 'joker' ? giftAmount : undefined,
      itemId: giftType === 'stars' ? undefined : giftItemId,
      reason: giftReason.trim(),
      confirmName: confirmName.trim(),
    });
    setGiftBusy(false);
    if (!result.ok) {
      setGiftError(result.error || 'Cadeau refusé.');
      return;
    }
    if (result.data?.user) {
      setEditData((prev) => ({
        ...prev,
        stars: result.data.user.stars,
        unlockedAvatars: result.data.user.unlockedAvatars || prev.unlockedAvatars,
        unlockedCosmetics: result.data.user.unlockedCosmetics || prev.unlockedCosmetics,
        jokers: result.data.user.jokers || prev.jokers,
      }));
    }
    setGiftMessage(`${result.data?.detail || 'Cadeau offert.'} Motif enregistré dans le journal.`);
    setGiftReason('');
    setConfirmName('');
    await refreshJournal();
  };

  const handleResetPassword = async () => {
    if (confirmName.trim() !== player.name) return;
    setGiftBusy(true);
    setGiftError('');
    setGiftMessage('');
    setTemporaryPassword('');
    const result = await resetAdminPassword(
      player.uid,
      confirmName.trim(),
      giftReason.trim() || 'Réinitialisation demandée'
    );
    setGiftBusy(false);
    if (!result.ok) {
      setGiftError(result.error || 'Réinitialisation refusée.');
      return;
    }
    setTemporaryPassword(result.data?.temporaryPassword || '');
    setGiftMessage('Mot de passe réinitialisé. Les anciennes sessions de ce joueur sont déconnectées.');
    setConfirmName('');
    await refreshJournal();
  };

  const handleResendVerification = async () => {
    setGiftBusy(true);
    setGiftError('');
    setGiftMessage('');
    const result = await resendAdminVerification(player.uid, giftReason.trim() || 'Renvoi demandé');
    setGiftBusy(false);
    if (!result.ok) {
      setGiftError(result.error || 'Renvoi refusé.');
      return;
    }
    setGiftMessage(result.data?.message || 'E-mail de vérification renvoyé.');
    await refreshJournal();
  };

  const handleVerifyManually = async () => {
    if (confirmName.trim() !== player.name) return;
    setGiftBusy(true);
    setGiftError('');
    setGiftMessage('');
    const result = await verifyAdminEmailManually(
      player.uid,
      confirmName.trim(),
      giftReason.trim() || 'Validation manuelle'
    );
    setGiftBusy(false);
    if (!result.ok) {
      setGiftError(result.error || 'Validation refusée.');
      return;
    }
    if (result.data?.user) {
      setEditData((prev) => ({
        ...prev,
        emailVerified: result.data.user.emailVerified,
        emailVerifiedAt: result.data.user.emailVerifiedAt,
      }));
    }
    setGiftMessage('Adresse e-mail validée manuellement. Action enregistrée dans le journal.');
    setConfirmName('');
    await refreshJournal();
  };

  const handleSave = async () => {
    setSaving(true);
    setGiftError('');
    try {
      await onSave({ ...editData, name: editData.name.trim() });
      onClose();
    } catch (err: any) {
      setGiftError(err?.message || 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box max-w-[500px] max-h-[88vh] overflow-y-auto p-5">
        <div className="modal-title text-center mb-3.5 text-lg font-black">⚙️ Modifier le joueur</div>

        <div className="flex items-center gap-3 bg-white/10 p-3 rounded-2xl mb-4">
          <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-black/20">
            <AvatarDisplay player={editData} size={48} />
          </div>
          <div>
            <div className="font-black text-base text-white">{editData.name}</div>
            <div className="text-xs text-white/70">{editData.email}</div>
            <div className="text-xs text-[#ffd700] font-extrabold mt-0.5">
              {lvl.icon} {lvl.name} (Niveau {lvl.level})
            </div>
          </div>
        </div>

        <div className="admin-section mb-3.5">
          <div className="admin-section-title">Compte</div>
          <label className="admin-label" htmlFor="admin-player-name">Prénom du joueur</label>
          <input
            id="admin-player-name"
            className="inp"
            value={editData.name}
            maxLength={60}
            onChange={(e) => setEditData({ ...editData, name: e.target.value })}
          />
          <div className="admin-account-meta">
            <span>Parties jouées : <strong>{player.stats?.games || 0}</strong></span>
            <span>Dernière connexion : <strong>{player.lastLoginAt ? new Date(player.lastLoginAt).toLocaleString('fr-FR') : 'inconnue'}</strong></span>
            <span>Compte créé : <strong>{player.createdAt ? new Date(player.createdAt).toLocaleDateString('fr-FR') : 'inconnue'}</strong></span>
            {editData.emailVerified === false ? (
              <span className="admin-badge is-warning">E-mail en attente de vérification</span>
            ) : (
              <span className="admin-badge">E-mail vérifié{editData.emailVerifiedAt ? ` le ${new Date(editData.emailVerifiedAt).toLocaleDateString('fr-FR')}` : ''}</span>
            )}
            {player.isTestAccount && <span className="admin-badge is-warning">Compte de test possible</span>}
          </div>
          {!player.lastLoginAt && (
            <p className="text-xs text-white/65 mt-2">
              La dernière connexion des comptes existants apparaîtra après leur prochaine connexion.
            </p>
          )}
        </div>

        {/* XP & Stars */}
        <div className="admin-section mb-3.5">
          <div className="admin-section-title">✨ Points d'XP & Stars ⭐</div>
          <div className="grid grid-cols-2 gap-2.5 mb-2.5">
            <div>
              <label className="text-[11px] text-white/70 font-extrabold block mb-1">XP Total</label>
              <input
                type="number"
                className="inp mb-1.5"
                value={editData.xp}
                onChange={(e) =>
                  setEditData({ ...editData, xp: parseInt(e.target.value, 10) || 0 })
                }
              />
              <div className="flex gap-1">
                <button
                  type="button"
                  className="btn-sm btn-ghost p-1 text-[11px] flex-1"
                  onClick={() => addXp(100)}
                >
                  +100
                </button>
                <button
                  type="button"
                  className="btn-sm btn-ghost p-1 text-[11px] flex-1"
                  onClick={() => addXp(500)}
                >
                  +500
                </button>
                <button
                  type="button"
                  className="btn-sm btn-ghost p-1 text-[11px] flex-1"
                  onClick={() => addXp(2000)}
                >
                  +2k
                </button>
              </div>
            </div>
            <div>
              <label className="text-[11px] text-white/70 font-extrabold block mb-1">Étoiles ⭐</label>
              <input
                type="number"
                className="inp mb-1.5"
                value={editData.stars || 0}
                onChange={(e) =>
                  setEditData({ ...editData, stars: parseInt(e.target.value, 10) || 0 })
                }
              />
              <div className="flex gap-1">
                <button
                  type="button"
                  className="btn-sm btn-ghost p-1 text-[11px] flex-1"
                  onClick={() => addStars(50)}
                >
                  +50
                </button>
                <button
                  type="button"
                  className="btn-sm btn-ghost p-1 text-[11px] flex-1"
                  onClick={() => addStars(100)}
                >
                  +100
                </button>
                <button
                  type="button"
                  className="btn-sm btn-ghost p-1 text-[11px] flex-1"
                  onClick={() => addStars(500)}
                >
                  +500
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Avatars */}
        <div className="admin-section mb-3.5">
          <div className="flex justify-between items-center mb-2">
            <div className="admin-section-title mb-0">
              🎭 Avatars Stylisés VIP ({(editData.unlockedAvatars || []).length}/
              {Object.keys(DESIGN_AVATARS).length})
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                className="btn-sm btn-ghost text-[10px] py-1 px-1.5"
                onClick={() => setAllAvatars(true)}
              >
                Tout 🔓
              </button>
              <button
                type="button"
                className="btn-sm btn-ghost text-[10px] py-1 px-1.5"
                onClick={() => setAllAvatars(false)}
              >
                Reset 🔒
              </button>
            </div>
          </div>
          <div className="max-h-[150px] overflow-y-auto pr-1">
            {Object.values(DESIGN_AVATARS).map((a) => {
              const isUnlocked = (editData.unlockedAvatars || []).includes(a.id);
              return (
                <div
                  key={a.id}
                  className="flex items-center justify-between p-2 bg-white/5 rounded-xl mb-1.5"
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="w-6 h-6 flex items-center justify-center"
                      dangerouslySetInnerHTML={{ __html: a.svg(24) }}
                    />
                    <div className="text-[13px] font-bold">{a.name}</div>
                  </div>
                  <button
                    type="button"
                    className={`btn-sm ${isUnlocked ? 'btn-danger' : 'btn-primary'} py-1 px-2.5 text-[11px]`}
                    onClick={() => toggleAvatar(a.id)}
                  >
                    {isUnlocked ? '❌ Retirer' : '➕ Débloquer'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Badges */}
        <div className="admin-section mb-4">
          <div className="flex justify-between items-center mb-2">
            <div className="admin-section-title mb-0">
              🏆 Succès & Badges ({(editData.badges || []).length}/{BADGES.length})
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                className="btn-sm btn-ghost text-[10px] py-1 px-1.5"
                onClick={() => setAllBadges(true)}
              >
                Tout 🔓
              </button>
              <button
                type="button"
                className="btn-sm btn-ghost text-[10px] py-1 px-1.5"
                onClick={() => setAllBadges(false)}
              >
                Reset 🔒
              </button>
            </div>
          </div>
          <div className="max-h-[180px] overflow-y-auto pr-1">
            {BADGES.map((b) => {
              const isUnlocked = (editData.badges || []).includes(b.id);
              return (
                <div
                  key={b.id}
                  className="flex items-center justify-between p-1.5 bg-white/5 rounded-xl mb-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{b.icon}</span>
                    <div>
                      <div className="text-xs font-extrabold text-white">{b.name}</div>
                      <div className="text-[10px] text-white/70">{b.desc}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn-sm ${isUnlocked ? 'btn-danger' : 'btn-primary'} py-1 px-2.5 text-[11px] shrink-0`}
                    onClick={() => toggleBadge(b.id)}
                  >
                    {isUnlocked ? '❌ Retirer' : '➕ Débloquer'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="admin-section mb-3.5">
          <div className="admin-section-title">Offrir ou réinitialiser</div>
          {giftError && <div className="admin-alert admin-alert-error">{giftError}</div>}
          {giftMessage && <div className="admin-alert admin-alert-ok">{giftMessage}</div>}
          <label className="admin-label" htmlFor="gift-type">Cadeau</label>
          <select
            id="gift-type"
            className="inp"
            value={giftType}
            onChange={(e) => {
              const next = e.target.value as typeof giftType;
              setGiftType(next);
              if (next === 'joker') setGiftItemId(SHOP_JOKERS[0]?.id || '');
              if (next === 'cosmetic') setGiftItemId(SHOP_COSMETICS[0]?.id || '');
              if (next === 'avatar') setGiftItemId(Object.keys(DESIGN_AVATARS)[0] || '');
            }}
          >
            <option value="stars">Étoiles</option>
            <option value="joker">Joker</option>
            <option value="cosmetic">Cosmétique</option>
            <option value="avatar">Avatar</option>
          </select>
          {(giftType === 'stars' || giftType === 'joker') && (
            <>
              <label className="admin-label" htmlFor="gift-amount">Quantité</label>
              <input
                id="gift-amount"
                type="number"
                min={1}
                max={giftType === 'stars' ? 10000 : 20}
                className="inp"
                value={giftAmount}
                onChange={(e) => setGiftAmount(parseInt(e.target.value, 10) || 0)}
              />
            </>
          )}
          {giftType === 'joker' && (
            <>
              <label className="admin-label" htmlFor="gift-joker">Joker</label>
              <select id="gift-joker" className="inp" value={giftItemId} onChange={(e) => setGiftItemId(e.target.value)}>
                {SHOP_JOKERS.map((joker) => (
                  <option key={joker.id} value={joker.id}>{joker.name} (stock : {editData.jokers?.[joker.id] || 0})</option>
                ))}
              </select>
            </>
          )}
          {giftType === 'cosmetic' && (
            <>
              <label className="admin-label" htmlFor="gift-cosmetic">Cosmétique</label>
              <select id="gift-cosmetic" className="inp" value={giftItemId} onChange={(e) => setGiftItemId(e.target.value)}>
                {SHOP_COSMETICS.map((cosmetic) => (
                  <option key={cosmetic.id} value={cosmetic.id}>
                    {cosmetic.name}{(editData.unlockedCosmetics || []).includes(cosmetic.id) ? ' (déjà possédé)' : ''}
                  </option>
                ))}
              </select>
            </>
          )}
          {giftType === 'avatar' && (
            <>
              <label className="admin-label" htmlFor="gift-avatar">Avatar</label>
              <select id="gift-avatar" className="inp" value={giftItemId} onChange={(e) => setGiftItemId(e.target.value)}>
                {Object.values(DESIGN_AVATARS).map((avatar) => (
                  <option key={avatar.id} value={avatar.id}>
                    {avatar.name}{(editData.unlockedAvatars || []).includes(avatar.id) ? ' (déjà possédé)' : ''}
                  </option>
                ))}
              </select>
            </>
          )}
          <label className="admin-label" htmlFor="gift-reason">Motif</label>
          <input
            id="gift-reason"
            className="inp"
            value={giftReason}
            maxLength={240}
            onChange={(e) => setGiftReason(e.target.value)}
            placeholder="Ex. compensation après un bug"
          />
          <label className="admin-label" htmlFor="gift-confirm">
            Confirmation : tape exactement {player.name}
          </label>
          <input
            id="gift-confirm"
            className="inp"
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
            autoComplete="off"
          />
          <button
            type="button"
            className="btn btn-primary w-full mt-3"
            disabled={giftBusy || confirmName.trim() !== player.name || !giftReason.trim()}
            onClick={() => void handleGift()}
          >
            {giftBusy ? 'Enregistrement…' : 'Offrir avec motif'}
          </button>
          {editData.emailVerified === false && (
            <div className="admin-password-reset">
              <div className="font-extrabold text-white">Vérification de l’adresse e-mail</div>
              <p className="text-sm text-white/75">
                Renvoie le lien de vérification, ou valide manuellement après confirmation du prénom exact ci-dessus.
              </p>
              <button
                type="button"
                className="btn btn-secondary w-full mt-2"
                disabled={giftBusy}
                onClick={() => void handleResendVerification()}
              >
                Renvoyer l’e-mail de vérification
              </button>
              <button
                type="button"
                className="btn btn-primary w-full mt-2"
                disabled={giftBusy || confirmName.trim() !== player.name}
                onClick={() => void handleVerifyManually()}
              >
                Valider manuellement l’adresse e-mail
              </button>
            </div>
          )}
          <div className="admin-password-reset">
            <div className="font-extrabold text-white">Mot de passe oublié</div>
            <p className="text-sm text-white/75">
              Génère un mot de passe temporaire à transmettre au joueur. Il ne s’affiche qu’ici, une seule fois, et les anciennes sessions sont déconnectées.
            </p>
            {player.isAdmin ? (
              <p className="text-sm text-white/75">Le mot de passe administrateur se change dans la configuration du serveur.</p>
            ) : (
              <button
                type="button"
                className="btn btn-secondary w-full mt-2"
                disabled={giftBusy || confirmName.trim() !== player.name}
                onClick={() => void handleResetPassword()}
              >
                Réinitialiser le mot de passe
              </button>
            )}
            {temporaryPassword && (
              <div className="admin-temporary-password">
                <span>Mot de passe temporaire</span>
                <strong>{temporaryPassword}</strong>
                <button
                  type="button"
                  className="btn-sm btn-secondary"
                  onClick={() => void navigator.clipboard?.writeText(temporaryPassword)}
                >
                  Copier
                </button>
              </div>
            )}
          </div>
          {journal.length > 0 && (
            <div className="admin-journal">
              <div className="font-extrabold text-white mb-2">Journal récent</div>
              {journal.slice(0, 10).map((entry) => (
                <div key={entry.id} className="admin-journal-entry">
                  <div>{entry.detail}</div>
                  <div className="text-xs text-white/65">
                    {new Date(entry.at).toLocaleString('fr-FR')} · motif : {entry.reason}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2.5 mt-4">
          <button type="button" className="btn btn-secondary flex-1" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-primary flex-1"
            disabled={saving}
            onClick={handleSave}
          >
            {saving ? '⏳ Enregistrement…' : '💾 Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
};
