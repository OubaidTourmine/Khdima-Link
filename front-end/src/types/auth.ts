// type Definition
export type AuthUser = {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    role: 'CANDIDATE' | 'RECRUITER' | 'ADMIN';
};

export type AuthSession = {
    user: AuthUser;
    accessToken: string;
};

export type RegisterData = {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    role: 'CANDIDATE' | 'RECRUITER';
};