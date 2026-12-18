import { Icon } from '../ui/Icon';

type SidebarLinkProps = {
    label: string;
    icon: string;
    href: string;
    active?: boolean;
};

export function SidebarLink({
    label,
    icon,
    href,
    active = false,
}: SidebarLinkProps) {
    const colorClasses = active
        ? 'bg-primary-container font-bold text-on-surface'
        : 'text-secondary hover:bg-surface hover:text-on-surface';

    return (
        <a
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm transition-colors ${colorClasses}`}
        >
            <span className="flex items-center gap-3">
                <Icon name={icon} className="text-[20px]" />
                <span>{label}</span>
            </span>

            {active && (
                <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-on-surface"
                />
            )}
        </a>
    );
}
