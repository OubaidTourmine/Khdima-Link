import type { RegisterData } from '../types/auth';

export async function mockLogin(email: string, password: string) {
    await new Promise((resolve) => setTimeout(resolve, 1000));

    if (email !== 'test@example.com' || password !== 'TestPassword123!') {
        return new Response(
            JSON.stringify({ error: 'Invalid credentials.' }),
            {
                status: 401,
                headers: { 'Content-Type': 'application/json' },
            },
        );
    }

    return new Response(
        JSON.stringify({
            accessToken: 'mock-token-not-a-real-token',
            user: {
                id: 'mock-user-1',
                firstName: 'Test',
                lastName: 'User',
                email: 'test@example.com',
                role: 'CANDIDATE',
            },
        }),
        {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        },
    );
}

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
                email: data.email,
                role: data.role,
            },
        }),
        {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
        },
    );
}