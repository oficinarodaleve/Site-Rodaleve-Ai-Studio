import React, { useState } from 'react';
import { Download } from 'lucide-react';

type Props = { targetId: string; modelName: string; revisionLabel: string; label: string; wrapperClassName?: string };

function slugify(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ª/g, 'a').replace(/º/g, 'o').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export default function DownloadCardButton({ targetId, modelName, revisionLabel, label, wrapperClassName = '' }: Props) {
  const [generating, setGenerating] = useState(false);
  const handleDownload = async () => {
    const target = document.getElementById(targetId);
    if (!target || generating) return;
    setGenerating(true);
    let clone: HTMLElement | null = null;
    try {
      await Promise.all(Array.from(target.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)));
      clone = target.cloneNode(true) as HTMLElement;
      clone.removeAttribute('id');
      clone.querySelectorAll('[data-html2canvas-ignore="true"]').forEach((n) => n.remove());
      clone.querySelectorAll<HTMLElement>('[data-capture-scroll-list="true"]').forEach((el) => { el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.overflow = 'visible'; el.style.flex = 'none'; });
      const warnings = document.querySelector<HTMLElement>('[data-revision-warnings]');
      if (warnings) { const w = warnings.cloneNode(true) as HTMLElement; w.removeAttribute('data-revision-warnings'); w.style.margin = '0'; w.style.maxWidth = 'none'; clone.appendChild(w); }
      const width = target.clientWidth;
      clone.style.width = width + 'px';
      clone.style.height = 'auto';
      clone.style.maxHeight = 'none';
      clone.style.overflow = 'visible';
      clone.style.position = 'fixed';
      clone.style.left = '-10000px';
      clone.style.top = '0';
      clone.style.zIndex = '-1';
      document.body.appendChild(clone);
      await Promise.all(Array.from(clone.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)));
      await new Promise((r) => setTimeout(r, 300));
      const { domToBlob } = await import('modern-screenshot');
      const dark = document.documentElement.classList.contains('dark');
      const blob = await domToBlob(clone, { scale: width > 900 ? 1.5 : 2, backgroundColor: dark ? '#171A21' : '#FFFFFF', fetch: { bypassingCache: true } });
      if (!blob) throw new Error('Imagem vazia');
      const revision = revisionLabel.split('·')[0].trim();
      const fileName = `rodaleve-${slugify(modelName)}-${slugify(revision)}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean; share?: (d: ShareData) => Promise<void> };
      if (/Android|iPhone|iPad/i.test(navigator.userAgent) && nav.canShare?.({ files: [file] })) {
        try { await nav.share?.({ files: [file], title: fileName }); return; } catch { /* cai para download */ }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove(); window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      console.error('Erro ao gerar imagem do card', error);
      alert('Erro ao gerar imagem: ' + ((error as Error)?.message || String(error)));
    } finally {
      clone?.remove();
      setGenerating(false);
    }
  };
  return (
    <div data-html2canvas-ignore="true" className={wrapperClassName}>
      <button type="button" onClick={handleDownload} disabled={generating} className="flex h-full min-h-14 w-full items-center justify-center gap-2 border border-brand/40 bg-gradient-to-r from-brand/15 via-white to-brand/10 px-3 py-3 text-center text-xs font-extrabold uppercase leading-tight tracking-wider text-brand-text shadow-sm transition hover:border-brand hover:bg-brand/10 disabled:cursor-wait disabled:opacity-70">
        <Download size={16} className="shrink-0" />
        <span>{generating ? 'Gerando imagem...' : label}</span>
      </button>
    </div>
  );
}
