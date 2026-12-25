import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export interface AllowlistedModelImage {
  readonly url: string;
  readonly fallbackContentType: string;
  readonly label: string;
}

/**
 * Allowlist fixa (sem SSRF) das 4 imagens oficiais Honda de fundo transparente.
 * URLs full-resolution (PNG/WebP com canal alpha) obtidas diretamente de www.honda.com.br.
 */
export const MODEL_IMAGE_ALLOWLIST = Object.freeze({
  'crf-250f': Object.freeze({
    url: 'https://www.honda.com.br/motos/sites/hda/files/inline-images/moto-honda-crf250f-2019-vermelha-off-road.png',
    fallbackContentType: 'image/png',
    label: 'CRF 250F',
  }),
  'crf-300f': Object.freeze({
    url: 'https://www.honda.com.br/motos/sites/hda/files/2025-08/Imagem-Home-Honda-CRF-300F-Vermelho-Extreme-Red_0.webp',
    fallbackContentType: 'image/webp',
    label: 'CRF 300F',
  }),
  'trx-420': Object.freeze({
    url: 'https://www.honda.com.br/motos/sites/hda/files/2026-08/0084%20HONDA%20QUADRICICLO%2005-08-26_0.webp',
    fallbackContentType: 'image/webp',
    label: 'TRX 420',
  }),
  'crf-450': Object.freeze({
    url: 'https://www.honda.com.br/motos/sites/hda/files/2025-08/Imagem-Home-CRF-450-R-Vermelho-Grand-Prix-Red_0.webp',
    fallbackContentType: 'image/webp',
    label: 'CRF 450',
  }),
} as const satisfies Record<string, AllowlistedModelImage>);

export type ModelImageSlug = keyof typeof MODEL_IMAGE_ALLOWLIST;

export const MODEL_IMAGE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h em memória
export const MODEL_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const MODEL_IMAGE_CACHE_CONTROL = 'public, max-age=604800, stale-while-revalidate=86400';

export const HONDA_BROWSER_FETCH_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
  Referer: 'https://www.honda.com.br/',
  'Sec-Fetch-Dest': 'image',
  'Sec-Fetch-Mode': 'no-cors',
  'Sec-Fetch-Site': 'same-origin',
});

export function isAllowedModelImageSlug(slug: string): slug is ModelImageSlug {
  return Object.prototype.hasOwnProperty.call(MODEL_IMAGE_ALLOWLIST, slug);
}

/**
 * Confirma por magic bytes que o conteúdo recebido é realmente uma imagem válida
 * (impede servir HTML de erro/bloqueio com status 200 como se fosse imagem).
 */
export function detectImageContentType(buffer: Buffer, upstreamHeader?: string | null): string | null {
  if (buffer.length < 12) return null;
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  const normalizedHeader = String(upstreamHeader || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (normalizedHeader === 'image/avif') {
    return 'image/avif';
  }
  return null;
}

interface CachedImageEntry {
  buffer: Buffer;
  contentType: string;
  etag: string;
  fetchedAt: number;
}

export interface CreateModelImageHandlerOptions {
  fetchImpl?: typeof fetch;
  cacheTtlMs?: number;
}

function sendCachedImage(req: Request, res: Response, entry: CachedImageEntry): void {
  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Cache-Control', MODEL_IMAGE_CACHE_CONTROL);
  res.setHeader('ETag', entry.etag);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (req.headers['if-none-match'] === entry.etag) {
    res.status(304).end();
    return;
  }
  res.status(200).send(entry.buffer);
}

export function createModelImageHandler(options?: CreateModelImageHandlerOptions) {
  const fetchFn = options?.fetchImpl ?? fetch;
  const cacheTtlMs = options?.cacheTtlMs ?? MODEL_IMAGE_CACHE_TTL_MS;
  const cache = new Map<ModelImageSlug, CachedImageEntry>();

  return async (req: Request, res: Response): Promise<void> => {
    const rawSlug = String(req.params.slug || '')
      .trim()
      .toLowerCase();
    if (!isAllowedModelImageSlug(rawSlug)) {
      res.status(404).json({ error: 'Imagem do modelo não encontrada.' });
      return;
    }

    const now = Date.now();
    const cached = cache.get(rawSlug);
    if (cached && now - cached.fetchedAt < cacheTtlMs) {
      sendCachedImage(req, res, cached);
      return;
    }

    const target = MODEL_IMAGE_ALLOWLIST[rawSlug];
    try {
      const upstream = await fetchFn(target.url, {
        method: 'GET',
        headers: HONDA_BROWSER_FETCH_HEADERS,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });

      if (!upstream.ok) {
        if (cached) {
          sendCachedImage(req, res, cached);
          return;
        }
        res.status(502).json({ error: 'Falha ao obter imagem oficial Honda.' });
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MODEL_IMAGE_MAX_BYTES) {
        res.status(502).json({ error: 'Imagem upstream excede o limite permitido.' });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MODEL_IMAGE_MAX_BYTES) {
        if (cached) {
          sendCachedImage(req, res, cached);
          return;
        }
        res.status(502).json({ error: 'Resposta de imagem inválida.' });
        return;
      }

      const buffer = Buffer.from(arrayBuf);
      const detectedType = detectImageContentType(buffer, upstream.headers.get('content-type'));
      if (!detectedType) {
        if (cached) {
          sendCachedImage(req, res, cached);
          return;
        }
        res.status(502).json({ error: 'Conteúdo recebido não é uma imagem válida.' });
        return;
      }

      const etag = `"${crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 24)}"`;
      const freshEntry: CachedImageEntry = {
        buffer,
        contentType: detectedType,
        etag,
        fetchedAt: now,
      };
      cache.set(rawSlug, freshEntry);
      sendCachedImage(req, res, freshEntry);
    } catch {
      if (cached) {
        sendCachedImage(req, res, cached);
        return;
      }
      res.status(502).json({ error: 'Não foi possível carregar a imagem oficial Honda.' });
    }
  };
}
