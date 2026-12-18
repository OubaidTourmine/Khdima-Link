import type { AuthUser } from '../../types/auth';
import { Logo } from '../ui/Logo';
import { NavLink } from '../ui/NavLink';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { ProfileMenu } from './ProfileMenu';

export function Header({ user }: { user?: AuthUser }) {
  return (
    <header className="sticky top-0 z-50 border-b border-outline-variant/30 bg-white shadow-sm">
      <div className="flex h-18 w-full items-center justify-between gap-3 px-4 sm:h-20 sm:px-6">
        <div className="flex items-center gap-10">
          <Logo compactOnMobile />
          <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            <NavLink href="/" active>Home</NavLink>
            <NavLink href="/candidate/jobs">Find Jobs</NavLink>
          </nav>
        </div>
        <div className="flex items-center gap-4 sm:gap-6">
          {user ? (
            <>
              <button type="button" disabled title="Notifications coming soon" aria-label="Notifications" className="relative flex size-10 items-center justify-center rounded-full border border-outline-variant/40 text-secondary">
                <Icon name="notifications" className="text-[22px]" />
                <span aria-hidden="true" className="absolute top-2 right-2 size-2 rounded-full bg-red-500" />
              </button>
              <ProfileMenu />
            </>
          ) : (
            <>
              <NavLink href="/sign-in">Log In</NavLink>
              <Button
                href="/sign-up"
                className="rounded-full bg-[#10131a] px-6 py-2.5 text-label-lg font-semibold text-white shadow-md hover:bg-inverse-surface motion-safe:hover:-translate-y-0.5 sm:px-7 sm:py-3"
              >
                Create an account
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
