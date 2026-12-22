/**
 * Soap bubbles drawn on a canvas for the last stretch of a turn.
 *
 * Each film is painted once into a small offscreen canvas: a thin-film ring
 * of brown, amber and blue (a conic sweep masked to the rim, where a real
 * bubble shows its colours), a faint body, a bright window highlight and a
 * small reflected glint. Frames then only scale, rotate and place those
 * sprites, which is cheap enough for an old phone.
 */

import { FILM_COUNT, createField, drawX, stepField, type Field } from '../logic/bubbleField';

const SPRITE_PX = 192;
const FADE_MS = 1600;

/** The film colours, read from the design tokens so the CSS stays the one source. */
function filmColors(): string[] {
	const style = getComputedStyle(document.documentElement);
	const read = (name: string): string => style.getPropertyValue(name).trim();

	return [
		read('--bubble-blue'),
		read('--bubble-amber'),
		read('--bubble-brown'),
		read('--bubble-teal'),
		read('--bubble-deep-blue'),
	];
}

function withAlpha(color: string, alpha: number): string {
	// Tokens are #rrggbb; anything else is passed through unchanged.
	const match = /^#([0-9a-f]{6})$/i.exec(color);

	if (!match) return color;
	const n = parseInt(match[1], 16);

	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function paintFilm(index: number, colors: string[]): HTMLCanvasElement {
	const sprite = document.createElement('canvas');

	sprite.width = SPRITE_PX;
	sprite.height = SPRITE_PX;
	const ctx = sprite.getContext('2d');

	if (!ctx) return sprite;
	const c = SPRITE_PX / 2;
	const r = c - 2;

	// 1. Thin-film colours: a conic sweep, each film starting at another colour.
	const film = document.createElement('canvas');

	film.width = SPRITE_PX;
	film.height = SPRITE_PX;
	const fctx = film.getContext('2d');

	if (fctx && 'createConicGradient' in fctx) {
		const sweep = fctx.createConicGradient((index * Math.PI) / 2, c, c);
		const order = colors
			.slice(index % colors.length)
			.concat(colors.slice(0, index % colors.length));

		order.forEach((color, i) => sweep.addColorStop(i / order.length, withAlpha(color, 0.9)));
		sweep.addColorStop(1, withAlpha(order[0], 0.9));
		fctx.fillStyle = sweep;
		fctx.fillRect(0, 0, SPRITE_PX, SPRITE_PX);

		// Keep the colour on the rim; a bubble's middle is nearly clear.
		const rim = fctx.createRadialGradient(c, c, r * 0.35, c, c, r);

		rim.addColorStop(0, 'rgba(0,0,0,0)');
		rim.addColorStop(0.62, 'rgba(0,0,0,0.12)');
		rim.addColorStop(0.9, 'rgba(0,0,0,0.75)');
		rim.addColorStop(1, 'rgba(0,0,0,0.95)');
		fctx.globalCompositeOperation = 'destination-in';
		fctx.fillStyle = rim;
		fctx.beginPath();
		fctx.arc(c, c, r, 0, Math.PI * 2);
		fctx.fill();
	}

	// 2. A faint body so the bubble reads against dark glass.
	const body = ctx.createRadialGradient(c * 0.8, c * 0.75, r * 0.1, c, c, r);

	body.addColorStop(0, 'rgba(255,255,255,0.04)');
	body.addColorStop(0.8, withAlpha(colors[0], 0.06));
	body.addColorStop(1, withAlpha(colors[0], 0.18));
	ctx.fillStyle = body;
	ctx.beginPath();
	ctx.arc(c, c, r, 0, Math.PI * 2);
	ctx.fill();
	ctx.drawImage(film, 0, 0);

	// 3. Thin bright rim.
	ctx.strokeStyle = 'rgba(255,255,255,0.28)';
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.arc(c, c, r - 0.75, 0, Math.PI * 2);
	ctx.stroke();

	// 4. The window highlight, upper left, and a soft glint lower right.
	ctx.save();
	ctx.translate(c - r * 0.38, c - r * 0.42);
	ctx.rotate(-Math.PI / 5);
	const shine = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.3);

	shine.addColorStop(0, 'rgba(255,255,255,0.85)');
	shine.addColorStop(0.4, 'rgba(255,255,255,0.35)');
	shine.addColorStop(1, 'rgba(255,255,255,0)');
	ctx.fillStyle = shine;
	ctx.scale(1, 0.55);
	ctx.beginPath();
	ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	const glint = ctx.createRadialGradient(
		c + r * 0.45,
		c + r * 0.5,
		0,
		c + r * 0.45,
		c + r * 0.5,
		r * 0.16,
	);

	glint.addColorStop(0, 'rgba(255,255,255,0.45)');
	glint.addColorStop(1, 'rgba(255,255,255,0)');
	ctx.fillStyle = glint;
	ctx.beginPath();
	ctx.arc(c + r * 0.45, c + r * 0.5, r * 0.16, 0, Math.PI * 2);
	ctx.fill();

	return sprite;
}

export interface Bubbles {
	canvas: HTMLCanvasElement;
	/** Shows or hides the bubbles; showing twice is harmless. */
	setVisible(visible: boolean): void;
}

export function createBubbles(): Bubbles {
	const canvas = document.createElement('canvas');

	canvas.className = 'timer__bubbles';
	canvas.setAttribute('aria-hidden', 'true');
	const ctx = canvas.getContext('2d');
	const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
	let sprites: HTMLCanvasElement[] = [];
	let field: Field | null = null;
	let frame = 0;
	let last = 0;
	let visible = false;
	let opacity = 0;
	let fadeFrom = 0;
	let fadeStart = 0;

	const resize = (): void => {
		const ratio = Math.min(window.devicePixelRatio || 1, 2);
		const { clientWidth: w, clientHeight: h } = canvas;

		canvas.width = Math.round(w * ratio);
		canvas.height = Math.round(h * ratio);
		ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
		if (field && (Math.abs(field.width - w) > 1 || Math.abs(field.height - h) > 1)) {
			field = createField(w, h, Math.random);
		}
	};

	const draw = (): void => {
		if (!ctx || !field) return;
		ctx.clearRect(0, 0, field.width, field.height);
		for (const bubble of field.bubbles) {
			const sprite = sprites[bubble.film];
			const size = bubble.radius * 2;
			// A soap film breathes a little as it rises.
			const squash = 1 + Math.sin(bubble.phase * 1.7) * 0.035;

			ctx.save();
			ctx.globalAlpha = opacity * bubble.born;
			ctx.translate(drawX(bubble), bubble.y);
			ctx.rotate(bubble.angle);
			ctx.scale(squash, 2 - squash);
			ctx.drawImage(sprite, -bubble.radius, -bubble.radius, size, size);
			ctx.restore();
		}
	};

	const loop = (time: number): void => {
		const dt = last ? (time - last) / 1000 : 0;

		last = time;
		const t = Math.min(1, (time - fadeStart) / FADE_MS);

		opacity = fadeFrom + ((visible ? 1 : 0) - fadeFrom) * t;
		if (field && !reducedMotion) stepField(field, dt, Math.random);
		draw();
		if (visible || opacity > 0) frame = requestAnimationFrame(loop);
		else canvas.hidden = true;
	};

	window.addEventListener('resize', () => {
		if (visible) resize();
	});

	return {
		canvas,
		setVisible(next) {
			if (next === visible) return;
			visible = next;
			fadeFrom = opacity;
			fadeStart = performance.now();
			if (!next) return;

			canvas.hidden = false;
			if (sprites.length === 0) {
				const colors = filmColors();

				sprites = Array.from({ length: FILM_COUNT }, (_, i) => paintFilm(i, colors));
			}
			resize();
			field ??= createField(canvas.clientWidth, canvas.clientHeight, Math.random);
			cancelAnimationFrame(frame);
			last = 0;
			frame = requestAnimationFrame(loop);
		},
	};
}
