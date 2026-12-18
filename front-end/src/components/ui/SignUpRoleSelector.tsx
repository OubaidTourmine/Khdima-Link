import { Icon } from './Icon';
import type { RegisterData } from '../../types/auth';

type SignUpRole = RegisterData['role'];

type SignUpRoleSelectorProps = {
    selectedRole: SignUpRole;
    onRoleChange: (role: SignUpRole) => void;
    disabled?: boolean;
};

export function SignUpRoleSelector({
    selectedRole,
    onRoleChange,
    disabled = false,
}: SignUpRoleSelectorProps) {
    const roles: {
        value: SignUpRole;
        label: string;
        icon: string;
    }[] = [
        {
            value: 'CANDIDATE',
            label: 'Candidate',
            icon: 'person',
        },
        {
            value: 'RECRUITER',
            label: 'Recruiter',
            icon: 'business_center',
        },
    ];

    return (
        <div
            role="group"
            aria-label="Account role"
            className="grid grid-cols-2 gap-2 rounded-xl border border-outline-variant/30 bg-white p-1 shadow-sm"
        >
            {roles.map((role) => {
                const isSelected = selectedRole === role.value;

                const colorClasses = isSelected
                    ? 'bg-primary-container font-bold text-on-surface shadow-sm'
                    : 'font-semibold text-secondary hover:text-on-surface';

                return (
                    <button
                        key={role.value}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={disabled}
                        onClick={() => onRoleChange(role.value)}
                        className={`flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs uppercase tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${colorClasses}`}
                    >
                        <span aria-hidden="true" className="inline-flex">
                            <Icon
                                name={role.icon}
                                className="text-[16px]"
                            />
                        </span>

                        <span>{role.label}</span>
                    </button>
                );
            })}
        </div>
    );
}