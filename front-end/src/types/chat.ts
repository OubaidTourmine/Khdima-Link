// Shared message view and API types for both workspaces.

export type ChatMessage = {
    id: string;
    sender: 'candidate' | 'recruiter';
    text: string;
    time: string;
};

export type ApiMessage = {
    id: number;
    senderId: string | number;
    text: string;
    createdAt: string;
};

export type ApiConversation = {
    id: number;
    applicationId: number;
    candidateId: string | number;
    recruiterId: string | number | null;
    otherParticipant: { firstName: string | null; lastName: string | null };
    company: { id: number; name: string } | null;
    job: { id: number; title: string | null };
    unreadCount: number;
    latestMessage: ApiMessage | null;
};

export type ConversationsResponse = {
    conversations: ApiConversation[];
};

export type MessagesResponse = {
    messages: ApiMessage[];
};
