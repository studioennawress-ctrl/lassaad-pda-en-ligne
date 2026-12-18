import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Product } from '../types';
import { BarcodeDisplay } from './BarcodeDisplay';
import { formatCurrency } from '../utils/formatters';
import { playScanBeep, triggerHaptic } from '../utils/sound';
import {
  isProductActive,
  hasProductColisage,
  getCartonSellPriceHT,
  getPieceSellPriceHT,
  getStockDisplayParts,
} from '../utils/packaging';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';
import {
  X,
  Camera,
  Zap,
  AlertCircle,
  CheckCircle2,
  Search,
  ArrowRight,
  Flashlight,
  RefreshCw,
  Loader2,
} from 'lucide-react';

interface ScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductScanned?: (product: Product) => void;
  title?: string;
  actionLabel?: string;
}

type NativeBarcodeDetector = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

const SUPPORTED_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
];

function createZxingReader(): MultiFormatReader {
  const reader = new MultiFormatReader();
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  return reader;
}

export const ScannerModal: React.FC<ScannerModalProps> = ({
  isOpen,
  onClose,
  onProductScanned,
  title = 'Scanner Code-Barres Laser',
  actionLabel,
}) => {
  const {
    products,
    findProductByBarcodeOrCode,
    setSelectedProductId,
    setActiveTab,
    activeDepot,
    lockedDepotId,
    isSuperAdmin,
    hasFormAccess,
    hasActionAccess,
    adjustStock,
    config,
  } = useApp();

  const canCameraScan = hasFormAccess('scanner') && hasActionAccess('scanner.camera');
  const canQuickAdjust = hasActionAccess('scanner.quick_adjust');
  const targetDepotId = !isSuperAdmin ? (lockedDepotId || activeDepot.id) : activeDepot.id;

  const [manualCode, setManualCode] = useState('');
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastDetectedCode, setLastDetectedCode] = useState<string | null>(null);
  const [scanFlash, setScanFlash] = useState(false);
  const [quickAdjustFeedback, setQuickAdjustFeedback] = useState<string | null>(null);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [decoderStatus, setDecoderStatus] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotatedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const zxingReaderRef = useRef<MultiFormatReader | null>(null);
  const nativeDetectorRef = useRef<NativeBarcodeDetector | null>(null);
  const frameTickRef = useRef(0);
  const lastCodeTimeRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const isMountedRef = useRef(true);
  const autoStartedForOpenRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const stopScanLoop = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    stopScanLoop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    setTorchOn(false);
    setTorchSupported(false);
    setIsCameraActive(false);
    setIsStartingCamera(false);
    setDecoderStatus('');
  }, [stopScanLoop]);

  const handleScanSubmit = useCallback(
    (codeToSearch: string, options?: { fromCamera?: boolean }) => {
      const cleaned = codeToSearch.trim();
      if (!cleaned) return;
      setErrorMessage('');
      setLastDetectedCode(cleaned);

      const found = findProductByBarcodeOrCode(cleaned);
      if (found) {
        setScannedProduct(found);
        setScanFlash(true);
        setTimeout(() => {
          if (isMountedRef.current) setScanFlash(false);
        }, 450);
        if (config.vibrationEnabled) triggerHaptic(50);
        if (onProductScanned) {
          onProductScanned(found);
        }
      } else {
        setScannedProduct(null);
        if (options?.fromCamera && config.soundEnabled) {
          playScanBeep(false);
        }
        setErrorMessage(`Aucun article trouvé pour le code: "${cleaned}"`);
      }
    },
    [findProductByBarcodeOrCode, config.vibrationEnabled, config.soundEnabled, onProductScanned]
  );

  // Keep latest callback in ref so scan loop doesn't restart unnecessarily
  const handleScanSubmitRef = useRef(handleScanSubmit);
  useEffect(() => {
    handleScanSubmitRef.current = handleScanSubmit;
  }, [handleScanSubmit]);

  const refreshVideoDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      if (isMountedRef.current) {
        setVideoDevices(cams);
      }
    } catch {
      // ignore
    }
  }, []);

  const startCamera = useCallback(
    async (explicitDeviceId?: string) => {
      if (!canCameraScan) {
        setErrorMessage('Utilisation de la caméra non autorisée pour ce profil.');
        return;
      }
      if (isStartingCamera) return;

      setErrorMessage('');
      setIsStartingCamera(true);

      try {
        // 1. Check secure context & mediaDevices availability
        if (typeof window !== 'undefined' && window.isSecureContext === false) {
          setErrorMessage(
            'La caméra nécessite une connexion sécurisée (HTTPS ou localhost).'
          );
          setIsStartingCamera(false);
          return;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setErrorMessage(
            'Accès caméra non supporté par ce navigateur. Utilisez Chrome ou Safari récent.'
          );
          setIsStartingCamera(false);
          return;
        }

        // 2. Pre-request native Android runtime CAMERA permission if inside compiled APK
        if (typeof window !== 'undefined' && window.ZitouniAndroid?.requestCameraPermission) {
          const nativePerm = window.ZitouniAndroid.requestCameraPermission();
          if (nativePerm === 'REQUESTED') {
            await new Promise((r) => setTimeout(r, 450));
          }
        }

        // Stop previous stream if switching cameras
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
          streamRef.current = null;
        }

        const deviceToUse = explicitDeviceId ?? selectedDeviceId;

        const constraintAttempts: MediaStreamConstraints[] = deviceToUse
          ? [
              {
                video: {
                  deviceId: { exact: deviceToUse },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
                audio: false,
              },
              { video: { deviceId: deviceToUse }, audio: false },
              { video: true, audio: false },
            ]
          : [
              {
                video: {
                  facingMode: { ideal: 'environment' },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
                audio: false,
              },
              {
                video: { facingMode: 'environment' },
                audio: false,
              },
              { video: true, audio: false },
            ];

        let stream: MediaStream | null = null;
        let lastErr: unknown = null;

        for (const constraints of constraintAttempts) {
          try {
            stream = await navigator.mediaDevices.getUserMedia(constraints);
            if (stream) break;
          } catch (err) {
            lastErr = err;
            const errName = (err as { name?: string })?.name || '';
            // If permission explicitly denied, don't keep retrying constraints
            if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
              throw err;
            }
          }
        }

        if (!stream) {
          throw lastErr || new Error('Flux caméra indisponible');
        }

        if (!isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        // Inspect video track capabilities (torch + continuous autofocus)
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const settings = videoTrack.getSettings?.();
          if (settings?.deviceId) {
            setSelectedDeviceId(settings.deviceId);
          }
          try {
            const caps = videoTrack.getCapabilities?.() as
              | (MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] })
              | undefined;
            setTorchSupported(Boolean(caps?.torch));
            if (caps?.focusMode && caps.focusMode.includes('continuous')) {
              await videoTrack.applyConstraints({
                advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
              });
            }
          } catch {
            // Focus / torch capability inspection optional
          }
        }

        // Attach stream to always-mounted <video> element BEFORE/WITH activating UI
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch {
            // Autoplay fallback handled when metadata loads
          }
        }

        setIsCameraActive(true);
        setIsStartingCamera(false);
        void refreshVideoDevices();
      } catch (err) {
        if (!isMountedRef.current) return;
        setIsStartingCamera(false);
        setIsCameraActive(false);

        const errName = (err as { name?: string })?.name || '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setErrorMessage(
            'Accès caméra refusé. Autorisez la caméra dans les paramètres du navigateur ou de l’application Android puis réessayez.'
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setErrorMessage('Aucune caméra détectée sur cet appareil.');
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          setErrorMessage(
            'La caméra est déjà utilisée par une autre application. Fermez-la puis réessayez.'
          );
        } else {
          setErrorMessage(
            "Impossible d'activer la caméra. Vérifiez l'autorisation caméra ou utilisez la saisie manuelle."
          );
        }
      }
    },
    [canCameraScan, isStartingCamera, selectedDeviceId, refreshVideoDevices]
  );

  const startCameraRef = useRef(startCamera);
  useEffect(() => {
    startCameraRef.current = startCamera;
  }, [startCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const switchCamera = () => {
    if (videoDevices.length < 2) return;
    const currentIdx = videoDevices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextIdx = (currentIdx + 1) % videoDevices.length;
    const nextDevice = videoDevices[nextIdx];
    if (nextDevice) {
      setSelectedDeviceId(nextDevice.deviceId);
      void startCamera(nextDevice.deviceId);
    }
  };

  // Ensure video element receives srcObject whenever camera turns active
  useEffect(() => {
    if (isCameraActive && streamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch(() => {});
    }
  }, [isCameraActive]);

  // Real-time barcode decoding loop (Native BarcodeDetector + ZXing MultiFormatReader fallback)
  useEffect(() => {
    if (!isOpen || !isCameraActive) {
      stopScanLoop();
      return;
    }

    let cancelled = false;

    // Initialize decoders once per active session
    if (!zxingReaderRef.current) {
      zxingReaderRef.current = createZxingReader();
    }
    if (
      !nativeDetectorRef.current &&
      typeof window !== 'undefined' &&
      'BarcodeDetector' in window
    ) {
      try {
        const BD = (
          window as unknown as {
            BarcodeDetector: new (opts?: { formats?: string[] }) => NativeBarcodeDetector;
          }
        ).BarcodeDetector;
        nativeDetectorRef.current = new BD({
          formats: [
            'ean_13',
            'ean_8',
            'code_128',
            'code_39',
            'code_93',
            'upc_a',
            'upc_e',
            'itf',
            'codabar',
            'qr_code',
            'data_matrix',
          ],
        });
        setDecoderStatus('Détecteur Natif + ZXing actif');
      } catch {
        nativeDetectorRef.current = null;
        setDecoderStatus('Décodeur ZXing actif');
      }
    } else if (!nativeDetectorRef.current) {
      setDecoderStatus('Décodeur ZXing actif');
    }

    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }
    if (!rotatedCanvasRef.current) {
      rotatedCanvasRef.current = document.createElement('canvas');
    }

    const emitDecodedCode = (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const now = Date.now();
      if (
        lastCodeTimeRef.current.code === code &&
        now - lastCodeTimeRef.current.time < 1800
      ) {
        return;
      }
      lastCodeTimeRef.current = { code, time: now };
      setManualCode(code);
      handleScanSubmitRef.current(code, { fromCamera: true });
    };

    const decodeWithZxingCanvas = (canvas: HTMLCanvasElement): string | null => {
      try {
        const reader = zxingReaderRef.current;
        if (!reader) return null;
        const luminanceSource = new HTMLCanvasElementLuminanceSource(canvas);
        const bitmap = new BinaryBitmap(new HybridBinarizer(luminanceSource));
        const result = reader.decodeWithState(bitmap);
        const text = result?.getText?.();
        return text ? text.trim() : null;
      } catch {
        return null;
      }
    };

    const runTick = async () => {
      if (cancelled) return;
      const video = videoRef.current;

      if (
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        let detectedText: string | null = null;

        // Pass 1: Hardware-accelerated native BarcodeDetector (Chrome Android / Desktop)
        if (nativeDetectorRef.current) {
          try {
            const barcodes = await nativeDetectorRef.current.detect(video);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              detectedText = barcodes[0].rawValue.trim();
            }
          } catch {
            // Fallback to ZXing below
          }
        }

        // Pass 2: Pure-JS ZXing decoding (works on iOS Safari, Firefox, Android WebView)
        if (!detectedText && canvasRef.current) {
          const canvas = canvasRef.current;
          const targetW = Math.min(video.videoWidth, 960);
          const scale = targetW / video.videoWidth;
          const targetH = Math.max(1, Math.round(video.videoHeight * scale));

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, targetW, targetH);
            detectedText = decodeWithZxingCanvas(canvas);

            // Pass 3 (every 3rd frame): 90-degree rotated scan for vertical barcodes
            frameTickRef.current += 1;
            if (!detectedText && frameTickRef.current % 3 === 0 && rotatedCanvasRef.current) {
              const rCanvas = rotatedCanvasRef.current;
              if (rCanvas.width !== targetH || rCanvas.height !== targetW) {
                rCanvas.width = targetH;
                rCanvas.height = targetW;
              }
              const rCtx = rCanvas.getContext('2d', { willReadFrequently: true });
              if (rCtx) {
                rCtx.save();
                rCtx.translate(targetH / 2, targetW / 2);
                rCtx.rotate(Math.PI / 2);
                rCtx.drawImage(canvas, -targetW / 2, -targetH / 2);
                rCtx.restore();
                detectedText = decodeWithZxingCanvas(rCanvas);
              }
            }
          }
        }

        if (!cancelled && detectedText) {
          emitDecodedCode(detectedText);
        }
      }

      if (!cancelled) {
        scanTimerRef.current = window.setTimeout(() => {
          void runTick();
        }, 140);
      }
    };

    scanTimerRef.current = window.setTimeout(() => {
      void runTick();
    }, 180);

    return () => {
      cancelled = true;
      stopScanLoop();
    };
  }, [isOpen, isCameraActive, stopScanLoop]);

  // Reset modal & auto-start camera once per open if permission already granted
  useEffect(() => {
    if (!isOpen) {
      autoStartedForOpenRef.current = false;
      stopCamera();
      setScannedProduct(null);
      setErrorMessage('');
      setManualCode('');
      setLastDetectedCode(null);
      lastCodeTimeRef.current = { code: '', time: 0 };
      return;
    }

    if (canCameraScan && !autoStartedForOpenRef.current && typeof navigator !== 'undefined') {
      autoStartedForOpenRef.current = true;
      const checkAndAutoStart = async () => {
        try {
          if (navigator.permissions?.query) {
            const status = await navigator.permissions.query({
              name: 'camera' as PermissionName,
            });
            if (status.state === 'granted' && isMountedRef.current) {
              void startCameraRef.current();
            }
          }
        } catch {
          // Safari/some WebViews don't support permissions.query('camera') -> user uses button
        }
      };
      void checkAndAutoStart();
    }
  }, [isOpen, canCameraScan, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleSimulateScan = (prod: Product) => {
    setManualCode(prod.barcode);
    handleScanSubmit(prod.barcode);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-800/80 border-b border-slate-700">
          <div className="flex items-center gap-2">
            <div
              className={`w-2.5 h-2.5 rounded-full ${
                isCameraActive ? 'bg-emerald-400 animate-pulse' : 'bg-red-500 animate-pulse'
              }`}
            />
            <h3 className="text-sm font-bold text-white tracking-wide uppercase">
              {title}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Viewfinder / Camera Area */}
        <div className="relative bg-slate-950 p-4 flex flex-col items-center justify-center border-b border-slate-800 min-h-[190px] overflow-hidden">
          {/* Always keep <video> mounted so videoRef.current is never null on start */}
          <div
            className={`relative w-full h-52 rounded-xl overflow-hidden bg-black flex items-center justify-center border ${
              scanFlash ? 'border-emerald-400 ring-2 ring-emerald-400/60' : 'border-slate-700'
            } ${isCameraActive ? '' : 'hidden'}`}
          >
            <video
              ref={videoRef}
              className="w-full h-full object-cover"
              autoPlay
              playsInline
              muted
            />
            {/* Scan reticle & laser guide */}
            <div
              className={`absolute inset-x-4 top-1/2 h-0.5 transition-colors ${
                scanFlash
                  ? 'bg-emerald-400 shadow-[0_0_16px_#34d399]'
                  : 'bg-red-500 shadow-[0_0_12px_#ef4444]'
              }`}
            />
            <div
              className={`absolute inset-5 border-2 border-dashed rounded pointer-events-none transition-colors ${
                scanFlash ? 'border-emerald-400/80' : 'border-red-500/50'
              }`}
            />
            {lastDetectedCode && (
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-center pointer-events-none">
                <span className="px-2.5 py-0.5 rounded bg-slate-950/85 border border-emerald-500/50 text-emerald-300 font-mono text-[11px] font-bold">
                  Lu : {lastDetectedCode}
                </span>
              </div>
            )}
          </div>

          {!isCameraActive && (
            <div className="relative w-full h-40 rounded-xl border border-dashed border-slate-700 bg-slate-900/60 flex flex-col items-center justify-center p-3 text-center overflow-hidden">
              <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-[2px] bg-red-500/60 shadow-[0_0_12px_#ef4444] animate-pulse" />
              <div className="absolute inset-3 border border-red-500/20 rounded pointer-events-none" />

              <Zap className="text-amber-400 mb-1.5 relative z-10" size={24} />
              <span className="text-xs font-semibold text-slate-200 relative z-10">
                Scanner Caméra Prêt (EAN-13, Code128, QR)
              </span>
              {canCameraScan ? (
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  disabled={isStartingCamera}
                  className="mt-2.5 relative z-10 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 rounded-lg shadow-lg shadow-amber-500/20 transition-all active:scale-95 cursor-pointer"
                >
                  {isStartingCamera ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Camera size={15} />
                  )}
                  <span>
                    {isStartingCamera ? 'Démarrage caméra...' : 'Démarrer Caméra Photo'}
                  </span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 mt-1 relative z-10">
                  Saisissez un code ou choisissez un article témoin ci-dessous
                </span>
              )}
            </div>
          )}

          {/* Camera controls strip */}
          <div className="w-full flex flex-wrap items-center justify-between gap-2 mt-3 px-1">
            <span className="text-[11px] text-slate-400">
              {isCameraActive
                ? decoderStatus || 'Visez le code-barres dans le cadre'
                : 'Détecteur EAN-13 / Code128 / QR'}
            </span>
            {canCameraScan && (
              <div className="flex items-center gap-1.5">
                {isCameraActive && torchSupported && (
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                      torchOn
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    }`}
                    title="Allumer / éteindre le flash"
                  >
                    <Flashlight size={13} />
                    <span>Flash</span>
                  </button>
                )}
                {isCameraActive && videoDevices.length > 1 && (
                  <button
                    type="button"
                    onClick={switchCamera}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md border border-slate-700 transition-colors cursor-pointer"
                    title="Changer d'objectif caméra"
                  >
                    <RefreshCw size={13} />
                    <span>Caméra</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => (isCameraActive ? stopCamera() : void startCamera())}
                  disabled={isStartingCamera}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    isCameraActive
                      ? 'bg-rose-950/80 hover:bg-rose-900 text-rose-200 border-rose-700/70'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  }`}
                >
                  <Camera size={14} />
                  <span>{isCameraActive ? 'Couper Caméra' : 'Activer Caméra'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable content body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Manual Input form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) handleScanSubmit(manualCode);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Saisir code-barres ou référence (ex: 3165140889214)"
                className="w-full bg-slate-800 text-white pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400 font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Valider Scan
            </button>
          </form>

          {/* Error display */}
          {errorMessage && (
            <div className="flex items-start gap-2 p-2.5 bg-rose-950/70 border border-rose-800 rounded-lg text-rose-200 text-xs">
              <AlertCircle size={16} className="shrink-0 text-rose-400 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Product Match Card */}
          {scannedProduct && (() => {
            const liveProduct = products.find((p) => p.id === scannedProduct.id) || scannedProduct;
            const liveDepotQty = getProductStockInDepot(liveProduct, targetDepotId);
            const handleQuickStep = (delta: 1 | -1) => {
              if (!canQuickAdjust || !isProductActive(liveProduct)) return;
              if (delta < 0 && liveDepotQty <= 0) return;
              const ok = adjustStock(
                liveProduct.id,
                delta,
                delta > 0 ? 'IN' : 'OUT',
                delta > 0 ? 'Entrée rapide (+1) via Scanner' : 'Sortie rapide (-1) via Scanner',
                'SCAN-RAPIDE',
                targetDepotId
              );
              if (ok) {
                setQuickAdjustFeedback(delta > 0 ? '+1 ajouté au stock' : '-1 retiré du stock');
                setTimeout(() => setQuickAdjustFeedback(null), 2000);
              }
            };
            return (
              <div className="p-3 bg-slate-800/90 border border-emerald-500/50 rounded-xl space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-semibold flex-wrap">
                      <CheckCircle2 size={15} />
                      <span>
                        {onProductScanned ? 'Article Scanné & Appliqué' : 'Article Identifié'}
                      </span>
                      {!isProductActive(liveProduct) && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-700 text-[10px] font-black uppercase">
                          Désactivé
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-white mt-0.5">
                      {liveProduct.name}
                    </h4>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      Réf: {liveProduct.code} · Allée: {liveProduct.aisleLocation}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {hasProductColisage(liveProduct) ? (
                      <>
                        <div className="text-sm font-extrabold text-white">
                          Ctn: {formatCurrency(getCartonSellPriceHT(liveProduct))} <span className="text-[10px] font-normal text-slate-300">HT</span>
                        </div>
                        <div className="text-xs font-bold text-amber-400">
                          Pcs: {formatCurrency(getPieceSellPriceHT(liveProduct))} <span className="text-[9px] font-normal text-slate-300">HT</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-base font-extrabold text-amber-400">
                        {formatCurrency(liveProduct.sellPriceHT)} <span className="text-[10px] font-normal text-slate-300">HT</span>
                      </div>
                    )}
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Stock ({activeDepot.name}):{' '}
                      <span
                        className={`font-bold ${
                          liveDepotQty <= 2 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {getStockDisplayParts(liveDepotQty, liveProduct).inlineText}
                      </span>
                    </div>
                  </div>
                </div>

                {quickAdjustFeedback && (
                  <div className="text-[11px] font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-700/60 px-2.5 py-1 rounded-lg">
                    ✓ {quickAdjustFeedback}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
                  <BarcodeDisplay code={liveProduct.barcode} height={30} showText={false} />
                  <div className="flex items-center gap-1.5 ml-auto">
                    {onProductScanned && (
                      <button
                        type="button"
                        onClick={() => onProductScanned(liveProduct)}
                        className="px-2.5 py-1.5 bg-sky-600/90 hover:bg-sky-500 text-white text-xs font-black rounded-lg transition-colors cursor-pointer"
                        title="Ajouter encore +1 unité de cet article"
                      >
                        +1 Encore
                      </button>
                    )}
                    {!onProductScanned && canQuickAdjust && isProductActive(liveProduct) && (
                      <div className="flex items-center gap-1 mr-1">
                        <button
                          type="button"
                          disabled={liveDepotQty <= 0}
                          onClick={() => handleQuickStep(-1)}
                          className="px-2.5 py-1.5 bg-rose-600/90 hover:bg-rose-500 disabled:opacity-35 text-white text-xs font-black rounded-lg transition-colors cursor-pointer"
                          title="Sortie rapide -1 du stock"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickStep(1)}
                          className="px-2.5 py-1.5 bg-sky-600/90 hover:bg-sky-500 text-white text-xs font-black rounded-lg transition-colors cursor-pointer"
                          title="Entrée rapide +1 en stock"
                        >
                          +1
                        </button>
                      </div>
                    )}
                    {(onProductScanned || hasFormAccess('stock')) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onProductScanned) {
                            onClose();
                          } else {
                            setSelectedProductId(liveProduct.id);
                            setActiveTab('stock');
                            onClose();
                          }
                        }}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>
                          {onProductScanned
                            ? actionLabel || 'Terminer'
                            : actionLabel || 'Ouvrir la fiche'}
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Quick scan simulator buttons */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center justify-between">
              <span>Articles témoins disponibles au scan:</span>
              <span className="text-[10px] text-slate-400 font-normal">Cliquez pour simuler</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {products.filter(isProductActive).slice(0, 6).map((prod) => (
                <button
                  key={prod.id}
                  onClick={() => handleSimulateScan(prod)}
                  className="p-2 bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 hover:border-slate-500 rounded-lg text-left transition-all flex items-center justify-between group cursor-pointer"
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-medium text-slate-200 truncate group-hover:text-amber-400">
                      {prod.name}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {prod.barcode}
                    </div>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 shrink-0 font-mono">
                    {getStockDisplayParts(getProductStockInDepot(prod, targetDepotId), prod).primaryText}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-800/80 border-t border-slate-700 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Fermer le Scanner
          </button>
        </div>
      </div>
    </div>
  );
};
