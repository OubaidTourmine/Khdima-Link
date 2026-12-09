import { Icon } from '../../../components/ui/Icon';

type InterviewInfoItemProps = {
    icon: string;
    label: string;
    value: string;
    description?: string;
};

export function InterviewInfoItem({
    icon,
    label,
    value,
    description,
}: InterviewInfoItemProps) {
    return (
        <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-tertiary shadow-sm">
                <Icon name={icon} className="text-[20px]" />
            </div>

            <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-secondary">
                    {label}
                </p>

                <p className="mt-0.5 break-words text-sm font-bold text-on-surface">
                    {value}
                </p>

                {description && (
                    <p className="mt-1 text-xs text-secondary">
                        {description}
                    </p>
                )}
            </div>
        </div>
    );
}