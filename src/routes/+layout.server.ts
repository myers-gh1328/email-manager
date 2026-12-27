import { getSettings } from '#lib/server/settings.js';

export const load = ({ locals }) => {
  return {
    isAuthenticated: locals.isAuthenticated,
    settings: locals.isAuthenticated ? getSettings() : undefined
  };
};
