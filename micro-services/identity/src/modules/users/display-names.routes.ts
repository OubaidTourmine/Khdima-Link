import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma";
import { HttpError } from "../../middleware/errorHandler";
import { requireDisplayNamesService } from "../../middleware/requireRecruiterLookupService";

const router = Router();
const request = z.object({ userIds: z.array(z.uuid()).min(1).max(1000) });

router.post("/display-names", requireDisplayNamesService, async (req, res) => {
    const parsed = request.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, "Invalid userIds");
    const users = await prisma.user.findMany({
        where: { id: { in: parsed.data.userIds } },
        select: { id: true, firstName: true, lastName: true },
    });
    res.json({ users });
});

export default router;
