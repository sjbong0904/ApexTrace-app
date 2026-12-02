import type { CSSProperties, ReactNode, SelectHTMLAttributes } from 'react';
import { FaChevronDown } from 'react-icons/fa';

interface AppSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
    sizeVariant?: 'sm' | 'md' | 'group';
    /** Style for the wrapper (e.g. `flex: 1` so the select fills a row). */
    wrapStyle?: CSSProperties;
    children: ReactNode;
}

const AppSelect = ({ sizeVariant = 'md', className = '', wrapStyle, children, ...props }: AppSelectProps) => {
    const sizeClass = sizeVariant === 'sm' ? 'app-select--sm' : sizeVariant === 'group' ? 'app-select--md app-select--group' : 'app-select--md';

    return (
        <div className="app-select-wrap" style={wrapStyle}>
            <select
                className={`app-select ${sizeClass}${className ? ` ${className}` : ''}`}
                {...props}
            >
                {children}
            </select>
            <FaChevronDown className="app-select-wrap__icon" size={10} aria-hidden />
        </div>
    );
};

export default AppSelect;
