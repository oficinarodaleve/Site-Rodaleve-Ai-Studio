import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';

interface Viewer360MotoProps {
  frames: string[];
  alt: string;
  modelKey: number | string;
  webpSrc?: string;
  webpSrcSet?: string;
  fallbackSrc?: string;
  badgeText?: string;
  rotateLeftLabel?: string;
  rotateRightLabel?: string;
  preloadFrames?: boolean;
  priority?: boolean;
  emptyLabel?: string;
  onImageError?: (failedSrc: string) => void;
}

interface DisplayedSnapshot {
  key: string;
  src: string;
  webpSrc?: string;
  webpSrcSet?: string;
  alt: string;
}

const DRAG_SENSITIVITY_PX = 12;

export function Viewer360Moto({
  frames,
  alt,
  modelKey,
  webpSrc,
  webpSrcSet,
  fallbackSrc,
  badgeText = '360° • Arraste para girar',
  rotateLeftLabel = 'Girar moto para a esquerda',
  rotateRightLabel = 'Girar moto para a direita',
  preloadFrames = true,
  priority = false,
  emptyLabel,
  onImageError,
}: Viewer360MotoProps) {
  const [failedSet, setFailedSet] = useState<Record<string, boolean>>({});
  const validFrames = useMemo(() => {
    const cleaned = frames.filter((src) => Boolean(src) && !failedSet[src]);
    if (cleaned.length > 0) return cleaned;
    return fallbackSrc && !failedSet[fallbackSrc] ? [fallbackSrc] : [];
  }, [frames, failedSet, fallbackSrc]);

  const framesSignature = useMemo(() => validFrames.join('|'), [validFrames]);
  const [index, setIndex] = useState(0);
  const startXRef = useRef<number | null>(null);
  const draggingRef = useRef(false); const [transparentSrc, setTransparentSrc] = useState<string | null>(null); useEffect(() => { const src = validFrames.find((s) => s.includes('cb-500x')); if (!src) return; const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { try { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); if (!x) return; x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { const m = Math.min(d.data[i], d.data[i+1], d.data[i+2]); if (m > 235) d.data[i+3] = Math.max(0, (255 - m) * 12); } x.putImageData(d, 0, 0); setTransparentSrc(c.toDataURL('image/png')); } catch {} }; img.src = src; }, [validFrames]); useEffect(() => { const src = validFrames.find((s) => s.includes('cb-500x')); if (!src) { setTransparentSrc(null); return; } let cancelled = false; const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { try { const canvas = document.createElement('canvas'); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; const ctx = canvas.getContext('2d'); if (!ctx) return; ctx.drawImage(img, 0, 0); const data = ctx.getImageData(0, 0, canvas.width, canvas.height); const px = data.data; for (let i = 0; i < px.length; i += 4) { const min = Math.min(px[i], px[i + 1], px[i + 2]); if (min > 235) px[i + 3] = Math.max(0, Math.min(255, (255 - min) * 12)); } ctx.putImageData(data, 0, 0); if (!cancelled) setTransparentSrc(canvas.toDataURL('image/png')); } catch { /* mantém foto original */ } }; img.src = src; return () => { cancelled = true; }; }, [validFrames]);

  // Reinicia sempre no primeiro ângulo ao trocar o modelo ou sequência
  useEffect(() => {
    setIndex(0);
    startXRef.current = null;
    draggingRef.current = false;
  }, [modelKey, framesSignature]);

  // Pré-carrega frames apenas do modelo ativo/adjacente para giro fluido sem piscar
  useEffect(() => {
    if (!preloadFrames || validFrames.length <= 1) return;
    let cancelled = false;
    const preloaded: HTMLImageElement[] = [];

    for (const src of validFrames) {
      if (cancelled) break;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = src;
      preloaded.push(img);
    }

    return () => {
      cancelled = true;
      preloaded.length = 0;
    };
  }, [preloadFrames, validFrames]);

  const totalFrames = validFrames.length;
  const isInteractive360 = totalFrames > 1;
  const safeIndex = totalFrames > 0 ? ((index % totalFrames) + totalFrames) % totalFrames : 0;
  const currentSrc = totalFrames > 0 ? validFrames[safeIndex] : '';
  const useWebpSource = Boolean(webpSrc && !isInteractive360 && currentSrc === fallbackSrc && !currentSrc.includes('cb-500x'));
  const targetKey = `${modelKey}::${currentSrc}::${webpSrc || ''}::${transparentSrc && currentSrc.includes('cb-500x') ? 'transparent' : ''}`;

  // Mantém a foto anterior visível enquanto a nova carrega (zero card em branco)
  const [displayed, setDisplayed] = useState<DisplayedSnapshot | null>(() =>
    currentSrc
      ? {
          key: targetKey,
          src: transparentSrc && currentSrc.includes('cb-500x') ? transparentSrc : currentSrc,
          webpSrc: useWebpSource ? webpSrc : undefined,
          webpSrcSet: useWebpSource ? webpSrcSet : undefined,
          alt,
        }
      : null
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [swapTick, setSwapTick] = useState(0);
  const loadedUrlsRef = useRef<Set<string>>(new Set());

  const handleCurrentLoaded = useCallback(() => {
    if (currentSrc) loadedUrlsRef.current.add(currentSrc);
    if (webpSrc) loadedUrlsRef.current.add(webpSrc);
    setIsLoaded(true);
    setDisplayed((prev) => {
      if (prev && prev.key === targetKey) return prev;
      if (prev) setSwapTick((t) => t + 1);
      return {
        key: targetKey,
        src: transparentSrc && currentSrc.includes('cb-500x') ? transparentSrc : currentSrc,
        webpSrc: useWebpSource ? webpSrc : undefined,
        webpSrcSet: useWebpSource ? webpSrcSet : undefined,
        alt,
      };
    });
  }, [alt, currentSrc, targetKey, useWebpSource, webpSrc, webpSrcSet]);

  // Quando a URL alvo já está em cache no navegador ou muda de modelo
  useEffect(() => {
    if (!currentSrc) return;
    if (
      loadedUrlsRef.current.has(currentSrc) ||
      (webpSrc && loadedUrlsRef.current.has(webpSrc))
    ) {
      handleCurrentLoaded();
      return;
    }
    setIsLoaded(false);
  }, [currentSrc, webpSrc, handleCurrentLoaded]);

  const step = useCallback(
    (delta: number) => {
      if (totalFrames <= 1) return;
      setIndex((prev) => (prev + delta + totalFrames) % totalFrames);
    },
    [totalFrames]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive360) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    startXRef.current = e.clientX;
    draggingRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive360 || !draggingRef.current || startXRef.current === null) return;
    e.stopPropagation();
    const diff = e.clientX - startXRef.current;
    if (Math.abs(diff) >= DRAG_SENSITIVITY_PX) {
      const steps = Math.trunc(Math.abs(diff) / DRAG_SENSITIVITY_PX);
      const dir = diff > 0 ? -1 : 1;
      step(dir * steps);
      startXRef.current = e.clientX;
    }
  };

  const endDrag = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current && e) {
      e.stopPropagation();
    }
    startXRef.current = null;
    draggingRef.current = false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isInteractive360) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      step(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      step(1);
    }
  };

  if (!currentSrc && !displayed) {
    return (
      <div className="flex h-[250px] w-full flex-col items-center justify-center gap-2 rounded-xl bg-surface-neutral px-4 text-center sm:h-[310px] lg:h-[416px]">
        <span className="font-display text-lg font-extrabold tracking-tight text-brand-text">
          RODALEVE
        </span>
        <span className="text-sm font-semibold text-ink-muted">{emptyLabel || alt}</span>
      </div>
    );
  }

  const showIncomingOnTop = !displayed || displayed.key === targetKey || isLoaded;
  const currentAlt = isInteractive360 ? `${alt} (${safeIndex + 1}/${totalFrames})` : alt;

  return (
    <div
      role={isInteractive360 ? 'region' : undefined}
      aria-label={isInteractive360 ? `${alt} — ${badgeText}` : undefined}
      tabIndex={isInteractive360 ? 0 : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
      onKeyDown={handleKeyDown}
      onDragStart={(e) => e.preventDefault()}
      style={
        isInteractive360
          ? { touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none' }
          : undefined
      }
      className={`relative flex h-[250px] w-full items-center justify-center overflow-hidden bg-transparent mix-blend-multiply p-1.5 sm:h-[310px] sm:p-2 lg:h-[416px] lg:p-2.5 focus:outline-none ${
        isInteractive360 ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
    >
      {/* Skeleton sutil apenas antes da primeira imagem carregar */}
      {!displayed && !isLoaded && (
        <div
          aria-hidden="true"
          className="rl-img-skeleton absolute inset-3 rounded-xl"
        />
      )}

      {/* Camada anterior mantida visível até a nova foto terminar de carregar */}
      {false && displayed && displayed.key !== targetKey && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-1.5 sm:p-2 lg:p-2.5"
        >
          {displayed.webpSrc ? (
            <picture className="flex h-full w-full items-center justify-center">
              <source
                srcSet={displayed.webpSrcSet || displayed.webpSrc}
                sizes="(max-width: 768px) 92vw, 560px"
                type="image/webp"
              />
              <img
                src={displayed.src}
                alt=""
                width={640}
                height={480}
                decoding="async"
                draggable={false}
                referrerPolicy="no-referrer"
                className="h-full w-full select-none object-contain mix-blend-multiply opacity-85 drop-shadow-[0_14px_18px_rgba(15,23,42,0.16)]"
              />
            </picture>
          ) : (
            <img
              src={displayed.src}
              alt=""
              width={640}
              height={480}
              decoding="async"
              draggable={false}
              referrerPolicy="no-referrer"
              className="h-full w-full select-none object-contain mix-blend-multiply opacity-85 drop-shadow-[0_14px_18px_rgba(15,23,42,0.16)]"
            />
          )}
        </div>
      )}

      {/* Camada ativa: carrega eager e revela com transição sutil tipo íris ao trocar modelo */}
      {currentSrc && (
        <div
          key={swapTick > 0 && showIncomingOnTop ? `${targetKey}-${swapTick}` : targetKey}
          className={`relative flex h-full w-full items-center justify-center ${
            showIncomingOnTop
              ? swapTick > 0
                ? 'opacity-100'
                : 'opacity-100'
              : 'pointer-events-none opacity-100'
          } transition-opacity duration-200`}
        >
          {useWebpSource ? (
            <picture className="flex h-full w-full items-center justify-center">
              <source
                srcSet={webpSrcSet || webpSrc}
                sizes="(max-width: 768px) 92vw, 560px"
                type="image/webp"
              />
              <img
                src={transparentSrc && currentSrc.includes('cb-500x') ? transparentSrc : currentSrc}
                alt={currentAlt}
                width={640}
                height={480}
                loading="eager"
                fetchPriority={priority ? 'high' : 'auto'}
                decoding="async"
                draggable={false}
                referrerPolicy="no-referrer"
                onLoad={handleCurrentLoaded}
                onError={() => {
                  setFailedSet((prev) => ({ ...prev, [currentSrc]: true }));
                  onImageError?.(currentSrc);
                }}
                className="h-full w-full select-none object-contain mix-blend-multiply drop-shadow-[0_14px_18px_rgba(15,23,42,0.20)]"
              />
            </picture>
          ) : (
            <img
              src={transparentSrc && currentSrc.includes('cb-500x') ? transparentSrc : currentSrc}
              alt={currentAlt}
              width={640}
              height={480}
              loading="eager"
              fetchPriority={priority ? 'high' : 'auto'}
              decoding="async"
              draggable={false}
              referrerPolicy="no-referrer"
              onLoad={handleCurrentLoaded}
              onError={() => {
                setFailedSet((prev) => ({ ...prev, [currentSrc]: true }));
                onImageError?.(currentSrc);
              }}
              className="h-full w-full select-none object-contain mix-blend-multiply drop-shadow-[0_14px_18px_rgba(15,23,42,0.20)]"
            />
          )}
        </div>
      )}

      {isInteractive360 && (
        <div
          data-html2canvas-ignore="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 flex items-center justify-between gap-2"
        >
          <div className="pointer-events-none inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-gray-200 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-gray-700 shadow-sm">
            <span>{badgeText}</span>
            <span className="text-[10px] font-bold text-gray-500 tabular-nums">
              {safeIndex + 1}/{totalFrames}
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                step(-1);
              }}
              title={rotateLeftLabel}
              aria-label={rotateLeftLabel}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-gray-200 bg-white/95 text-gray-700 shadow-sm transition-colors hover:border-[#C8102E] hover:text-[#C8102E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                step(1);
              }}
              title={rotateRightLabel}
              aria-label={rotateRightLabel}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-gray-200 bg-white/95 text-gray-700 shadow-sm transition-colors hover:border-[#C8102E] hover:text-[#C8102E]"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
