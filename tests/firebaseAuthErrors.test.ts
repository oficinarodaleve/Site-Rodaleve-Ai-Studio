import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  StaffAuthValidationError,
  activateStaffInviteWithPassword,
  formatFirebaseAuthErrorPtBr,
  isValidStaffEmail,
  normalizeStaffEmail,
  sendStaffPasswordReset,
  signInWithStaffEmailPassword,
} from '../src/lib/staffProfiles.ts';

const RAW_LEAK_RE = /firebase\s*:|auth\/[a-z0-9-]+|\(auth\//i;

test('formatFirebaseAuthErrorPtBr mapeia auth/argument-error e demais códigos para mensagens amigáveis sem texto cru', () => {
  const codes = [
    'auth/argument-error',
    'auth/missing-email',
    'auth/missing-password',
    'auth/invalid-email',
    'auth/unauthorized-domain',
    'auth/invalid-api-key',
    'auth/app-not-authorized',
    'auth/operation-not-allowed',
    'auth/popup-blocked',
    'auth/cancelled-popup-request',
    'auth/popup-closed-by-user',
    'auth/internal-error',
    'auth/network-request-failed',
    'auth/invalid-credential',
    'auth/wrong-password',
    'auth/user-not-found',
    'auth/email-already-in-use',
    'auth/weak-password',
    'auth/too-many-requests',
    'auth/user-disabled',
  ];

  for (const code of codes) {
    const fakeErr = Object.assign(new Error(`Firebase: Error (${code}).`), { code });
    const msg = formatFirebaseAuthErrorPtBr(fakeErr, 'Falha genérica.');
    assert.ok(msg.length > 10, `Mensagem muito curta para ${code}`);
    assert.notEqual(msg, 'Falha genérica.', `Código ${code} deveria ter mensagem específica`);
    assert.doesNotMatch(msg, RAW_LEAK_RE, `Mensagem de ${code} não deve vazar texto cru do Firebase`);
  }

  // Também reconhece código embutido apenas na mensagem (sem propriedade .code)
  const fromMessageOnly = formatFirebaseAuthErrorPtBr(
    new Error('Firebase: Error (auth/argument-error).'),
    'Falha genérica.'
  );
  assert.doesNotMatch(fromMessageOnly, RAW_LEAK_RE);
  assert.match(fromMessageOnly, /Recarregue a página/i);
});

test('formatFirebaseAuthErrorPtBr nunca vaza mensagem crua em códigos desconhecidos ou erros inesperados', () => {
  const unknownErr = Object.assign(new Error('Firebase: Error (auth/unknown-xyz-999).'), {
    code: 'auth/unknown-xyz-999',
  });
  const msg1 = formatFirebaseAuthErrorPtBr(unknownErr, 'Não foi possível entrar agora.');
  assert.equal(msg1, 'Não foi possível entrar agora.');
  assert.doesNotMatch(msg1, RAW_LEAK_RE);

  const rawTextErr = new Error('Firebase: Unexpected internal detail (auth/internal-debug).');
  const msg2 = formatFirebaseAuthErrorPtBr(rawTextErr, 'Tente novamente.');
  assert.equal(msg2, 'Tente novamente.');
  assert.doesNotMatch(msg2, RAW_LEAK_RE);

  // Fallback contendo texto cru também é sanitizado
  const msg3 = formatFirebaseAuthErrorPtBr(new Error('boom'), 'Firebase: Error (auth/bad).');
  assert.doesNotMatch(msg3, RAW_LEAK_RE);

  // StaffAuthValidationError amigável é preservada
  const validationErr = new StaffAuthValidationError('Informe seu e-mail de acesso.');
  assert.equal(
    formatFirebaseAuthErrorPtBr(validationErr, 'Fallback.'),
    'Informe seu e-mail de acesso.'
  );
});

test('Guardas defensivas rejeitam e-mail e senha vazios, undefined, null ou não-string antes de chamar o Firebase', async () => {
  assert.equal(normalizeStaffEmail(undefined), '');
  assert.equal(normalizeStaffEmail(null), '');
  assert.equal(normalizeStaffEmail(12345), '');
  assert.equal(normalizeStaffEmail('  Teste@Rodaleve.COM.BR  '), 'teste@rodaleve.com.br');
  assert.equal(isValidStaffEmail(undefined), false);
  assert.equal(isValidStaffEmail('invalido'), false);
  assert.equal(isValidStaffEmail('teste@rodaleve.com.br'), true);

  // Login com argumentos inválidos
  await assert.rejects(
    () => signInWithStaffEmailPassword(undefined, undefined),
    (err: unknown) => {
      assert.ok(err instanceof StaffAuthValidationError);
      assert.match(err.message, /nome de usuário|e-mail/i);
      assert.doesNotMatch(err.message, RAW_LEAK_RE);
      return true;
    }
  );
  await assert.rejects(
    () => signInWithStaffEmailPassword('   ', '123456'),
    (err: unknown) => err instanceof StaffAuthValidationError && /nome de usuário|e-mail/i.test(err.message)
  );
  await assert.rejects(
    () => signInWithStaffEmailPassword('invalido@', '123456'),
    (err: unknown) => err instanceof StaffAuthValidationError && /e-mail válido/i.test(err.message)
  );
  await assert.rejects(
    () => signInWithStaffEmailPassword('usuario_inexistente', '123456'),
    (err: unknown) => err instanceof StaffAuthValidationError && /Nome de usuário não encontrado/i.test(err.message)
  );
  await assert.rejects(
    () => signInWithStaffEmailPassword('teste@rodaleve.com.br', undefined),
    (err: unknown) => err instanceof StaffAuthValidationError && /senha/i.test(err.message)
  );
  await assert.rejects(
    () => signInWithStaffEmailPassword('teste@rodaleve.com.br', ''),
    (err: unknown) => err instanceof StaffAuthValidationError && /senha/i.test(err.message)
  );

  // 1º acesso com argumentos inválidos (incluindo password undefined / curto / não-string)
  await assert.rejects(
    () => activateStaffInviteWithPassword(undefined, undefined, undefined),
    (err: unknown) => err instanceof StaffAuthValidationError && /e-mail/i.test(err.message)
  );
  await assert.rejects(
    () => activateStaffInviteWithPassword('teste@rodaleve.com.br', undefined, null),
    (err: unknown) => err instanceof StaffAuthValidationError && /senha/i.test(err.message)
  );
  await assert.rejects(
    () => activateStaffInviteWithPassword('teste@rodaleve.com.br', 1234567, 'Nome'),
    (err: unknown) => err instanceof StaffAuthValidationError && /senha/i.test(err.message)
  );
  await assert.rejects(
    () => activateStaffInviteWithPassword('teste@rodaleve.com.br', '123', 'Nome'),
    (err: unknown) => err instanceof StaffAuthValidationError && /6 caracteres/i.test(err.message)
  );

  // Reset de senha com e-mail vazio / undefined / inválido
  await assert.rejects(
    () => sendStaffPasswordReset(undefined),
    (err: unknown) => err instanceof StaffAuthValidationError && /e-mail/i.test(err.message)
  );
  await assert.rejects(
    () => sendStaffPasswordReset('   '),
    (err: unknown) => err instanceof StaffAuthValidationError && /e-mail/i.test(err.message)
  );
  await assert.rejects(
    () => sendStaffPasswordReset('sem-arroba'),
    (err: unknown) => err instanceof StaffAuthValidationError && /e-mail profissional ou pessoal|e-mail válido/i.test(err.message)
  );
});

test('Firebase Auth popupRedirectResolver e tratamento via formatFirebaseAuthErrorPtBr em todas as telas de login', () => {
  const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf8');
  assert.match(firebaseSrc, /browserPopupRedirectResolver/);
  assert.match(firebaseSrc, /popupRedirectResolver:\s*browserPopupRedirectResolver/);

  for (const [file, startMarker, endMarker] of [
    ['src/components/admin/AdminLogin.tsx', 'const handleGoogleSignIn', 'const busy ='],
    ['src/components/internal/StaffFirebaseAuthCard.tsx', 'const handleGoogleSignIn', 'const handleDisconnectFirebase'],
    ['src/components/internal/LocalExcelImportSection.tsx', 'const handleInlineGoogleLogin', '}, [onGoogleLoginSuccess'],
  ] as const) {
    const src = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
    const startIdx = src.indexOf(startMarker);
    assert.ok(startIdx >= 0, `${file} deve conter ${startMarker}`);
    const endIdx = src.indexOf(endMarker, startIdx);
    const handlerSlice = endIdx > startIdx ? src.slice(startIdx, endIdx) : src.slice(startIdx, startIdx + 3000);

    assert.match(handlerSlice, /if\s*\(!auth\s*\|\|\s*!googleAuthProvider\)/, `${file} deve validar auth e googleAuthProvider`);
    assert.match(
      handlerSlice,
      /signInWithPopup\(\s*auth\s*,\s*googleAuthProvider\s*,\s*browserPopupRedirectResolver\s*\)/,
      `${file} deve passar browserPopupRedirectResolver para signInWithPopup`
    );
    assert.match(handlerSlice, /formatFirebaseAuthErrorPtBr\(/, `${file} deve formatar erros via formatFirebaseAuthErrorPtBr`);
    assert.doesNotMatch(
      handlerSlice,
      /err\.message/,
      `${file} não deve exibir err.message cru em handler de autenticação`
    );
  }
});
