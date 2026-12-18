
type FooterLinkListProps = {
  title: string;
  links: (string | { label: string; href: string })[];
};

export function FooterLinkList({
  title,
  links
}: FooterLinkListProps) {

  return (
    <div className="flex flex-col gap-space-sm">

      {/* List title */}
      <h4 className="font-label-lg text-label-lg text-surface-container-lowest font-bold">
        {title}
      </h4>

      {/* Links list */}
      <ul className="flex flex-col gap-space-xs">

        {links.map(function(link) {
          const { label, href } = typeof link === 'string' ? { label: link, href: '#!' } : link;

          return (
            <li key={label}>
              <a
                href={href}
                className="font-body-md text-body-md text-inverse-on-surface/75 hover:text-surface-container-lowest transition-colors"
              >
                {label}
              </a>
            </li>
          );
        })}

      </ul>

    </div>
  );
}
