import type { ReactNode } from 'react';

type RecruiterPageHeadingProps = {
    title: ReactNode;
    description: string;
};

export function RecruiterPageHeading({ title, description }: RecruiterPageHeadingProps) {
    return (
        <>
            <h1 className="break-words text-3xl font-extrabold tracking-tight">{title}</h1>
            <p className="mt-1.5 text-body-md text-secondary">{description}</p>
        </>
    );
}
