import { clearSyncCache, handleApiError, sendJson, verifyWebhookSignature } from '../lib/github.mjs';

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }
  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers['x-hub-signature-256'];
    const check = verifyWebhookSignature(rawBody, signature);

    if (!check.verified) {
      return sendJson(res, 401, { error: 'Webhook 簽章驗證失敗', code: 'INVALID_SIGNATURE' });
    }

    clearSyncCache();
    const event = req.headers['x-github-event'] || 'unknown';
    return sendJson(res, 200, {
      ok: true,
      event,
      cacheCleared: true,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return handleApiError(res, err);
  }
}
