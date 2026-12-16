import { FC, ReactNode, useId } from 'react';
import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';

const GROUP_ICON_SIZE = 20;
const SETTING_ICON_SIZE = 16;

interface DrawerGroupProps {
	title: string;
	icon: LucideIcon;
	children: ReactNode;
}

/** A named group of settings in a drawer: heading with icon, then its settings. */
export const DrawerGroup: FC<DrawerGroupProps> = ({ title, icon: Icon, children }) => {
	const headingId = useId();

	return (
		<section className="admin-drawer__group" aria-labelledby={headingId}>
			<h3 id={headingId} className="admin-drawer__group-title">
				<Icon className="admin-drawer__group-icon" size={GROUP_ICON_SIZE} aria-hidden />
				{title}
			</h3>
			{children}
		</section>
	);
};

interface DrawerSettingProps {
	label: string;
	/** Leave out when the group's icon already says it (spec §3.2). */
	icon?: LucideIcon;
	/** Receives the label's id, for the control it names. */
	children: (labelId: string) => ReactNode;
}

/** One setting: its name (with icon) and the control under it. */
export const DrawerSetting: FC<DrawerSettingProps> = ({ label, icon: Icon, children }) => {
	const labelId = useId();

	return (
		<div className="admin-drawer__setting">
			<h4 id={labelId} className="admin-drawer__setting-label">
				{Icon && (
					<Icon className="admin-drawer__setting-icon" size={SETTING_ICON_SIZE} aria-hidden />
				)}
				{label}
			</h4>
			{children(labelId)}
		</div>
	);
};

interface DrawerSwitchProps {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
	icon?: LucideIcon;
}

/** An on/off setting: name with icon, switch at the end of the row. */
export const DrawerSwitch: FC<DrawerSwitchProps> = ({ label, checked, onChange, icon: Icon }) => (
	<div className="admin-drawer__row-main">
		<span className="admin-drawer__setting-label">
			{Icon && <Icon className="admin-drawer__setting-icon" size={SETTING_ICON_SIZE} aria-hidden />}
			{label}
		</span>
		<button
			type="button"
			role="switch"
			aria-checked={checked}
			aria-label={label}
			className={clsx('admin-drawer__toggle', checked && 'admin-drawer__toggle--on')}
			onClick={() => onChange(!checked)}
		>
			<span className="admin-drawer__toggle-track" />
			<span className="admin-drawer__toggle-knob" />
		</button>
	</div>
);
