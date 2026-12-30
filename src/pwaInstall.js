const STYLE_ID = "piza-pwa-install-style";
const BANNER_ID = "piza-pwa-install-banner";

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent) &&
    !window.MSStream;
}

function isAndroid() {
  return /android/i.test(window.navigator.userAgent);
}

function addStyles() {
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${BANNER_ID} {
      position: fixed;
      z-index: 99999;
      left: 16px;
      right: 16px;
      bottom: max(16px, env(safe-area-inset-bottom));
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px;
      color: #fff;
      background: #171a2b;
      border: 1px solid rgba(255,255,255,.14);
      border-radius: 18px;
      box-shadow: 0 12px 40px rgba(0,0,0,.35);
      font: 14px/1.4 system-ui, sans-serif;
    }
    #${BANNER_ID} .piza-install-copy { flex: 1; min-width: 0; }
    #${BANNER_ID} .piza-install-title { font-weight: 800; margin-bottom: 3px; }
    #${BANNER_ID} .piza-install-subtitle { opacity: .8; font-size: 12px; }
    #${BANNER_ID} button {
      font: inherit; cursor: pointer; border: 0; border-radius: 10px;
      padding: 10px 12px; font-weight: 800;
    }
    #${BANNER_ID} .piza-install-action { color: #171a2b; background: #fff; }
    #${BANNER_ID} .piza-install-close {
      color: #fff; background: transparent; padding: 4px 6px;
      font-size: 20px; align-self: flex-start;
    }
    #piza-pwa-install-help {
      position: fixed; inset: 0; z-index: 100000; display: grid;
      place-items: center; padding: 24px; background: rgba(0,0,0,.65);
      font: 15px/1.5 system-ui, sans-serif;
    }
    #piza-pwa-install-help > div {
      width: min(100%, 360px); padding: 22px; border-radius: 18px;
      background: #171a2b; color: #fff;
    }
    #piza-pwa-install-help button {
      margin-top: 16px; padding: 10px 14px; border: 0;
      border-radius: 10px; font-weight: 800; cursor: pointer;
    }
    @media (min-width: 700px) {
      #${BANNER_ID} { left: auto; right: 24px; bottom: 24px; width: 390px; }
    }
  `;
  document.head.appendChild(style);
}

function showHelp() {
  if (document.getElementById("piza-pwa-install-help")) return;

  let instructions;
  if (isIOS()) {
    instructions = "Dans Safari, touche le bouton Partager, puis « Sur l’écran d’accueil ».";
  } else if (isAndroid()) {
    instructions = "Dans le menu du navigateur, choisis « Installer l’application » ou « Ajouter à l’écran d’accueil » si cette option est proposée.";
  } else {
    instructions = "Ouvre le menu de ton navigateur et cherche « Installer l’application » ou « Installer Piza-House », si cette option est proposée.";
  }

  const overlay = document.createElement("div");
  overlay.id = "piza-pwa-install-help";
  overlay.innerHTML = `
    <div role="dialog" aria-modal="true" aria-labelledby="piza-pwa-help-title">
      <div id="piza-pwa-help-title" style="font-size:18px;font-weight:800">Installer Piza-House</div>
      <p>${instructions}</p>
      <button type="button">Compris</button>
    </div>
  `;
  overlay.querySelector("button").addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) overlay.remove();
  });
  document.body.appendChild(overlay);
}

// ── Mise à jour du bundle ──────────────────────────────────────────
// Un onglet ou une PWA gardé ouvert pendant un déploiement conserve
// l'ancien JavaScript en mémoire : le service worker à jour ne le
// remplace pas tant que la page n'est pas rechargée. Incident Survie
// du 30 décembre 2026 : serveur et playlists à jour, Blind Test OK,
// mais l'ancien bundle ne montait pas le lecteur Survie, silence.
// On compare donc l'asset hashé chargé à celui du serveur au retour
// au premier plan, et on recharge hors manche en cours (App pose
// __pizaClientSafeToReload). Garde anti-boucle : un reload par 30 s.
function currentClientAsset() {
  const script = [...document.scripts].map((s) => s.src).find((src) => /\/assets\/index-[^/]+\.js/.test(src));
  const match = script && script.match(/(index-[A-Za-z0-9_-]+\.js)/);
  return match ? match[1] : null;
}

function reloadForUpdate() {
  try {
    const last = Number(sessionStorage.getItem("piza:client-reload-at") || 0);
    if (Date.now() - last < 30000) return;
    sessionStorage.setItem("piza:client-reload-at", String(Date.now()));
  } catch (e) { /* recharger quand même */ }
  window.location.reload();
}

let versionCheckRunning = false;
async function checkClientVersion() {
  if (versionCheckRunning || document.visibilityState === "hidden") return;
  const current = currentClientAsset();
  if (!current) return;
  versionCheckRunning = true;
  try {
    const res = await fetch("/api/client-version", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    if (data.asset && data.asset !== current && window.__pizaClientSafeToReload !== false) {
      reloadForUpdate();
    }
  } catch (e) { /* hors ligne : le prochain retour au premier plan réessaiera */ }
  finally { versionCheckRunning = false; }
}

function initServiceWorkerAndUpdates() {
  // Enregistrement toujours, y compris en PWA installée (standalone) :
  // avant, le retour anticipé standalone empêchait aussi les mises à
  // jour du service worker dans l'application installée.
  if ("serviceWorker" in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // Nouveau service worker actif : le JavaScript en mémoire reste
      // l'ancien, recharger hors manche en cours.
      if (hadController && window.__pizaClientSafeToReload !== false) reloadForUpdate();
    });
    navigator.serviceWorker.register("/sw.js").then((registration) => {
      const activateWaiting = () => {
        if (registration.waiting) registration.waiting.postMessage({ type: "SKIP_WAITING" });
      };
      const watchInstalling = () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed") activateWaiting();
        });
      };
      registration.addEventListener("updatefound", watchInstalling);
      watchInstalling();
      activateWaiting();
      // Course possible : update() peut se résoudre avant que le
      // nouveau worker soit « installed ». On redemande l'activation
      // pendant la première minute, sinon il reste en attente avec
      // l'ancien cache jusqu'à fermeture de l'onglet/PWA.
      let activationTries = 0;
      const activationTimer = window.setInterval(() => {
        activationTries += 1;
        watchInstalling();
        activateWaiting();
        if (activationTries >= 12 || (activationTries >= 6 && !registration.waiting && !registration.installing)) {
          window.clearInterval(activationTimer);
        }
      }, 5000);
      const update = () => {
        registration.update().then(() => {
          watchInstalling();
          activateWaiting();
          window.setTimeout(activateWaiting, 1000);
          window.setTimeout(activateWaiting, 3000);
        }).catch(() => {});
      };
      update();
      window.addEventListener("focus", update);
      window.addEventListener("online", update);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") update();
      });
      window.setInterval(update, 15 * 60 * 1000);
    }).catch((error) => {
      console.warn("Enregistrement du service worker impossible :", error);
    });
  }
  window.addEventListener("focus", checkClientVersion);
  window.addEventListener("online", checkClientVersion);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkClientVersion();
  });
  window.setInterval(checkClientVersion, 5 * 60 * 1000);
  // Premier contrôle après le démarrage de l'app (elle pose le drapeau
  // de sécurité de rechargement dès son premier rendu).
  window.setTimeout(checkClientVersion, 2500);
}

function initPwaInstall() {
  initServiceWorkerAndUpdates();
  if (isStandalone() || document.getElementById(BANNER_ID)) return;

  let installPrompt = null;
  let dismissed = false;

  addStyles();

  const banner = document.createElement("aside");
  banner.id = BANNER_ID;
  banner.setAttribute("aria-label", "Installation de Piza-House");
  banner.innerHTML = `
    <div class="piza-install-copy">
      <div class="piza-install-title">Retrouve Piza-House sur ton écran d’accueil</div>
      <div class="piza-install-subtitle">Installe l’application pour y accéder facilement.</div>
    </div>
    <button class="piza-install-action" type="button">Installer</button>
    <button class="piza-install-close" type="button" aria-label="Fermer">×</button>
  `;

  const installButton = banner.querySelector(".piza-install-action");
  const closeButton = banner.querySelector(".piza-install-close");

  closeButton.addEventListener("click", () => {
    dismissed = true;
    banner.remove();
  });

  installButton.addEventListener("click", async () => {
    if (!installPrompt) {
      showHelp();
      return;
    }

    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    banner.remove();
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.textContent = "Installer";
  });

  window.addEventListener("appinstalled", () => banner.remove());

  document.body.appendChild(banner);

  // Si l’utilisateur ferme la bannière, elle reste fermée pendant cette visite.
  window.addEventListener("pagehide", () => {
    if (!dismissed) return;
    banner.remove();
  }, { once: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initPwaInstall, { once: true });
} else {
  initPwaInstall();
}
