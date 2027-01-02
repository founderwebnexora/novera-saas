"use client";

import { createClient } from "@supabase/supabase-js";

export const localLab = typeof document !== "undefined" && !!document.querySelector('meta[name="novera-local"]');
const url = localLab ? undefined : process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Keep credentials from emailed links separate from any account already signed in.
function openRecovery() {
  if (typeof window === "undefined" || !url || !key) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  const type = params.get("type");
  if (type !== "recovery" && type !== "invite") return null;
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (!access_token || !refresh_token || params.has("error")) return null;
  if (location.pathname !== "/reset-password") {
    location.replace("/reset-password" + location.hash);
    return null;
  }
  history.replaceState(history.state, "", "/reset-password");
  const { auth } = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "novera-recovery",
    },
  });
  const ready = (async () => {
    const session = await auth.setSession({ access_token, refresh_token });
    if (session.error) return null;
    const { data, error } = await auth.getUser();
    if (error || !data.user.email) return null;
    const factor = data.user.factors?.find(
      (f) => f.factor_type === "totp" && f.status === "verified",
    );
    return { email: data.user.email, factor: factor?.id };
  })().catch(() => null);
  return { auth, ready };
}
export const recovery = openRecovery();
export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          detectSessionInUrl: () => {
            const params = new URLSearchParams(location.hash.slice(1));
            return (
              location.pathname !== "/reset-password" &&
              !["recovery", "invite"].includes(params.get("type") || "") &&
              (params.has("access_token") || params.has("error_description"))
            );
          },
        },
      })
    : null;

export async function dashboardSession() {
  if (!localLab) return supabase?.auth.getSession() ?? {data:{session:null}};
  const access_token = sessionStorage.getItem("novera.local");
  return { data: {session: access_token ? {access_token} : null} };
}
