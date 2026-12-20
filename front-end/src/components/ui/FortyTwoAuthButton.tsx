import { startFortyTwo } from '../../services/fortyTwo';
import { SocialButton } from './SocialButton';

type Props = {
    rememberMe?: boolean;
    disabled: boolean;
};

export function FortyTwoAuthButton({ rememberMe = false, disabled }: Props) {
    return (
        <SocialButton onClick={() => startFortyTwo(rememberMe)} disabled={disabled}>
            <img src="/42.png" alt="42" className="h-5 w-5 shrink-0 object-contain" />
            Network
        </SocialButton>
    );
}
