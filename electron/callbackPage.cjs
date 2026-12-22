// The page the system browser shows when a desktop sign-in comes back. The words
// come from the app (NCC#525), which knows the chosen language; the English here
// shows when it sent none. Pure, so it can be tested without Electron.
'use strict';

const ENGLISH = {
  lang: 'en',
  okTitle: 'Signed in',
  okBody: 'You can close this tab and go back to Nexus Command Center.',
  failTitle: 'Sign-in failed',
  failBody: 'Close this tab and try again from Nexus Command Center.',
};

/** What the renderer sent, field by field, with English for anything unusable. */
function pageText(given) {
  const out = { ...ENGLISH };
  for (const key of Object.keys(ENGLISH)) {
    const value = given && given[key];
    if (typeof value === 'string' && value && value.length <= 300) out[key] = value;
  }
  return out;
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (value) => value.replace(/[&<>"]/g, (c) => ENTITIES[c]);

function callbackPage(ok, text = ENGLISH) {
  const dir = text.lang.startsWith('ar') ? ' dir="rtl"' : '';
  return `<!doctype html>
<html lang="${escape(text.lang)}"${dir}><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nexus Command Center</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
       background:#0d1117;color:#e6edf3;font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px;}
  h1{font-size:20px;margin:0 0 8px;} p{margin:0;color:#8b949e;font-size:14px;}
</style></head><body><div>
  <h1>${escape(ok ? text.okTitle : text.failTitle)}</h1>
  <p>${escape(ok ? text.okBody : text.failBody)}</p>
</div></body></html>`;
}

module.exports = { callbackPage, pageText };
