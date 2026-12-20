import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { parseQrScan, type QrScanResult } from '../lib/qrScan';

export type { QrScanResult } from '../lib/qrScan';

// Scanner QR intégré : bloc visible, bouton qui ouvre la caméra arrière,
// décodage 100 % local (BarcodeDetector natif si disponible, sinon jsQR sur
// canvas), caméra arrêtée après un scan, une fermeture, une erreur ou le
// démontage du composant. Aucun champ de code manuel : seul un QR reconnu
// par parseQrScan déclenche onScan(result), une seule fois par ouverture.

export interface QrScannerProps {
  onScan: (result: QrScanResult) => void;
  onBeforeStart?: () => boolean;
  title?: string;
  description?: string;
  buttonLabel?: string;
  disabled?: boolean;
  className?: string;
}

type Phase = 'idle' | 'starting' | 'scanning' | 'error';

// BarcodeDetector n'est pas encore dans les types DOM de TypeScript.
interface DetectedBarcodeLike {
  rawValue?: string;
}
interface BarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcodeLike[]>;
}
interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

async function createBarcodeDetector(): Promise<BarcodeDetectorLike | null> {
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (typeof ctor !== 'function') return null;
  try {
    const formats = await ctor.getSupportedFormats?.();
    if (Array.isArray(formats) && !formats.includes('qr_code')) return null;
    return new ctor({ formats: ['qr_code'] });
  } catch {
    return null; // on basculera sur jsQR
  }
}

async function openRearCamera(): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    { video: { facingMode: 'environment' }, audio: false },
    { video: true, audio: false },
  ];
  let lastError: unknown = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = (err as DOMException | null)?.name;
      // Caméra arrière absente ou contraintes trop strictes : on réessaie
      // plus simple. Refus de permission ou caméra occupée : inutile.
      if (name !== 'OverconstrainedError' && name !== 'NotFoundError') throw err;
    }
  }
  throw lastError;
}

function cameraErrorMessage(err: unknown): string {
  const name = (err as DOMException | null)?.name;
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return "Accès à la caméra refusé. Autorise la caméra pour ce site dans ton navigateur, puis réessaie.";
    case 'NotFoundError':
    case 'OverconstrainedError':
      return "Aucune caméra utilisable n'a été trouvée sur cet appareil.";
    case 'NotReadableError':
    case 'AbortError':
      return 'La caméra est déjà utilisée par une autre application. Ferme-la, puis réessaie.';
    default:
      return "Impossible d'ouvrir la caméra. Réessaie dans un instant.";
  }
}

const FRAME_INTERVAL_MS = 120;
const MAX_DECODE_SIZE = 960;

export const QrScanner: React.FC<QrScannerProps> = ({
  onScan,
  onBeforeStart,
  title = 'Scanner un QR code',
  description = 'Scanne le QR code de la salle pour la rejoindre, ou celui de la TV pour l’appairer.',
  buttonLabel = '📷 Ouvrir la caméra',
  disabled = false,
  className = '',
}) => {
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const rafRef = useRef<number | null>(null);
  const generationRef = useRef(0); // invalide les ouvertures/scans périmés
  const handledRef = useRef(false);
  const decodeBusyRef = useRef(false);
  const lastFrameAtRef = useRef(0);
  const lastInvalidRef = useRef<{ raw: string; at: number } | null>(null);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const stopCamera = useCallback(() => {
    generationRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    detectorRef.current = null;
    decodeBusyRef.current = false;
  }, []);

  // Arrêt caméra au démontage.
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const fail = useCallback(
    (generation: number, message: string) => {
      if (generation !== generationRef.current) return;
      stopCamera();
      setNotice('');
      setError(message);
      setPhase('error');
    },
    [stopCamera]
  );

  const handleRawValue = useCallback(
    (raw: string) => {
      const result = parseQrScan(raw);
      if (!result) {
        // QR lisible mais pas un QR Piza-House : on prévient et on continue
        // à scanner, sans répéter le message pour le même code.
        const now = Date.now();
        const last = lastInvalidRef.current;
        if (!last || last.raw !== raw || now - last.at > 2500) {
          lastInvalidRef.current = { raw, at: now };
          setNotice(
            "Ce QR code n'est pas un QR Piza-House. Vise le QR de la salle ou celui de la TV."
          );
        }
        return;
      }
      if (handledRef.current) return;
      handledRef.current = true;
      stopCamera();
      setNotice('');
      setError('');
      setPhase('idle');
      navigator.vibrate?.(80);
      onScanRef.current(result);
    },
    [stopCamera]
  );

  const decodeFrame = useCallback(async (): Promise<string | null> => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    if (detectorRef.current) {
      try {
        const codes = await detectorRef.current.detect(video);
        return codes.find((code) => code.rawValue)?.rawValue ?? null;
      } catch {
        detectorRef.current = null; // détecteur natif en échec : repli jsQR
      }
    }

    const canvas = canvasRef.current;
    if (!canvas) return null;
    const scale = Math.min(1, MAX_DECODE_SIZE / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    const image = ctx.getImageData(0, 0, width, height);
    return jsQR(image.data, width, height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
  }, []);

  const startScanLoop = useCallback(
    (generation: number) => {
      const tick = async (now: number) => {
        if (generation !== generationRef.current || handledRef.current) return;
        if (now - lastFrameAtRef.current >= FRAME_INTERVAL_MS && !decodeBusyRef.current) {
          lastFrameAtRef.current = now;
          decodeBusyRef.current = true;
          try {
            const raw = await decodeFrame();
            if (raw && generation === generationRef.current) handleRawValue(raw);
          } catch {
            // Image illisible : on retentera à la suivante.
          } finally {
            decodeBusyRef.current = false;
          }
        }
        if (generation === generationRef.current && !handledRef.current) {
          rafRef.current = requestAnimationFrame(tick);
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [decodeFrame, handleRawValue]
  );

  const start = useCallback(async () => {
    if (phase === 'starting' || phase === 'scanning') return;
    if (onBeforeStart && !onBeforeStart()) return;
    setError('');
    setNotice('');
    handledRef.current = false;
    lastInvalidRef.current = null;
    lastFrameAtRef.current = 0;

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "La caméra n'est pas disponible dans ce navigateur ou sur cette adresse (HTTPS requis)."
      );
      setPhase('error');
      return;
    }

    const generation = generationRef.current + 1;
    generationRef.current = generation;
    setPhase('starting');

    let stream: MediaStream;
    try {
      stream = await openRearCamera();
    } catch (err) {
      fail(generation, cameraErrorMessage(err));
      return;
    }

    // Fermeture ou démontage pendant l'ouverture : on coupe tout de suite.
    if (generation !== generationRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    streamRef.current = stream;
    stream.getVideoTracks().forEach((track) => {
      track.addEventListener('ended', () => {
        fail(generation, "La caméra s'est arrêtée. Réessaie dans un instant.");
      });
    });

    detectorRef.current = await createBarcodeDetector();
    if (generation !== generationRef.current) {
      stopCamera();
      return;
    }

    const video = videoRef.current;
    if (!video) {
      fail(generation, "Impossible d'afficher l'aperçu caméra. Réessaie dans un instant.");
      return;
    }
    video.srcObject = stream;
    video.muted = true;
    try {
      await video.play();
    } catch {
      // Lecture interrompue (fermeture…) : le contrôle de génération tranche.
    }
    if (generation !== generationRef.current) {
      stopCamera();
      return;
    }

    setPhase('scanning');
    startScanLoop(generation);
  }, [fail, onBeforeStart, phase, startScanLoop, stopCamera]);

  const close = useCallback(() => {
    stopCamera();
    setError('');
    setNotice('');
    setPhase('idle');
  }, [stopCamera]);

  const cameraOpen = phase === 'starting' || phase === 'scanning';

  return (
    <section className={`card dark ${className}`.trim()} aria-label={title}>
      <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/70 mb-2">
        📷 {title}
      </div>
      <p className="text-sm font-bold text-white/85" style={{ margin: '0 0 12px' }}>
        {description}
      </p>

      <div
        style={{
          display: cameraOpen ? 'block' : 'none',
          position: 'relative',
          borderRadius: 16,
          overflow: 'hidden',
          background: '#000',
          aspectRatio: '4 / 3',
          marginBottom: 12,
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          aria-label="Aperçu de la caméra pour scanner un QR code"
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: '16%',
            border: '3px solid #ffd700',
            borderRadius: 18,
            boxShadow: '0 0 0 999px rgba(0,0,0,.35)',
            pointerEvents: 'none',
          }}
        />
      </div>
      <canvas ref={canvasRef} aria-hidden="true" style={{ display: 'none' }} />

      {phase === 'starting' && (
        <p className="text-sm font-bold text-white/85" role="status" style={{ margin: '0 0 12px' }}>
          Ouverture de la caméra…
        </p>
      )}
      {phase === 'scanning' && (
        <p className="text-sm font-bold text-white/85" role="status" style={{ margin: '0 0 12px' }}>
          Vise le QR code de la salle ou de la TV.
        </p>
      )}
      {notice && cameraOpen && (
        <p className="err show" role="status">
          {notice}
        </p>
      )}
      {phase === 'error' && error && (
        <p className="err show" role="alert">
          {error}
        </p>
      )}

      {phase === 'idle' && (
        <button type="button" className="btn btn-primary" onClick={start} disabled={disabled}>
          {buttonLabel}
        </button>
      )}
      {phase === 'error' && (
        <>
          <button type="button" className="btn btn-primary" onClick={start} disabled={disabled}>
            🔁 Réessayer
          </button>
          <button type="button" className="btn btn-secondary" onClick={close}>
            Fermer
          </button>
        </>
      )}
      {cameraOpen && (
        <button type="button" className="btn btn-secondary" onClick={close}>
          Fermer
        </button>
      )}

      <p className="text-[11px] font-bold text-white/60" style={{ margin: 0 }}>
        Le décodage se fait sur ton appareil : aucune image n’est envoyée.
      </p>
    </section>
  );
};

export default QrScanner;
