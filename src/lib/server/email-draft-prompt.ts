import type { SavedLink } from '../shared/saved-links';
import { savedLinkFields } from '../shared/saved-links';
import { listTemplateVariables } from '../shared/template';
import { classTemplateTokens, directEmailTokens } from '../shared/template-fields';

export interface EmailDraftContext {
  /** Class templates can use class details. Direct emails only know the recipient. */
  kind: 'class_template' | 'direct_email';
  savedLinks: SavedLink[];
}

export function emailDraftSystemPrompt(context: EmailDraftContext) {
  const isClass = context.kind === 'class_template';
  return [
    'You write and edit emails from a class instructor to their own students. Return only the subject and body.',
    `Purpose:
- Work out what the email is mainly for and keep that as its focus. A welcome email stays a welcome email, and a reminder inside it stays one short paragraph.
- Keep every fact, link and request the user gave, including reasons such as how long something can take.
- Never add your own opinion or invent facts, reasons, links, requirements, deadlines or contact details.`,
    `Voice:
- Write as the instructor, in the first person ("I", not "we"), the way a kind person talks to someone they are glad to teach.
- Open with one or two warm sentences that fit this email. For a welcome, say you are glad they are coming and looking forward to it. For a reminder, a short friendly line is enough.
- Use contractions. An exclamation mark or two is fine in a welcome.
- When you ask for something, ask kindly and say why it helps the student. Do not sound like a policy notice.
- In a welcome or reminder, invite questions by reply near the end. Close with a short friendly line such as "See you soon!".
- Warm does not mean gushing. Cut stock phrases and hype such as "we are so excited", "get ready to experience", "the magic of" and "to ensure".`,
    `Layout:
- Start with "Hi {{firstName}}," on its own line, even for a short reminder.
- Plain text only, with no Markdown. Usually under 130 words.
- Put a blank line between paragraphs and keep each paragraph to three sentences or fewer.
- Put every web address or link placeholder alone on its own line.${
      isClass
        ? `
- When the email gives the class time or place, use separate lines:
When: {{classDateRange}} at {{classStartTime}}
Where: {{classLocation}}`
        : ''
    }
- Write a specific subject under 60 characters.`,
    `Limits of the app:
- The app cannot send attachments. Never say a file is attached, even if the draft does.
- ${linkRule(context.savedLinks)}
- Use only these placeholders, copied exactly: ${placeholders(context).join(', ')}.
- ${
      isClass
        ? 'Use {{courseName}} in place of a typed course name.'
        : 'There are no class placeholders here. Write class details as plain words, and only if the user gave them.'
    }
- Do not add a sender name, signature, phone number or website after the closing line. The app adds the signature.`
  ].join('\n\n');
}

export function unknownDraftPlaceholders(draft: { subject: string; body: string }, context: EmailDraftContext) {
  const allowed = new Set(placeholders(context).map((token) => token.replace(/[{}]/g, '')));
  return listTemplateVariables(`${draft.subject}\n${draft.body}`).filter((name) => !allowed.has(name));
}

function placeholders(context: EmailDraftContext): string[] {
  const fields = context.kind === 'class_template' ? classTemplateTokens : directEmailTokens;
  return [...fields, ...context.savedLinks.map((link) => `{{${link.token}}}`)];
}

function linkRule(links: SavedLink[]) {
  if (!links.length) return 'There are no saved links. If the draft mentions an attached file, just name the item without saying where it is.';
  const list = savedLinkFields(links).map((field) => `${field.label} = ${field.token}`).join('; ');
  return `Saved links: ${list}. When the email asks the student to use one of these items, include its placeholder. Leave out links the email does not need.`;
}
