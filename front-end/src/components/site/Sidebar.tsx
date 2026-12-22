import { Logo } from '../ui/Logo';
import { SidebarLink } from '../ui/SidebarLink';
import { useContext, useEffect, useRef } from 'react';
import { Icon } from '../ui/Icon';
import { AuthContext } from '../../context/AuthContext';
import { ProfileMenu } from './ProfileMenu';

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
    const role = useContext(AuthContext)?.session?.user.role;
    const drawer = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const desktop = window.matchMedia('(min-width: 64rem)');
        function closeDrawer() {
            drawer.current?.close();
        }
        desktop.addEventListener('change', closeDrawer);
        window.addEventListener('popstate', closeDrawer);
        return () => {
            desktop.removeEventListener('change', closeDrawer);
            window.removeEventListener('popstate', closeDrawer);
        };
    }, []);

    const content = (
        <>
            <div className="flex flex-col gap-8">
                <div className="flex items-center justify-between gap-2">
                    <Logo badgeTone="primary" />
                    <button type="button" aria-label="Close navigation" onClick={() => drawer.current?.close()}
                        className="grid size-10 place-items-center rounded-xl bg-surface hover:bg-surface-container lg:hidden">
                        <Icon name="close" className="text-[20px]" />
                    </button>
                </div>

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
            {(role === 'CANDIDATE' || role === 'RECRUITER') && (
                <div className="border-t border-outline-variant/30 pt-4">
                    <ProfileMenu
                        settings
                        profileHref={role === 'CANDIDATE' ? '/candidate/profile' : undefined}
                    />
                </div>
            )}
        </>
    );

    return (
        <>
            <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col justify-between gap-6 overflow-y-auto border-r border-outline-variant/30 bg-white p-6 lg:flex">
                {content}
            </aside>
            <dialog ref={drawer} id="workspace-navigation" aria-label={navigationLabel}
                className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-80 max-w-[88vw] rounded-r-2xl bg-white p-0 text-on-surface shadow-xl backdrop:bg-on-surface/40"
                onClick={event => {
                    const target = event.target;
                    if (target === event.currentTarget || (target instanceof Element && target.closest('a[href]'))) {
                        drawer.current?.close();
                    }
                }}>
                <div className="flex min-h-full flex-col justify-between gap-8 p-5">
                    {content}
                </div>
            </dialog>
        </>
    );
}
