// Kanjibo shared type dyal message wa7da; ma kanjiboch data mn backend.
import type { ChatMessage } from '../../types/chat';

// Type kaywsef structure dyal conversation f recruiter side; ma kaycree ta conversation.
export type RecruiterConversation = {
    id: string; // Unique ID dyal conversation kamla, machi ID dyal candidate wela message.
    name: string; // Smiya dyal candidate li recruiter kayhder m3ah, b7al 'Alex Martin'.
    initials: string; // L7rouf li kaybano f avatar, b7al 'AM'.
    jobTitle: string; // Smiya dyal poste, b7al 'Frontend Engineer'; machi auth role.
    unread: boolean; // true: kayna message mazal ma t9ratch mn recruiter; false: conversation m9riya.
    messages: ChatMessage[]; // Array dyal messages f had conversation; kola item kaytbe3 type ChatMessage.
};
