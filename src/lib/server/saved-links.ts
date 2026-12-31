import { listTemplateVariables } from '../shared/template';
import { missingSavedLinkTokens, type SavedLink } from '../shared/saved-links';
import { classTemplateTokens } from '../shared/template-fields';

const SETTING_KEY = 'links.saved';

interface SavedLinkReader {
  getSetting(key: string): string;
}

interface SavedLinkStore extends SavedLinkReader {
  setSetting(key: string, value: string): void;
  listTemplates(): Array<{ name: string; subject: string; body: string }>;
}

export function listSavedLinks(repo: SavedLinkReader): SavedLink[] {
  try {
    const parsed: unknown = JSON.parse(repo.getSetting(SETTING_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const links = parsed.filter(isSavedLink);
    return links.filter((link, index) => links.findIndex((other) => other.token === link.token) === index);
  } catch {
    return [];
  }
}

interface HeldEmailReader extends SavedLinkReader {
  listUnsentReadyScheduledEmailsWithLinks(): Array<{ id: string; name: string; scheduledFor: string; subject: string; body: string }>;
}

/** Scheduled emails the sender skips until the saved link they use exists again. */
export function listHeldScheduledEmails(repo: HeldEmailReader) {
  const links = listSavedLinks(repo);
  return repo
    .listUnsentReadyScheduledEmailsWithLinks()
    .map(({ id, name, scheduledFor, subject, body }) => ({
      id,
      name,
      scheduledFor,
      missingLinks: missingSavedLinkTokens(`${subject}\n${body}`, links)
    }))
    .filter((email) => email.missingLinks.length > 0);
}

export function createSavedLink(repo: SavedLinkStore, input: { name: string; url: string }) {
  const links = listSavedLinks(repo);
  const name = linkName(input.name, links);
  const link = { token: uniqueToken(name, links), name, url: linkUrl(input.url) };
  save(repo, [...links, link]);
  return link;
}

export function updateSavedLink(repo: SavedLinkStore, token: string, input: { name: string; url: string }) {
  const links = listSavedLinks(repo);
  if (!links.some((link) => link.token === token)) throw new Error('Saved link not found.');
  const updated = { token, name: linkName(input.name, links.filter((link) => link.token !== token)), url: linkUrl(input.url) };
  save(repo, links.map((link) => (link.token === token ? updated : link)));
  return updated;
}

export function deleteSavedLink(repo: SavedLinkStore, token: string) {
  const usedBy = repo
    .listTemplates()
    .filter((template) => listTemplateVariables(`${template.subject}\n${template.body}`).includes(token))
    .map((template) => template.name);
  if (usedBy.length) throw new Error(`This link cannot be deleted while these templates use it: ${usedBy.join(', ')}.`);
  save(repo, listSavedLinks(repo).filter((link) => link.token !== token));
}

/** Refuses unknown or misspelled placeholders, which would otherwise be sent as blanks. */
export function assertTemplateFieldsExist(repo: SavedLinkReader, template: { subject: string; body: string }) {
  const known = new Set([...classTemplateTokens.map((token) => token.slice(2, -2)), ...listSavedLinks(repo).map((link) => link.token)]);
  const unknown = listTemplateVariables(`${template.subject}\n${template.body}`).filter((name) => !known.has(name));
  if (!unknown.length) return;
  const fields = unknown.map((name) => `{{${name}}}`).join(', ');
  throw new Error(`This template cannot be saved because it uses ${fields}, which is not a template field or a saved link.`);
}

function save(repo: SavedLinkStore, links: SavedLink[]) {
  repo.setSetting(SETTING_KEY, JSON.stringify(links));
}

function linkName(value: string, others: SavedLink[]) {
  const name = value.trim();
  if (!name) throw new Error('Enter a name for the link.');
  if (others.some((link) => link.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('A saved link with that name already exists.');
  }
  return name;
}

function linkUrl(value: string) {
  const input = value.trim();
  const message = 'Enter a full web address that starts with https:// or http://.';
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error(message);
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || /\s/.test(input)) throw new Error(message);
  return url.href;
}

function uniqueToken(name: string, links: SavedLink[]) {
  const words = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  if (words.length > 1 && words.at(-1)?.toLowerCase() === 'link') words.pop();
  const camel = words
    .map((word, index) => (index ? word[0].toUpperCase() : word[0].toLowerCase()) + word.slice(1).toLowerCase())
    .join('');
  if (!/^[a-z]/.test(camel)) throw new Error('Start the link name with a letter.');
  const taken = new Set(links.map((link) => link.token));
  let token = `${camel}Link`;
  for (let count = 2; taken.has(token); count += 1) token = `${camel}${count}Link`;
  return token;
}

function isSavedLink(value: unknown): value is SavedLink {
  const link = value as Partial<SavedLink> | null;
  return (
    typeof link?.token === 'string' && typeof link.name === 'string' && typeof link.url === 'string' && /^https?:\/\//i.test(link.url)
  );
}
