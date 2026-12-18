import { Button } from './Button';
import { Icon } from './Icon';

const colors = {
  yellow: 'bg-primary-container text-on-surface shadow-[0_4px_20px_rgba(236,232,157,0.3)] hover:bg-primary-fixed',
  dark: 'bg-[#10131a] text-white shadow-md hover:bg-inverse-surface',
  outline: 'border border-white/25 bg-[#292d3e]/90 text-white hover:border-primary-container/60',
};

type HomeButtonProps = {
  label: string;
  href: string;
  tone?: keyof typeof colors;
  large?: boolean;
};

export function HomeButton({ label, href, tone = 'yellow', large = false }: HomeButtonProps) {
  const size = large ? 'px-5 py-3 sm:px-8 sm:py-3.5' : 'px-6 py-3';

  return (
    <Button href={href} className={`gap-2 rounded-full text-[15px] font-bold motion-safe:hover:-translate-y-0.5 ${colors[tone]} ${size}`}>
      {label}
      <span aria-hidden="true" className="flex"><Icon name="arrow_forward" className="text-[19px]" /></span>
    </Button>
  );
}
