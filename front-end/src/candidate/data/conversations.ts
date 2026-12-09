import type { Conversation } from '../types/chat';

export const initialConversations: Conversation[] = [
    {
        id: 'conv-1',
        name: 'Sarah Chen',
        initials: 'SC',
        company: 'Stripe',
        companyInitial: 'S',
        role: 'Senior Frontend Engineer',
        unread: false,
        messages: [
            {
                id: 'msg-1',
                sender: 'recruiter',
                text: 'Hi Alex! Are you available for a technical video call on Thursday?',
                time: '10:30 AM',
            },
            {
                id: 'msg-2',
                sender: 'candidate',
                text: 'Hi Sarah! Yes, Thursday works for me.',
                time: '10:42 AM',
            },
        ],
    },
    {
        id: 'conv-2',
        name: 'Marcus Hayes',
        initials: 'MH',
        company: 'Linear',
        companyInitial: 'L',
        role: 'Product Designer',
        unread: true,
        messages: [
            {
                id: 'msg-3',
                sender: 'recruiter',
                text: 'We loved your design systems portfolio walkthrough.',
                time: 'Yesterday',
            },
        ],
    },
    {
        id: 'conv-3',
        name: 'Elena Rostova',
        initials: 'EL',
        company: 'Supabase',
        companyInitial: 'SB',
        role: 'Full Stack Engineer',
        unread: false,
        messages: [
            {
                id: 'msg-4',
                sender: 'recruiter',
                text: 'Hi Alex, Elena from Supabase Talent here. We have confirmed your candidate dossier for the Full Stack opening.',
                time: 'Oct 12 11:20 AM',
            },
            {
                id: 'msg-5',
                sender: 'recruiter',
                text: 'Your application has been shortlisted for team review. We will notify you here once the engineering manager provides their round two feedback.',
                time: 'Oct 12 11:22 AM',
            },
        ],
    },
    {
        id: 'conv-4',
        name: 'David Kim',
        initials: 'DK',
        company: 'Figma',
        companyInitial: 'F',
        role: 'Design Technologist',
        unread: false,
        messages: [
            {
                id: 'msg-6',
                sender: 'recruiter',
                text: 'Thanks for clarifying your start date preferences!',
                time: 'Oct 09',
            },
        ],
    },
    {
        id: 'conv-5',
        name: 'David Kim',
        initials: 'DK',
        company: 'Figma',
        companyInitial: 'F',
        role: 'Design Technologist',
        unread: true,
        messages: [
            {
                id: 'msg-6',
                sender: 'recruiter',
                text: 'Thanks for clarifying your start date preferences!',
                time: 'Oct 09',
            },
        ],
    },
];
