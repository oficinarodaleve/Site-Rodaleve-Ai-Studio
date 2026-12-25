import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  STAFF_AVATAR_PALETTE,
  buildStaffAvatarAriaLabel,
  extractPrimaryStaffName,
  getStaffAvatarBgColor,
  getStaffInitials,
  isDisplayableStaffName,
  resolveStaffAvatarPhoto,
  sanitizeSafeStaffPhotoUrl,
} from '../src/utils/staffAvatar.ts';

test('getStaffInitials extrai iniciais legíveis e ignora preposições/placeholders', () => {
  assert.equal(getStaffInitials('João da Silva'), 'JS');
  assert.equal(getStaffInitials('Maria Oliveira Santos'), 'MS');
  assert.equal(getStaffInitials('Lázaro'), 'L');
  assert.equal(getStaffInitials('Carlos, Pedro'), 'C');
  assert.equal(getStaffInitials('SEM TÉCNICO'), '?');
  assert.equal(getStaffInitials('—'), '?');
  assert.equal(getStaffInitials(''), '?');
  assert.equal(extractPrimaryStaffName('Ana Souza / Bruno Lima'), 'Ana Souza');
  assert.equal(isDisplayableStaffName('SEM TÉCNICO'), false);
  assert.equal(isDisplayableStaffName('Carlos Mendes'), true);
});

test('getStaffAvatarBgColor é determinística e usa somente a paleta vermelho Honda/preto/grafite', () => {
  const c1 = getStaffAvatarBgColor('Lázaro Victor');
  const c2 = getStaffAvatarBgColor('lazaro victor');
  const c3 = getStaffAvatarBgColor('  LÁZARO   VICTOR ');
  assert.equal(c1, c2);
  assert.equal(c2, c3);
  assert.ok(STAFF_AVATAR_PALETTE.includes(c1));
  assert.ok(STAFF_AVATAR_PALETTE.includes(getStaffAvatarBgColor('Maria Silva')));
});

test('sanitizeSafeStaffPhotoUrl e resolveStaffAvatarPhoto nunca inventam foto e bloqueiam URLs inseguras', () => {
  assert.equal(sanitizeSafeStaffPhotoUrl('/uploads/foto.webp'), '/uploads/foto.webp');
  assert.equal(sanitizeSafeStaffPhotoUrl('https://cdn.exemplo.com/a.jpg'), 'https://cdn.exemplo.com/a.jpg');
  assert.equal(
    sanitizeSafeStaffPhotoUrl('data:image/png;base64,iVBORw0KGgo='),
    'data:image/png;base64,iVBORw0KGgo='
  );
  assert.equal(sanitizeSafeStaffPhotoUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeSafeStaffPhotoUrl('data:text/html;base64,PHNjcmlwdD4='), '');

  assert.equal(
    resolveStaffAvatarPhoto({ name: 'Consultor Sem Foto Cadastrada XYZ' }),
    ''
  );
  assert.equal(
    resolveStaffAvatarPhoto({
      name: 'Ana Silva',
      photoUrl: '/uploads/ana.webp',
    }),
    '/uploads/ana.webp'
  );
  assert.equal(buildStaffAvatarAriaLabel('João Silva', 'Consultor'), 'Consultor: João Silva');
  assert.equal(buildStaffAvatarAriaLabel('Carlos Souza', 'Técnico'), 'Técnico: Carlos Souza');
});

test('StaffAvatar é usado apenas em áreas internas logadas (BOX, Seguradoras, Relatórios) e nunca no público', () => {
  const pubSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PublicPage.tsx'),
    'utf8'
  );
  assert.doesNotMatch(pubSrc, /StaffAvatar|staffAvatar|staffPhotoCache/);

  for (const relPath of [
    'src/components/box/BoxPage.tsx',
    'src/components/admin/TabSeguradoras.tsx',
    'src/components/relatorio/RelatorioPage.tsx',
    'src/components/relatorio/ProductSalesSection.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    assert.match(src, /StaffAvatar/, `${relPath} deve renderizar StaffAvatar`);
  }
});
