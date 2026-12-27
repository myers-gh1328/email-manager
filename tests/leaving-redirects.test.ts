import { beforeEach, describe, expect, test, vi } from 'vitest';

const settings = vi.hoisted(() => ({
  getMicrosoftClientSecret: vi.fn(() => 'configured'),
  getSettings: vi.fn(() => ({ microsoftClientId: 'client-id' })),
  setThemeMode: vi.fn()
}));

vi.mock('#lib/server/settings.js', () => settings);
vi.mock('#lib/server/microsoft-oauth.js', () => ({
  microsoftAuthorizeUrl: ({ state }: { state: string }) => `https://login.example.com/authorize?state=${state}`
}));

import { GET as startMicrosoft } from '../src/routes/settings/microsoft/start/+server';
import { POST as setTheme } from '../src/routes/theme/+server';

describe('redirects that depend on another address', () => {
  beforeEach(() => settings.setThemeMode.mockClear());

  test('connecting Outlook goes to the Microsoft sign-in page', () => {
    const cookies = { set: vi.fn() };
    let thrown: unknown;
    try {
      startMicrosoft({ cookies, url: new URL('https://app.example.com/settings/microsoft/start') } as never);
    } catch (error) {
      thrown = error;
    }
    const state = cookies.set.mock.calls[0][1];
    expect(thrown).toMatchObject({ status: 303, location: `https://login.example.com/authorize?state=${state}` });
  });

  test.each([
    ['https://app.example.com/contacts?q=ann', '/contacts?q=ann'],
    ['https://other.example.com//evil.example.com/page', '/evil.example.com/page'],
    ['not a url', '/'],
    [null, '/']
  ])('changing the theme from %s returns to %s', async (referer, location) => {
    const request = new Request('https://app.example.com/theme', {
      method: 'POST',
      headers: referer ? { referer } : {},
      body: new URLSearchParams({ themeMode: 'dark' })
    });
    await expect(setTheme({ request } as never)).rejects.toMatchObject({ status: 303, location });
    expect(settings.setThemeMode).toHaveBeenCalledWith('dark');
  });
});
