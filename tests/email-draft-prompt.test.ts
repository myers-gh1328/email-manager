import { describe, expect, test } from 'vitest';
import { emailDraftSystemPrompt, unknownDraftPlaceholders } from '../src/lib/server/email-draft-prompt';

const savedLinks = [{ token: 'waiverFormLink', name: 'Waiver form', url: 'https://example.com/private-path' }];

describe('email draft prompt', () => {
  test('class templates get class fields and saved link placeholders, not raw addresses', () => {
    const prompt = emailDraftSystemPrompt({ kind: 'class_template', savedLinks });
    expect(prompt).toContain('When: {{classDateRange}} at {{classStartTime}}');
    expect(prompt).toContain('Waiver form link = {{waiverFormLink}}');
    expect(prompt).not.toContain('private-path');
    expect(prompt).toContain('cannot send attachments');
  });

  test('direct emails are never offered class fields', () => {
    const prompt = emailDraftSystemPrompt({ kind: 'direct_email', savedLinks: [] });
    expect(prompt).not.toContain('{{class');
    expect(prompt).not.toContain('{{courseName}}');
    expect(prompt).toContain('There are no saved links.');
  });

  test('finds placeholders the email cannot fill in', () => {
    const draft = { subject: '{{courseName}}', body: '{{firstName}} {{waiverFormLink}} {{madeUp}}' };
    expect(unknownDraftPlaceholders(draft, { kind: 'class_template', savedLinks })).toEqual(['madeUp']);
    expect(unknownDraftPlaceholders(draft, { kind: 'direct_email', savedLinks: [] })).toEqual(['courseName', 'madeUp', 'waiverFormLink']);
  });
});
