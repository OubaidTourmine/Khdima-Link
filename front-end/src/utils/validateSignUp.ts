// Client-side checks help users; the server must validate again later.
// Each optional property holds one sign-up field's error message.
export type SignUpErrors = {
    firstName?: string;
    lastName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    terms?: string;
};

// Read inputs by name and return all errors from this submit.
export function validateSignUp(form: HTMLFormElement): SignUpErrors {
    // const fullNameInput = form.elements.namedItem('fullName') as HTMLInputElement;
    const firstNameInput = form.elements.namedItem('firstName') as HTMLInputElement;
    const lastNameInput = form.elements.namedItem('lastName') as HTMLInputElement;
    const emailInput = form.elements.namedItem('email') as HTMLInputElement;
    const passwordInput = form.elements.namedItem('password') as HTMLInputElement;
    const confirmPasswordInput = form.elements.namedItem('confirmPassword') as HTMLInputElement;
    const termsInput = form.elements.namedItem('terms') as HTMLInputElement;

    const errors: SignUpErrors = {};

    const firstName = firstNameInput.value.trim();
    const lastName = lastNameInput.value.trim();

    if (firstName === '') {
        errors.firstName = 'Please enter your first name.';
    } else if (firstName.length > 100) {
        errors.firstName = 'Use at most 100 characters.';
    }

    if (lastName === '') {
        errors.lastName = 'Please enter your last name.';
    } else if (lastName.length > 100) {
        errors.lastName = 'Use at most 100 characters.';
    }

    // Check for an empty email, then use the browser email format check.
    if (emailInput.value.trim() === '') {
        errors.email = 'Please enter your email.';
    } else if (emailInput.validity.typeMismatch) {
        errors.email = 'Please enter a valid email.';
    }

    if (passwordInput.value === '') {
        errors.password = 'Please enter your password.';
    } else if (passwordInput.value.length < 12) {
        errors.password = 'Use at least 12 characters.';
    } else if (passwordInput.value.length > 128) {
        errors.password = 'Use at most 128 characters.';
    }

    // The confirmation must match the password exactly.
    if (confirmPasswordInput.value === '') {
        errors.confirmPassword = 'Please confirm your password.';
    } else if (confirmPasswordInput.value !== passwordInput.value) {
        errors.confirmPassword = 'Passwords do not match.';
    }

    // The user must check Terms for this form to pass.
    if (!termsInput.checked) {
        errors.terms = 'Please accept the Terms and Privacy Policy.';
    }

    // No messages means these client-side checks passed.
    return errors;
}
