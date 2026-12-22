import { useState } from 'react';
import { startFortyTwo } from '../../services/fortyTwo';
import { SocialButton } from './SocialButton';

type Props = {
    rememberMe?: boolean;
    disabled: boolean;
    setPending: (pending: boolean) => void;
};

export function FortyTwoAuthButton({ rememberMe = false, disabled, setPending }: Props) {
    const [failed, setFailed] = useState(false);

    async function handleClick() {
        setFailed(false);
        setPending(true);
        try {
            await startFortyTwo(rememberMe);
        } catch {
            setFailed(true);
        } finally {
            setPending(false);
        }
    }

    return (
        <>
            <SocialButton onClick={handleClick} disabled={disabled}>
                <img src="/42.png" alt="42" className="h-5 w-5 shrink-0 object-contain" />
                Network
            </SocialButton>
            {failed && (
                <p role="alert" className="col-span-full rounded-lg bg-primary-container/30 p-3 text-sm text-on-surface">
                    42 sign-in is unavailable. Try again later or use another sign-in method.
                </p>
            )}
        </>
    );
}
