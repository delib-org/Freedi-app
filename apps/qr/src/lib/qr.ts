import QRCode from 'qrcode';

const QR_MARGIN_MODULES = 2;
const PNG_DOWNLOAD_WIDTH_PX = 1024;
const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;
const BARE_DOMAIN_PATTERN = /^[^\s/]+\.[^\s/.]{2,}(?:[/?#]\S*)?$/;

/**
 * What to encode for what the user typed.
 * - empty or whitespace → null (no QR)
 * - already has a scheme (https:, mailto:, WIFI: …) → as typed
 * - looks like a bare domain ("example.com/x") → https:// is added
 * - anything else → as typed (plain text is a valid QR payload)
 */
export function normalizeInput(raw: string): string | null {
	const text = raw.trim();

	if (!text) return null;
	if (SCHEME_PATTERN.test(text) && !/^[^\s/]+:\d+(?:[/?#]\S*)?$/.test(text)) return text;
	if (BARE_DOMAIN_PATTERN.test(text)) return `https://${text}`;

	return text;
}

/** Crisp, scalable QR as an SVG string. Throws when the text is too long for a QR. */
export function qrSvg(text: string): Promise<string> {
	return QRCode.toString(text, { type: 'svg', margin: QR_MARGIN_MODULES });
}

/** High-resolution PNG data URL for download / copy. */
export function qrPngDataUrl(text: string): Promise<string> {
	return QRCode.toDataURL(text, { width: PNG_DOWNLOAD_WIDTH_PX, margin: QR_MARGIN_MODULES });
}
