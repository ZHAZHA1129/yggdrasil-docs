import { getSyncStatus, handleApiError, parseQuery, sendJson } from '../lib/github.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }
  try {
    const query = parseQuery(req);
    const force = query.force === '1' || query.force === 'true';
    const data = await getSyncStatus({ force });
    const cacheHeader = force ? 'no-store' : 'public, s-maxage=10, stale-while-revalidate=20';
    return sendJson(res, 200, data, cacheHeader);
  } catch (err) {
    return handleApiError(res, err);
  }
}
