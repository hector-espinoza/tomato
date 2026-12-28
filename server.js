import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { MAX_LOGO_BYTES, validateStoreLogoBuffer } from './server/logoValidator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadFirebaseRuntimeConfig() {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      return {
        projectId: parsed.projectId || process.env.GOOGLE_CLOUD_PROJECT || '',
        databaseId: parsed.firestoreDatabaseId || process.env.FIREBASE_DATABASE_ID || 'tomato-db',
      };
    } catch {
      // Fall back to environment variables
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '',
    databaseId: process.env.FIREBASE_DATABASE_ID || 'tomato-db',
  };
}

const runtimeConfig = loadFirebaseRuntimeConfig();
const adminApp =
  getAdminApps().length > 0
    ? getAdminApps()[0]
    : initializeAdminApp(runtimeConfig.projectId ? { projectId: runtimeConfig.projectId } : undefined);
const adminAuth = getAdminAuth(adminApp);
const adminDb = getAdminFirestore(adminApp, runtimeConfig.databaseId);

async function requireVerifiedUid(req, res) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return null;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    return decoded.uid;
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
}

const app = express();
const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const distDir = path.join(__dirname, 'dist');

app.disable('x-powered-by');

const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://*.googleusercontent.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

const safeProjectId = /^[a-z0-9-]+$/i.test(runtimeConfig.projectId)
  ? runtimeConfig.projectId
  : '';
const firebaseAuthUpstreamOrigin = safeProjectId
  ? `https://${safeProjectId}.firebaseapp.com`
  : '';

const STRIPPED_PROXY_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'keep-alive',
  'set-cookie',
  'strict-transport-security',
  'transfer-encoding',
]);

app.use((req, res, next) => {
  const isFirebaseAuthProxy =
    req.path.startsWith('/__/auth/') || req.path === '/__/firebase/init.json';
  if (!isFirebaseAuthProxy) {
    res.setHeader('Content-Security-Policy', CSP_DIRECTIVES);
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // Required so Firebase Auth signInWithPopup can communicate with the OAuth popup
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (process.env.K_SERVICE) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const authProxyBodyParser = express.raw({ type: '*/*', limit: '64kb' });

async function proxyFirebaseAuth(req, res) {
  if (!firebaseAuthUpstreamOrigin) {
    return res.status(503).send('Auth proxy is not configured.');
  }
  if (!['GET', 'HEAD', 'POST'].includes(req.method)) {
    return res.status(405).send('Method not allowed.');
  }

  let targetUrl;
  try {
    targetUrl = new URL(req.originalUrl, firebaseAuthUpstreamOrigin);
  } catch {
    return res.status(400).send('Invalid auth proxy path.');
  }

  if (
    targetUrl.origin !== firebaseAuthUpstreamOrigin ||
    (!targetUrl.pathname.startsWith('/__/auth/') &&
      targetUrl.pathname !== '/__/firebase/init.json')
  ) {
    return res.status(400).send('Invalid auth proxy path.');
  }

  const forwardHeaders = new Headers();
  for (const name of ['accept', 'accept-language', 'content-type', 'cookie', 'referer', 'user-agent']) {
    const val = req.headers[name];
    if (typeof val === 'string' && val.length > 0) {
      forwardHeaders.set(name, val);
    }
  }

  const fetchInit = {
    method: req.method,
    headers: forwardHeaders,
    redirect: 'manual',
  };
  if (req.method === 'POST' && Buffer.isBuffer(req.body) && req.body.length > 0) {
    fetchInit.body = req.body;
  }

  try {
    const upstreamRes = await fetch(targetUrl, fetchInit);
    res.status(upstreamRes.status);
    upstreamRes.headers.forEach((value, key) => {
      if (!STRIPPED_PROXY_HEADERS.has(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    });
    const setCookies =
      typeof upstreamRes.headers.getSetCookie === 'function'
        ? upstreamRes.headers.getSetCookie()
        : [];
    if (setCookies.length > 0) {
      res.setHeader('Set-Cookie', setCookies);
    }
    if (req.method === 'HEAD') {
      return res.end();
    }
    const bodyBuf = Buffer.from(await upstreamRes.arrayBuffer());
    return res.send(bodyBuf);
  } catch (err) {
    console.error('Firebase Auth proxy error:', err);
    return res.status(502).send('Failed to reach authentication upstream.');
  }
}

app.use('/__/auth', authProxyBodyParser, proxyFirebaseAuth);
app.get('/__/firebase/init.json', proxyFirebaseAuth);

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'tomato' });
});

const rawLogoParser = express.raw({
  type: '*/*',
  limit: MAX_LOGO_BYTES + 1,
});

async function requireAuthMiddleware(req, res, next) {
  const uid = await requireVerifiedUid(req, res);
  if (!uid) return;
  res.locals.uid = uid;
  return next();
}

app.post(
  '/api/profile/logo',
  requireAuthMiddleware,
  (req, res, next) => {
    rawLogoParser(req, res, (err) => {
      if (err) {
        if (err.type === 'entity.too.large' || err.status === 413) {
          return res.status(413).json({
            error: 'Image exceeds maximum size of 1 MB.',
          });
        }
        return res.status(400).json({ error: 'Invalid upload payload.' });
      }
      return next();
    });
  },
  async (req, res) => {
    const uid = res.locals.uid;

    const validation = validateStoreLogoBuffer(req.body, req.headers['content-type']);
    if (!validation.ok) {
      return res.status(validation.status).json({ error: validation.error });
    }

    const updatedAt = new Date().toISOString();
    const logoDocRef = adminDb.collection('store_logos').doc(uid);
    const chunksColRef = logoDocRef.collection('chunks');

    try {
      const existingChunks = await chunksColRef.get();
      const batch = adminDb.batch();
      existingChunks.forEach((chunkDoc) => batch.delete(chunkDoc.ref));

      if (validation.chunks.length <= 1) {
        batch.set(logoDocRef, {
          ownerId: uid,
          mimeType: validation.mimeType,
          sizeBytes: validation.sizeBytes,
          dataUrl: validation.dataUrl,
          chunkCount: 0,
          updatedAt,
        });
      } else {
        batch.set(logoDocRef, {
          ownerId: uid,
          mimeType: validation.mimeType,
          sizeBytes: validation.sizeBytes,
          chunkCount: validation.chunks.length,
          updatedAt,
        });
        validation.chunks.forEach((chunkData, index) => {
          batch.set(chunksColRef.doc(String(index)), {
            ownerId: uid,
            index,
            data: chunkData,
          });
        });
      }

      await batch.commit();
      return res.json({
        ownerId: uid,
        mimeType: validation.mimeType,
        sizeBytes: validation.sizeBytes,
        dataUrl: validation.dataUrl,
        chunkCount: validation.chunks.length <= 1 ? 0 : validation.chunks.length,
        updatedAt,
      });
    } catch (err) {
      console.error('Failed to persist store logo:', err);
      return res.status(500).json({ error: 'Failed to save store logo. Please try again.' });
    }
  }
);

app.delete('/api/profile/logo', requireAuthMiddleware, async (_req, res) => {
  const uid = res.locals.uid;
  try {
    const logoDocRef = adminDb.collection('store_logos').doc(uid);
    const existingChunks = await logoDocRef.collection('chunks').get();
    const batch = adminDb.batch();
    existingChunks.forEach((chunkDoc) => batch.delete(chunkDoc.ref));
    batch.delete(logoDocRef);
    await batch.commit();
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Failed to delete store logo:', err);
    return res.status(500).json({ error: 'Failed to remove store logo.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Cache hashed Vite assets aggressively, but never cache index.html so deploys appear immediately
app.use(
  '/assets',
  express.static(path.join(distDir, 'assets'), { maxAge: '1y', immutable: true })
);
app.use(express.static(distDir, { maxAge: 0, index: false }));

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(port, host, () => {
  console.log(`Tomato listening on http://localhost:${port}`);
});
