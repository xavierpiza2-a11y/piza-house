import React, { useEffect, useMemo } from 'react';
import { AppEvent, eventThemeMeta } from '../lib/events';
import { eventThemeActive } from '../lib/assets3d';

/**
 * Thème événementiel appliqué à l'ouverture de l'app installée :
 * fond/couleurs CSS, neige légère, logo événementiel et favicon
 * dynamique. Respecte prefers-reduced-motion.
 */
export function applyEventDocumentTheme(event: AppEvent | null, assetVersion: string) {
  const root = document.documentElement;
  const themed = !!event && event.toggles.theme;
  if (themed && event) {
    root.dataset.event = event.theme;
    root.dataset.eventId = event.id;
  } else {
    delete root.dataset.event;
    delete root.dataset.eventId;
  }
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = themed && event?.theme === 'noel' ? '#7f1d1d' : themed && event?.theme === 'saint-valentin' ? '#831843' : themed && event?.theme === 'paques' ? '#365314' : themed && event?.theme === 'halloween' ? '#3b0764' : themed && event?.theme === 'ete' ? '#075985' : themed && event?.theme === 'anniversaire' ? '#831843' : '#0d0f1d';
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) manifest.href = `/api/events/manifest.json?v=${encodeURIComponent(assetVersion)}`;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) {
    icon.type = 'image/png';
    const theme = eventThemeActive(event);
    icon.href = theme === 'noel' || theme === 'saint-valentin' || theme === 'paques' || theme === 'halloween' || theme === 'ete' || theme === 'anniversaire'
      ? `/icons/icon-${theme}-192.png?v=${encodeURIComponent(assetVersion)}`
      : '/icons/icon-192.png';
  }
  const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (appleIcon) {
    const theme = eventThemeActive(event);
    appleIcon.href = theme === 'noel' || theme === 'saint-valentin' || theme === 'paques' || theme === 'halloween' || theme === 'ete' || theme === 'anniversaire'
      ? `/icons/apple-touch-icon-${theme}.png?v=${encodeURIComponent(assetVersion)}`
      : '/icons/apple-touch-icon.png';
  }
  document.title = themed && event ? `${eventThemeMeta(event.theme).emoji} Piza-House · ${event.name}` : 'Piza-House';
  // Thème mémorisé pour l'écran de chargement du prochain démarrage :
  // il s'affiche tout de suite aux couleurs de l'événement, avant même
  // la réponse du serveur. L'aperçu admin ne doit pas l'écraser.
  if (!assetVersion.startsWith('preview-')) {
    try {
      if (themed && event) localStorage.setItem('piza:last-event-theme', event.theme);
      else localStorage.removeItem('piza:last-event-theme');
    } catch { /* stockage indisponible : chargement classique */ }
  }
  const splashTheme = (window as unknown as { __pizaSetSplashTheme?: (theme: string) => void }).__pizaSetSplashTheme;
  if (splashTheme) splashTheme(themed && event ? event.theme : '');
}

export const EventThemeLayer: React.FC<{ event: AppEvent | null; preview?: boolean; reducedParticles?: boolean; particlesOff?: boolean; onExitPreview?: () => void }> = ({ event, preview = false, reducedParticles = false, particlesOff = false, onExitPreview }) => {
  const themed = !!event && event.toggles.theme;
  const animated = themed && event.toggles.animation && !particlesOff;
  const flakes = useMemo(
    () => Array.from({ length: reducedParticles ? 14 : 42 }, (_, i) => ({
      left: (i * 37.7) % 100,
      size: 3 + ((i * 13) % 6),
      delay: -((i * 1.37) % 14),
      duration: 9 + ((i * 7) % 9),
      opacity: 0.35 + ((i * 11) % 50) / 100,
    })),
    [reducedParticles]
  );
  useEffect(() => {
    document.body.classList.toggle('event-themed', themed);
    return () => document.body.classList.remove('event-themed');
  }, [themed]);
  if (!themed || !event) {
    return preview ? (
      <div className="event-preview-banner" role="status">
        <span>👁️ Aperçu local sur cet appareil — ce n’est pas l’événement réel.</span>
        <button type="button" onClick={onExitPreview}>Quitter l’aperçu</button>
      </div>
    ) : null;
  }
  return (
    <>
      <div className={`event-theme-overlay event-theme-${event.theme}`} aria-hidden="true" />
      {animated && (event.theme === 'noel' || event.theme === 'saint-valentin' || event.theme === 'paques' || event.theme === 'halloween' || event.theme === 'ete' || event.theme === 'anniversaire') && (
        <div className={event.theme === 'saint-valentin' ? 'event-hearts' : event.theme === 'paques' ? 'event-eggs' : event.theme === 'halloween' ? 'event-bats' : event.theme === 'ete' ? 'event-bubbles' : event.theme === 'anniversaire' ? 'event-confetti' : 'event-snow'} aria-hidden="true">
          {flakes.map((flake, i) => (
            <span
              key={i}
              style={{
                left: `${flake.left}%`,
                width: flake.size,
                height: flake.size,
                opacity: flake.opacity,
                fontSize: event.theme === 'saint-valentin' || event.theme === 'paques' || event.theme === 'halloween' || event.theme === 'ete' || event.theme === 'anniversaire' ? flake.size + 8 : undefined,
                animationDelay: `${flake.delay}s`,
                animationDuration: `${flake.duration}s`,
              }}
            >{event.theme === 'saint-valentin' ? (flake.size % 2 ? '💘' : '🌸') : event.theme === 'paques' ? (flake.size % 2 ? '🥚' : '🌸') : event.theme === 'halloween' ? (flake.size % 2 ? '🦇' : '🍂') : event.theme === 'ete' ? (flake.size % 3 === 0 ? '☀️' : flake.size % 2 ? '🫧' : '🌊') : event.theme === 'anniversaire' ? (flake.size % 3 === 0 ? '🎉' : flake.size % 2 ? '🎈' : '🎂') : null}</span>
          ))}
        </div>
      )}
      {preview && (
        <div className="event-preview-banner" role="status">
          <span>👁️ Aperçu local sur cet appareil — ce n’est pas l’événement réel.</span>
          <button type="button" onClick={onExitPreview}>Quitter l’aperçu</button>
        </div>
      )}
    </>
  );
};
