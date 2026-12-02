import { API_BASE_URL } from "../config/api";

export async function login(email: string, password: string)
{
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({email, password}),
    });

    return response;
}
