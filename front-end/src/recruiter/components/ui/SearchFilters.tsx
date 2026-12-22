import type { ReactNode } from 'react';
import { Icon } from '../../../components/ui/Icon';

type SearchFiltersProps<T extends string> = {
    search: string;
    onSearch: (value: string) => void;
    placeholder: string;
    filterLabel: string;
    grouped?: boolean;
    children?: ReactNode;
    options: readonly { value: T; label: string }[];
    selected: T;
    onSelect: (value: T) => void;
};

export function SearchFilters<T extends string>({
    search, onSearch, placeholder, filterLabel, options, selected, onSelect, grouped = false, children,
}: SearchFiltersProps<T>) {
    const groupStyle = grouped
        ? 'gap-1.5 rounded-xl bg-surface-container p-1.5 sm:self-start xl:self-center'
        : 'gap-2 sm:items-center';
    const buttonStyle = grouped
        ? 'rounded-xl py-2.5 text-secondary hover:text-on-surface aria-pressed:bg-inverse-surface'
        : 'rounded-full py-2 bg-surface-container-low text-secondary hover:bg-surface-container aria-pressed:bg-on-surface aria-pressed:hover:bg-on-surface';
    return (
        <div className="flex flex-col gap-4 rounded-2xl bg-white px-4 py-6 shadow-sm xl:flex-row xl:items-center xl:justify-between">
            <label className="flex min-h-12 min-w-0 w-full items-center gap-3 rounded-xl bg-surface-container-low px-4 focus-within:ring-2 focus-within:ring-primary xl:max-w-[450px]">
                <span aria-hidden="true" className="flex shrink-0 text-secondary">
                    <Icon name="search" className="text-xl" />
                </span>
                <input
                    type="search"
                    aria-label={placeholder}
                    placeholder={placeholder}
                    value={search}
                    onChange={event => onSearch(event.target.value)}
                    className="min-w-0 flex-1 bg-transparent py-3 text-base text-on-surface outline-none placeholder:text-slate-400"
                />
            </label>
            <div role="group" aria-label={filterLabel}
                className={`grid grid-cols-2 sm:flex sm:flex-wrap xl:shrink-0 ${groupStyle} ${options.length % 2 ? 'max-sm:[&>button:first-child]:col-span-2' : ''}`}>
                {options.map(({ value, label }) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={selected === value}
                        onClick={() => onSelect(value)}
                        className={`min-h-10 px-1 text-sm font-semibold transition-colors motion-reduce:transition-none aria-pressed:text-white aria-pressed:hover:text-white aria-pressed:shadow-sm sm:min-h-0 sm:px-5 ${buttonStyle}`}
                    >
                        {label}
                    </button>
                ))}
            </div>
            {children}
        </div>
    );
}
