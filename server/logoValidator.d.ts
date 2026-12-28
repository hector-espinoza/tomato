export declare const MAX_LOGO_BYTES: number;
export declare const ALLOWED_IMAGE_MIME_TYPES: Set<string>;

export type LogoValidationResult =
  | {
      ok: true;
      mimeType: string;
      sizeBytes: number;
      dataUrl: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export declare function detectImageMimeFromBytes(buf: Buffer): string | null;
export declare function validateStoreLogoBuffer(
  buf: Buffer,
  declaredContentType?: string
): LogoValidationResult;
