import { ComponentProps, FC, ReactNode, Ref } from 'react';
import styles from './MenuOption.module.scss';

interface MenuOptionProps extends ComponentProps<'button'> {
	onOptionClick: () => void;
	label: string;
	/** A second, quieter line under the label, e.g. the state the row is in. */
	hint?: string;
	isOptionSelected?: boolean;
	icon: ReactNode;
	children?: ReactNode;
	/** Lets a parent anchor focus return or outside-click checks on the row. */
	buttonRef?: Ref<HTMLButtonElement>;
}

const MenuOption: FC<MenuOptionProps> = ({
	onOptionClick,
	label,
	hint,
	isOptionSelected = false,
	icon,
	className,
	style,
	children,
	buttonRef,
	disabled,
	'aria-expanded': ariaExpanded,
}) => {
	return (
		<button
			ref={buttonRef}
			className={[
				styles.menuOption,
				isOptionSelected ? styles.selected : '',
				className || '', // ✅ forward className
			].join(' ')}
			style={style}
			aria-expanded={ariaExpanded}
			// A button turns Enter and Space into a click by itself.
			onClick={onOptionClick}
			disabled={disabled}
		>
			{icon}
			<div className={styles.label} style={style}>
				{label}
				{hint && <span className={styles.hint}>{hint}</span>}
			</div>
			{children}
		</button>
	);
};

export default MenuOption;
