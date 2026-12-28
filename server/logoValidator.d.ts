export declare const MAX_LOGO_BYTES: number;
export declare const LOGO_CHUNK_CHARS: number;
export declare const ALLOWED_IMAGE_MIME_TYPES: Set<string>;

export type LogoValidationResult =
  | {
      ok: true;
      mimeType: string;
      sizeBytes: number;
      base64: string;
      dataUrl: string;
      chunks: string[];
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export declare function splitBase64Chunks(base64Str: string, chunkSize?: number): string[];
export declare function detectImageMimeFromBytes(buf: Buffer): string | null;
export declare function validateStoreLogoBuffer(
  buf: Buffer,
  declaredContentType?: string
): LogoValidationResult;
