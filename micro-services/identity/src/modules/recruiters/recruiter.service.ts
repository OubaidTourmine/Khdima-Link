import { HttpError } from "../../middleware/errorHandler";
import { findActiveRecruiter } from "./recruiter.repository";

export async function requireActiveRecruiter(userId: string) {
    if (!await findActiveRecruiter(userId)) throw new HttpError(404, "Recruiter not found");
}
