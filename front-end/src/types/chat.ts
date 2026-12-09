// Data types for the candidate messages feature.
export type ChatMessage = {
    id: string;
    sender: 'candidate' | 'recruiter';
    text: string;
    time: string;
};