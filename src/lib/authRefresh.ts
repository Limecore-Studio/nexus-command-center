// StudyDesk#410: a failed token refresh is only a sign-out when the server
// says so. The same rule as StudyDesk's src/lib/authRefresh.js.
//
// auth-js deletes the stored session on every refresh error except a network
// failure and a few gateway statuses. A 500, a 429, or the page a school or
// work network answers with (a login page or a block, not JSON) signed the
// user out although nobody had rejected their session. Those answers become
// a 503 here, which auth-js retries and never signs out on.

const REFRESH = /\/auth\/v1\/token\?(?:.*&)?grant_type=refresh_token(?:&|$)/;

/** True when the auth server itself refused: a 4xx with an error code. */
async function isRejection(res: Response): Promise<boolean> {
  if (res.status < 400 || res.status >= 500 || res.status === 408 || res.status === 429) return false;
  const body = (await res.clone().json().catch(() => null)) as Record<string, unknown> | null;
  return [body?.error_code, body?.code, body?.error].some((c) => typeof c === 'string' && c !== '');
}

/** The response to hand to supabase-js for a request to `input`. */
export async function keepSessionOnOutage(input: RequestInfo | URL, res: Response): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  if (res.ok || !REFRESH.test(url) || (await isRejection(res))) return res;
  return new Response(null, { status: 503 });
}
