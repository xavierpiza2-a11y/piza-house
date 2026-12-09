import React from 'react';
import {
  navFriendsImg,
  navHomeImg,
  navLeaderboardImg,
  navProfileImg,
  navShopImg,
} from '../assets/images';

export type TabType = 'home' | 'leaderboard' | 'friends' | 'shop' | 'profile';

interface BottomNavProps {
  currentTab: TabType;
  onChangeTab: (tab: TabType) => void;
  isVisible: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({ currentTab, onChangeTab, isVisible }) => {
  if (!isVisible) return null;

  return (
    <nav className="bottom-nav visible" aria-label="Navigation principale">
      <button
        type="button"
        className={`nav-tab ${currentTab === 'home' ? 'active' : ''}`}
        onClick={() => onChangeTab('home')}
        aria-current={currentTab === 'home' ? 'page' : undefined}
      >
        <span className="ico">
          <img src={navHomeImg} alt="Accueil" />
        </span>
        <span>Accueil</span>
      </button>

      <button
        type="button"
        className={`nav-tab ${currentTab === 'leaderboard' ? 'active' : ''}`}
        onClick={() => onChangeTab('leaderboard')}
        aria-current={currentTab === 'leaderboard' ? 'page' : undefined}
      >
        <span className="ico">
          <img src={navLeaderboardImg} alt="Classement" />
        </span>
        <span>Classement</span>
      </button>

      <button
        type="button"
        className={`nav-tab ${currentTab === 'friends' ? 'active' : ''}`}
        onClick={() => onChangeTab('friends')}
        aria-current={currentTab === 'friends' ? 'page' : undefined}
      >
        <span className="ico">
          <img src={navFriendsImg} alt="Amis" />
        </span>
        <span>Amis</span>
      </button>

      <button
        type="button"
        className={`nav-tab ${currentTab === 'shop' ? 'active' : ''}`}
        onClick={() => onChangeTab('shop')}
        aria-current={currentTab === 'shop' ? 'page' : undefined}
      >
        <span className="ico">
          <img src={navShopImg} alt="Boutique" />
        </span>
        <span>Boutique</span>
      </button>

      <button
        type="button"
        className={`nav-tab ${currentTab === 'profile' ? 'active' : ''}`}
        onClick={() => onChangeTab('profile')}
        aria-current={currentTab === 'profile' ? 'page' : undefined}
      >
        <span className="ico">
          <img src={navProfileImg} alt="Profil" />
        </span>
        <span>Profil</span>
      </button>
    </nav>
  );
};
