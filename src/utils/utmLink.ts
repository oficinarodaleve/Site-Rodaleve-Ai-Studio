export const UTM_BASE_URL = 'https://oficina.rodaleve.com.br/';

export interface UtmParams {
  source: string;
  medium: string;
  campaign: string;
}

export interface UtmPreset extends UtmParams {
  id: string;
  label: string;
}

export const UTM_DEFAULT_PARAMS: UtmParams = {
  source: 'instagram',
  medium: 'bio',
  campaign: 'perfil',
};

export const UTM_PRESETS: readonly UtmPreset[] = [
  {
    id: 'instagram-bio',
    label: 'Instagram bio',
    source: 'instagram',
    medium: 'bio',
    campaign: 'perfil',
  },
  {
    id: 'instagram-story',
    label: 'Instagram story',
    source: 'instagram',
    medium: 'story',
    campaign: 'story',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    source: 'facebook',
    medium: 'social',
    campaign: 'perfil',
  },
  {
    id: 'google',
    label: 'Google',
    source: 'google',
    medium: 'cpc',
    campaign: 'busca',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    source: 'whatsapp',
    medium: 'mensagem',
    campaign: 'atendimento',
  },
] as const;

export function normalizeUtmValue(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '-');
}

export function buildUtmLink(
  params: Partial<UtmParams>,
  baseUrl: string = UTM_BASE_URL
): string {
  const entries: Array<[string, string]> = [
    ['utm_source', normalizeUtmValue(params.source ?? '')],
    ['utm_medium', normalizeUtmValue(params.medium ?? '')],
    ['utm_campaign', normalizeUtmValue(params.campaign ?? '')],
  ];

  const query = entries
    .filter(([, value]) => value.length > 0)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');

  if (!query) return baseUrl;
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}${query}`;
}
