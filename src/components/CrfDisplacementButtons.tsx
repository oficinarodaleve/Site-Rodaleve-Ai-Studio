import type { MotoModel } from '../types';
import {
  CRF_LABOR_NOTICE,
  findCrfDisplacementModels,
  getCrfDisplacementLabel,
  isCrfDisplacementModel,
} from '../utils/crfDisplacement';

interface CrfDisplacementButtonsProps {
  /** Lista completa de modelos (para achar 250F/300F/450). */
  models: MotoModel[];
  /** Modelo ativo no momento. */
  activeModel: MotoModel | null | undefined;
  /** Seleciona o modelo real da cilindrada tocada (foto/preço/revisão trocam). */
  onSelectModel: (modelId: number) => void;
}

/**
 * Botões 250F / 300F / 450 logo abaixo do seletor, igual aos botões de
 * versão da POP. Só aparece quando a CRF está selecionada, junto do aviso
 * de que a mão de obra da CRF é cobrada (exceção à gratuidade).
 */
export function CrfDisplacementButtons({
  models,
  activeModel,
  onSelectModel,
}: CrfDisplacementButtonsProps) {
  if (!isCrfDisplacementModel(activeModel)) return null;
  const crfModels = findCrfDisplacementModels(models);
  if (crfModels.length < 2) return null;

  return (
    <div className="mt-2">
      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Cilindrada da CRF"
      >
        {crfModels.map((model) => {
          const label = getCrfDisplacementLabel(model.name);
          const isActive = activeModel?.id === model.id;
          return (
            <button
              key={model.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectModel(model.id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                isActive
                  ? 'border-red-600 bg-red-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:border-red-400 hover:text-red-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] font-semibold leading-snug text-amber-600 dark:text-amber-400">
        ⚠️ {CRF_LABOR_NOTICE}
      </p>
    </div>
  );
}
