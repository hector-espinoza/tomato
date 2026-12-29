import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  LOGO_CHUNK_CHARS,
  MAX_LOGO_BYTES,
  validateStoreLogoBuffer,
} from '../../server/logoValidator.js';
import { MASKED_AMOUNT } from '../utils/format';
import { OverviewView } from '../components/OverviewView';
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

function makePngBuffer(sizeBytes: number): Buffer {
  const buf = Buffer.alloc(sizeBytes, 0x42);
  buf[0] = 0x89;
  buf[1] = 0x50;
  buf[2] = 0x4e;
  buf[3] = 0x47;
  buf[4] = 0x0d;
  buf[5] = 0x0a;
  buf[6] = 0x1a;
  buf[7] = 0x0a;
  return buf;
}

describe('Server-side store logo validator (1 MB limit + chunking)', () => {
  it('accepts valid PNG, JPEG, WebP, and GIF buffers within the 1 MB limit', () => {
    const pngBuf = makePngBuffer(24);
    const jpegBuf = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const gifBuf = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00', 'binary');
    const webpBuf = Buffer.from('RIFF\x24\x00\x00\x00WEBPxxxx', 'binary');

    const rPng = validateStoreLogoBuffer(pngBuf, 'image/png');
    expect(rPng).toMatchObject({ ok: true, mimeType: 'image/png' });
    if (rPng.ok) {
      expect(rPng.dataUrl).toMatch(/^data:image\/png;base64,/);
      expect(rPng.chunks.length).toBe(1);
    }

    expect(validateStoreLogoBuffer(jpegBuf, 'image/jpeg')).toMatchObject({
      ok: true,
      mimeType: 'image/jpeg',
    });
    expect(validateStoreLogoBuffer(gifBuf, 'image/gif')).toMatchObject({
      ok: true,
      mimeType: 'image/gif',
    });
    expect(validateStoreLogoBuffer(webpBuf, 'image/webp')).toMatchObject({
      ok: true,
      mimeType: 'image/webp',
    });
  });

  it('accepts a 900 KB PNG and splits base64 into Firestore-safe chunks that reassemble identically', () => {
    const largeValidPng = makePngBuffer(900 * 1024);
    const res = validateStoreLogoBuffer(largeValidPng, 'image/png');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.sizeBytes).toBe(900 * 1024);
      expect(res.chunks.length).toBe(2);
      for (const chunk of res.chunks) {
        expect(chunk.length).toBeLessThanOrEqual(LOGO_CHUNK_CHARS);
      }
      expect(res.chunks.join('')).toBe(res.base64);
    }
  });

  it('rejects empty payloads (400) and files larger than 1 MB (413)', () => {
    expect(MAX_LOGO_BYTES).toBe(1024 * 1024);
    expect(validateStoreLogoBuffer(Buffer.alloc(0), 'image/png')).toMatchObject({
      ok: false,
      status: 400,
    });

    const oversized = makePngBuffer(MAX_LOGO_BYTES + 1);
    expect(validateStoreLogoBuffer(oversized, 'image/png')).toMatchObject({
      ok: false,
      status: 413,
    });
  });

  it('rejects SVG, HTML/script files, and spoofed Content-Type headers (415)', () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(validateStoreLogoBuffer(svg, 'image/svg+xml')).toMatchObject({ ok: false, status: 415 });
    expect(validateStoreLogoBuffer(svg, 'image/png')).toMatchObject({ ok: false, status: 415 });

    const fakePng = Buffer.from('<!doctype html><html><body>not a png</body></html>');
    expect(validateStoreLogoBuffer(fakePng, 'image/png')).toMatchObject({ ok: false, status: 415 });

    const pngBytesAsJpeg = makePngBuffer(24);
    expect(validateStoreLogoBuffer(pngBytesAsJpeg, 'image/jpeg')).toMatchObject({
      ok: false,
      status: 415,
    });
  });
});

describe('Hide/show sensitive money values toggle and logo upload validation UI', () => {
  afterEach(() => {
    cleanup();
  });

  it('masks and restores all MXN currency values across views when toggling privacy mode', () => {
    const { container } = render(<App />);

    const toggleBtn = container.querySelector('#btn-toggle-amounts') as HTMLButtonElement;
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');

    expect(container.textContent).toContain('$');
    expect(container.textContent).not.toContain(MASKED_AMOUNT);

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain(MASKED_AMOUNT);
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toBe(MASKED_AMOUNT);

    fireEvent.click(container.querySelector('#nav-caja')!);
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toBe(MASKED_AMOUNT);

    fireEvent.click(container.querySelector('#nav-reportes')!);
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toBe(MASKED_AMOUNT);

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toContain('$');
    expect(container.querySelectorAll('.kpi-value')[0].textContent).not.toBe(MASKED_AMOUNT);
  });

  it('shows inline validation error in Profile when selecting an invalid or >1 MB logo file', () => {
    const { container } = render(<App />);

    fireEvent.click(container.querySelector('#nav-perfil')!);
    const fileInput = container.querySelector('#input-store-logo') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole('alert').textContent).toMatch(/PNG, JPEG, WebP, or GIF/i);

    const bigPng = new File([new Uint8Array(MAX_LOGO_BYTES + 10)], 'huge.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [bigPng] } });
    expect(screen.getByRole('alert').textContent).toMatch(/1 MB/i);
  });

  it('renders the static Store Brand Card in Overview when a store logo is loaded', () => {
    const onNavigate = vi.fn();
    const sampleLogo = 'data:image/png;base64,iVBORw0KGgo=';

    const { rerender } = render(
      <OverviewView
        lang="en"
        timezone="America/Mexico_City"
        hideAmounts={false}
        monthKey="2026-12"
        storeName="Abarrotes La Esperanza"
        storeLogoUrl={null}
        transactions={[]}
        accounts={[]}
        products={[]}
        payroll={[]}
        isDemoMode={false}
        hasAnyRealData={true}
        seeding={false}
        onSeedStore={() => {}}
        onNavigate={onNavigate}
        onQuickTransaction={() => {}}
      />
    );
    expect(screen.queryByTestId('overview-store-brand-card')).toBeNull();

    rerender(
      <OverviewView
        lang="en"
        timezone="America/Mexico_City"
        hideAmounts={false}
        monthKey="2026-12"
        storeName="Abarrotes La Esperanza"
        storeLogoUrl={sampleLogo}
        transactions={[]}
        accounts={[]}
        products={[]}
        payroll={[]}
        isDemoMode={false}
        hasAnyRealData={true}
        seeding={false}
        onSeedStore={() => {}}
        onNavigate={onNavigate}
        onQuickTransaction={() => {}}
      />
    );
    const card = screen.getByTestId('overview-store-brand-card');
    expect(card).not.toBeNull();
    const img = card.querySelector('img') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.getAttribute('src')).toBe(sampleLogo);
    expect(card.textContent).toContain('Abarrotes La Esperanza');
  });
});
