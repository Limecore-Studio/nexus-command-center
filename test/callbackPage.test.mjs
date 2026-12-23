import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { callbackPage, pageText } from '../electron/callbackPage.cjs';

// NCC#525 — the desktop sign-in page in the browser was English for everyone.

const FI = { lang: 'fi', okTitle: 'Kirjautunut', okBody: 'Sulje välilehti.', failTitle: 'Ei onnistunut', failBody: 'Yritä uudelleen.' };

describe('the desktop sign-in page', () => {
  it('speaks the language the app sent', () => {
    const page = callbackPage(true, pageText(FI));
    expect(page).toContain('<html lang="fi">');
    expect(page).toContain('<h1>Kirjautunut</h1>');
    expect(callbackPage(false, pageText(FI))).toContain('<p>Yritä uudelleen.</p>');
  });

  it('falls back to English and escapes what it is given', () => {
    expect(callbackPage(true, pageText(undefined))).toContain('<h1>Signed in</h1>');
    const page = callbackPage(true, pageText({ ...FI, okTitle: '<script>x</script>', okBody: 7 }));
    expect(page).not.toContain('<script>');
    expect(page).toContain('You can close this tab');
  });

  it('runs right to left in Arabic', () => {
    expect(callbackPage(true, pageText({ ...FI, lang: 'ar' }))).toContain('<html lang="ar" dir="rtl">');
  });

  it('gets the words from the sign-in screen', () => {
    const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(read('../electron/main.cjs')).toContain('callbackText = pageText(page)');
    expect(read('../electron/auth-preload.cjs')).toContain("invoke('auth:begin', url, page)");
    expect(read('../src/screens/auth/Login.tsx')).toContain("okTitle: t('si.deskOk')");
  });
});
