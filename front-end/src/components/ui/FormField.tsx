import { Icon } from "./Icon";
import { useState } from "react";
import type { ReactNode } from "react";

type FormFieldProps = {
    id: string;
    name: string;
    label: string;
    icon: string;
    type: 'text' | 'email' | 'password';
    placeholder: string;
    autoComplete: string;
    labelAction?: ReactNode;
    // Optional client-side validation message from the parent form.
    error?: string;
};

export function FormField({
    id,
    name,
    label,
    icon,
    type,
    placeholder,
    autoComplete,
    labelAction,
    error,
}: FormFieldProps) {
    const [showPassword, setShowPassword] = useState(false);
    const inputType = type === 'password' && showPassword ? 'text' : type;
    
    return (
        <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wider">
                    {label}
                </label>
                {labelAction}
            </div>
            <div className="relative flex items-center">
                <Icon name={icon} className="pointer-events-none absolute left-3.5 text-[18px] text-secondary" />
                {/* Connect this input to its error message for screen readers. */}
                <input
                    id={id}
                    name={name}
                    type={inputType}
                    autoComplete={autoComplete}
                    placeholder={placeholder}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? `${id}-error` : undefined}
                    required
                    className="h-11 w-full rounded-xl border border-outline-variant/50 bg-white pl-10 pr-11 text-sm shadow-sm placeholder:text-secondary focus:outline-none focus:ring-2 focus:ring-primary-container"
                />
                {type === 'password' && (
                    <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 flex items-center text-secondary"
                    >
                        <Icon
                            name={showPassword ? 'visibility_off' : 'visibility'}
                            className="text-[19px]"
                        />
                    </button>
                )}

            </div>
            {/* Show the message below the field only when an error exists. */}
            {error && (
                <p
                    id={`${id}-error`}
                    className="mt-2 rounded-lg bg-linear-to-r from-primary-container/60 to-primary-container/20 px-3 py-2 text-sm text-on-surface" >
                    {error}
                </p>
            )}
        </div>
    );
}
