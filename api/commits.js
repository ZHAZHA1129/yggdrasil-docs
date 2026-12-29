import { getRepoCommits, handleApiError, isValidCommitSha, parseQuery, sendJson } from '../lib/github.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }
  try {
    const query = parseQuery(req);
    const force = query.force === '1' || query.force === 'true';
    const ref = query.ref || null;
    const limit = query.limit || 25;
    const data = await getRepoCommits({ ref, limit, force });
    const cacheHeader =
      !force && isValidCommitSha(ref)
        ? 'public, max-age=120, s-maxage=1800'
        : 'public, s-maxage=15, stale-while-revalidate=30';
    return sendJson(res, 200, data, cacheHeader);
  } catch (err) {
    return handleApiError(res, err);
  }
}
