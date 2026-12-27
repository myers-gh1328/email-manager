import { repo } from '#lib/server/app.js';
import { formatTemplateOption } from '#lib/server/page-data.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
  const search = url.searchParams.get('q') ?? '';
  return Response.json({
    options: repo.listTemplatesPage({ search, limit: 25 }).items.map(formatTemplateOption)
  });
};
