import { ComponentProps, FC, ReactNode, Ref } from 'react';
import styles from './MenuOption.module.scss';

interface MenuOptionProps extends ComponentProps<'button'> {
	onOptionClick: () => void;
	label: string;
	isOptionSelected?: boolean;
	icon: ReactNode;
	children?: ReactNode;
	/** Lets a parent anchor focus return or outside-click checks on the row. */
	buttonRef?: Ref<HTMLButtonElement>;
}

const MenuOption: FC<MenuOptionProps> = ({
	onOptionClick,
	label,
	isOptionSelected = false,
	icon,
	className,
	style,
	children,
	buttonRef,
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
			onClick={onOptionClick}
			onKeyDown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					onOptionClick();
				}
			}}
		>
			{icon}
			<div className={styles.label} style={style}>
				{label}
			</div>
			{children}
		</button>
	);
};

export default MenuOption;
