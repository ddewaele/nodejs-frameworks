/** Environment-driven settings, with the local-development defaults from docs/milestones/m01-vertical-slice.md §3. */
export const config = {
  /** Public origin of the web app. The API is reached through it at /api (same-origin cookies). */
  appBaseUrl: (process.env.APP_BASE_URL ?? 'http://localhost:4200').replace(
    /\/$/,
    '',
  ),
  oidc: {
    issuer: process.env.OIDC_ISSUER ?? 'http://localhost:4400/google',
    clientId: process.env.OIDC_CLIENT_ID ?? 'teamspend',
    clientSecret: process.env.OIDC_CLIENT_SECRET,
  },
  sessionSecret:
    process.env.SESSION_SECRET ??
    'dev-only-session-secret-change-me-please-32b',
  smtp: {
    host: process.env.SMTP_HOST ?? 'localhost',
    port: Number(process.env.SMTP_PORT ?? 1125),
  },
};

export const isSecure = config.appBaseUrl.startsWith('https://');
