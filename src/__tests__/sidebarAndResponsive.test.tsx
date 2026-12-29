import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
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

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn(),
  doc: vi.fn(),
  getDocs: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  addDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  writeBatch: vi.fn(),
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

const RAW_CSS = fs.readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');

describe('Sidebar collapse and mobile drawer responsiveness', () => {
  afterEach(() => {
    cleanup();
  });

  it('collapses and expands the desktop sidebar cleanly', () => {
    const { container } = render(<App />);

    const shell = container.querySelector('.app-shell')!;
    expect(shell.classList.contains('sidebar-collapsed')).toBe(false);
    expect(container.querySelector('#btn-sidebar-expand')).toBeNull();

    // Collapse desktop sidebar
    fireEvent.click(container.querySelector('#btn-sidebar-collapse')!);
    expect(shell.classList.contains('sidebar-collapsed')).toBe(true);

    // Topbar expand button now appears and restores the sidebar
    const expandBtn = container.querySelector('#btn-sidebar-expand');
    expect(expandBtn).not.toBeNull();
    fireEvent.click(expandBtn!);
    expect(shell.classList.contains('sidebar-collapsed')).toBe(false);
    expect(container.querySelector('#btn-sidebar-expand')).toBeNull();
  });

  it('opens and closes the mobile drawer via menu button, close button, overlay, Escape, and nav click', () => {
    const { container } = render(<App />);

    const sidebar = container.querySelector('aside.sidebar')!;
    const overlay = container.querySelector('.sidebar-overlay')!;
    const openBtn = container.querySelector('#btn-mobile-menu')!;
    const closeBtn = container.querySelector('#btn-mobile-close')!;

    expect(sidebar.classList.contains('open')).toBe(false);

    // Open and close with X button
    fireEvent.click(openBtn);
    expect(sidebar.classList.contains('open')).toBe(true);
    expect(overlay.classList.contains('open')).toBe(true);

    fireEvent.click(closeBtn);
    expect(sidebar.classList.contains('open')).toBe(false);

    // Open and close via overlay click
    fireEvent.click(openBtn);
    expect(sidebar.classList.contains('open')).toBe(true);
    fireEvent.click(overlay);
    expect(sidebar.classList.contains('open')).toBe(false);

    // Open and close via Escape key
    fireEvent.click(openBtn);
    expect(sidebar.classList.contains('open')).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(sidebar.classList.contains('open')).toBe(false);

    // Open and navigate to Cash Flow -> closes drawer automatically
    fireEvent.click(openBtn);
    expect(sidebar.classList.contains('open')).toBe(true);
    fireEvent.click(container.querySelector('#nav-caja')!);
    expect(sidebar.classList.contains('open')).toBe(false);
  });

  it('defines responsive mobile breakpoints and hides desktop-only toggles on mobile', () => {
    expect(RAW_CSS).toMatch(/@media\s*\(max-width:\s*960px\)/);
    expect(RAW_CSS).toMatch(/@media\s*\(max-width:\s*640px\)/);
    expect(RAW_CSS).toMatch(/\.desktop-only\s*\{\s*display:\s*none\s*!important;/);
    expect(RAW_CSS).toMatch(/\.app-shell\.sidebar-collapsed\s*\{[^}]*grid-template-columns:\s*0px/);
  });
});
