export function UploadProgress({ percent, label }: { percent: number; label: string }) {
    return (
        <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between gap-3 text-sm font-semibold text-secondary">
                <span role="status">{percent === 100 ? 'Saving' : 'Uploading'} {label}…</span>
                <span className="tabular-nums">{percent}%</span>
            </div>
            <div role="progressbar" aria-label={`${label} upload`} aria-valuenow={percent}
                className="h-2 overflow-hidden rounded-full bg-surface-container-high">
                <div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none"
                    style={{ width: `${percent}%` }} />
            </div>
        </div>
    );
}
