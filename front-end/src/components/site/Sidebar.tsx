import { Logo } from '../ui/Logo';
import { Icon } from '../ui/Icon';
import { SidebarLink } from '../ui/SidebarLink';
// import { candidateNavigationItems } from '../../candidate/data/navigations';

type NavigationItem = {
    label: string;
    icon: string;
    href: string;
};

type SidebarProps = {
    activePath: string;
    items: NavigationItem[];
    navigationLabel: string;
};

export function Sidebar({
    activePath,
    items,
    navigationLabel,
}: SidebarProps) {
    return (
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-outline-variant/30 bg-white p-6 lg:flex">
            <div className="flex flex-col gap-8">
                <Logo badgeTone="primary" />

                <nav
                    aria-label={navigationLabel}
                    className="flex flex-col gap-1.5"
                >
                    {items.map((item) => (
                        <SidebarLink
                            key={item.href}
                            label={item.label}
                            icon={item.icon}
                            href={item.href}
                            active={activePath === item.href}
                        />
                    ))}
                </nav>
            </div>

            <div className="border-t border-outline-variant/30 pt-4">
                <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-secondary transition-colors hover:bg-surface hover:text-on-surface"
                >
                    <Icon name="settings" className="text-[20px]" />
                    <span>Settings</span>
                </button>
            </div>
        </aside>
    );
}
