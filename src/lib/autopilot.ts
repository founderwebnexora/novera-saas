// A workspace still needs a tested, owner-approved deployment. Preserve
// an explicit operator shutdown and never opt previews in by default.
export function autopilotEnabled() {
  const flag = process.env.ENABLE_AUTOPILOT?.trim();
  if (flag) return flag === 'true';
  return (
    process.env.VERCEL_ENV === 'production' &&
    [process.env.APP_PUBLIC_URL, process.env.WEBHOOK_PUBLIC_BASE_URL].some(
      (origin) => origin?.replace(/\/$/, '') === 'https://novera.webnexora.com',
    )
  );
}
