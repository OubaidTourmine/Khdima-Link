import type { ChatMessage } from '../../types/chat';

export interface Conversation {
    id: string;             // e.g., "conv-3"
    name: string;           // Smiyt recruiter (e.g., "Sara Mansouri")
    initials: string;       // 7rouf recruiter (e.g., "SM")
    company: string;        // Smiyt l-charika (e.g., "OCP")
    companyInitial: string; // 7arf l-charika (e.g., "O")
    role: string;           // L-poste (e.g., "Frontend Developer")
    unread: boolean;        // Wach mazal ma t-qrach? (true/false)
    messages: ChatMessage[];    // Lista dyal les messages f had chat
}
