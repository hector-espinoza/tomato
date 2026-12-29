export const ASSIGNABLE_ROLES: Set<string>;
export const ALL_STORE_ROLES: Set<string>;
export const OWNER_LEVEL_ROLES: Set<string>;
export const FIRESTORE_FREE_TIER_BYTES: number;
export const INVITE_TTL_MS: number;
export const DOMAIN_COLLECTIONS: string[];

export function normalizeEmail(email: unknown): string;
export function isValidEmail(email: unknown): boolean;
export function isAssignableRole(role: unknown): role is 'co_owner' | 'partner' | 'viewer';
export function isStoreAdminRole(role: unknown): role is 'owner' | 'co_owner';
export function isSuperAdminDecoded(
  decoded: { email?: string; email_verified?: boolean } | null | undefined,
  superAdminEmail: string
): boolean;
export function canDeleteStore(input: {
  uid?: string | null;
  storeId?: string | null;
  decoded?: { email?: string; email_verified?: boolean } | null;
  superAdminEmail: string;
}): boolean;
export function selectPendingInviteForEmail<T extends Record<string, unknown>>(
  invites: T[],
  email: string,
  nowMs?: number
): T | null;
export function generateInviteToken(): string;
export function estimateDocumentBytes(
  collectionPath: string,
  docId: string,
  data: Record<string, unknown>
): number;

export function summarizeAdminMetrics(input: {
  stores?: Array<Record<string, unknown>>;
  membersByStore?: Record<string, Array<Record<string, unknown>>>;
  profiles?: Array<Record<string, unknown>>;
  invites?: Array<Record<string, unknown>>;
  logos?: Array<Record<string, unknown>>;
  logoChunksByStore?: Record<string, Array<Record<string, unknown>>>;
  collectionDocs?: Record<string, Array<Record<string, unknown>>>;
  nowMs?: number;
}): {
  generatedAt: string;
  totals: {
    registeredStores: number;
    totalSystemUsers: number;
    activeUsers24h: number;
    activeUsers7d: number;
    totalDocuments: number;
    totalEstimatedBytes: number;
    freeTierLimitBytes: number;
    freeTierUsagePercent: number;
    pendingInvitesCount: number;
  };
  stores: Array<Record<string, unknown>>;
  recentLogins: Array<Record<string, unknown>>;
};
