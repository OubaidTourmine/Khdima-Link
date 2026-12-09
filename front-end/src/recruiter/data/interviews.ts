import type { RecruiterInterview } from '../types/interview';

export const initialRecruiterInterviews: RecruiterInterview[] = [
    {
        id: 'recruiter-interview-1',
        candidateName: 'Alex Martin',
        candidateInitials: 'AM',
        jobTitle: 'Senior Frontend Engineer',
        startsAt: '2026-12-15T10:00:00Z',
        endsAt: '2026-12-15T10:45:00Z',
        status: 'upcoming',
        format: 'video',
    },
    {
        id: 'recruiter-interview-2',
        candidateName: 'Sarah Jenkins',
        candidateInitials: 'SJ',
        jobTitle: 'Product Designer (Design Systems)',
        startsAt: '2026-12-16T14:00:00Z',
        endsAt: '2026-12-16T14:45:00Z',
        status: 'upcoming',
        format: 'in-person',
    },
    {
        id: 'recruiter-interview-3',
        candidateName: 'Elena Rostova',
        candidateInitials: 'ER',
        jobTitle: 'Senior Frontend Specialist',
        startsAt: '2026-12-03T11:00:00Z',
        endsAt: '2026-12-03T11:45:00Z',
        status: 'completed',
        format: 'video',
    },
];