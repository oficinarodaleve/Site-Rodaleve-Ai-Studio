/**
 * CRF (off-road) no seletor, igual à POP: a pessoa escolhe "CRF" uma vez
 * e depois toca no botão da cilindrada (250F / 300F / 450). Foto, preço e
 * revisão trocam porque cada botão seleciona o modelo real correspondente.
 * A CRF 1100 Africa Twin NÃO entra aqui: continua como modelo próprio.
 */
export const CRF_DISPLACEMENT_LABELS = ['250F', '300F', '450'] as const;
export type CrfDisplacementLabel = (typeof CRF_DISPLACEMENT_LABELS)[number];

/** Exceção à regra geral: na CRF a mão de obra é cobrada desde a 1ª revisão. */
export const CRF_LABOR_NOTICE =
  'Exceção: na CRF, a mão de obra é cobrada desde a 1ª revisão (não é gratuita).';

export function getCrfDisplacementLabel(
  modelName?: string | null,
): CrfDisplacementLabel | null {
  if (!modelName) return null;
  const normalized = modelName.toUpperCase().replace(/\s+/g, ' ').trim();
  if (normalized === 'CRF 250F' || normalized === 'CRF250F') return '250F';
  if (normalized === 'CRF 300F' || normalized === 'CRF300F') return '300F';
  if (normalized === 'CRF 450' || normalized === 'CRF450') return '450';
  return null;
}

export function isCrfDisplacementModel(model?: { name?: string | null } | null): boolean {
  return getCrfDisplacementLabel(model?.name) !== null;
}

/** Modelos reais da CRF presentes na lista, na ordem 250F, 300F, 450. */
export function findCrfDisplacementModels<T extends { name: string }>(models: T[]): T[] {
  return CRF_DISPLACEMENT_LABELS.map((label) =>
    models.find((model) => getCrfDisplacementLabel(model.name) === label),
  ).filter((model): model is T => Boolean(model));
}

/**
 * Lista para o <select>: CRF 250F/300F/450 viram uma única opção "CRF"
 * (valor = primeira cilindrada presente, normalmente a 250F). Os demais
 * modelos passam intactos e na mesma ordem.
 */
export function collapseCrfModelsForSelector<T extends { name: string }>(models: T[]): T[] {
  const crfModels = findCrfDisplacementModels(models);
  if (crfModels.length < 2) return models;
  const first = crfModels[0];
  const collapsed: T[] = [];
  for (const model of models) {
    if (!isCrfDisplacementModel(model)) {
      collapsed.push(model);
    } else if (model === first) {
      collapsed.push({ ...model, name: 'CRF' });
    }
  }
  return collapsed;
}

/**
 * Valor que o <select> deve mostrar: se o modelo ativo é uma cilindrada da
 * CRF, mostra a opção única "CRF"; senão, o próprio modelo.
 */
export function crfSelectorValue<T extends { id: number; name: string }>(
  models: T[],
  activeModel: T | null | undefined,
): number | undefined {
  if (!activeModel) return undefined;
  if (!isCrfDisplacementModel(activeModel)) return activeModel.id;
  return findCrfDisplacementModels(models)[0]?.id ?? activeModel.id;
}
