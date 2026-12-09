import type { RecruiterConversation } from '../types/chat';

export const initialRecruiterConversations: RecruiterConversation[] = [
    {
        id: 'rec-conv-1',
        name: 'Alex Martin',
        initials: 'AM',
        jobTitle: 'Senior Frontend Engineer',
        unread: false,
        messages: [
            {
                id: 'rec-msg-1',
                sender: 'candidate',
                text: 'Thank you for the interview details.',
                time: '10:42 AM',
            },
            {
                id: 'rec-msg-6',
                sender: 'recruiter',
                text: 'ok.',
                time: '10:42 AM',
            },
        ],
    },
    {
        id: 'rec-conv-2',
        name: 'Sarah Williams',
        initials: 'SW',
        jobTitle: 'Product Designer',
        unread: true,
        messages: [
            {
                id: 'rec-msg-2',
                sender: 'candidate',
                text: "I'm available on Thursday.",
                time: 'Yesterday',
            },
        ],
    },
    {
        id: 'rec-conv-3',
        name: 'Michael Lee',
        initials: 'ML',
        jobTitle: 'Backend Developer',
        unread: false,
        messages: [
            {
                id: 'rec-msg-3',
                sender: 'candidate',
                text: "I've sent my updated CV.",
                time: 'Oct 12',
            },
        ],
    },
    {
        id: 'rec-conv-4',
        name: 'David Kim',
        initials: 'DK',
        jobTitle: 'Full Stack Developer',
        unread: false,
        messages: [
            {
                id: 'rec-msg-4',
                sender: 'candidate',
                text: 'Confirmed for the technical screening.',
                time: 'Oct 09',
            },
        ],
    },
];