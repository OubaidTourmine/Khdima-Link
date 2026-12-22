import type { AuthUser } from '../types/auth';

export function workspaceHome(role: AuthUser['role']) {
    if (role === 'CANDIDATE') return '/candidate/jobs';
    if (role === 'RECRUITER') return '/recruiter/jobs';
    return '/';
}

// Keep the mounted AuthProvider and let App render the destination.
export function navigate(path: string, { replace = false } = {}) {
    if (replace) window.history.replaceState(null, '', path);
    else window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.scrollTo({ top: 0, behavior: 'instant' });
}

export function handleInternalLink(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
        event.metaKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;

    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;

    const url = new URL(link.href);
    if (url.origin !== window.location.origin || link.getAttribute('href')?.startsWith('#')) return;
    const isLegalPage = ['/privacy-policy', '/terms', '/help-faq', '/contact-us'].includes(url.pathname);
    if (url.hash && (!isLegalPage || url.pathname === window.location.pathname)) return;
    if (!isLegalPage && !/^\/(candidate|recruiter)\//.test(url.pathname) &&
        !['/', '/sign-in', '/sign-up'].includes(url.pathname)) return;

    event.preventDefault();
    if (url.href !== window.location.href) navigate(url.pathname + url.search + url.hash);
}
