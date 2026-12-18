import { Icon } from './Icon';

type BackLinkProps = { children: string } & (
    | { href: string; onClick?: never; disabled?: never }
    | { href?: never; onClick: () => void; disabled?: boolean }
);

export function BackLink({ href, children, onClick, disabled }: BackLinkProps) {
    const style = 'group inline-flex items-center gap-2 self-start rounded py-1 font-body-md text-[13px] font-medium text-tertiary transition-colors hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60';
    const content = (
        <>
            <span aria-hidden="true" className="inline-flex">
                <Icon name="arrow_back" className="text-[16px] leading-none transition-transform group-hover:-translate-x-0.5" />
            </span>
            <span>{children}</span>
        </>
    );

    return href !== undefined ? (
        <a href={href} className={style}>{content}</a>
    ) : (
        <button type="button" onClick={onClick} disabled={disabled} className={style}>{content}</button>
    );
}
