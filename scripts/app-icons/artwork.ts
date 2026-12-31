// Compact vector interpretation of src/assets/logo/logo-2gn/logo2-no-bg.png.
// The ribbons converge above a different pictogram for each launcher.
export const identities = {
	wizcol: ['#132456', '#233f85', '#ff5565', '#ffcd32', '#4bf58f', '#32baff', '#ae7aff', ''],
	join: [
		'#1254b7',
		'#2376de',
		'#ff9677',
		'#ffe07b',
		'#ffffff',
		'#69fbe8',
		'#66cfff',
		'M50 57v24M38 69h24',
	],
	'join-class': [
		'#88245c',
		'#b03376',
		'#ffb989',
		'#ffe992',
		'#ffffff',
		'#ff99c9',
		'#d8aaff',
		'M30 65l20-9 20 9-20 9zM38 70v7q12 9 24 0v-7M70 65v10',
	],
	agora: [
		'#542aad',
		'#8552db',
		'#ff9cae',
		'#ffd873',
		'#ffffff',
		'#87efff',
		'#beadff',
		'M34 64l16-8 16 8zM39 69v8m11-8v8m11-8v8M34 82h32',
	],
	chat: [
		'#006565',
		'#008d86',
		'#ffbe79',
		'#fff199',
		'#ffffff',
		'#6dffe2',
		'#6edfff',
		'M41 57h18q7 0 7 7v6q0 7-7 7h-9l-10 6v-6q-6 0-6-7v-6q0-7 7-7zM44 67h12',
	],
	'mass-consensus': [
		'#075b8a',
		'#0885b3',
		'#ffab78',
		'#ffe866',
		'#ffffff',
		'#73ffce',
		'#94dfff',
		'M36 78V67m9 11V60m10 18V70m9 8V56',
	],
	sign: [
		'#0b6347',
		'#148756',
		'#ffb069',
		'#ffed88',
		'#ffffff',
		'#5affba',
		'#6aeafa',
		'M36 74l17-17q3-3 6 0l2 2q3 3 0 6L44 81l-10 2zM49 61l8 8M55 82h12',
	],
	tables: [
		'#91401d',
		'#ba5525',
		'#ffac85',
		'#ffe98a',
		'#ffffff',
		'#a2f0dc',
		'#ffc0cb',
		'M59 69a9 9 0 1 1-18 0 9 9 0 1 1 18 0M47 54h6m-6 30h6M35 66v6m30-6v6',
	],
	timer: [
		'#ad2639',
		'#dd4841',
		'#ffb682',
		'#ffed85',
		'#ffffff',
		'#ffb3d0',
		'#eb9dff',
		'M62 71a12 12 0 1 1-24 0 12 12 0 1 1 24 0M46 54h8m-4 0v5m0 6v6l5 3',
	],
	studio: [
		'#90278a',
		'#be40b1',
		'#ffb286',
		'#ffe79c',
		'#ffffff',
		'#9ceaff',
		'#f7a6ea',
		'M48 55q2 12 14 14-12 2-14 14-2-12-14-14 12-2 14-14zM63 55v7m-3.5-3.5h7',
	],
	flow: [
		'#3441af',
		'#5064de',
		'#ffad99',
		'#ffe678',
		'#ffffff',
		'#64fafa',
		'#a7bbff',
		'M31 65q10-11 19 0t19 0M31 76q10-11 19 0t19 0',
	],
	qr: [
		'#281949',
		'#4e337e',
		'#ff829f',
		'#ffcf77',
		'#ffffff',
		'#7bfaed',
		'#ba8eff',
		'M37 56h9v9h-9zM54 56h9v9h-9zM37 73h9v9h-9zM54 73h2v9m7-9v1m0 8h-1',
	],
	admin: [
		'#243750',
		'#42617e',
		'#ffad7f',
		'#ffe495',
		'#ffffff',
		'#77dfed',
		'#b3baff',
		'M50 55l13 5q0 16-13 23-13-7-13-23zM44 68l5 5 8-9',
	],
	odyssey: [
		'#074661',
		'#146c8b',
		'#ff9b6e',
		'#ffda6e',
		'#ffffff',
		'#6affde',
		'#5ebaff',
		'M48 55L36 72h12zM55 60l9 12h-9zM33 78h34l-6 5H39z',
	],
} as const;

export type App = keyof typeof identities;

export function artwork(app: App, maskable: boolean = false, transparent: boolean = false): string {
	const [base, highlight, red, yellow, arrow, blue, purple, glyph] = identities[app];
	const scale: number = maskable ? 0.83 : 1;
	const position: string = glyph
		? 'translate(9 16) scale(.82 .85)'
		: 'translate(6 30) scale(.88 1)';

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="512" height="512">
  <defs>
    <linearGradient id="ground" x2="0" y2="1"><stop stop-color="${highlight}"/><stop offset="1" stop-color="${base}"/></linearGradient>
    <linearGradient id="tip" x2="1" y2="0"><stop stop-color="${arrow}"/><stop offset="1" stop-color="${app === 'wizcol' ? '#12d776' : arrow}"/></linearGradient>
  </defs>
${transparent ? '' : '  <rect width="100" height="100" fill="url(#ground)"/>'}
  <g transform="translate(50 50) scale(${scale}) translate(-50 -50)">
    <g transform="${position}">
      <path fill="${red}" d="M24 1C46-3 55 16 79 17L67 20C48 16 43 5 25 6Q21 5 24 1Z"/>
      <path fill="${yellow}" d="M29 9C46 6 56 18 81 17L74 23C55 22 49 13 30 15Q26 14 29 9Z"/>
      <path fill="${purple}" d="M24 33C38 41 56 21 78 24L77 27C58 26 42 45 24 39Q20 37 24 33Z"/>
      <path fill="${blue}" d="M23 31C41 19 54 27 79 22L80 26C54 24 39 34 25 36Q20 36 23 31Z"/>
      <path fill="url(#tip)" d="M22 21C42 7 58 26 79 17L76 8Q75 4 79 6L98 19Q102 22 98 25L79 38Q75 40 76 36L79 27C55 29 44 17 25 27Q19 29 22 21Z"/>
      <circle cx="11" cy="8" r="6.1" fill="${red}"/><circle cx="21" cy="13" r="4.5" fill="${yellow}"/>
      <circle cx="6" cy="21" r="5.8" fill="${blue}"/><circle cx="13" cy="33" r="6" fill="${purple}"/>
      <circle cx="20" cy="4" r="1.9" fill="${yellow}"/><circle cx="16" cy="22" r="2.6" fill="${blue}"/>
    </g>
${glyph ? `    <path d="${glyph}" fill="none" stroke="white" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
  </g>
</svg>\n`.replace(/\n\n/g, '\n');
}
