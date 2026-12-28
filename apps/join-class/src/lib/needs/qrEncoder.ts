import m from 'mithril';
import { captureException } from '../sentry';

/**
 * The QR a group member shows. The encoder is a download of its own, asked for while students
 * wait and only in a game where they open the groups.
 */

/** Modules of white around the code, so a camera finds it on any card. */
const QUIET_ZONE = 4;

type QRCodeApi = typeof import('qrcode');

let encoder: Promise<QRCodeApi> | null = null;
const drawn = new Map<string, string>();
const drawing = new Set<string>();

export function loadQrEncoder(): Promise<QRCodeApi> {
	encoder ??= import('qrcode').then(
		(mod) => {
			const wrapped = mod as QRCodeApi & { default?: QRCodeApi };

			return wrapped.default ?? wrapped;
		},
		(error: unknown) => {
			// A weak network: the next screen that needs it asks again.
			encoder = null;
			throw error;
		},
	);

	return encoder;
}

async function draw(url: string): Promise<void> {
	drawing.add(url);
	try {
		const QRCode = await loadQrEncoder();
		const svg = await QRCode.toString(url, {
			type: 'svg',
			errorCorrectionLevel: 'M',
			margin: QUIET_ZONE,
			color: { dark: '#000000', light: '#ffffff' },
		});
		drawn.set(url, svg);
		m.redraw();
	} catch (error) {
		// The digits beside it are enough to get in.
		captureException(error, { operation: 'needs.groupQr' });
	} finally {
		drawing.delete(url);
	}
}

/** The code as SVG markup, or null while it is being drawn. */
export function qrOf(url: string): string | null {
	const svg = drawn.get(url);
	if (svg) return svg;
	if (!drawing.has(url)) void draw(url);

	return null;
}
