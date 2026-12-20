import { useState } from 'react';
import { SocialButton } from './SocialButton';

type GoogleCodeClient = {
    initCodeClient(options: {
        client_id: string;
        scope: string;
        ux_mode: 'popup';
        callback: (result: { code?: string }) => void;
        error_callback: (error: { type: string }) => void;
    }): { requestCode(): void };
};

type GoogleAuthButtonProps = {
    onCode: (code: string) => void;
    disabled?: boolean;
};

export function GoogleAuthButton({ onCode, disabled = false }: GoogleAuthButtonProps) {
    const [pending, setPending] = useState(false);
    const [error, setError] = useState('');
    const failure = 'Google sign-in could not be completed. Please try again.';

    function signIn() {
        const sdk = (window as Window & { google?: { accounts?: { oauth2?: GoogleCodeClient } } }).google?.accounts?.oauth2;
        const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
        if (!clientId || !sdk) {
            setError('Google sign-in could not load. Refresh the page and try again.');
            return;
        }
        setError('');
        setPending(true);
        try {
            sdk.initCodeClient({
                client_id: clientId,
                scope: 'openid email profile',
                ux_mode: 'popup',
                callback: ({ code }) => {
                    setPending(false);
                    if (code) onCode(code);
                    else setError(failure);
                },
                error_callback: ({ type }) => {
                    setPending(false);
                    if (type !== 'popup_closed') setError(failure);
                },
            }).requestCode();
        } catch {
            setPending(false);
            setError(failure);
        }
    }

    return (
        <>
            <div className="relative overflow-hidden rounded-xl">
                <SocialButton disabled={disabled || pending} onClick={signIn}>
                    <img src="/google.png" alt="" className="h-4 w-4 shrink-0 object-contain" />
                    Google
                </SocialButton>
            </div>
            {error && (
                <p role="alert" className="order-last col-span-full text-sm text-red-700">
                    {error}
                </p>
            )}
        </>
    );
}
