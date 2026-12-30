import styles from './WallSocket.module.scss';

/** A wall socket with a face: dozing, until the page's refresh button is pointed at. */
export default function WallSocket({ className = '' }: { className?: string }) {
	return (
		<svg className={`${styles.socket} ${className}`} viewBox="0 0 96 96" focusable="false">
			<rect className={styles.socket__plate} x="4" y="4" width="88" height="88" rx="22" />
			<circle className={styles.socket__face} cx="48" cy="48" r="32" />
			<rect className={styles.socket__eye} x="35" y="35" width="6" height="16" rx="3" />
			<rect className={styles.socket__eye} x="55" y="35" width="6" height="16" rx="3" />
			<path className={styles.socket__mouth} d="M40 61 Q48 67 56 61" />
		</svg>
	);
}
