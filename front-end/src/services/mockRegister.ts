import type { RegisterData } from '../types/auth';

export async function mockRegister(data: RegisterData) {
    await new Promise((resolve) => setTimeout(resolve, 1000));

    if (data.email.trim().toLowerCase() === 'test@example.com') {
        return new Response(
            JSON.stringify({ error: 'Email already exists.' }),
            {
                status: 409,
                headers: { 'Content-Type': 'application/json' },
            },
        );
    }

    return new Response(
        JSON.stringify({
            user: {
                id: 'mock-new-user',
                firstName: data.firstName.trim(),
                lastName: data.lastName.trim(),
                email: data.email.trim(),
                role: data.role,
            },
        }),
        {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
        },
    );
}