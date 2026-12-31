import { listTemplateVariables } from './template';

/** A web address the instructor saves once and reuses in emails through its placeholder. */
export interface SavedLink {
  /** Placeholder name without braces, such as `medicalFormLink`. It never changes after creation. */
  token: string;
  name: string;
  url: string;
}

export function savedLinkVariables(links: SavedLink[]): Record<string, string> {
  return Object.fromEntries(links.map((link) => [link.token, link.url]));
}

export function savedLinkFields(links: SavedLink[]) {
  return links.map((link) => ({ token: `{{${link.token}}}`, label: `${link.name} link` }));
}

/** Link placeholders always end in `Link`; no built-in field does. */
export function missingSavedLinkTokens(text: string, links: SavedLink[]) {
  const saved = new Set(links.filter((link) => link.url).map((link) => link.token));
  return listTemplateVariables(text).filter((name) => name.endsWith('Link') && !saved.has(name));
}
