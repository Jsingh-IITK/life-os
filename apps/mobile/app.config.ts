import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * One codebase, two environments. APP_ENV picks which:
 *
 *   development  "Life OS Dev", its own Android package, talks to the dev
 *                Supabase project. Local work, smoke tests and preview builds.
 *   production   "Life OS", talks to the prod project. Only from `main`.
 *
 * Separate packages let both apps sit on one phone without overwriting each
 * other. The Supabase URL and publishable key come from EXPO_PUBLIC_* env
 * vars set per environment (apps/mobile/.env locally, EAS and Netlify
 * environment variables in builds); nothing here hardcodes a project.
 */
const APP_ENV = process.env.APP_ENV === 'production' ? 'production' : 'development';
const isProd = APP_ENV === 'production';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: isProd ? 'Life OS' : 'Life OS Dev',
  slug: 'life-os',
  scheme: isProd ? 'lifeos' : 'lifeos-dev',
  ios: { ...config.ios, bundleIdentifier: isProd ? 'com.jsingh.lifeos' : 'com.jsingh.lifeos.dev' },
  android: { ...config.android, package: isProd ? 'com.jsingh.lifeos' : 'com.jsingh.lifeos.dev' },
  extra: { ...config.extra, appEnv: APP_ENV },
  // Over-the-air JS updates (EAS Update). Each build listens on its profile's
  // channel (eas.json), so a dev update never reaches the prod app. A new
  // app version (native change) needs a new APK; same version, an update.
  runtimeVersion: { policy: 'appVersion' },
  updates: { url: `https://u.expo.dev/${(config.extra?.eas as { projectId?: string } | undefined)?.projectId}` },
});
