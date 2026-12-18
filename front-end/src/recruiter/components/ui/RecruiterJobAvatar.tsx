import { Icon } from '../../../components/ui/Icon';

export function RecruiterJobAvatar({ title = '' }: { title?: string }) {
  const initials = title.trim().split(/\s+/).slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase()).join('');

  return (
    <div
      aria-hidden="true"
      className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-xl font-bold text-white motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/job:scale-105 motion-safe:group-focus-within/job:scale-105"
    >
      {initials || <Icon name="work_outline" className="text-xl" />}
    </div>
  );
}
