import { repo } from '#lib/server/app.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
  const search = url.searchParams.get('q') ?? '';
  return Response.json({
    contacts: repo.listContactsPage({ search, limit: 25 }).items
  });
};
