import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { MAX_LOGO_BYTES, validateStoreLogoBuffer } from './server/logoValidator.js';
import {
  ALL_STORE_ROLES,
  DOMAIN_COLLECTIONS,
  INVITE_TTL_MS,
  canDeleteStore,
  generateInviteToken,
  isAssignableRole,
  isStoreAdminRole,
  isSuperAdminDecoded,
  isValidEmail,
  normalizeEmail,
  selectPendingInviteForEmail,
  summarizeAdminMetrics,
} from './server/accessControl.js';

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
        webConfig: {
          apiKey: parsed.apiKey || '',
          appId: parsed.appId || '',
          authDomain: parsed.authDomain || '',
          messagingSenderId: parsed.messagingSenderId || '',
          projectId: parsed.projectId || '',
          storageBucket: parsed.storageBucket || '',
        },
      };
    } catch {
      // Fall back to environment variables
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '',
    databaseId: process.env.FIREBASE_DATABASE_ID || 'tomato-db',
    webConfig: null,
  };
}

const runtimeConfig = loadFirebaseRuntimeConfig();
// Configured exclusively via server runtime environment variable (never hardcoded in git or client bundles)
const SUPER_ADMIN_EMAIL = normalizeEmail(process.env.SUPER_ADMIN_EMAIL || '');

const adminApp =
  getAdminApps().length > 0
    ? getAdminApps()[0]
    : initializeAdminApp(runtimeConfig.projectId ? { projectId: runtimeConfig.projectId } : undefined);
const adminAuth = getAdminAuth(adminApp);
const adminDb = getAdminFirestore(adminApp, runtimeConfig.databaseId);

async function requireVerifiedToken(req, res) {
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
    return await adminAuth.verifyIdToken(idToken);
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return null;
  }
}

async function resolveMemberRole(storeId, uid) {
  if (!storeId || !uid) return null;
  const memberSnap = await adminDb
    .collection('stores')
    .doc(storeId)
    .collection('members')
    .doc(uid)
    .get();
  if (memberSnap.exists) {
    const role = memberSnap.data()?.role;
    if (ALL_STORE_ROLES.has(role)) return role;
  }
  // Backwards compatibility for original store owners before first bootstrap
  if (storeId === uid) {
    return 'owner';
  }
  return null;
}

async function resolveActiveStoreForUser(uid) {
  const profileSnap = await adminDb.collection('profiles').doc(uid).get();
  const profileData = profileSnap.exists ? profileSnap.data() : null;
  const candidateStoreId =
    typeof profileData?.activeStoreId === 'string' && profileData.activeStoreId.trim()
      ? profileData.activeStoreId.trim()
      : uid;
  const role = await resolveMemberRole(candidateStoreId, uid);
  if (role) {
    return { storeId: candidateStoreId, role, profileData };
  }
  return { storeId: uid, role: 'owner', profileData };
}

async function commitDeleteRefs(refs) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = adminDb.batch();
    for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
  return refs.length;
}

/**
 * Checks whether stores/{uid} is an empty auto-provisioned personal store
 * (0 domain docs, no logo, no other members, no pending outgoing invites).
 */
async function isEmptyGhostStore(uid) {
  if (!uid) return false;
  const storeRef = adminDb.collection('stores').doc(uid);
  const storeSnap = await storeRef.get();
  if (!storeSnap.exists) return true;

  const [membersSnap, logoSnap, invitesSnap, ...domainChecks] = await Promise.all([
    storeRef.collection('members').get(),
    adminDb.collection('store_logos').doc(uid).get(),
    adminDb.collection('store_invites').where('storeId', '==', uid).get(),
    ...DOMAIN_COLLECTIONS.map((col) =>
      adminDb.collection(col).where('ownerId', '==', uid).limit(1).get()
    ),
  ]);

  const hasOtherMembers = membersSnap.docs.some((d) => d.id !== uid);
  if (hasOtherMembers) return false;
  if (logoSnap.exists) return false;
  const hasPendingOutgoing = invitesSnap.docs.some((d) => d.data()?.status === 'pending');
  if (hasPendingOutgoing) return false;
  const hasDomainData = domainChecks.some((snap) => !snap.empty);
  if (hasDomainData) return false;

  return true;
}

async function redeemInviteForUser({ inviteRef, inv, uid, email, displayName, nowIso }) {
  const targetStoreRef = adminDb.collection('stores').doc(inv.storeId);
  const targetStoreSnap = await targetStoreRef.get();
  if (!targetStoreSnap.exists) {
    return { ok: false, error: 'The store for this invitation no longer exists.' };
  }

  const memberRef = targetStoreRef.collection('members').doc(uid);
  const profileRef = adminDb.collection('profiles').doc(uid);

  // Also mark any duplicate pending invites for the same (storeId, email) as accepted
  const sameStoreInvitesSnap = await adminDb
    .collection('store_invites')
    .where('storeId', '==', inv.storeId)
    .get();
  const extraPendingRefs = sameStoreInvitesSnap.docs
    .filter((d) => {
      if (d.id === inviteRef.id) return false;
      const data = d.data();
      return data?.status === 'pending' && normalizeEmail(data?.email) === email;
    })
    .map((d) => d.ref);

  const shouldRemoveGhostStore =
    uid !== inv.storeId && (await isEmptyGhostStore(uid));
  let ghostStoreRef = null;
  let ghostMemberRef = null;
  if (shouldRemoveGhostStore) {
    const candidateRef = adminDb.collection('stores').doc(uid);
    const candidateSnap = await candidateRef.get();
    if (candidateSnap.exists) {
      ghostStoreRef = candidateRef;
      ghostMemberRef = candidateRef.collection('members').doc(uid);
    }
  }

  const batch = adminDb.batch();
  batch.set(
    memberRef,
    {
      uid,
      email,
      displayName,
      role: inv.role,
      addedBy: inv.createdBy || inv.storeId,
      addedAt: nowIso,
      lastLoginAt: nowIso,
      updatedAt: nowIso,
    },
    { merge: true }
  );
  batch.set(
    profileRef,
    {
      ownerId: uid,
      activeStoreId: inv.storeId,
      storeDeleted: false,
      lastLoginAt: nowIso,
      updatedAt: nowIso,
    },
    { merge: true }
  );
  batch.update(inviteRef, {
    status: 'accepted',
    acceptedBy: uid,
    acceptedAt: nowIso,
  });
  for (const extraRef of extraPendingRefs) {
    batch.update(extraRef, {
      status: 'accepted',
      acceptedBy: uid,
      acceptedAt: nowIso,
    });
  }
  if (ghostMemberRef) batch.delete(ghostMemberRef);
  if (ghostStoreRef) batch.delete(ghostStoreRef);

  await batch.commit();
  return { ok: true, storeId: inv.storeId, role: inv.role };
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
    // Required so Firebase Auth signInWithPopup on the main page can communicate with the OAuth popup
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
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
app.get('/__/firebase/init.json', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!runtimeConfig.webConfig) {
    return proxyFirebaseAuth(req, res);
  }
  const reqHost = String(req.headers.host || '').split(':')[0].trim().toLowerCase();
  const effectiveAuthDomain = reqHost.endsWith('.cloud.run')
    ? reqHost
    : runtimeConfig.webConfig.authDomain;
  return res.json({
    ...runtimeConfig.webConfig,
    authDomain: effectiveAuthDomain,
  });
});

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'tomato' });
});

const jsonParser = express.json({ limit: '32kb' });

const rawLogoParser = express.raw({
  type: '*/*',
  limit: MAX_LOGO_BYTES + 1,
});

async function requireAuthMiddleware(req, res, next) {
  const decoded = await requireVerifiedToken(req, res);
  if (!decoded) return;
  res.locals.decoded = decoded;
  res.locals.uid = decoded.uid;
  return next();
}

function requireSuperAdminMiddleware(_req, res, next) {
  if (!isSuperAdminDecoded(res.locals.decoded, SUPER_ADMIN_EMAIL)) {
    return res.status(403).json({ error: 'Super Admin privileges are required.' });
  }
  return next();
}

// Bootstrap authenticated session: resolves active store, redeems explicit or email-matched invite, tracks lastLoginAt, checks Super Admin
app.post('/api/session/bootstrap', requireAuthMiddleware, jsonParser, async (req, res) => {
  const decoded = res.locals.decoded;
  const uid = decoded.uid;
  const email = normalizeEmail(decoded.email || '');
  const displayName = String(decoded.name || '').trim().slice(0, 120);
  const nowIso = new Date().toISOString();
  const rawInviteToken =
    typeof req.body?.inviteToken === 'string' ? req.body.inviteToken.trim() : '';

  let inviteAccepted = false;
  let inviteError = null;
  let activeStoreId = null;
  let activeRole = null;

  try {
    // 1a. Attempt explicit invite redemption if an invite token was supplied
    if (rawInviteToken) {
      if (!/^[a-f0-9]{24,96}$/i.test(rawInviteToken)) {
        inviteError = 'Invalid invitation link.';
      } else {
        const inviteRef = adminDb.collection('store_invites').doc(rawInviteToken);
        const inviteSnap = await inviteRef.get();
        if (!inviteSnap.exists) {
          inviteError = 'Invitation not found or already removed.';
        } else {
          const inv = inviteSnap.data();
          const expired = inv.expiresAt && Date.parse(inv.expiresAt) <= Date.now();
          if (inv.status === 'accepted' && inv.acceptedBy === uid) {
            // Idempotent reload of an already-accepted invite link by the same user
            const existingRole = await resolveMemberRole(inv.storeId, uid);
            if (existingRole) {
              activeStoreId = inv.storeId;
              activeRole = existingRole;
            }
          } else if (inv.status !== 'pending') {
            inviteError = 'This invitation has already been used or revoked.';
          } else if (expired) {
            inviteError = 'This invitation link has expired. Ask the store owner for a new link.';
          } else if (decoded.email_verified !== true || !email) {
            inviteError = 'Your Google account email must be verified to accept an invitation.';
          } else if (normalizeEmail(inv.email) !== email) {
            inviteError = `This invitation is for ${inv.email}. Sign in with that Google account to accept it.`;
          } else if (!isAssignableRole(inv.role) || typeof inv.storeId !== 'string' || !inv.storeId) {
            inviteError = 'Invalid invitation configuration.';
          } else {
            const redeemed = await redeemInviteForUser({
              inviteRef,
              inv,
              uid,
              email,
              displayName,
              nowIso,
            });
            if (!redeemed.ok) {
              inviteError = redeemed.error;
            } else {
              activeStoreId = redeemed.storeId;
              activeRole = redeemed.role;
              inviteAccepted = true;
            }
          }
        }
      }
    }

    // 1b. Verified-email fallback: if no explicit token succeeded (e.g. mobile OAuth redirect or tab switch lost ?invite=),
    // automatically match a pending non-expired invite for this verified email unless the user already has a populated or shared store.
    if (!activeStoreId && !inviteError && decoded.email_verified === true && email) {
      const preResolved = await resolveActiveStoreForUser(uid);
      const alreadyInSharedStore = preResolved.storeId !== uid && Boolean(preResolved.role);
      if (!alreadyInSharedStore) {
        const emailInvitesSnap = await adminDb
          .collection('store_invites')
          .where('email', '==', email)
          .get();
        if (!emailInvitesSnap.empty) {
          const candidateList = emailInvitesSnap.docs.map((d) => ({
            id: d.id,
            ref: d.ref,
            ...d.data(),
          }));
          const bestInvite = selectPendingInviteForEmail(candidateList, email);
          if (bestInvite && bestInvite.storeId !== uid) {
            const canAutoJoin = await isEmptyGhostStore(uid);
            if (canAutoJoin) {
              const redeemed = await redeemInviteForUser({
                inviteRef: bestInvite.ref,
                inv: bestInvite,
                uid,
                email,
                displayName,
                nowIso,
              });
              if (redeemed.ok) {
                activeStoreId = redeemed.storeId;
                activeRole = redeemed.role;
                inviteAccepted = true;
              }
            }
          }
        }
      }
    }

    // 2. Otherwise resolve existing active store or auto-provision owner's store
    if (!activeStoreId) {
      const resolved = await resolveActiveStoreForUser(uid);
      activeStoreId = resolved.storeId;
      activeRole = resolved.role;

      const storeRef = adminDb.collection('stores').doc(activeStoreId);
      const storeSnap = await storeRef.get();
      const memberRef = storeRef.collection('members').doc(uid);
      const memberSnap = await memberRef.get();
      const profileRef = adminDb.collection('profiles').doc(uid);
      const batch = adminDb.batch();

      if (!storeSnap.exists && activeStoreId === uid) {
        const legacyName =
          typeof resolved.profileData?.storeName === 'string'
            ? resolved.profileData.storeName.trim().slice(0, 120)
            : '';
        const legacyTz =
          typeof resolved.profileData?.timezone === 'string' && resolved.profileData.timezone
            ? resolved.profileData.timezone
            : 'America/Mexico_City';
        batch.set(storeRef, {
          ownerId: uid,
          storeName: legacyName || 'Tomato',
          timezone: legacyTz,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (!memberSnap.exists && activeStoreId === uid) {
        batch.set(memberRef, {
          uid,
          email,
          displayName,
          role: 'owner',
          addedBy: uid,
          addedAt: nowIso,
          lastLoginAt: nowIso,
          updatedAt: nowIso,
        });
      } else if (memberSnap.exists) {
        batch.set(
          memberRef,
          {
            email: email || memberSnap.data()?.email || '',
            displayName: displayName || memberSnap.data()?.displayName || '',
            lastLoginAt: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }

      const existingProfile = resolved.profileData || {};
      batch.set(
        profileRef,
        {
          ownerId: uid,
          theme: existingProfile.theme || 'system',
          language: existingProfile.language || 'en',
          timezone: existingProfile.timezone || 'America/Mexico_City',
          fontSize: existingProfile.fontSize || 'normal',
          activeStoreId,
          storeDeleted: false,
          lastLoginAt: nowIso,
          updatedAt: existingProfile.updatedAt || nowIso,
        },
        { merge: true }
      );

      await batch.commit();
    }

    const finalStoreSnap = await adminDb.collection('stores').doc(activeStoreId).get();
    const finalStoreData = finalStoreSnap.exists ? finalStoreSnap.data() : {};
    const isSuperAdmin = isSuperAdminDecoded(decoded, SUPER_ADMIN_EMAIL);

    return res.json({
      storeId: activeStoreId,
      role: activeRole,
      storeName:
        typeof finalStoreData?.storeName === 'string' ? finalStoreData.storeName : '',
      timezone:
        typeof finalStoreData?.timezone === 'string'
          ? finalStoreData.timezone
          : 'America/Mexico_City',
      isSuperAdmin,
      inviteAccepted,
      inviteError,
    });
  } catch (err) {
    console.error('Session bootstrap failed:', err);
    return res.status(500).json({ error: 'Failed to initialize store session.' });
  }
});

// List team members (and pending invites for store owner)
app.get('/api/stores/:storeId/team', requireAuthMiddleware, async (req, res) => {
  const uid = res.locals.uid;
  const storeId = String(req.params.storeId || '').trim();
  if (!storeId) return res.status(400).json({ error: 'Missing store ID.' });

  try {
    const role = await resolveMemberRole(storeId, uid);
    if (!role) return res.status(403).json({ error: 'Access denied to this store.' });

    const membersSnap = await adminDb
      .collection('stores')
      .doc(storeId)
      .collection('members')
      .get();
    const members = membersSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          email: data.email || '',
          displayName: data.displayName || '',
          role: ALL_STORE_ROLES.has(data.role) ? data.role : 'viewer',
          addedAt: data.addedAt || null,
          lastLoginAt: data.lastLoginAt || null,
        };
      })
      .sort((a, b) => {
        const rank = { owner: 0, co_owner: 1, partner: 2, viewer: 3 };
        return (rank[a.role] ?? 9) - (rank[b.role] ?? 9) || a.email.localeCompare(b.email);
      });

    const activeMemberEmails = new Set(
      members.map((m) => normalizeEmail(m.email)).filter(Boolean)
    );

    let invites = [];
    if (isStoreAdminRole(role)) {
      const invitesSnap = await adminDb
        .collection('store_invites')
        .where('storeId', '==', storeId)
        .get();
      const nowMs = Date.now();
      invites = invitesSnap.docs
        .map((d) => ({ token: d.id, ...d.data() }))
        .filter(
          (inv) =>
            inv.status === 'pending' &&
            (!inv.expiresAt || Date.parse(inv.expiresAt) > nowMs) &&
            !activeMemberEmails.has(normalizeEmail(inv.email))
        )
        .map((inv) => ({
          token: inv.token,
          email: inv.email,
          role: inv.role,
          createdAt: inv.createdAt,
          expiresAt: inv.expiresAt,
          invitePath: `/?invite=${inv.token}`,
        }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }

    return res.json({ storeId, role, members, invites });
  } catch (err) {
    console.error('Failed to load store team:', err);
    return res.status(500).json({ error: 'Failed to load team access list.' });
  }
});

// Create a one-time email-locked invite link (owner or co-owner)
app.post('/api/stores/:storeId/invites', requireAuthMiddleware, jsonParser, async (req, res) => {
  const decoded = res.locals.decoded;
  const uid = decoded.uid;
  const storeId = String(req.params.storeId || '').trim();
  const targetEmail = normalizeEmail(req.body?.email || '');
  const role = req.body?.role;

  if (!storeId) return res.status(400).json({ error: 'Missing store ID.' });
  if (!isValidEmail(targetEmail)) {
    return res.status(400).json({ error: 'Please enter a valid Google email address.' });
  }
  if (!isAssignableRole(role)) {
    return res.status(400).json({ error: 'Role must be co_owner, partner, or viewer.' });
  }
  if (normalizeEmail(decoded.email || '') === targetEmail) {
    return res.status(400).json({ error: 'You cannot invite your own account.' });
  }

  try {
    const callerRole = await resolveMemberRole(storeId, uid);
    if (!isStoreAdminRole(callerRole)) {
      return res.status(403).json({ error: 'Only store owners or co-owners can invite members.' });
    }

    const membersSnap = await adminDb
      .collection('stores')
      .doc(storeId)
      .collection('members')
      .get();
    const alreadyMember = membersSnap.docs.some(
      (d) => normalizeEmail(d.data()?.email) === targetEmail
    );
    if (alreadyMember) {
      return res.status(409).json({
        error: 'This user already has access to your store. Change their role in the member list.',
      });
    }

    const storeSnap = await adminDb.collection('stores').doc(storeId).get();
    const storeName =
      (storeSnap.exists && typeof storeSnap.data()?.storeName === 'string' && storeSnap.data().storeName) ||
      'Tomato';

    const token = generateInviteToken();
    const nowMs = Date.now();
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + INVITE_TTL_MS).toISOString();

    await adminDb.collection('store_invites').doc(token).set({
      storeId,
      storeName,
      email: targetEmail,
      role,
      status: 'pending',
      createdBy: uid,
      createdAt,
      expiresAt,
    });

    return res.status(201).json({
      token,
      email: targetEmail,
      role,
      createdAt,
      expiresAt,
      invitePath: `/?invite=${token}`,
    });
  } catch (err) {
    console.error('Failed to create invite:', err);
    return res.status(500).json({ error: 'Failed to create invitation link.' });
  }
});

// Revoke a pending invite (owner or co-owner)
app.delete('/api/stores/:storeId/invites/:token', requireAuthMiddleware, async (req, res) => {
  const uid = res.locals.uid;
  const storeId = String(req.params.storeId || '').trim();
  const token = String(req.params.token || '').trim();
  if (!storeId || !/^[a-f0-9]{24,96}$/i.test(token)) {
    return res.status(400).json({ error: 'Invalid invite identifier.' });
  }

  try {
    const callerRole = await resolveMemberRole(storeId, uid);
    if (!isStoreAdminRole(callerRole)) {
      return res.status(403).json({ error: 'Only store owners or co-owners can revoke invitations.' });
    }
    const inviteRef = adminDb.collection('store_invites').doc(token);
    const inviteSnap = await inviteRef.get();
    if (!inviteSnap.exists || inviteSnap.data()?.storeId !== storeId) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }
    await inviteRef.update({
      status: 'revoked',
      revokedBy: uid,
      revokedAt: new Date().toISOString(),
    });
    return res.json({ revoked: true });
  } catch (err) {
    console.error('Failed to revoke invite:', err);
    return res.status(500).json({ error: 'Failed to revoke invitation.' });
  }
});

// Update an existing member's role between co_owner, partner, and viewer (owner or co-owner; primary owner and self are locked)
app.patch(
  '/api/stores/:storeId/members/:memberUid',
  requireAuthMiddleware,
  jsonParser,
  async (req, res) => {
    const uid = res.locals.uid;
    const storeId = String(req.params.storeId || '').trim();
    const memberUid = String(req.params.memberUid || '').trim();
    const nextRole = req.body?.role;

    if (!storeId || !memberUid) return res.status(400).json({ error: 'Missing store or member ID.' });
    if (memberUid === uid || memberUid === storeId) {
      return res.status(400).json({ error: 'Cannot change the primary store owner or your own role.' });
    }
    if (!isAssignableRole(nextRole)) {
      return res.status(400).json({ error: 'Role must be co_owner, partner, or viewer.' });
    }

    try {
      const callerRole = await resolveMemberRole(storeId, uid);
      if (!isStoreAdminRole(callerRole)) {
        return res.status(403).json({ error: 'Only store owners or co-owners can update member roles.' });
      }
      const memberRef = adminDb
        .collection('stores')
        .doc(storeId)
        .collection('members')
        .doc(memberUid);
      const memberSnap = await memberRef.get();
      if (!memberSnap.exists) {
        return res.status(404).json({ error: 'Member not found.' });
      }
      const updatedAt = new Date().toISOString();
      await memberRef.update({ role: nextRole, updatedAt });
      return res.json({ uid: memberUid, role: nextRole, updatedAt });
    } catch (err) {
      console.error('Failed to update member role:', err);
      return res.status(500).json({ error: 'Failed to update member role.' });
    }
  }
);

// Immediately revoke a member's access (owner or co-owner; primary owner and self are locked)
app.delete('/api/stores/:storeId/members/:memberUid', requireAuthMiddleware, async (req, res) => {
  const uid = res.locals.uid;
  const storeId = String(req.params.storeId || '').trim();
  const memberUid = String(req.params.memberUid || '').trim();

  if (!storeId || !memberUid) return res.status(400).json({ error: 'Missing store or member ID.' });
  if (memberUid === uid || memberUid === storeId) {
    return res.status(400).json({ error: 'Cannot remove the primary store owner or yourself.' });
  }

  try {
    const callerRole = await resolveMemberRole(storeId, uid);
    if (!isStoreAdminRole(callerRole)) {
      return res.status(403).json({ error: 'Only store owners or co-owners can remove members.' });
    }
    const memberRef = adminDb
      .collection('stores')
      .doc(storeId)
      .collection('members')
      .doc(memberUid);
    const profileRef = adminDb.collection('profiles').doc(memberUid);
    const profileSnap = await profileRef.get();
    const batch = adminDb.batch();
    batch.delete(memberRef);
    if (profileSnap.exists && profileSnap.data()?.activeStoreId === storeId) {
      batch.set(
        profileRef,
        { activeStoreId: memberUid, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    }
    await batch.commit();
    return res.json({ removed: true });
  } catch (err) {
    console.error('Failed to remove store member:', err);
    return res.status(500).json({ error: 'Failed to remove member.' });
  }
});

// Permanently delete an entire store and all associated records (STRICTLY Primary Store Owner or Super Admin only; co_owner excluded)
app.delete('/api/stores/:storeId', requireAuthMiddleware, async (req, res) => {
  const decoded = res.locals.decoded;
  const uid = res.locals.uid;
  const storeId = String(req.params.storeId || '').trim();

  if (!storeId) {
    return res.status(400).json({ error: 'Missing store ID.' });
  }

  if (!canDeleteStore({ uid, storeId, decoded, superAdminEmail: SUPER_ADMIN_EMAIL })) {
    return res.status(403).json({
      error: 'Only the primary store owner or Super Admin can delete an entire store.',
    });
  }

  try {
    const storeRef = adminDb.collection('stores').doc(storeId);
    const logoRef = adminDb.collection('store_logos').doc(storeId);
    const ownerProfileRef = adminDb.collection('profiles').doc(storeId);

    const [
      storeSnap,
      membersSnap,
      logoSnap,
      logoChunksSnap,
      invitesSnap,
      linkedProfilesSnap,
      ownerProfileSnap,
      ...domainSnaps
    ] = await Promise.all([
      storeRef.get(),
      storeRef.collection('members').get(),
      logoRef.get(),
      logoRef.collection('chunks').get(),
      adminDb.collection('store_invites').where('storeId', '==', storeId).get(),
      adminDb.collection('profiles').where('activeStoreId', '==', storeId).get(),
      ownerProfileRef.get(),
      ...DOMAIN_COLLECTIONS.map((col) =>
        adminDb.collection(col).where('ownerId', '==', storeId).get()
      ),
    ]);

    const deleteRefs = [];
    for (const snap of domainSnaps) {
      snap.forEach((d) => deleteRefs.push(d.ref));
    }
    logoChunksSnap.forEach((d) => deleteRefs.push(d.ref));
    if (logoSnap.exists) deleteRefs.push(logoRef);
    invitesSnap.forEach((d) => deleteRefs.push(d.ref));
    membersSnap.forEach((d) => deleteRefs.push(d.ref));
    if (storeSnap.exists) deleteRefs.push(storeRef);

    const ownerActiveStoreId = ownerProfileSnap.exists
      ? String(ownerProfileSnap.data()?.activeStoreId || '').trim()
      : '';
    if (ownerProfileSnap.exists && (!ownerActiveStoreId || ownerActiveStoreId === storeId)) {
      deleteRefs.push(ownerProfileRef);
    }

    const deletedDocuments = await commitDeleteRefs(deleteRefs);

    // Reset activeStoreId for any other members whose profile pointed to this store
    const affectedMemberUids = new Set();
    membersSnap.forEach((d) => {
      if (d.id !== storeId) affectedMemberUids.add(d.id);
    });
    linkedProfilesSnap.forEach((d) => {
      if (d.id !== storeId) affectedMemberUids.add(d.id);
    });

    if (affectedMemberUids.size > 0) {
      const nowIso = new Date().toISOString();
      const memberUidList = Array.from(affectedMemberUids);
      const CHUNK_SIZE = 400;
      for (let i = 0; i < memberUidList.length; i += CHUNK_SIZE) {
        const batch = adminDb.batch();
        for (const memberUid of memberUidList.slice(i, i + CHUNK_SIZE)) {
          batch.set(
            adminDb.collection('profiles').doc(memberUid),
            {
              activeStoreId: '',
              storeDeleted: true,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }
        await batch.commit();
      }
    }

    return res.json({ deleted: true, storeId, deletedDocuments });
  } catch (err) {
    console.error('Failed to delete store:', err);
    return res.status(500).json({ error: 'Failed to permanently delete store.' });
  }
});

// Super Admin platform metrics dashboard (strictly gated by SUPER_ADMIN_EMAIL + verified email)
app.get(
  '/api/admin/metrics',
  requireAuthMiddleware,
  requireSuperAdminMiddleware,
  async (_req, res) => {
    try {
      const [storesSnap, profilesSnap, invitesSnap, logosSnap, ...domainSnaps] = await Promise.all([
        adminDb.collection('stores').get(),
        adminDb.collection('profiles').get(),
        adminDb.collection('store_invites').get(),
        adminDb.collection('store_logos').get(),
        ...DOMAIN_COLLECTIONS.map((col) => adminDb.collection(col).get()),
      ]);

      const stores = storesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const profiles = profilesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const invites = invitesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const logos = logosSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      const membersByStore = {};
      await Promise.all(
        storesSnap.docs.map(async (sDoc) => {
          const mSnap = await sDoc.ref.collection('members').get();
          membersByStore[sDoc.id] = mSnap.docs.map((m) => ({ uid: m.id, ...m.data() }));
        })
      );

      const logoChunksByStore = {};
      await Promise.all(
        logosSnap.docs.map(async (lDoc) => {
          const cSnap = await lDoc.ref.collection('chunks').get();
          if (!cSnap.empty) {
            logoChunksByStore[lDoc.id] = cSnap.docs.map((c) => ({ id: c.id, ...c.data() }));
          }
        })
      );

      const collectionDocs = {};
      DOMAIN_COLLECTIONS.forEach((col, idx) => {
        collectionDocs[col] = domainSnaps[idx].docs.map((d) => ({ id: d.id, ...d.data() }));
      });

      const summary = summarizeAdminMetrics({
        stores,
        membersByStore,
        profiles,
        invites,
        logos,
        logoChunksByStore,
        collectionDocs,
      });

      return res.json(summary);
    } catch (err) {
      console.error('Failed to compute Super Admin metrics:', err);
      return res.status(500).json({ error: 'Failed to compute platform metrics.' });
    }
  }
);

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
    const active = await resolveActiveStoreForUser(uid);
    if (!isStoreAdminRole(active.role)) {
      return res.status(403).json({ error: 'Only store owners or co-owners can update the store logo.' });
    }
    const storeId = active.storeId;

    const validation = validateStoreLogoBuffer(req.body, req.headers['content-type']);
    if (!validation.ok) {
      return res.status(validation.status).json({ error: validation.error });
    }

    const updatedAt = new Date().toISOString();
    const logoDocRef = adminDb.collection('store_logos').doc(storeId);
    const chunksColRef = logoDocRef.collection('chunks');

    try {
      const existingChunks = await chunksColRef.get();
      const batch = adminDb.batch();
      existingChunks.forEach((chunkDoc) => batch.delete(chunkDoc.ref));

      if (validation.chunks.length <= 1) {
        batch.set(logoDocRef, {
          ownerId: storeId,
          mimeType: validation.mimeType,
          sizeBytes: validation.sizeBytes,
          dataUrl: validation.dataUrl,
          chunkCount: 0,
          updatedAt,
        });
      } else {
        batch.set(logoDocRef, {
          ownerId: storeId,
          mimeType: validation.mimeType,
          sizeBytes: validation.sizeBytes,
          chunkCount: validation.chunks.length,
          updatedAt,
        });
        validation.chunks.forEach((chunkData, index) => {
          batch.set(chunksColRef.doc(String(index)), {
            ownerId: storeId,
            index,
            data: chunkData,
          });
        });
      }

      await batch.commit();
      return res.json({
        ownerId: storeId,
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
    const active = await resolveActiveStoreForUser(uid);
    if (!isStoreAdminRole(active.role)) {
      return res.status(403).json({ error: 'Only store owners or co-owners can remove the store logo.' });
    }
    const storeId = active.storeId;
    const logoDocRef = adminDb.collection('store_logos').doc(storeId);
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
