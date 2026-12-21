import m from 'mithril';
import { SIDE_MAX, SIDE_MIN } from '@freedi/shared-types';
import type { Statement } from '@freedi/shared-types';
import '@/styles/student-c2.scss';
import '@/styles/night/c2.scss';
import { SideSlider } from '@/components/SideSlider';
import { sideClaimsOf, sideNamesOf } from '@/lib/classroom/classSettings';

/** One of five stops between the two sides, at step 3 and for a student who comes late. */

const STOPS = 5;
const STOP_STEP = (SIDE_MAX - SIDE_MIN) / (STOPS - 1);

export const nearestStop = (side: number): number => Math.round(side / STOP_STEP) * STOP_STEP;

export interface SidePickerAttrs {
	main: Statement;
	value: number;
	disabled?: boolean;
	onInput: (value: number) => void;
}

export const SidePicker: m.Component<SidePickerAttrs> = {
	view({ attrs: { main, value, disabled, onInput } }) {
		const names = sideNamesOf(main);
		const claims = sideClaimsOf(main);

		return m(SideSlider, {
			step: STOP_STEP,
			plainMarks: true,
			disabled,
			value,
			nameA: names.a,
			nameB: names.b,
			claimA: claims.a,
			claimB: claims.b,
			onInput,
		});
	},
};
