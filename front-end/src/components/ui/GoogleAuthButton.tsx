import { useEffect, useRef } from 'react';
import { SocialButton } from './SocialButton';

declare global {
    interface Window {
        google?: {
            accounts: {
                id: {
                    initialize: (config: {
                        client_id: string;
                        callback: (response: { credential?: string }) => void;
                    }) => void;
                    renderButton: (
                        parent: HTMLElement,
                        options: {
                            theme?: 'outline' | 'filled_blue' | 'filled_black';
                            size?: 'large' | 'medium' | 'small';
                            text?: 'signin_with' | 'signup_with' | 'continue_with';
                            shape?: 'rectangular' | 'pill';
                            width?: number;
                        },
                    ) => void;
                };
            };
        };
    }
}

type GoogleAuthButtonProps = {
    onCredential: (idToken: string) => void;
    text?: 'signin_with' | 'signup_with' | 'continue_with';
    disabled?: boolean;
};

export function GoogleAuthButton({
    onCredential,
    text = 'continue_with',
    disabled = false,
}: GoogleAuthButtonProps) {
    const buttonContainerRef = useRef<HTMLDivElement>(null);
    const onCredentialRef = useRef(onCredential);

    useEffect(() => {
        onCredentialRef.current = onCredential;
    }, [onCredential]);

    useEffect(() => {
        const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
        if (!clientId || !buttonContainerRef.current) {
            return;
        }

        const renderGoogleButton = () => {
            const googleId = window.google?.accounts?.id;
            const container = buttonContainerRef.current;
            if (!googleId || !container) {
                return false;
            }

            container.innerHTML = '';
            googleId.initialize({
                client_id: clientId,
                callback: (response) => {
                    if (response.credential) {
                        onCredentialRef.current(response.credential);
                    }
                },
            });

            googleId.renderButton(container, {
                theme: 'outline',
                size: 'large',
                text,
                shape: 'rectangular',
                width: container.offsetWidth || 210,
            });

            return true;
        };

        if (renderGoogleButton()) {
            return;
        }

        const intervalId = window.setInterval(() => {
            if (renderGoogleButton()) {
                window.clearInterval(intervalId);
            }
        }, 100);

        return () => window.clearInterval(intervalId);
    }, [text]);

    return (
        <div
            className={`relative overflow-hidden rounded-xl ${disabled ? 'pointer-events-none opacity-60' : ''
                }`}
        >
            <SocialButton>
                <img src="/google.png" alt="" className="h-4 w-4 shrink-0 object-contain" />
                Google
            </SocialButton>

            <div
                ref={buttonContainerRef}
                className="absolute inset-0 flex items-center justify-center opacity-0 [&>div]:w-full"
            />
        </div>
    );
}