import { createHash, timingSafeEqual } from 'node:crypto';

// This is the public SHA-256 verifier for a random 256-bit key, scoped to the
// league's Render service. A host-supplied key replaces it, even when disabled.
const deploymentVerifier = '1b2f6ecdaab6fe8b9e26933dfc8a9a245ec19fd3fd3d0ac3f61c0952b1015198';
const digest = value => createHash('sha256').update(value).digest();

export function configuredVerifier(env) {
  const key = env.ADMIN_API_KEY;
  if (key !== undefined) {
    if (!key.trim() || key === 'change-this-to-a-long-random-secret') return null;
    return digest(key);
  }
  if (env.NODE_ENV === 'production' && env.RENDER_EXTERNAL_HOSTNAME === 'mpl-website-73hr.onrender.com') {
    return Buffer.from(deploymentVerifier, 'hex');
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
