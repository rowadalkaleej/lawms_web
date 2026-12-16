import { IconName } from '../ui/icons';

/**
 * Only in-app paths are followed (A10, R-links): "/admin/users/1", never "//evil.test", "https://…" or "javascript:".
 * Returns the path to navigate to, or null.
 */
export function safeLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const l = link.trim();
  if (!l.startsWith('/') || l.startsWith('//') || l.startsWith('/\\') || [...l].some((c) => c.charCodeAt(0) < 32)) return null;
  return l;
}

/** The path of a URL without query or fragment, to compare with notification links. */
export function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}

export const CATEGORY_ICONS: Record<string, IconName> = {
  action_required: 'alert',
  account_security: 'shield',
  access: 'key',
  availability: 'calendar',
  audit: 'history',
  inbox: 'inbox',
  performance: 'gauge',
};

export function categoryIcon(category: string): IconName {
  return CATEGORY_ICONS[category] ?? 'bell';
}
