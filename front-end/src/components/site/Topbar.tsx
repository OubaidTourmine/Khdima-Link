import { Icon } from '../ui/Icon';
import { ProfileMenu } from './ProfileMenu';

type TopbarProps = {
    pageTitle: string;
    workspaceTitle: string;
};

export function Topbar({
    pageTitle,
    workspaceTitle,
}: TopbarProps) {
    return (
        <header className="sticky top-0 z-20 flex min-h-16 shrink-0 items-center justify-between gap-4 border-b border-outline-variant/30 bg-white px-4 py-3 sm:px-8">
            <nav aria-label="Breadcrumb" className="min-w-0">
                <ol className="flex flex-wrap items-center gap-2 text-sm text-secondary">
                    <li aria-current="page">{pageTitle}</li>

                    <li aria-hidden="true">/</li>

                    <li className="font-bold text-on-surface">
                        {workspaceTitle}
                    </li>
                </ol>
            </nav>

            <div className="flex shrink-0 items-center gap-3">
                <button
                    type="button"
                    aria-label="Notifications"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface hover:text-on-surface"
                >
                    <Icon
                        name="notifications"
                        className="text-[22px]"
                    />
                </button>

                <ProfileMenu />
            </div>
        </header>
    );
}
