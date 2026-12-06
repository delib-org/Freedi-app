import React from 'react';
import clsx from 'clsx';

/** The responsive grid of process cards; styles stay in `.question-card-grid`. */
export interface ProcessCardGridProps {
	className?: string;
	children: React.ReactNode;
}

const ProcessCardGrid: React.FC<ProcessCardGridProps> = ({ className, children }) => (
	<div className={clsx('question-card-grid', className)}>{children}</div>
);

export default ProcessCardGrid;
