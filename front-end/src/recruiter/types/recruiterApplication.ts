


export type RecruiterApplicationStatus =
    | 'SUBMITTED'
    | 'UNDER_REVIEW'
    | 'SHORTLISTED'
    | 'INTERVIEW'
    | 'ACCEPTED'
    | 'REJECTED';

 export interface RecruiterApplication {
    id: number;
    recruiterUserId?: string | null;
    candidateId: number | null;
    candidateName?: string | null;
    candidateRole?: string | null;
    candidateLocation?: string | null;
    avatarUrl?: string | null;
    status: RecruiterApplicationStatus;
    createdAt: string;
    applicationNote: string | null;
    cvFilename: string | null;
    cvUrl?: string;
    cvSizeBytes?: number;
}
