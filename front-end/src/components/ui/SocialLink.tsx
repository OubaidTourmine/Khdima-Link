
import { Icon } from './Icon';

type SocialLinkProps = {
  label: string;
  icon: string;
};

export function SocialLink({
  label,
  icon
}: SocialLinkProps) {

  return (
    <a
      href="#!"
      aria-label={label}
      className="w-9 h-9 rounded-full bg-inverse-surface border border-outline/20 flex items-center justify-center text-on-secondary-container hover:text-surface-container-lowest hover:border-outline/40 transition-colors"
    >

      {/* Social media icon */}
      <Icon
        name={icon}
        className="text-[18px]"
      />

    </a>
  );
}
