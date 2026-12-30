import React, { useEffect, useState } from 'react';
import { UserProfile } from '../../types';
import { DESIGN_AVATARS } from '../../lib/constants';
import { collectionSlugForAvatarId, collectionSlugForCosmeticId, SHOP_COSMETICS, SHOP_JOKERS } from '../../lib/shop';
import { getShopCollections } from '../../lib/api';
import { EVENT_REFRESH_EVENT } from '../../lib/events';
import { AvatarDisplay } from '../AvatarDisplay';
import { Icon3D } from '../Icon3D';
import {
  COSMETIC_SECTIONS,
  CosmeticKindUi,
  JOKER_FALLBACK,
  JOKER_ORDER,
  StampArt,
  TitleArt,
  VICTORY_ICONS,
  cosmeticKindOf,
  equippedId,
  inventoryCount,
  itemDesc,
  itemEmoji,
  itemId,
  itemName,
  itemPrice,
  jokerImage,
  normalizeCatalog,
  victoryImage,
} from '../Cosmetics';

export interface ShopActionResult {
  ok: boolean;
  error?: string;
}

interface ShopScreenProps {
  profile: UserProfile | null;
  onOpenLogin: () => void;
  onBuyAvatar: (id: string) => Promise<ShopActionResult | void>;
  onBuyCosmetic: (itemId: string) => Promise<ShopActionResult>;
  onEquipCosmetic: (kind: CosmeticKindUi, itemId: string | null) => Promise<ShopActionResult>;
  onBuyJoker: (jokerId: string) => Promise<ShopActionResult>;
}

type ShopTab = 'avatars' | 'style' | 'jokers';

export const ShopScreen: React.FC<ShopScreenProps> = ({
  profile,
  onOpenLogin,
  onBuyAvatar,
  onBuyCosmetic,
  onEquipCosmetic,
  onBuyJoker,
}) => {
  const [tab, setTab] = useState<ShopTab>('avatars');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Collection masquée (événement ou désactivation admin) : les non possédés
  // disparaissent de la boutique, les possédés/équipés restent.
  const [collections, setCollections] = useState<Record<string,boolean>>({}); const collectionVisible=(slug:string|null)=>!slug||collections[slug]===true;
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      getShopCollections().then(({ collections: visible }) => {
        if (!cancelled) setCollections(visible);
      });
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    window.addEventListener(EVENT_REFRESH_EVENT, refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener(EVENT_REFRESH_EVENT, refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!profile) {
    return (
      <div className="wrap">
        <div className="app-header shop-app-header">
          <div className="hdr-info">
            <div className="hdr-name hdr-name-icon shop-header-title"><Icon3D name="shop" size={30} /> <span>Boutique Piza-House</span></div>
            <div className="hdr-hi">Avatars, style et jokers</div>
          </div>
        </div>
        <div className="guest-banner mt-2">
          <h3>🔒 Connecte-toi pour accéder à la boutique</h3>
          <p>
            Gagne des ⭐ étoiles en répondant rapidement et en alignant les bonnes réponses pour
            collectionner les avatars 3D, les cadres, titres, tampons, effets de victoire et
            jokers de la Piza-House !
          </p>
          <button type="button" className="btn-signup" onClick={onOpenLogin}>
            ✨ Se connecter ou s’inscrire
          </button>
        </div>
      </div>
    );
  }

  const stars = profile.stars || 0;
  const currentAvatar = profile.avatar || 'avatar_rockstar';
  const unlockedAvatars = profile.unlockedAvatars || ['avatar_rockstar'];
  const unlockedCosmetics: string[] = (profile as any).unlockedCosmetics || [];
  const inventory = (profile as any).jokers;

  const run = async (id: string, action: () => Promise<ShopActionResult | void>, okMsg: string) => {
    if (busyId) return; // pas de double clic
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      const res = await action();
      if (res && res.ok === false) {
        setError(res.error || 'Ça n’a pas marché, réessaie dans un instant.');
      } else {
        setNotice(okMsg);
      }
    } catch {
      setError('Ça n’a pas marché, réessaie dans un instant.');
    } finally {
      setBusyId(null);
    }
  };

  const cosmetics = normalizeCatalog(SHOP_COSMETICS).filter(
    (c) => (!c.exclusive || unlockedCosmetics.includes(itemId(c))) && (collectionVisible(collectionSlugForCosmeticId(itemId(c))) || unlockedCosmetics.includes(itemId(c)))
  );
  const jokerItems = normalizeCatalog(SHOP_JOKERS);
  const jokerById = new Map(jokerItems.map((j) => [itemId(j), j]));

  const cosmeticPreview = (kind: CosmeticKindUi, item: any) => {
    const id = itemId(item);
    switch (kind) {
      case 'frame':
        return <AvatarDisplay player={profile} size={48} frame={id} />;
      case 'title':
        return (
          <span className="shop-title-preview" aria-hidden="true">
            <TitleArt titleId={id} className="shop-title-art" />
          </span>
        );
      case 'stamp':
        return (
          <span className="shop-stamp-preview" aria-hidden="true">
            <span className="bingo-stamp shop-stamp-full"><StampArt stampId={id} /></span>
            <span className="shop-stamp-label">Titre tamponné</span>
          </span>
        );
      case 'victory': {
        const img = victoryImage(id);
        return (
          <span className="shop-victory-preview" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i}>
                {img ? (
                  <img src={img} alt="" draggable={false} className="shop-victory-img" />
                ) : (
                  VICTORY_ICONS[id] || itemEmoji(item)
                )}
              </span>
            ))}
          </span>
        );
      }
    }
  };

  return (
    <div className="wrap">
      <div className="app-header shop-app-header">
        <div className="hdr-info">
          <div className="hdr-name hdr-name-icon shop-header-title"><Icon3D name="shop" size={30} /> <span>Boutique Piza-House</span></div>
          <div className="hdr-hi">Avatars, style et jokers</div>
        </div>
        <div className="stars-badge"><Icon3D name="star" size={26} /> {stars}</div>
      </div>

      <div className="shop-header-card">
        <div>
          <div className="font-black text-sm text-white">Comment gagner des ⭐ étoiles ?</div>
          <div className="text-xs text-white/70 mt-1 leading-relaxed">
            Réponses en moins de 3s (+3⭐) · Séries de 3, 5, 10 (+8 à +40⭐) · Podiums (+10 à +30⭐)
          </div>
        </div>
      </div>

      <div className="shop-tabs" role="tablist" aria-label="Rayons de la boutique">
        {(
          [
            ['avatars', '🎭 Avatars'],
            ['style', '✨ Style'],
            ['jokers', '🃏 Jokers'],
          ] as [ShopTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`shop-tab ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="shop-message error" role="alert">
          ⚠️ {error}
        </div>
      )}
      {notice && (
        <div className="shop-message ok" role="status">
          ✅ {notice}
        </div>
      )}

      {tab === 'avatars' && (
        <>
          <div className="sect-title my-4 font-black text-base text-white">
            🎭 Collection d'Avatars 3D ({unlockedAvatars.length}/{Object.values(DESIGN_AVATARS).filter((a) => collectionVisible(collectionSlugForAvatarId(a.id)) || unlockedAvatars.includes(a.id)).length})
          </div>
          <div className="shop-grid">
            {Object.values(DESIGN_AVATARS)
              .filter((a) => collectionVisible(collectionSlugForAvatarId(a.id)) || unlockedAvatars.includes(a.id))
              .map((a) => {
              const isUnlocked = unlockedAvatars.includes(a.id);
              const isEquipped = currentAvatar === a.id;
              const busy = busyId === a.id;
              return (
                <div key={a.id} className={`shop-card ${isEquipped ? 'equipped' : ''}`}>
                  <div className="shop-preview">
                    {/* Aperçu fidèle : halo de base ou cadre équipé, comme partout */}
                    <AvatarDisplay player={{ ...profile, avatar: a.id }} size={56} />
                  </div>
                  <div className="shop-info">
                    <div className="shop-title">{a.name}</div>
                    <div className="shop-desc">{a.desc}</div>
                    {!isUnlocked && stars < a.price && (
                      <div className="shop-missing">Il te manque {a.price - stars} ⭐</div>
                    )}
                  </div>
                  {isEquipped ? (
                    <button type="button" className="shop-btn equipped" disabled>
                      ✅ Équipé
                    </button>
                  ) : isUnlocked ? (
                    <button
                      type="button"
                      className="shop-btn activate"
                      disabled={!!busyId}
                      onClick={() => run(a.id, () => onBuyAvatar(a.id), `${a.name} porté !`)}
                    >
                      {busy ? '⏳…' : 'Porter'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`shop-btn buy ${stars < a.price ? 'locked' : ''}`}
                      disabled={!!busyId || stars < a.price}
                      onClick={() => run(a.id, () => onBuyAvatar(a.id), `${a.name} débloqué !`)}
                    >
                      {busy ? '⏳…' : `⭐ ${a.price}`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'style' &&
        COSMETIC_SECTIONS.map(({ kind, label, emoji }) => {
          const items = cosmetics.filter((c) => cosmeticKindOf(c) === kind);
          const equipped = equippedId(profile, kind);
          return (
            <div key={kind}>
              <div className="sect-title my-4 font-black text-base text-white">
                {emoji} {label}
              </div>
              {items.length === 0 ? (
                <div className="shop-empty">Rien dans ce rayon pour l’instant.</div>
              ) : (
                <div className="shop-grid">
                  {items.map((item) => {
                    const id = itemId(item);
                    const price = itemPrice(item);
                    const owned = unlockedCosmetics.includes(id);
                    const isEquipped = equipped === id;
                    const busy = busyId === id;
                    const cantAfford = !owned && price != null && stars < price;
                    return (
                      <div key={id} className={`shop-card ${isEquipped ? 'equipped' : ''}`}>
                        <div className={`shop-preview shop-preview-${kind}`}>
                          {cosmeticPreview(kind, item)}
                        </div>
                        <div className="shop-info">
                          <div className="shop-title">
                            {itemEmoji(item)} {itemName(item)}
                            {owned && <span className="shop-tag">Possédé</span>}
                            {isEquipped && <span className="shop-tag equipped-tag">Équipé</span>}
                          </div>
                          {itemDesc(item) && <div className="shop-desc">{itemDesc(item)}</div>}
                          {cantAfford && price != null && (
                            <div className="shop-missing">Il te manque {price - stars} ⭐</div>
                          )}
                        </div>
                        {isEquipped ? (
                          <button
                            type="button"
                            className="shop-btn activate"
                            disabled={!!busyId}
                            onClick={() =>
                              run(id, () => onEquipCosmetic(kind, null), `${itemName(item)} retiré.`)
                            }
                          >
                            {busy ? '⏳…' : 'Déséquiper'}
                          </button>
                        ) : owned ? (
                          <button
                            type="button"
                            className="shop-btn activate"
                            disabled={!!busyId}
                            onClick={() =>
                              run(id, () => onEquipCosmetic(kind, id), `${itemName(item)} équipé !`)
                            }
                          >
                            {busy ? '⏳…' : 'Équiper'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`shop-btn buy ${cantAfford ? 'locked' : ''}`}
                            disabled={!!busyId || cantAfford || price == null}
                            onClick={() =>
                              run(id, () => onBuyCosmetic(id), `${itemName(item)} débloqué et équipé !`)
                            }
                          >
                            {busy ? '⏳…' : price == null ? '⭐ …' : `⭐ ${price}`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

      {tab === 'jokers' && (
        <>
          <div className="shop-rules" role="note">
            🃏 <strong>Les règles :</strong> jusqu’à 3 jokers par partie, de types différents, consommés quand tu
            les utilises. L’hôte peut désactiver les jokers pour sa salle avant le départ.
            Compte connecté requis pour les utiliser en partie.
          </div>
          <div className="shop-grid">
            {JOKER_ORDER.map((id) => {
              const item = jokerById.get(id);
              const fallback = JOKER_FALLBACK[id];
              const name = item ? itemName(item) : fallback.name;
              const emoji = item ? itemEmoji(item) : fallback.emoji;
              const desc = fallback.desc || (item && itemDesc(item)) || '';
              const price = (item && itemPrice(item)) ?? fallback.price;
              const qty = inventoryCount(inventory, id);
              const busy = busyId === `joker-${id}`;
              const cantAfford = stars < price;
              return (
                <div key={id} className="shop-card">
                  <div className="shop-preview shop-preview-joker">
                    {jokerImage(id) ? (
                      <img src={jokerImage(id)!} alt="" aria-hidden="true" draggable={false} className="shop-joker-img"
                        onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }} />
                    ) : (
                      <span aria-hidden="true">{emoji}</span>
                    )}
                    <span className="shop-qty" aria-label={`Tu en as ${qty}`}>
                      ×{qty}
                    </span>
                  </div>
                  <div className="shop-info">
                    <div className="shop-title">
                      {name}
                      <span className="shop-tag">En stock : {qty}</span>
                    </div>
                    <div className="shop-desc">{desc}</div>
                    {cantAfford && (
                      <div className="shop-missing">Il te manque {price - stars} ⭐</div>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`shop-btn buy ${cantAfford ? 'locked' : ''}`}
                    disabled={!!busyId || cantAfford}
                    onClick={() =>
                      run(`joker-${id}`, () => onBuyJoker(id), `${name} ajouté à ton stock !`)
                    }
                  >
                    {busy ? '⏳…' : `+1 · ⭐ ${price}`}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
