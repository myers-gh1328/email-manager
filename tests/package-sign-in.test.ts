import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('the repository npm settings carry no sign-in, so Dependabot can use its own', () => {
  const settings = readFileSync('.npmrc', 'utf8');
  expect(settings).toContain('@myers-gh1328:registry=https://npm.pkg.github.com');
  expect(settings).not.toMatch(/_auth/i);
});
