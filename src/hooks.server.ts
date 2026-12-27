import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { getAuthRedirect, hasAdminPassword, isAuthenticated } from '#lib/server/auth.js';
import { startBackgroundScheduler } from '#lib/server/background.js';
import { startExternalEventSubscriber } from '#lib/server/external-events-nats.js';
import { applyOwnerAuth, deploymentOwnerAuth } from '#lib/server/owner-auth.js';

startBackgroundScheduler();
startExternalEventSubscriber();

export const handle: Handle = async ({ event, resolve }) => {
  if (deploymentOwnerAuth) {
    const ownerAuth = await applyOwnerAuth(deploymentOwnerAuth, event.request);
    if (ownerAuth.response) return ownerAuth.response;
    event.locals.isAuthenticated = ownerAuth.authenticated;
    return resolve(event);
  }

  const hasPassword = hasAdminPassword();
  const authed = hasPassword && isAuthenticated(event.cookies);
  event.locals.isAuthenticated = authed;

  const authRedirect = getAuthRedirect({ hasPassword, isAuthenticated: authed, path: event.url.pathname });
  if (authRedirect) throw redirect(303, authRedirect);

  return resolve(event);
};
