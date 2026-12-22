/**
 * A soft Tibetan singing-bowl gong, synthesised with Web Audio.
 *
 * Synthesised rather than shipped as a file: it works offline, weighs nothing
 * and carries no licence. A struck bowl is a low fundamental plus a few
 * INHARMONIC partials (not 2x, 3x: about 2.76x, 5.4x, 8.9x), each a pair of
 * slightly detuned sines so the tone slowly beats, the "wobble" of a real bowl.
 * Higher partials die sooner, so the strike is bright and the tail is warm.
 *
 * Browsers only start audio from a real gesture, so `unlockGong()` is called
 * on the Start tap and the gong itself plays later from the clock.
 */

interface Partial {
	ratio: number;
	gain: number;
	decaySeconds: number;
	beatHz: number;
}

const FUNDAMENTAL_HZ = 174;
const ATTACK_SECONDS = 0.025;
const HEADROOM = 0.32;
const TAIL_SECONDS = 9;

export const PARTIALS: readonly Partial[] = [
	{ ratio: 1, gain: 1, decaySeconds: 8, beatHz: 0.7 },
	{ ratio: 2.76, gain: 0.5, decaySeconds: 5.5, beatHz: 1.3 },
	{ ratio: 5.4, gain: 0.22, decaySeconds: 3, beatHz: 2.1 },
	{ ratio: 8.93, gain: 0.1, decaySeconds: 1.6, beatHz: 3.2 },
];

/** A volume slider is linear; ears are not. Squaring makes the low end usable. */
export function perceivedGain(volume: number): number {
	const v = Math.min(1, Math.max(0, volume));

	return v * v * HEADROOM;
}

interface AudioSessionLike {
	type: string;
}

let context: AudioContext | null = null;

function getContext(): AudioContext | null {
	if (typeof window === 'undefined') return null;
	try {
		const Ctor =
			window.AudioContext ??
			(window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

		if (!Ctor) return null;
		context ??= new Ctor();

		return context;
	} catch {
		return null;
	}
}

/** Call from a tap. Also asks iOS to play through the silent switch. */
export function unlockGong(): void {
	const session = (navigator as { audioSession?: AudioSessionLike }).audioSession;

	if (session) {
		try {
			session.type = 'playback';
		} catch {
			// Older Safari: the silent switch may still mute the gong.
		}
	}

	const ctx = getContext();

	if (!ctx) return;
	if (ctx.state === 'suspended') void ctx.resume();

	// iOS keeps a context locked until something actually plays inside the gesture.
	const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
	const source = ctx.createBufferSource();

	source.buffer = silent;
	source.connect(ctx.destination);
	source.start();
}

function strikeNoise(ctx: AudioContext, out: AudioNode, at: number): void {
	const length = Math.floor(ctx.sampleRate * 0.08);
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);

	for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);

	const source = ctx.createBufferSource();
	const filter = ctx.createBiquadFilter();
	const gain = ctx.createGain();

	source.buffer = buffer;
	filter.type = 'lowpass';
	filter.frequency.value = 900;
	gain.gain.value = 0.12;
	source.connect(filter).connect(gain).connect(out);
	source.start(at);
}

export function playGong(volume: number): void {
	const level = perceivedGain(volume);
	const ctx = getContext();

	if (!ctx || level <= 0) return;
	if (ctx.state === 'suspended') void ctx.resume();

	const now = ctx.currentTime + 0.02;
	const master = ctx.createGain();
	const soften = ctx.createBiquadFilter();

	soften.type = 'lowpass';
	soften.frequency.value = 3200;
	master.gain.value = level;
	soften.connect(master).connect(ctx.destination);

	for (const partial of PARTIALS) {
		for (const detune of [-partial.beatHz / 2, partial.beatHz / 2]) {
			const osc = ctx.createOscillator();
			const env = ctx.createGain();

			osc.type = 'sine';
			osc.frequency.value = FUNDAMENTAL_HZ * partial.ratio + detune;
			env.gain.setValueAtTime(0.0001, now);
			env.gain.exponentialRampToValueAtTime(partial.gain / 2, now + ATTACK_SECONDS);
			env.gain.exponentialRampToValueAtTime(0.0001, now + partial.decaySeconds);
			osc.connect(env).connect(soften);
			osc.start(now);
			osc.stop(now + partial.decaySeconds + 0.1);
		}
	}
	strikeNoise(ctx, soften, now);
	window.setTimeout(() => master.disconnect(), TAIL_SECONDS * 1000);
}

const BIP_HZ = 1046.5;
const BIP_SECONDS = 0.45;
/** Quieter than the gong: a heads-up, not an ending. */
const BIP_SHARE = 0.55;

/** A small, soft bip: a pure C6 with a faint octave, rounded attack, quick fade. */
export function playBip(volume: number): void {
	const level = perceivedGain(volume) * BIP_SHARE;
	const ctx = getContext();

	if (!ctx || level <= 0) return;
	if (ctx.state === 'suspended') void ctx.resume();

	const now = ctx.currentTime + 0.01;
	const master = ctx.createGain();

	master.gain.value = level;
	master.connect(ctx.destination);
	for (const [ratio, gain] of [
		[1, 1],
		[2, 0.12],
	] as const) {
		const osc = ctx.createOscillator();
		const env = ctx.createGain();

		osc.type = 'sine';
		osc.frequency.value = BIP_HZ * ratio;
		env.gain.setValueAtTime(0.0001, now);
		env.gain.exponentialRampToValueAtTime(gain, now + 0.012);
		env.gain.exponentialRampToValueAtTime(0.0001, now + BIP_SECONDS);
		osc.connect(env).connect(master);
		osc.start(now);
		osc.stop(now + BIP_SECONDS + 0.05);
	}
	window.setTimeout(() => master.disconnect(), (BIP_SECONDS + 0.2) * 1000);
}
