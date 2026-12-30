import { audio, isProjectorSoundOff } from '@/lib/projectorSound';

/**
 * The drums of the podium, synthesised with WebAudio so there is nothing to download: a snare roll
 * that grows, then a crash when the place rises; the first place gets a short fanfare too.
 */

const MS_PER_SECOND = 1000;
const HIT_EVERY_S = 0.055;
const HIT_S = 0.09;
const ROLL_FROM = 0.25;
const ROLL_TO = 0.9;
const SNARE_HZ = 1_800;
/** The skin of the drum under the rattle: what a small speaker still plays. */
const SKIN_HZ = 190;
const SKIN_SHARE = 0.4;
const CRASH_S = 1.3;
const CRASH_GAIN = 0.28;
const CRASH_HZ = 5_000;
const KICK_HZ = 150;
const KICK_END_HZ = 45;
const KICK_S = 0.35;
const KICK_GAIN = 0.6;
const SILENT = 0.0001;
/** C, E, G and the C above. */
const FANFARE_HZ = [523.25, 659.25, 783.99, 1046.5];
const NOTE_EVERY_S = 0.13;
const NOTE_S = 0.9;
const NOTE_GAIN = 0.14;
/** A sound the browser held back longer than this is late for the picture: better none. */
const LATE_MS = 400;

function noiseOf(ac: AudioContext): AudioBuffer {
	const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * CRASH_S), ac.sampleRate);
	const samples = buffer.getChannelData(0);
	for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

	return buffer;
}

/** A level that jumps to `gain` and fades out. */
function fading(ac: AudioContext, at: number, gain: number, seconds: number): GainNode {
	const level = ac.createGain();
	level.gain.setValueAtTime(gain, at);
	level.gain.exponentialRampToValueAtTime(SILENT, at + seconds);
	level.connect(ac.destination);

	return level;
}

interface Burst {
	at: number;
	gain: number;
	seconds: number;
	filter: BiquadFilterType;
	hz: number;
}

function noiseBurst(ac: AudioContext, noise: AudioBuffer, burst: Burst): void {
	const { at, gain, seconds, filter, hz } = burst;
	const source = ac.createBufferSource();
	source.buffer = noise;
	const shape = ac.createBiquadFilter();
	shape.type = filter;
	shape.frequency.value = hz;
	source.connect(shape).connect(fading(ac, at, gain, seconds));
	source.start(at);
	source.stop(at + seconds);
}

function tone(
	ac: AudioContext,
	at: number,
	hz: number,
	gain: number,
	seconds: number,
): OscillatorNode {
	const osc = ac.createOscillator();
	osc.frequency.setValueAtTime(hz, at);
	osc.connect(fading(ac, at, gain, seconds));
	osc.start(at);
	osc.stop(at + seconds);

	return osc;
}

function rollAt(ac: AudioContext, start: number, seconds: number, isFirst: boolean): void {
	const noise = noiseOf(ac);
	const hits = Math.floor(seconds / HIT_EVERY_S);
	for (let i = 0; i < hits; i++) {
		const gain = ROLL_FROM + (ROLL_TO - ROLL_FROM) * (i / hits) ** 2;
		const at = start + i * HIT_EVERY_S;
		noiseBurst(ac, noise, { at, gain, seconds: HIT_S, filter: 'bandpass', hz: SNARE_HZ });
		tone(ac, at, SKIN_HZ, gain * SKIN_SHARE, HIT_S);
	}
	const end = start + seconds;
	const crash = { at: end, gain: CRASH_GAIN, seconds: CRASH_S, hz: CRASH_HZ };
	noiseBurst(ac, noise, { ...crash, filter: 'highpass' });
	tone(ac, end, KICK_HZ, KICK_GAIN, KICK_S).frequency.exponentialRampToValueAtTime(
		KICK_END_HZ,
		end + KICK_S,
	);
	if (!isFirst) return;
	FANFARE_HZ.forEach((hz, i) => {
		tone(ac, end + i * NOTE_EVERY_S, hz, NOTE_GAIN, NOTE_S).type = 'triangle';
	});
}

/** Rolls for `ms`, then the crash. Silent where the browser does not allow sound. */
export function playDrumRoll(ms: number, isFirst: boolean): void {
	if (ms <= 0 || isProjectorSoundOff()) return;
	const ac = audio();
	if (!ac) return;
	const asked = Date.now();
	const play = (): void => {
		const late = Date.now() - asked;
		if (late > LATE_MS || late >= ms) return;
		rollAt(ac, ac.currentTime, (ms - late) / MS_PER_SECOND, isFirst);
	};
	if (ac.state === 'running') play();
	else void ac.resume().then(play, () => undefined);
}
