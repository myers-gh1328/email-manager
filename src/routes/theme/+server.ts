import { redirect } from '@sveltejs/kit';
import { formText } from '#lib/server/form-utils.js';
import { setThemeMode } from '#lib/server/settings.js';

/** The page the form was sent from, as a path on this site; never another site. */
function refererPath(referer: string | null) {
  if (!referer || !URL.canParse(referer)) return '/';
  const { pathname, search } = new URL(referer);
  return pathname.replace(/^\/+/, '/') + search;
}

export const POST = async ({ request }) => {
  const form = await request.formData();
  setThemeMode(formText(form.get('themeMode')) || 'system');
  throw redirect(303, refererPath(request.headers.get('referer')));
};
