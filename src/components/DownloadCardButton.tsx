import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadElementAsPng } from '../utils/whatsappSchedule';

type Props = {
  targetId: string;
  modelName: string;
  revisionLabel: string;
  label: string;
  wrapperClassName?: string;
};

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ª/g, 'a')
    .replace(/º/g, 'o')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function DownloadCardButton({ targetId, modelName, revisionLabel, label, wrapperClassName = '' }: Props) {
  const [generating, setGenerating] = useState(false);

  const handleDownload = async () => {
    const target = document.getElementById(targetId);
    if (!target || generating) return;
    setGenerating(true);
    let warningsClone: HTMLElement | null = null;
    try {
      await Promise.all(Array.from(target.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)));
      const warnings = document.querySelector<HTMLElement>('[data-revision-warnings]');
      if (warnings) {
        warningsClone = warnings.cloneNode(true) as HTMLElement;
        warningsClone.removeAttribute('data-revision-warnings');
        warningsClone.style.margin = '0';
        warningsClone.style.borderRadius = '0';
        target.appendChild(warningsClone);
      }
      const revision = revisionLabel.split('·')[0].trim();
      const fileName = `rodaleve-${slugify(modelName)}-${slugify(revision)}.png`;
      const dark = document.documentElement.classList.contains('dark');
      let ok = await downloadElementAsPng(target, dark, fileName);
      if (!ok) ok = await downloadElementAsPng(target, dark, fileName);
      if (!ok) alert('Não foi possível gerar a imagem. Tente novamente.');
    } catch (error) {
      console.error('Erro ao gerar imagem do card', error);
      alert('Não foi possível gerar a imagem. Tente novamente.');
    } finally {
      warningsClone?.remove();
      setGenerating(false);
    }
  };

  return (
    <div data-html2canvas-ignore="true" className={wrapperClassName}>
      <button
        type="button"
        onClick={handleDownload}
        disabled={generating}
        className="flex h-full min-h-14 w-full items-center justify-center gap-2 border border-brand/40 bg-gradient-to-r from-brand/15 via-white to-brand/10 px-3 py-3 text-center text-xs font-extrabold uppercase leading-tight tracking-wider text-brand-text shadow-sm transition hover:border-brand hover:bg-brand/10 disabled:cursor-wait disabled:opacity-70"
      >
        <Download size={16} className="shrink-0" />
        <span>{generating ? 'Gerando imagem...' : label}</span>
      </button>
    </div>
  );
}
