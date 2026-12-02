
import { Icon } from './Icon';

// Props for the carousel button
type CarouselButtonProps = {
  direction: 'previous' | 'next';
  onClick: () => void;
};

export function CarouselButton({
  direction,
  onClick
}: CarouselButtonProps) {

  // Default: Next button
  let buttonPosition = '-right-4 sm:-right-5';
  let iconName = 'chevron_right';
  let buttonLabel = 'Next categories';

  // If button is Previous
  if (direction === 'previous') {
    buttonPosition = '-left-4 sm:-left-5';
    iconName = 'chevron_left';
    buttonLabel = 'Previous categories';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={buttonLabel}
      className={`absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-outline-variant/50 bg-surface-container-lowest text-on-surface shadow-md transition-all hover:scale-105 hover:bg-surface-container active:scale-95 ${buttonPosition}`}
    >

      {/* Arrow icon */}
      <Icon
        name={iconName}
        className="text-[20px]"
      />

    </button>
  );
}
