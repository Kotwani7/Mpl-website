import { createHash, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();

export function configuredVerifier(env) {
  const key = env.ADMIN_API_KEY;
  if (key !== undefined) {
    if (!key.trim() || key === 'change-this-to-a-long-random-secret') return null;
    return digest(key);
  }
  return null;
}

export function isAdmin(req) {
  const verifier = configuredVerifier(process.env);
  const key = req.get('x-admin-key');
  return Boolean(verifier && key && timingSafeEqual(digest(key), verifier));
}

export function adminOnly(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  const verifier = configuredVerifier(process.env);
  if (!verifier) return res.status(503).json({ error: 'Organiser access is unavailable.' });
  if (!isAdmin(req)) {
    return res.status(401).json({ error: 'Invalid organiser key.' });
  }
  next();
}
