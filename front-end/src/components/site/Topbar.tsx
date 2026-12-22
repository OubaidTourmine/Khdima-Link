import { NotificationsMenu } from './NotificationsMenu';
import { ProfileMenu } from './ProfileMenu';
import { Icon } from '../ui/Icon';

type TopbarProps = {
    pageTitle: string;
    workspaceTitle: string;
    breadcrumbs?: { label: string; href: string }[];
};

export function Topbar({
    pageTitle,
    workspaceTitle,
    breadcrumbs,
}: TopbarProps) {
    return (
        <header className="sticky top-0 z-20 flex min-h-16 shrink-0 items-center gap-2 border-b border-outline-variant/30 bg-white px-3 py-3 sm:gap-4 sm:px-8">
            <button
                type="button"
                aria-label="Open navigation"
                aria-controls="workspace-navigation"
                aria-haspopup="dialog"
                onClick={() =>
                    document.querySelector<HTMLDialogElement>(
                        '#workspace-navigation'
                    )?.showModal()
                }
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-container hover:bg-primary-container lg:hidden"
            >
                <Icon name="menu" className="text-[22px]" />
            </button>

            <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
                <ol className="flex flex-col text-sm text-secondary sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                    {breadcrumbs ? (
                        <>
                            <li className="hidden sm:block">
                                {workspaceTitle}
                            </li>

                            {breadcrumbs.map((crumb) => (
                                <li
                                    key={crumb.href}
                                    className="hidden items-center gap-2 sm:flex"
                                >
                                    <span aria-hidden="true">›</span>
                                    <a
                                        href={crumb.href}
                                        className="hover:text-on-surface"
                                    >
                                        {crumb.label}
                                    </a>
                                </li>
                            ))}

                            <li
                                className="flex items-center gap-2 font-bold text-on-surface"
                                aria-current="page"
                            >
                                <span
                                    aria-hidden="true"
                                    className="hidden font-normal text-secondary sm:block"
                                >
                                    ›
                                </span>
                                <span className="truncate">{pageTitle}</span>
                            </li>
                        </>
                    ) : (
                        <>
                            <li
                                aria-current="page"
                                className="truncate font-bold text-on-surface sm:font-normal sm:text-secondary"
                            >
                                {pageTitle}
                            </li>

                            <li aria-hidden="true" className="hidden sm:block">
                                /
                            </li>

                            <li className="truncate text-xs sm:text-sm sm:font-bold sm:text-on-surface">
                                {workspaceTitle}
                            </li>
                        </>
                    )}
                </ol>
            </nav>

            <div className="flex shrink-0 items-center gap-3">
                <NotificationsMenu />
                <ProfileMenu />
            </div>
        </header>
    );
}
