import { getRepoRawFile, handleApiError, isValidCommitSha, parseQuery, sendJson } from '../lib/github.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }
  try {
    const query = parseQuery(req);
    const ref = query.ref || null;
    const download = query.download === '1' || query.download === 'true';
    const data = await getRepoRawFile(query.path, { ref });

    const fileName = data.path.split('/').pop() || 'file';
    res.statusCode = 200;
    res.setHeader('Content-Type', data.contentType);
    res.setHeader(
      'Cache-Control',
      isValidCommitSha(ref) ? 'public, max-age=300, s-maxage=3600' : 'public, s-maxage=30'
    );
    if (download) {
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }
    // Prevent SVG script execution when served inline
    if (data.contentType.includes('svg')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
    res.end(data.buffer);
  } catch (err) {
    return handleApiError(res, err);
  }
}
