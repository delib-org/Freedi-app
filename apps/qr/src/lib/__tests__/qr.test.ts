import { normalizeInput, qrPngDataUrl, qrSvg } from '../qr';

describe('normalizeInput', () => {
	it('returns null for empty or whitespace', () => {
		expect(normalizeInput('')).toBeNull();
		expect(normalizeInput('   ')).toBeNull();
	});

	it('trims and keeps full links as typed', () => {
		expect(normalizeInput('  https://wizcol.com/a?b=1 ')).toBe('https://wizcol.com/a?b=1');
		expect(normalizeInput('mailto:a@b.com')).toBe('mailto:a@b.com');
	});

	it('adds https:// to bare domains', () => {
		expect(normalizeInput('wizcol.com')).toBe('https://wizcol.com');
		expect(normalizeInput('www.example.com/path?x=1')).toBe('https://www.example.com/path?x=1');
	});

	it('adds https:// to host:port style input', () => {
		expect(normalizeInput('example.com:8080/x')).toBe('https://example.com:8080/x');
	});

	it('leaves plain text alone', () => {
		expect(normalizeInput('hello world')).toBe('hello world');
	});
});

describe('qr rendering', () => {
	it('renders an svg', async () => {
		expect(await qrSvg('https://wizcol.com')).toContain('<svg');
	});

	it('renders a png data url', async () => {
		expect(await qrPngDataUrl('https://wizcol.com')).toMatch(/^data:image\/png;base64,/);
	});

	it('rejects text too long for a QR code', async () => {
		await expect(qrSvg('x'.repeat(5000))).rejects.toBeDefined();
	});
});
