/**
 * The owner's Instagram account and the two ways into it (components/FollowRow.tsx, components/FollowTap.client.tsx).
 *
 * Nearly every visit from a reel is inside Instagram's own browser, which carries no sign-in: the account's web page opens
 * signed out there, where nobody can follow. So a tap made there takes the address the app itself opens, and every other
 * browser takes the web page (a phone with the app opens that in the app by itself). Neither of the app's addresses is
 * documented by Instagram, so the row says what to do when nothing opened. scripts/verify-menu.cjs pins all three.
 */
export const HANDLE = 'run_with_kam';
export const PROFILE_URL = `https://www.instagram.com/${HANDLE}/`;

/** The account's address in the app, for a browser that names itself Instagram's; null for every other browser. */
export function appAddress(userAgent: string): string | null {
  if (!/\bInstagram \d/.test(userAgent)) return null;
  if (!/\bAndroid\b/.test(userAgent)) return `instagram://user?username=${HANDLE}`;
  return `intent://www.instagram.com/${HANDLE}/#Intent;scheme=https;package=com.instagram.android;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(PROFILE_URL)};end`;
}
