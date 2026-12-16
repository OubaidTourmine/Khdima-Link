import type { Interview } from '../../types/interview';
import { Icon } from '../../../components/ui/Icon';
import { useState } from 'react';

type InterviewLocationProps = {
    interview: Interview;
};

function isHttpUrl(value: string): boolean {
    try {
        const parsed = new URL(value);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password;
    } catch {
        return false;
    }
}

export function InterviewLocation({ interview }: InterviewLocationProps) {
    const isVideo = interview.format === 'video';
    const locationValue = interview.locationUrl?.trim();

    const [copyStatus, setCopyStatus] = useState<
        'idle' | 'copying' | 'copied' | 'error'
    >('idle');

    if (interview.status === 'completed') {
        return (
            <div className="flex items-start gap-3 rounded-xl bg-surface-container-high p-4">
                <Icon
                    name="check_circle"
                    className="text-[22px] text-secondary"
                />

                <div>
                    <h3 className="text-sm font-bold">
                        Session Concluded
                    </h3>

                    <p className="mt-1 text-sm text-secondary">
                        This interview session has concluded.
                    </p>
                </div>
            </div>
        );
    }

    if (!locationValue) {
        return (
            <p className="rounded-xl bg-surface-container-low p-4 text-sm text-secondary">
                {isVideo
                    ? 'The meeting link is not available yet.'
                    : 'The office location is not available yet.'}
            </p>
        );
    }

    async function handleCopy() {
        if (!locationValue || copyStatus === 'copying') {
            return;
        }

        setCopyStatus('copying');

        try {
            await navigator.clipboard.writeText(locationValue);
            setCopyStatus('copied');
        } catch {
            setCopyStatus('error');
        }
    }

    const canOpenUrl = isVideo && isHttpUrl(locationValue);

    return (
        <div className="flex flex-col gap-4 rounded-xl bg-surface-container-high p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
                <Icon
                    name={isVideo ? 'link' : 'location_on'}
                    className="shrink-0 text-[20px] text-tertiary"
                />

                <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase text-secondary">
                        {isVideo ? 'Meeting URL' : 'Office Location'}
                    </p>

                    {canOpenUrl ? (
                        <a
                            href={locationValue}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 block break-all text-sm text-primary hover:underline"
                        >
                            {locationValue}
                        </a>
                    ) : (
                        <p className="mt-1 select-all break-words text-sm text-on-surface">
                            {locationValue}
                        </p>
                    )}
                </div>
            </div>

            <div className="flex flex-col gap-2 sm:max-w-xs">
                <button
                    type="button"
                    onClick={() => void handleCopy()}
                    disabled={copyStatus === 'copying'}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <Icon name="content_copy" className="text-[18px]" />

                    <span>
                        {copyStatus === 'copying'
                            ? 'Copying...'
                            : isVideo
                                ? 'Copy link'
                                : 'Copy address'}
                    </span>
                </button>

                <p
                    role="status"
                    className={`text-xs ${
                        copyStatus === 'error' ? 'text-error' : 'text-secondary'
                    }`}
                >
                    {copyStatus === 'copied' && (isVideo ? 'Link copied.' : 'Address copied.')}

                    {copyStatus === 'error' &&
                        'Could not copy. Please select and copy manually.'}
                </p>
            </div>
        </div>
    );
}
