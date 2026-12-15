'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { setLogo, type LogoKind } from '@/lib/branding-store';
import { sniffUpload } from '@/lib/upload-types';

async function requireManager() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin' && user.role !== 'manager') {
    throw new Error('You do not have permission to change branding.');
  }
  return user;
}

export interface LogoUploadState {
  error?: string;
  success?: string;
}

const MAX_BYTES = 3_000_000; // 3 MB
const KINDS: LogoKind[] = ['full', 'icon', 'estimate'];

function parseKind(v: FormDataEntryValue | null): LogoKind | null {
  return typeof v === 'string' && (KINDS as string[]).includes(v) ? (v as LogoKind) : null;
}

/** Refresh everywhere a logo appears: sidebar (all pages), quote PDFs, settings. */
function revalidateBranding() {
  revalidatePath('/', 'layout');
}

export async function uploadLogoAction(
  _prev: LogoUploadState,
  formData: FormData
): Promise<LogoUploadState> {
  await requireManager();

  const kind = parseKind(formData.get('kind'));
  if (!kind) return { error: 'Unknown logo type.' };

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Choose an image to upload.' };
  }
  if (file.size > MAX_BYTES) {
    return { error: 'Image must be under 3 MB.' };
  }

  // The type comes from the bytes, not the browser's guess. SVG has no
  // signature to sniff, so it is taken by name, and only when it is a plain
  // drawing: no script, no event handlers, no foreign content, nothing fetched.
  const buf = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffUpload(buf, file.name || '');
  let mime: string;
  if (sniffed && sniffed.mime.startsWith('image/')) {
    mime = sniffed.mime;
  } else if (/\.svg$/i.test(file.name || '') && isPlainSvg(buf)) {
    mime = 'image/svg+xml';
  } else {
    return { error: 'That file is not an image this app can use (PNG, JPG, WebP, GIF, or a plain SVG).' };
  }
  const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;

  await setLogo(kind, dataUrl);
  revalidateBranding();
  return { success: 'Logo updated.' };
}

/** True for an SVG that is only a drawing. */
function isPlainSvg(buf: Buffer): boolean {
  if (buf.length > 3_000_000) return false;
  const text = buf.toString('utf8');
  if (!/<svg[\s>]/i.test(text.slice(0, 2000))) return false;
  return !/<script|<foreignObject|<iframe|<embed|<object|\son[a-z]+\s*=|javascript:|<!ENTITY|<use[^>]+href\s*=\s*["']?\s*(https?:|\/\/)/i.test(
    text
  );
}

/** Clear an uploaded logo so it reverts to its default/fallback. */
export async function resetLogoAction(kind: LogoKind): Promise<void> {
  await requireManager();
  await setLogo(kind, null);
  revalidateBranding();
}
