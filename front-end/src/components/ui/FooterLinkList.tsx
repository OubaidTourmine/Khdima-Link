
type FooterLinkListProps = {
  title: string;
  links: string[];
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
          return (
            <li key={link}>
              <a
                href="#!"
                className="font-body-md text-body-md text-on-secondary-container hover:text-surface-container-lowest transition-colors"
              >
                {link}
              </a>
            </li>
          );
        })}

      </ul>

    </div>
  );
}
