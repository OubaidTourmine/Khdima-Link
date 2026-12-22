import { useEffect, useId, useRef } from 'react';
import { Icon } from './Icon';

type ConfirmationDialogProps = {
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
};

export function ConfirmationDialog({
    title, description, confirmLabel, danger = false, onConfirm, onCancel,
}: ConfirmationDialogProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const titleId = useId();
    const descriptionId = useId();

    useEffect(() => {
        const dialog = dialogRef.current;
        const previousFocus = document.activeElement;
        dialog?.showModal();
        cancelRef.current?.focus();
        return () => {
            dialog?.close();
            if (previousFocus instanceof HTMLElement) previousFocus.focus();
        };
    }, []);

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            onCancel={(event) => { event.preventDefault(); onCancel(); }}
            onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}
            className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-outline-variant/30 bg-white p-0 text-on-surface shadow-2xl backdrop:bg-slate-950/40"
        >
            <div className="p-6">
                <div className="flex items-start gap-3">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${danger ? 'bg-red-100 text-red-700' : 'bg-primary-container'}`}>
                        <Icon name={danger ? 'close' : 'check_circle'} />
                    </span>
                    <div className="min-w-0 wrap-anywhere">
                        <h2 id={titleId} className="text-lg font-bold">{title}</h2>
                        <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-secondary">{description}</p>
                    </div>
                </div>
                <div className="mt-6 flex flex-wrap justify-end gap-3">
                    <button ref={cancelRef} type="button" onClick={onCancel} className="rounded-xl border border-outline-variant/50 px-5 py-2.5 text-sm font-semibold">Cancel</button>
                    <button type="button" onClick={onConfirm} className={`rounded-xl px-5 py-2.5 text-sm font-bold ${danger ? 'bg-red-700 text-white hover:bg-red-800' : 'bg-primary-container hover:bg-primary-fixed-dim'}`}>{confirmLabel}</button>
                </div>
            </div>
        </dialog>
    );
}
