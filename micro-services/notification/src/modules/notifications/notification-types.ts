import { NotificationType } from "../../generated/prisma/enums.js";
import type { NotificationRole } from "../../middleware/require-role.js";

export const ROLE_NOTIFICATION_TYPES = {
    CANDIDATE: [
        NotificationType.INTERVIEW_SCHEDULED,
        NotificationType.INTERVIEW_UPDATED,
        NotificationType.APPLICATION_REJECTED,
        NotificationType.APPLICATION_ACCEPTED,
        NotificationType.APPLICATION_SHORTLISTED,
        NotificationType.NEW_MESSAGE,
    ],
    RECRUITER: [
        NotificationType.NEW_APPLICATION,
        NotificationType.COMPANY_MEMBER_REMOVED,
        NotificationType.COMPANY_INVITATION_CREATED,
        NotificationType.NEW_MESSAGE,
    ],
} as const satisfies Record<NotificationRole, readonly NotificationType[]>;
