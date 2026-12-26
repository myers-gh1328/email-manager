import { beforeEach, describe, expect, test, vi } from 'vitest';

const settings = vi.hoisted(() => new Map<string, string>());

vi.mock('../src/lib/server/app', () => ({
  repo: {
    getSetting: (key: string) => settings.get(key) ?? '',
    setSetting: (key: string, value: string) => settings.set(key, value)
  }
}));

describe('SMTP certificate settings', () => {
  beforeEach(() => {
    settings.clear();
  });

  test('saves self-signed certificate trust only for a loopback host', async () => {
    const { updateSmtpSettings } = await import('../src/lib/server/settings');
    const form = new FormData();
    form.set('smtpHost', '127.0.0.1');
    form.set('smtpAllowSelfSignedCertificate', 'on');

    updateSmtpSettings(form);
    expect(settings.get('smtp.allowSelfSignedCertificate')).toBe('true');

    form.set('smtpHost', 'smtp.example.com');
    updateSmtpSettings(form);
    expect(settings.get('smtp.allowSelfSignedCertificate')).toBe('false');
  });

  test.each([
    { host: '127.0.0.1', port: '1025', configured: '', expected: true },
    { host: '127.0.0.1', port: '1025', configured: 'false', expected: false },
    { host: '127.0.0.1', port: '587', configured: '', expected: false },
    { host: 'smtp.example.com', port: '1025', configured: '', expected: false }
  ])('recognizes only an existing local Proton Bridge setup: $host:$port "$configured"', async ({ host, port, configured, expected }) => {
    settings.set('smtp.host', host);
    settings.set('smtp.port', port);
    if (configured) settings.set('smtp.allowSelfSignedCertificate', configured);
    const { getSettings } = await import('../src/lib/server/settings');

    expect(getSettings().smtpAllowSelfSignedCertificate).toBe(expected);
  });
});
