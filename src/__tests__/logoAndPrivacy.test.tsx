import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MAX_LOGO_BYTES, validateStoreLogoBuffer } from '../../server/logoValidator.js';
import { MASKED_AMOUNT } from '../utils/format';
import App from '../App';

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null })),
  GoogleAuthProvider: vi.fn(),
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: null) => void) => {
    cb(null);
    return () => {};
  }),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn(),
  doc: vi.fn(),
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

describe('Server-side store logo validator', () => {
  it('accepts valid PNG, JPEG, WebP, and GIF buffers within the 200 KB limit', () => {
    const pngBuf = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const jpegBuf = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const gifBuf = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00', 'binary');
    const webpBuf = Buffer.from('RIFF\x24\x00\x00\x00WEBPxxxx', 'binary');

    const rPng = validateStoreLogoBuffer(pngBuf, 'image/png');
    expect(rPng).toMatchObject({ ok: true, mimeType: 'image/png' });
    if (rPng.ok) {
      expect(rPng.dataUrl).toMatch(/^data:image\/png;base64,/);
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

  it('rejects empty payloads (400) and files larger than 200 KB (413)', () => {
    expect(validateStoreLogoBuffer(Buffer.alloc(0), 'image/png')).toMatchObject({
      ok: false,
      status: 400,
    });

    const oversized = Buffer.alloc(MAX_LOGO_BYTES + 1, 0);
    oversized[0] = 0x89;
    oversized[1] = 0x50;
    oversized[2] = 0x4e;
    oversized[3] = 0x47;
    oversized[4] = 0x0d;
    oversized[5] = 0x0a;
    oversized[6] = 0x1a;
    oversized[7] = 0x0a;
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

    const pngBytesAsJpeg = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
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

    // Amounts visible initially on Overview
    expect(container.textContent).toContain('$');
    expect(container.textContent).not.toContain(MASKED_AMOUNT);

    // Toggle hide ON
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain(MASKED_AMOUNT);
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toBe(MASKED_AMOUNT);

    // Navigate to Cash Flow and Reports: amounts stay masked
    fireEvent.click(container.querySelector('#nav-caja')!);
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toBe(MASKED_AMOUNT);

    fireEvent.click(container.querySelector('#nav-reportes')!);
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toBe(MASKED_AMOUNT);

    // Toggle hide OFF -> amounts visible again
    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelectorAll('.kpi-value')[0].textContent).toContain('$');
    expect(container.querySelectorAll('.kpi-value')[0].textContent).not.toBe(MASKED_AMOUNT);
  });

  it('shows inline validation error in Profile when selecting an invalid or oversized logo file', () => {
    const { container } = render(<App />);

    fireEvent.click(container.querySelector('#nav-perfil')!);
    const fileInput = container.querySelector('#input-store-logo') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    // Non-image file rejected
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole('alert').textContent).toMatch(/PNG, JPEG, WebP, or GIF/i);

    // Oversized PNG (> 200 KB) rejected
    const bigPng = new File([new Uint8Array(MAX_LOGO_BYTES + 10)], 'huge.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [bigPng] } });
    expect(screen.getByRole('alert').textContent).toMatch(/200 KB/i);
  });
});
