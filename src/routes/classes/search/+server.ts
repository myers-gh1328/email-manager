import { repo } from '#lib/server/app.js';
import { formatClassSessionOption } from '#lib/server/page-data.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
  const search = url.searchParams.get('q') ?? '';
  return Response.json({
    options: repo.listClassSessionsPage({ search, limit: 25 }).items.map(formatClassSessionOption)
  });
};
