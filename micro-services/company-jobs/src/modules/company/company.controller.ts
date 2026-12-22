import type { RequestHandler } from 'express';
import type { RecruiterAuthLocals } from '../../middleware/identity-recruiter-auth.js';
import { parseCompanyId } from '../memberships/membership-input.js';
import { parseCompanyInput, parseCompanyPatch } from './company.input.js';
import { parseCompanyLogo } from './company-logo.input.js';
import {
    createCompany, deleteMyCompany, getCompanyLogo, getCompanyProfile, getMyCompanyProfile, replaceMyCompanyLogo, updateMyCompanyProfile,
} from './company.service.js';

export const getCompany: RequestHandler<{ id: string }> = async (request, response) => {
    response.json(await getCompanyProfile(parseCompanyId(request.params.id)));
};

export const getMyCompany: RequestHandler<object, unknown, unknown, object, RecruiterAuthLocals> =
    async (_request, response) => {
        const { tag, profile } = await getMyCompanyProfile(response.locals.identityUserId);
        if (tag !== null) response.set("Membership-ETag", tag);
        response.json(profile);
    };

export const patchMyCompany: RequestHandler<object, unknown, unknown, object, RecruiterAuthLocals> =
    async (request, response) => {
        response.json(await updateMyCompanyProfile(response.locals.identityUserId, parseCompanyPatch(request.body)));
    };

export const removeMyCompany: RequestHandler<object, unknown, unknown, object, RecruiterAuthLocals> =
    async (request, response) => {
        await deleteMyCompany(response.locals.identityUserId, request.get("If-Match"));
        response.sendStatus(204);
    };

export const fetchCompanyLogo: RequestHandler<{ id: string }> = async (request, response) => {
    const logo = await getCompanyLogo(parseCompanyId(request.params.id));
    response.type(logo.mediaType)
        .set({ "Cache-Control": "public, no-cache", "X-Content-Type-Options": "nosniff" })
        .send(Buffer.from(logo.content));
};

export const putMyCompanyLogo: RequestHandler<object, unknown, unknown, object, RecruiterAuthLocals> =
    async (request, response) => {
        const image = parseCompanyLogo(request.get("Content-Type"), request.body);
        response.json(await replaceMyCompanyLogo(response.locals.identityUserId, image));
    };

export const postCompany: RequestHandler<object, unknown, unknown, object, RecruiterAuthLocals> =
    async (request, response) => {
        const company = await createCompany(parseCompanyInput(request.body), response.locals.identityUserId);
        if (!company) {
            response.status(409).json({ error: "Recruiter already belongs to another company" });
            return;
        }
        response.status(201).json(company);
    };
