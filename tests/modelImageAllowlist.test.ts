import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import {
  MODEL_IMAGE_ALLOWLIST,
  MODEL_IMAGE_CACHE_CONTROL,
  createModelImageHandler,
  detectImageContentType,
  isAllowedModelImageSlug,
} from '../src/server/modelImageAllowlist.ts';

function createMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let body: unknown = undefined;
  let ended = false;
  const res = {
    setHeader(key: string, value: string) {
      headers.set(key.toLowerCase(), String(value));
      return res;
    },
    getHeader(key: string) {
      return headers.get(key.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      ended = true;
      return res;
    },
    send(payload: unknown) {
      body = payload;
      ended = true;
      return res;
    },
    end() {
      ended = true;
      return res;
    },
  };
  return {
    res: res as unknown as Response,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (k: string) => headers.get(k.toLowerCase()),
    isEnded: () => ended,
  };
}

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8X', 'ascii'),
]);

test('Allowlist contém apenas os 4 modelos oficiais Honda e bloqueia SSRF/prototype pollution', () => {
  assert.deepEqual(Object.keys(MODEL_IMAGE_ALLOWLIST).sort(), [
    'crf-250f',
    'crf-300f',
    'crf-450',
    'trx-420',
  ]);
  for (const entry of Object.values(MODEL_IMAGE_ALLOWLIST)) {
    assert.match(entry.url, /^https:\/\/www\.honda\.com\.br\/motos\/sites\/hda\/files\//);
  }
  assert.equal(isAllowedModelImageSlug('crf-250f'), true);
  assert.equal(isAllowedModelImageSlug('toString'), false);
  assert.equal(isAllowedModelImageSlug('__proto__'), false);
  assert.equal(isAllowedModelImageSlug('../etc/passwd'), false);
  assert.equal(isAllowedModelImageSlug('https://evil.example/a.png'), false);
});

test('detectImageContentType valida magic bytes PNG/WebP e rejeita HTML', () => {
  assert.equal(detectImageContentType(VALID_PNG, 'image/png'), 'image/png');
  assert.equal(detectImageContentType(VALID_WEBP, 'image/webp'), 'image/webp');
  assert.equal(
    detectImageContentType(Buffer.from('<!doctype html><html>denied</html>'), 'image/png'),
    null
  );
});

test('createModelImageHandler aplica User-Agent, Referer, cache longo, ETag 304 e rejeita slugs inválidos', async () => {
  let fetchCalls = 0;
  let capturedHeaders: Record<string, string> = {};
  let capturedRedirect: RequestRedirect | undefined;

  const handler = createModelImageHandler({
    fetchImpl: (async (_url, init) => {
      fetchCalls += 1;
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedRedirect = init?.redirect;
      return new globalThis.Response(VALID_WEBP, {
        status: 200,
        headers: { 'content-type': 'image/webp' },
      });
    }) as typeof fetch,
  });

  // 1. Slug desconhecido -> 404 sem chamar fetch
  const bad = createMockRes();
  await handler(
    { params: { slug: 'https://evil.test/x.png' }, headers: {} } as unknown as Request,
    bad.res
  );
  assert.equal(bad.getStatus(), 404);
  assert.equal(fetchCalls, 0);

  // 2. Primeira chamada -> 200 WebP com headers Honda, cache longo e ETag
  const ok1 = createMockRes();
  await handler({ params: { slug: 'crf-300f' }, headers: {} } as unknown as Request, ok1.res);
  assert.equal(ok1.getStatus(), 200);
  assert.equal(ok1.getHeader('content-type'), 'image/webp');
  assert.equal(ok1.getHeader('cache-control'), MODEL_IMAGE_CACHE_CONTROL);
  assert.equal(ok1.getHeader('x-content-type-options'), 'nosniff');
  assert.equal(capturedHeaders.Referer, 'https://www.honda.com.br/');
  assert.match(capturedHeaders['User-Agent'] || '', /Mozilla\/5\.0/);
  assert.equal(capturedRedirect, 'error');
  assert.equal(fetchCalls, 1);

  // 3. Segunda chamada com cache quente -> não refaz fetch
  const ok2 = createMockRes();
  await handler({ params: { slug: 'crf-300f' }, headers: {} } as unknown as Request, ok2.res);
  assert.equal(ok2.getStatus(), 200);
  assert.equal(fetchCalls, 1);

  // 4. If-None-Match igual ao ETag -> 304 Not Modified
  const etag = ok1.getHeader('etag')!;
  const notMod = createMockRes();
  await handler(
    { params: { slug: 'crf-300f' }, headers: { 'if-none-match': etag } } as unknown as Request,
    notMod.res
  );
  assert.equal(notMod.getStatus(), 304);
  assert.equal(fetchCalls, 1);

  // 5. Upstream retornando HTML -> 502 (nunca serve HTML como imagem)
  const htmlHandler = createModelImageHandler({
    fetchImpl: (async () =>
      new globalThis.Response('<html>403 Forbidden</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as typeof fetch,
  });
  const htmlRes = createMockRes();
  await htmlHandler({ params: { slug: 'trx-420' }, headers: {} } as unknown as Request, htmlRes.res);
  assert.equal(htmlRes.getStatus(), 502);
});
