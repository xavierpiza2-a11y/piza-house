import React from 'react';
import { Icon3D } from './Icon3D';
import { IconName } from '../lib/assets3d';

export type TabType = 'home' | 'leaderboard' | 'friends' | 'shop' | 'profile';

interface BottomNavProps {
  currentTab: TabType;
  onChangeTab: (tab: TabType) => void;
  isVisible: boolean;
}

const TABS: { id: TabType; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Accueil', icon: 'home' },
  { id: 'leaderboard', label: 'Classement', icon: 'leaderboard' },
  { id: 'friends', label: 'Amis', icon: 'friends' },
  { id: 'shop', label: 'Boutique', icon: 'shop' },
  { id: 'profile', label: 'Profil', icon: 'profile' },
];

export const BottomNav: React.FC<BottomNavProps> = ({ currentTab, onChangeTab, isVisible }) => {
  if (!isVisible) return null;
  return (
    <nav className="bottom-nav visible" aria-label="Navigation principale">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className={`nav-tab ${currentTab === tab.id ? 'active' : ''}`}
          onClick={() => onChangeTab(tab.id)}
          aria-current={currentTab === tab.id ? 'page' : undefined}
        >
          <span className="ico"><Icon3D name={tab.icon} size={30} label={tab.label} /></span>
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
};
