import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../App';

vi.mock('firebase/auth', () => {
  const mockUser = { uid: 'test-owner', displayName: 'Test Owner', email: 'owner@example.com' };
  return {
    getAuth: vi.fn(() => ({ currentUser: mockUser })),
    GoogleAuthProvider: vi.fn(),
    onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: typeof mockUser) => void) => {
      cb(mockUser);
      return () => {};
    }),
    signInWithPopup: vi.fn(),
    signInWithRedirect: vi.fn(() => Promise.resolve()),
    getRedirectResult: vi.fn(() => Promise.resolve(null)),
    signOut: vi.fn(),
  };
});

vi.mock('firebase/firestore', () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const sampleDate = `${y}-${m}-10`;
  return {
    getFirestore: vi.fn(() => ({})),
    collection: vi.fn((_db: unknown, name: string) => ({ _col: name })),
    doc: vi.fn((_db: unknown, name: string, id: string) => ({ _col: name, _id: id })),
    getDocs: vi.fn(),
    query: vi.fn((colRef: unknown) => colRef),
    where: vi.fn(),
    onSnapshot: vi.fn((ref: { _col?: string } | undefined, cb: (snap: unknown) => void) => {
      if (ref?._col === 'transactions') {
        cb({
          docs: [
            {
              id: 'tx-1',
              data: () => ({
                ownerId: 'test-owner',
                type: 'income',
                date: sampleDate,
                amount: 1250,
                category: 'Ventas mostrador',
                paymentMethod: 'efectivo',
                description: 'Daily counter sales',
                createdAt: `${sampleDate}T12:00:00.000Z`,
              }),
            },
          ],
        });
      }
      return () => {};
    }),
    addDoc: vi.fn(),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),
    writeBatch: vi.fn(),
  };
});

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

const CSS_PATH = path.resolve(process.cwd(), 'src/styles.css');
const RAW_CSS = fs.readFileSync(CSS_PATH, 'utf8');

function extractRootFontSizePx(mode: 'small' | 'normal' | 'large' | 'xlarge'): number {
  const regex = new RegExp(`html\\[data-font-size='${mode}'\\]\\s*\\{[^}]*font-size:\\s*(\\d+(?:\\.\\d+)?)px`, 'm');
  const match = RAW_CSS.match(regex);
  if (!match) {
    throw new Error(`Missing CSS root font-size rule for data-font-size='${mode}'`);
  }
  return Number(match[1]);
}

describe('Profile font size controls and webapp rendering', () => {
  beforeEach(() => {
    delete document.documentElement.dataset.fontSize;
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    cleanup();
  });

  it('defines strictly increasing root CSS font sizes from small to xlarge', () => {
    const small = extractRootFontSizePx('small');
    const normal = extractRootFontSizePx('normal');
    const large = extractRootFontSizePx('large');
    const xlarge = extractRootFontSizePx('xlarge');

    expect(small).toBeLessThan(normal);
    expect(normal).toBeLessThan(large);
    expect(large).toBeLessThan(xlarge);
    expect(RAW_CSS).toMatch(/body\s*\{[^}]*font-size:\s*1rem/m);
  });

  it('increases and decreases font size from Profile & Settings and renders all views cleanly', () => {
    const { container } = render(<App />);

    // Default font size is applied to the root HTML element on mount
    expect(document.documentElement.dataset.fontSize).toBe('normal');
    expect(screen.getByRole('heading', { level: 1, name: 'Store Overview' })).toBeTruthy();

    // Navigate to Profile & Settings
    fireEvent.click(container.querySelector('#nav-perfil')!);
    expect(screen.getByRole('heading', { level: 1, name: 'Profile & Settings' })).toBeTruthy();

    const decreaseBtn = container.querySelector('#btn-font-decrease') as HTMLButtonElement;
    const increaseBtn = container.querySelector('#btn-font-increase') as HTMLButtonElement;
    const preview = screen.getByTestId('font-size-preview');

    expect(decreaseBtn.disabled).toBe(false);
    expect(increaseBtn.disabled).toBe(false);
    expect(preview.textContent).toContain('Normal');

    // Increase: normal -> large -> xlarge
    fireEvent.click(increaseBtn);
    expect(document.documentElement.dataset.fontSize).toBe('large');
    expect(preview.textContent).toContain('Large');
    expect(container.querySelector('#font-size-large')?.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(increaseBtn);
    expect(document.documentElement.dataset.fontSize).toBe('xlarge');
    expect(preview.textContent).toContain('Extra Large');
    expect(increaseBtn.disabled).toBe(true);
    expect(decreaseBtn.disabled).toBe(false);

    // Verify core webapp views render cleanly at xlarge font size
    fireEvent.click(container.querySelector('#nav-resumen')!);
    expect(document.documentElement.dataset.fontSize).toBe('xlarge');
    expect(screen.getByRole('heading', { level: 1, name: 'Store Overview' })).toBeTruthy();
    expect(container.querySelectorAll('.kpi-card').length).toBeGreaterThanOrEqual(4);

    fireEvent.click(container.querySelector('#nav-caja')!);
    expect(screen.getByRole('heading', { level: 1, name: 'Income & Expenses' })).toBeTruthy();
    expect(container.querySelectorAll('tbody tr').length).toBeGreaterThan(0);

    // Return to Profile and decrease: xlarge -> large -> normal -> small
    fireEvent.click(container.querySelector('#nav-perfil')!);
    const dec2 = container.querySelector('#btn-font-decrease') as HTMLButtonElement;
    const inc2 = container.querySelector('#btn-font-increase') as HTMLButtonElement;

    fireEvent.click(dec2);
    expect(document.documentElement.dataset.fontSize).toBe('large');

    fireEvent.click(dec2);
    expect(document.documentElement.dataset.fontSize).toBe('normal');

    fireEvent.click(dec2);
    expect(document.documentElement.dataset.fontSize).toBe('small');
    expect(dec2.disabled).toBe(true);
    expect(inc2.disabled).toBe(false);
    expect(screen.getByTestId('font-size-preview').textContent).toContain('Small');

    // Verify webapp still renders cleanly across views at small font size
    fireEvent.click(container.querySelector('#nav-reportes')!);
    expect(document.documentElement.dataset.fontSize).toBe('small');
    expect(screen.getByRole('heading', { level: 1, name: 'Monthly Summary & Reports' })).toBeTruthy();
    expect(container.querySelectorAll('.kpi-card').length).toBeGreaterThanOrEqual(4);
  });

  it('switches directly via font size preset buttons and reflects Spanish labels when language changes', () => {
    const { container } = render(<App />);

    fireEvent.click(container.querySelector('#nav-perfil')!);

    // Direct preset selection
    fireEvent.click(container.querySelector('#font-size-xlarge')!);
    expect(document.documentElement.dataset.fontSize).toBe('xlarge');

    fireEvent.click(container.querySelector('#font-size-small')!);
    expect(document.documentElement.dataset.fontSize).toBe('small');

    // Switch language to Spanish and verify font controls localize while preserving size
    const langSelect = container.querySelector('#profile-language') as HTMLSelectElement;
    fireEvent.change(langSelect, { target: { value: 'es' } });
    expect(document.documentElement.lang).toBe('es-MX');
    expect(document.documentElement.dataset.fontSize).toBe('small');
    expect(screen.getByTestId('font-size-preview').textContent).toContain('Pequeño');

    fireEvent.click(container.querySelector('#btn-font-increase')!);
    expect(document.documentElement.dataset.fontSize).toBe('normal');
    expect(screen.getByTestId('font-size-preview').textContent).toContain('Normal');
  });
});
