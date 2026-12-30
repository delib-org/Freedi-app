const PRODUCTION_URL = 'https://sign.wizcol.com';

/** Where this app is served, for links in emails. */
export function signBaseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || PRODUCTION_URL;
}
