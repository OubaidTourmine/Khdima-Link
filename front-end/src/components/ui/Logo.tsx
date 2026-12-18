
type LogoProps = {
  brand?: string;
  light?: boolean;
  badgeTone?: 'dark' | 'primary';
  compactOnMobile?: boolean;
};

export function Logo({
  brand = 'KhdimaLink',
  light = false,
  badgeTone = 'primary',
  compactOnMobile = false,
}: LogoProps) {

  // Default colors
  let badgeColor = 'bg-[#171b2b] text-white';
  let textColor = 'text-[#171b2b]';

  // Change badge color
  if (badgeTone === 'primary') {
    badgeColor = 'bg-primary-container text-on-surface';
  }

  // Change brand text color
  if (light === true) {
    textColor = 'text-surface-container-lowest';
  }

  return (
    <a
      href="/"
      aria-label={`${brand} home`}
      className="flex items-center gap-space-sm"
    >
      {/* Logo icon */}
      <div className={`w-8 h-8 rounded-lg font-bold flex items-center justify-center text-lg select-none ${badgeColor}`}>
        K
      </div>

      {/* Brand name */}
      <div className={compactOnMobile ? 'hidden items-center sm:flex' : 'flex items-center'}>
        <span className={`text-xl font-bold tracking-tight ${textColor}`}>
          {brand}
        </span>
      </div>
    </a>
  );
}
