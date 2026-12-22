import type { ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { AuthFooter } from './AuthFooter';

export function AuthFormPanel({ children }: { children: ReactNode }) {
    return (
        <section className="flex min-h-[calc(100svh-1.5rem)] w-full min-w-0 flex-col items-center justify-between px-3 py-6 sm:min-h-[calc(100svh-2rem)] sm:px-8 md:px-12 lg:w-1/2 lg:px-12 lg:py-12 xl:px-20">
            <div className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 pb-4 lg:hidden">
                <a href="/" className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-on-surface">
                    <Icon name="arrow_back" className="text-[18px]" />
                    Back to Home
                </a>
                <Logo badgeTone="primary" />
            </div>
            <div className="my-auto w-full max-w-md py-6 lg:py-8">
                {children}
            </div>
            <AuthFooter />
        </section>
    );
}
