import { json } from '@sveltejs/kit';
import { repo } from '#lib/server/app.js';
import { formatCourseTypeOption } from '#lib/server/page-data.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
  const search = url.searchParams.get('q') ?? '';
  return json({
    options: repo.listCourseTypesPage({ search, limit: 25 }).items.map(formatCourseTypeOption)
  });
};
