import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import {
  FIRESTORE_FREE_TIER_BYTES,
  estimateDocumentBytes,
  generateInviteToken,
  isAssignableRole,
  isStoreAdminRole,
  isSuperAdminDecoded,
  isValidEmail,
  summarizeAdminMetrics,
} from '../../server/accessControl.js';
import { AdminDashboardView } from '../components/AdminDashboardView';
import { type AdminMetricsSummary } from '../types';

describe('Server RBAC helpers and Super Admin metrics aggregator', () => {
  it('enforces verified email matching for Super Admin detection', () => {
    expect(
      isSuperAdminDecoded({ email: 'Admin@Example.com', email_verified: true }, 'admin@example.com')
    ).toBe(true);
    expect(
      isSuperAdminDecoded({ email: 'admin@example.com', email_verified: false }, 'admin@example.com')
    ).toBe(false);
    expect(
      isSuperAdminDecoded({ email: 'other@example.com', email_verified: true }, 'admin@example.com')
    ).toBe(false);
    expect(isSuperAdminDecoded({ email: 'admin@example.com', email_verified: true }, '')).toBe(false);
  });

  it('validates assignable roles (including co_owner), owner-level admin roles, emails, and invite tokens', () => {
    expect(isAssignableRole('co_owner')).toBe(true);
    expect(isAssignableRole('partner')).toBe(true);
    expect(isAssignableRole('viewer')).toBe(true);
    expect(isAssignableRole('owner')).toBe(false);
    expect(isAssignableRole('admin')).toBe(false);

    expect(isStoreAdminRole('owner')).toBe(true);
    expect(isStoreAdminRole('co_owner')).toBe(true);
    expect(isStoreAdminRole('partner')).toBe(false);
    expect(isStoreAdminRole('viewer')).toBe(false);

    expect(isValidEmail('partner@gmail.com')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);

    const t1 = generateInviteToken();
    const t2 = generateInviteToken();
    expect(t1).toMatch(/^[a-f0-9]{48}$/);
    expect(t1).not.toBe(t2);
  });

  it('computes per-store system users (excluding employees), last logins, and free-tier storage share', () => {
    const nowMs = Date.parse('2026-12-29T00:00:00.000Z');
    const summary = summarizeAdminMetrics({
      nowMs,
      stores: [
        {
          id: 'owner-1',
          ownerId: 'owner-1',
          storeName: 'Abarrotes La Esperanza',
          timezone: 'America/Mexico_City',
          createdAt: '2026-12-01T10:00:00.000Z',
        },
        {
          id: 'owner-2',
          ownerId: 'owner-2',
          storeName: 'Ferretería Central',
          timezone: 'America/Monterrey',
          createdAt: '2026-12-10T10:00:00.000Z',
        },
      ],
      membersByStore: {
        'owner-1': [
          {
            uid: 'owner-1',
            email: 'dad@example.com',
            displayName: 'Dad',
            role: 'owner',
            lastLoginAt: '2026-12-28T20:00:00.000Z',
          },
          {
            uid: 'co-owner-1',
            email: 'son@example.com',
            displayName: 'Son',
            role: 'co_owner',
            lastLoginAt: '2026-12-28T23:00:00.000Z',
          },
          {
            uid: 'partner-1',
            email: 'partner@example.com',
            displayName: 'Partner',
            role: 'partner',
            lastLoginAt: '2026-12-28T22:00:00.000Z',
          },
          {
            uid: 'viewer-1',
            email: 'accountant@example.com',
            displayName: 'Accountant',
            role: 'viewer',
            lastLoginAt: '2026-12-20T12:00:00.000Z',
          },
        ],
        'owner-2': [
          {
            uid: 'owner-2',
            email: 'second@example.com',
            displayName: 'Second Owner',
            role: 'owner',
            lastLoginAt: '2026-12-25T15:00:00.000Z',
          },
        ],
      },
      invites: [
        {
          id: 'tok-pending',
          storeId: 'owner-1',
          email: 'newviewer@example.com',
          role: 'viewer',
          status: 'pending',
          expiresAt: '2027-01-04T00:00:00.000Z',
        },
      ],
      logos: [
        {
          id: 'owner-1',
          ownerId: 'owner-1',
          mimeType: 'image/png',
          sizeBytes: 120_000,
          dataUrl: 'data:image/png;base64,' + 'A'.repeat(10_000),
        },
      ],
      collectionDocs: {
        transactions: [
          { id: 'tx-1', ownerId: 'owner-1', description: 'Counter sales', amount: 500 },
        ],
        employees: [
          // Payroll employees must NOT be counted as system users
          { id: 'emp-1', ownerId: 'owner-1', name: 'Cashier 1' },
          { id: 'emp-2', ownerId: 'owner-1', name: 'Cashier 2' },
        ],
      },
    });

    expect(summary.totals.registeredStores).toBe(2);
    expect(summary.totals.totalSystemUsers).toBe(5);
    expect(summary.totals.activeUsers24h).toBe(3);
    expect(summary.totals.activeUsers7d).toBe(4);
    expect(summary.totals.pendingInvitesCount).toBe(1);
    expect(summary.totals.freeTierLimitBytes).toBe(FIRESTORE_FREE_TIER_BYTES);
    expect(summary.totals.totalEstimatedBytes).toBeGreaterThan(10_000);
    expect(estimateDocumentBytes('transactions', 'tx-1', { amount: 100 })).toBeGreaterThan(50);

    const store1 = summary.stores.find((s) => s.storeId === 'owner-1') as {
      systemUserCount: number;
      roleCounts: { owner: number; co_owner: number; partner: number; viewer: number };
      lastLoginAt: string;
      logoSizeBytes: number;
    };
    expect(store1.systemUserCount).toBe(4); // 4 system users, NOT 6 (excludes 2 employees)
    expect(store1.roleCounts.co_owner).toBe(1);
    expect(store1.lastLoginAt).toBe('2026-12-28T23:00:00.000Z');
    expect(store1.logoSizeBytes).toBe(120_000);
  });
});

describe('AdminDashboardView rendering', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders platform store metrics, system user counts, and free-tier storage watch', () => {
    const sampleMetrics: AdminMetricsSummary = {
      generatedAt: '2026-12-29T00:00:00.000Z',
      totals: {
        registeredStores: 2,
        totalSystemUsers: 5,
        activeUsers24h: 3,
        activeUsers7d: 4,
        totalDocuments: 48,
        totalEstimatedBytes: 256_000,
        freeTierLimitBytes: FIRESTORE_FREE_TIER_BYTES,
        freeTierUsagePercent: 0.0238,
        pendingInvitesCount: 1,
      },
      stores: [
        {
          storeId: 'owner-1',
          storeName: 'Abarrotes La Esperanza',
          ownerEmail: 'dad@example.com',
          ownerName: 'Dad',
          timezone: 'America/Mexico_City',
          createdAt: '2026-12-01T10:00:00.000Z',
          lastLoginAt: '2026-12-28T23:00:00.000Z',
          systemUserCount: 4,
          roleCounts: { owner: 1, co_owner: 1, partner: 1, viewer: 1 },
          totalDocuments: 40,
          docCounts: {
            transactions: 20,
            accounts: 4,
            contacts: 6,
            documents: 2,
            products: 4,
            employees: 2,
            payroll: 1,
            logoDocs: 1,
          },
          estimatedBytes: 240_000,
          freeTierPercent: 0.0224,
          logoSizeBytes: 120_000,
          syntheticCount: 0,
          pendingInvitesCount: 1,
          members: [],
        },
      ],
      recentLogins: [
        {
          uid: 'co-owner-1',
          email: 'son@example.com',
          displayName: 'Store Co-Owner',
          storeId: 'owner-1',
          storeName: 'Abarrotes La Esperanza',
          role: 'co_owner',
          lastLoginAt: '2026-12-28T23:00:00.000Z',
        },
      ],
    };

    render(
      <AdminDashboardView
        lang="en"
        timezone="America/Mexico_City"
        metrics={sampleMetrics}
        loading={false}
        error={null}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByTestId('admin-kpi-stores').textContent).toBe('2');
    expect(screen.getByTestId('admin-kpi-users').textContent).toBe('5');
    expect(screen.getByTestId('admin-kpi-storage').textContent).toContain('KB');
    expect(screen.getAllByText(/Abarrotes La Esperanza/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Store Co-Owner/)).toBeTruthy();
  });
});
