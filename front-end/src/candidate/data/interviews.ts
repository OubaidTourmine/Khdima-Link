import type { Interview } from '../types/interview';

export const initialInterviews: Interview[] = [
    {
        id: 'interview-1',
        companyName: 'Stripe',
        companyInitial: 'S',
        jobTitle: 'Senior Frontend Engineer',
        startsAt: '2026-12-10T14:00:00Z',
        endsAt: '2026-12-10T15:00:00Z',
        status: 'upcoming',
        format: 'video',
        locationUrl: 'https://example.com/mock-video/interview-1',
    },
    {
        id: 'interview-2',
        companyName: 'Linear',
        companyInitial: 'L',
        jobTitle: 'Product Designer',
        startsAt: '2026-12-15T10:30:00Z',
        endsAt: '2026-12-15T11:30:00Z',
        status: 'upcoming',
        format: 'in-person',
        locationUrl: 'https://example.com/mock-location/interview-2',
    },
    {
        id: 'interview-3',
        companyName: 'Figma',
        companyInitial: 'F',
        jobTitle: 'Full Stack Developer',
        startsAt: '2026-11-20T11:00:00Z',
        endsAt: '2026-11-20T12:00:00Z',
        status: 'completed',
        format: 'video',
    },
];