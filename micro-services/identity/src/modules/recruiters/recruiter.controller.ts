import type { Request, Response } from "express";
import { z } from "zod";

import { HttpError } from "../../middleware/errorHandler";
import { requireActiveRecruiter } from "./recruiter.service";

const identityId = z.uuid();

export async function getRecruiterEligibility(req: Request, res: Response) {
    const id = identityId.safeParse(req.params.userId);
    if (!id.success) throw new HttpError(400, "Invalid Identity user ID");

    await requireActiveRecruiter(id.data.toLowerCase());
    res.sendStatus(204);
}
