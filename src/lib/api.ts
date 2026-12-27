import { supabase } from './supabase';
export async function api<T = any>(path: string, body: object = {}, publicCall = false): Promise<T> {
  const token = publicCall ? null : (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!token && !publicCall) throw Error('Sign in again to continue.');
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Error(result?.error || 'Could not reach Novera. Try again.');
  return result;
}
export function issue(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.';
}
