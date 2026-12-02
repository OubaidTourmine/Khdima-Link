
import { Logo } from '../ui/Logo';
import { NavLink } from '../ui/NavLink';

export function Header() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-surface-container-lowest border-b border-outline-variant/30 shadow-[0_1px_8px_rgba(0,0,0,0.04)]">

      <div className="flex h-[74px] w-full items-center justify-between px-4 sm:px-6">

        {/* Logo and navigation */}
        <div className="flex items-center gap-space-xl">
          <Logo />

          <nav className="hidden md:flex items-center gap-space-lg">
            <NavLink href="/" active>
              Home
            </NavLink>

            <NavLink href="/candidate/jobs">
              Find job
            </NavLink>
            <NavLink href="/candidate/dashboard">
              dashboard
            </NavLink>
          </nav>
        </div>

        {/* Company button */}
        <div className="flex items-center gap-space-md">
          <NavLink href="/sign-in">
            Sign in
          </NavLink>
          <a
            href="#post-job"
            className="hidden items-center justify-center rounded-lg border border-outline-variant/50 px-space-md py-2.5 font-label-lg text-label-lg text-on-surface transition-colors hover:bg-surface-container sm:inline-flex"
          >
            Companies / Post Job
          </a>
        </div>

      </div>
    </header>
  );
}
