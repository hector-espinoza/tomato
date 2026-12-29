import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import App from '../App';

const mockState = vi.hoisted(() => ({
  signInWithPopup: vi.fn(() => Promise.resolve({ user: null })),
  currentUser: null as { uid: string; displayName: string; email: string } | null,
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({
    get currentUser() {
      return mockState.currentUser;
    },
  })),
  GoogleAuthProvider: class {
    setCustomParameters = vi.fn();
  },
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: typeof mockState.currentUser) => void) => {
    cb(mockState.currentUser);
    return () => {};
  }),
  signInWithPopup: mockState.signInWithPopup,
  signInWithRedirect: vi.fn(() => Promise.resolve()),
  getRedirectResult: vi.fn(() => Promise.resolve(null)),
  signOut: vi.fn(),
}));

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

describe('Hard login wall enforcement', () => {
  afterEach(() => {
    mockState.currentUser = null;
    mockState.signInWithPopup.mockClear();
    cleanup();
  });

  it('blocks all store UI and synthetic data when signed out and shows the login wall', () => {
    mockState.currentUser = null;
    const { container } = render(<App />);

    expect(container.querySelector('#login-wall')).not.toBeNull();
    expect(container.querySelector('#btn-login-wall-signin')).not.toBeNull();

    // Workspace chrome, KPIs, and Profile inputs must NOT be rendered before login
    expect(container.querySelector('.app-shell')).toBeNull();
    expect(container.querySelector('.sidebar')).toBeNull();
    expect(container.querySelector('.kpi-card')).toBeNull();
    expect(container.querySelector('#profile-store-name')).toBeNull();
  });

  it('switches login wall language between English and Spanish and triggers Google Sign-In', async () => {
    mockState.currentUser = null;
    const { container } = render(<App />);

    expect(container.textContent).toContain('Sign in with Google');
    fireEvent.click(container.querySelector('#login-lang-es')!);
    expect(container.textContent).toContain('Iniciar sesión con Google');

    await act(async () => {
      fireEvent.click(container.querySelector('#btn-login-wall-signin')!);
    });
    expect(mockState.signInWithPopup).toHaveBeenCalledTimes(1);
  });

  it('renders the full workspace once authenticated', () => {
    mockState.currentUser = {
      uid: 'owner-123',
      displayName: 'Store Owner',
      email: 'owner@example.com',
    };
    const { container } = render(<App />);

    expect(container.querySelector('#login-wall')).toBeNull();
    expect(container.querySelector('.app-shell')).not.toBeNull();
    expect(container.querySelector('.sidebar')).not.toBeNull();
  });
});
