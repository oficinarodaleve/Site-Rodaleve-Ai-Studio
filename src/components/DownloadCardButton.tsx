import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadElementAsPng } from '../utils/whatsappSchedule';

type Props = {
  targetId: string;
  modelName: string;
  revisionLabel: string;
  label: string;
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

export default function DownloadCardButton({ targetId, modelName, revisionLabel, label }: Props) {
  const [generating, setGenerating] = useState(false);

  const handleDownload = async () => {
    const target = document.getElementById(targetId);
    if (!target || generating) return;
    setGenerating(true);
    let warningsClone: HTMLElement | null = null;
    try {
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
      await downloadElementAsPng(target, document.documentElement.classList.contains('dark'), fileName);
    } catch (error) {
      console.error('Erro ao gerar imagem do card', error); alert('Não foi possível gerar a imagem. Tente novamente.');
    } finally {
      warningsClone?.remove();
      setGenerating(false);
    }
  };

  return (
    <div className="flex justify-center px-1 pb-1 pt-3">
      <button
        type="button"
        onClick={handleDownload}
        disabled={generating}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-brand/40 bg-gradient-to-r from-brand/15 via-white to-brand/10 px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-brand-text shadow-sm transition hover:border-brand hover:bg-brand/10 disabled:cursor-wait disabled:opacity-70 sm:w-auto"
      >
        <Download size={16} />
        {generating ? 'Gerando imagem...' : label}
      </button>
    </div>
  );
}
