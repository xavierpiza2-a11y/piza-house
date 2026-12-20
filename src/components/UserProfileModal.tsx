import React, { useState, useEffect } from 'react';
import { UserProfile } from '../types';
import { COLORS, DESIGN_AVATARS } from '../lib/constants';
import { AuthUser, dbSet, USERS_REF } from '../lib/api';
import { AvatarDisplay } from './AvatarDisplay';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AuthUser | null;
  profile: UserProfile | null;
  onProfileUpdated: (updated: UserProfile) => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  user,
  profile,
  onProfileUpdated,
}) => {
  const [name, setName] = useState(profile?.name || '');
  const [color, setColor] = useState(profile?.color || '#F5C518');
  const [avatar, setAvatar] = useState(profile?.avatar || 'avatar_rockstar');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      setColor(profile.color || '#F5C518');
      setAvatar(profile.avatar || 'avatar_rockstar');
    }
  }, [profile, isOpen]);

  if (!isOpen || !user || !profile) return null;


  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg('Saisis ton prénom');
      return;
    }
    await dbSet(`${USERS_REF}/${user.uid}/name`, trimmed);
    await dbSet(`${USERS_REF}/${user.uid}/color`, color);
    await dbSet(`${USERS_REF}/${user.uid}/avatar`, avatar);

    onProfileUpdated({
      ...profile,
      name: trimmed,
      color,
      avatar,
    });
    onClose();
  };


  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box max-w-sm">
        <div className="modal-title mb-3">Modifier mon profil</div>

        {errorMsg && (
          <div className="bg-red-500/20 text-red-200 border border-red-500/40 rounded-xl p-2.5 mb-3 text-xs font-bold">
            ⚠️ {errorMsg}
          </div>
        )}

        <div className="flex flex-col items-center mb-4">
          {/* Aperçu fidèle au rendu partout : cadre équipé prioritaire,
              sinon anneau de la couleur de halo choisie. */}
          <div className="mb-2 flex items-center justify-center">
            <AvatarDisplay
              player={{ ...profile, avatar, color }}
              size={80}
              color={color}
            />
          </div>
          <div className="font-black text-white">{name.trim() || profile.name}</div>
        </div>

        <div className="modal-label">Nom affiché</div>
        <input
          className="inp"
          placeholder="Ton prénom"
          maxLength={20}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <div className="modal-label mt-2">Avatar 3D Officiel</div>
        <div className="grid grid-cols-4 gap-2 mb-3 max-h-48 overflow-y-auto pr-1">
          {Object.values(DESIGN_AVATARS).map((a) => {
            const unlocked = (profile.unlockedAvatars || ['avatar_rockstar']).includes(a.id);
            return (
            <button
              key={a.id}
              type="button"
              disabled={!unlocked}
              className={`flex flex-col items-center p-1.5 rounded-xl border-2 transition-all ${
                !unlocked
                  ? 'border-white/10 bg-white/5 opacity-45 cursor-not-allowed'
                  : a.id === avatar
                    ? 'border-[#ffd700] bg-yellow-400/20 shadow-lg scale-105 cursor-pointer'
                    : 'border-white/15 bg-white/5 hover:border-white/40 cursor-pointer'
              }`}
              onClick={() => {
                if (!unlocked) return;
                setAvatar(a.id);
              }}
              title={unlocked ? a.name : `${a.name} — à débloquer dans la boutique (${a.price} ⭐)`}
            >
              {a.image ? (
                <img src={a.image} alt={a.name} className="w-11 h-11 rounded-full object-cover shadow-sm" />
              ) : (
                <div dangerouslySetInnerHTML={{ __html: a.svg(36) }} />
              )}
              <span className="text-[10px] font-black text-white/90 mt-1 truncate max-w-full">
                {unlocked ? a.name.split(' ')[0] : `🔒 ${a.price}⭐`}
              </span>
            </button>
            );
          })}
        </div>

        <div className="modal-label">Couleur de halo</div>
        <p className="text-xs text-white/60 font-bold mb-2">Visible autour de ton avatar partout. Si un cadre boutique est équipé, il remplace cet anneau.</p>
        <div className="color-grid">
          {COLORS.map((c) => (
            <div
              key={c}
              className={`color-opt ${c === color ? 'selected' : ''}`}
              style={{ background: c }}
              onClick={() => setColor(c)}
            />
          ))}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave}>
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
};
