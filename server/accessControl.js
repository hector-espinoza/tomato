import crypto from 'node:crypto';

export const ASSIGNABLE_ROLES = new Set(['co_owner', 'partner', 'viewer']);
export const ALL_STORE_ROLES = new Set(['owner', 'co_owner', 'partner', 'viewer']);
export const OWNER_LEVEL_ROLES = new Set(['owner', 'co_owner']);
export const FIRESTORE_FREE_TIER_BYTES = 1024 * 1024 * 1024; // 1 GiB
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const DOMAIN_COLLECTIONS = [
  'transactions',
  'accounts',
  'contacts',
  'documents',
  'products',
  'employees',
  'payroll',
];

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email) {
  const clean = normalizeEmail(email);
  return clean.length >= 5 && clean.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function isAssignableRole(role) {
  return typeof role === 'string' && ASSIGNABLE_ROLES.has(role);
}

export function isStoreAdminRole(role) {
  return typeof role === 'string' && OWNER_LEVEL_ROLES.has(role);
}

export function isSuperAdminDecoded(decoded, superAdminEmail) {
  const configured = normalizeEmail(superAdminEmail);
  if (!configured || !decoded) return false;
  if (decoded.email_verified !== true) return false;
  return normalizeEmail(decoded.email) === configured;
}

/**
 * Strictly restricts whole-store deletion to the primary store owner (uid === storeId)
 * or the configured Super Admin (verified email). Co-owners, partners, and viewers are excluded.
 */
export function canDeleteStore({ uid, storeId, decoded, superAdminEmail }) {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  const cleanStoreId = typeof storeId === 'string' ? storeId.trim() : '';
  if (!cleanUid || !cleanStoreId) return false;
  if (cleanUid === cleanStoreId) return true;
  return isSuperAdminDecoded(decoded, superAdminEmail);
}

/**
 * Picks the newest non-expired pending invitation matching a verified Google email.
 */
export function selectPendingInviteForEmail(invites, email, nowMs = Date.now()) {
  const target = normalizeEmail(email);
  if (!target || !Array.isArray(invites)) return null;
  const candidates = invites.filter((inv) => {
    if (!inv || inv.status !== 'pending') return false;
    if (normalizeEmail(inv.email) !== target) return false;
    if (!isAssignableRole(inv.role)) return false;
    if (typeof inv.storeId !== 'string' || !inv.storeId.trim()) return false;
    if (inv.expiresAt) {
      const exp = Date.parse(inv.expiresAt);
      if (!Number.isNaN(exp) && exp <= nowMs) return false;
    }
    return true;
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return candidates[0];
}

export function generateInviteToken() {
  return crypto.randomBytes(24).toString('hex');
}

/**
 * Estimates Firestore document storage bytes based on Firestore's documented storage formula:
 * document name bytes + 32 bytes overhead + UTF-8 byte size of keys & values.
 */
function estimateValueBytes(value) {
  if (value === null || value === undefined) return 1;
  if (typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 8;
  if (typeof value === 'string') return Buffer.byteLength(value, 'utf8') + 1;
  if (Array.isArray(value)) {
    let total = 0;
    for (const item of value) {
      total += estimateValueBytes(item);
    }
    return total;
  }
  if (typeof value === 'object') {
    let total = 0;
    for (const [k, v] of Object.entries(value)) {
      total += Buffer.byteLength(k, 'utf8') + 1 + estimateValueBytes(v);
    }
    return total;
  }
  return 8;
}

export function estimateDocumentBytes(collectionPath, docId, data) {
  const nameBytes =
    Buffer.byteLength(String(collectionPath || ''), 'utf8') +
    Buffer.byteLength(String(docId || ''), 'utf8') +
    16;
  return nameBytes + 32 + estimateValueBytes(data || {});
}

/**
 * Aggregates Super Admin platform metrics across stores, system users, invitations, and storage usage.
 */
export function summarizeAdminMetrics({
  stores = [],
  membersByStore = {},
  profiles = [],
  invites = [],
  logos = [],
  logoChunksByStore = {},
  collectionDocs = {},
  nowMs = Date.now(),
}) {
  const profileMap = new Map();
  for (const p of profiles) {
    if (p && p.id) profileMap.set(p.id, p);
  }

  // Collect every known storeId from /stores, /profiles, /store_logos, and domain collections
  const storeMap = new Map();
  const ensureStore = (storeId) => {
    if (!storeId) return null;
    if (!storeMap.has(storeId)) {
      const prof = profileMap.get(storeId);
      storeMap.set(storeId, {
        storeId,
        storeName: (prof && typeof prof.storeName === 'string' && prof.storeName.trim()) || 'Tomato',
        ownerId: storeId,
        timezone: (prof && prof.timezone) || 'America/Mexico_City',
        createdAt: (prof && prof.updatedAt) || null,
        ownerEmail: '',
        ownerName: '',
        members: [],
        docCounts: {
          transactions: 0,
          accounts: 0,
          contacts: 0,
          documents: 0,
          products: 0,
          employees: 0,
          payroll: 0,
          logoDocs: 0,
        },
        totalDocuments: 0,
        estimatedBytes: 0,
        logoSizeBytes: 0,
        syntheticCount: 0,
        pendingInvitesCount: 0,
        lastLoginAt: (prof && prof.lastLoginAt) || null,
      });
    }
    return storeMap.get(storeId);
  };

  for (const s of stores) {
    if (!s || !s.id) continue;
    const entry = ensureStore(s.id);
    if (typeof s.storeName === 'string' && s.storeName.trim()) {
      entry.storeName = s.storeName.trim();
    }
    if (typeof s.timezone === 'string' && s.timezone) {
      entry.timezone = s.timezone;
    }
    if (typeof s.createdAt === 'string' && s.createdAt) {
      entry.createdAt = s.createdAt;
    }
    entry.estimatedBytes += estimateDocumentBytes('stores', s.id, s);
    entry.totalDocuments += 1;
  }

  for (const p of profiles) {
    if (!p || !p.id) continue;
    const rawActive = typeof p.activeStoreId === 'string' && p.activeStoreId.trim() ? p.activeStoreId.trim() : '';
    if (p.storeDeleted === true && (!rawActive || !storeMap.has(rawActive))) {
      continue;
    }
    const storeId = rawActive || p.id;
    const entry = ensureStore(storeId);
    entry.estimatedBytes += estimateDocumentBytes('profiles', p.id, p);
    entry.totalDocuments += 1;
    if (p.id === storeId && typeof p.storeName === 'string' && p.storeName.trim() && entry.storeName === 'Tomato') {
      entry.storeName = p.storeName.trim();
    }
    if (typeof p.lastLoginAt === 'string' && (!entry.lastLoginAt || p.lastLoginAt > entry.lastLoginAt)) {
      entry.lastLoginAt = p.lastLoginAt;
    }
  }

  // Attach members per store and compute unique system users
  const uniqueUsers = new Map();
  for (const [storeId, members] of Object.entries(membersByStore)) {
    const entry = ensureStore(storeId);
    if (!entry || !Array.isArray(members)) continue;
    for (const m of members) {
      if (!m || !m.uid) continue;
      entry.estimatedBytes += estimateDocumentBytes(`stores/${storeId}/members`, m.uid, m);
      entry.totalDocuments += 1;
      const memberRecord = {
        uid: m.uid,
        email: m.email || '',
        displayName: m.displayName || '',
        role: ALL_STORE_ROLES.has(m.role) ? m.role : 'viewer',
        addedAt: m.addedAt || null,
        lastLoginAt: m.lastLoginAt || null,
      };
      entry.members.push(memberRecord);
      if (memberRecord.role === 'owner') {
        entry.ownerEmail = memberRecord.email || entry.ownerEmail;
        entry.ownerName = memberRecord.displayName || entry.ownerName;
      }
      if (
        memberRecord.lastLoginAt &&
        (!entry.lastLoginAt || memberRecord.lastLoginAt > entry.lastLoginAt)
      ) {
        entry.lastLoginAt = memberRecord.lastLoginAt;
      }

      const prevUser = uniqueUsers.get(m.uid);
      if (
        !prevUser ||
        (memberRecord.lastLoginAt && (!prevUser.lastLoginAt || memberRecord.lastLoginAt > prevUser.lastLoginAt))
      ) {
        uniqueUsers.set(m.uid, {
          uid: m.uid,
          email: memberRecord.email,
          displayName: memberRecord.displayName,
          storeId,
          storeName: entry.storeName,
          role: memberRecord.role,
          lastLoginAt: memberRecord.lastLoginAt,
        });
      }
    }
  }

  // Account for store logos & chunks
  for (const logo of logos) {
    if (!logo || !logo.id) continue;
    const entry = ensureStore(logo.id);
    if (!entry) continue;
    entry.docCounts.logoDocs += 1;
    entry.totalDocuments += 1;
    entry.estimatedBytes += estimateDocumentBytes('store_logos', logo.id, logo);
    if (typeof logo.sizeBytes === 'number' && logo.sizeBytes > 0) {
      entry.logoSizeBytes = logo.sizeBytes;
    }
    const chunks = logoChunksByStore[logo.id] || [];
    for (const chunk of chunks) {
      entry.docCounts.logoDocs += 1;
      entry.totalDocuments += 1;
      entry.estimatedBytes += estimateDocumentBytes(`store_logos/${logo.id}/chunks`, chunk.id, chunk);
    }
  }

  // Account for domain collection documents
  for (const colName of DOMAIN_COLLECTIONS) {
    const docs = collectionDocs[colName] || [];
    for (const d of docs) {
      if (!d || typeof d.ownerId !== 'string' || !d.ownerId) continue;
      const entry = ensureStore(d.ownerId);
      if (!entry) continue;
      entry.docCounts[colName] += 1;
      entry.totalDocuments += 1;
      entry.estimatedBytes += estimateDocumentBytes(colName, d.id || 'doc', d);
      if (d.isSynthetic === true) {
        entry.syntheticCount += 1;
      }
    }
  }

  // Pending invites count
  let pendingInvitesCount = 0;
  let inviteBytes = 0;
  for (const inv of invites) {
    if (!inv) continue;
    inviteBytes += estimateDocumentBytes('store_invites', inv.id || 'inv', inv);
    const notExpired = !inv.expiresAt || Date.parse(inv.expiresAt) > nowMs;
    if (inv.status === 'pending' && notExpired) {
      pendingInvitesCount += 1;
      const entry = ensureStore(inv.storeId);
      if (entry) entry.pendingInvitesCount += 1;
    }
  }

  const dayMs = 24 * 60 * 60 * 1000;
  let activeUsers24h = 0;
  let activeUsers7d = 0;
  for (const u of uniqueUsers.values()) {
    if (u.lastLoginAt) {
      const ts = Date.parse(u.lastLoginAt);
      if (!Number.isNaN(ts)) {
        if (nowMs - ts <= dayMs) activeUsers24h += 1;
        if (nowMs - ts <= 7 * dayMs) activeUsers7d += 1;
      }
    }
  }

  let totalDocuments = invites.length;
  let totalEstimatedBytes = inviteBytes;

  const storeSummaries = Array.from(storeMap.values())
    .map((entry) => {
      totalDocuments += entry.totalDocuments;
      totalEstimatedBytes += entry.estimatedBytes;
      const roleCounts = { owner: 0, co_owner: 0, partner: 0, viewer: 0 };
      for (const m of entry.members) {
        roleCounts[m.role] = (roleCounts[m.role] || 0) + 1;
      }
      const systemUserCount = entry.members.length > 0 ? entry.members.length : 1;
      if (entry.members.length === 0) {
        roleCounts.owner = 1;
      }
      return {
        storeId: entry.storeId,
        storeName: entry.storeName,
        ownerEmail: entry.ownerEmail,
        ownerName: entry.ownerName,
        timezone: entry.timezone,
        createdAt: entry.createdAt,
        lastLoginAt: entry.lastLoginAt,
        systemUserCount,
        roleCounts,
        totalDocuments: entry.totalDocuments,
        docCounts: entry.docCounts,
        estimatedBytes: entry.estimatedBytes,
        freeTierPercent: Number(
          ((entry.estimatedBytes / FIRESTORE_FREE_TIER_BYTES) * 100).toFixed(4)
        ),
        logoSizeBytes: entry.logoSizeBytes,
        syntheticCount: entry.syntheticCount,
        pendingInvitesCount: entry.pendingInvitesCount,
        members: [...entry.members].sort((a, b) =>
          (b.lastLoginAt || '').localeCompare(a.lastLoginAt || '')
        ),
      };
    })
    .sort((a, b) => b.estimatedBytes - a.estimatedBytes);

  // Sync latest storeName onto recentLogins
  const recentLogins = Array.from(uniqueUsers.values())
    .map((u) => {
      const s = storeMap.get(u.storeId);
      return {
        ...u,
        storeName: s ? s.storeName : u.storeName,
      };
    })
    .sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''));

  const freeTierUsagePercent = Number(
    ((totalEstimatedBytes / FIRESTORE_FREE_TIER_BYTES) * 100).toFixed(4)
  );

  return {
    generatedAt: new Date(nowMs).toISOString(),
    totals: {
      registeredStores: storeSummaries.length,
      totalSystemUsers: Math.max(uniqueUsers.size, storeSummaries.length),
      activeUsers24h,
      activeUsers7d,
      totalDocuments,
      totalEstimatedBytes,
      freeTierLimitBytes: FIRESTORE_FREE_TIER_BYTES,
      freeTierUsagePercent,
      pendingInvitesCount,
    },
    stores: storeSummaries,
    recentLogins,
  };
}
