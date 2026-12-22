import { Router, json, raw } from 'express';
import type { ErrorRequestHandler } from 'express';
import { requireIdentityRecruiter } from '../../middleware/identity-recruiter-auth.js';
import { MembershipError } from '../memberships/membership-error.js';
import { fetchCompanyLogo, getCompany, getMyCompany, patchMyCompany, postCompany, putMyCompanyLogo, removeMyCompany } from './company.controller.js';
import { CompanyInputError } from './company.input.js';
import { companyLogoMediaTypes, companyLogoSizeLimit } from './company-logo.input.js';

const handleCompanyError: ErrorRequestHandler = (error, _request, response, next) => {
  if (error instanceof MembershipError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof CompanyInputError || error instanceof URIError) {
    response.status(400).json({ error: error instanceof URIError ? 'Invalid company ID' : error.message });
    return;
  }
  next(error);
};

export const companyProfileRouter = Router();
const companyJson = json({ limit: '100kb' });
const companyLogoBody = raw({ type: companyLogoMediaTypes, limit: companyLogoSizeLimit, inflate: false });
companyProfileRouter.post('/', requireIdentityRecruiter, companyJson, postCompany);
companyProfileRouter.get('/me', requireIdentityRecruiter, getMyCompany);
companyProfileRouter.patch('/me', requireIdentityRecruiter, companyJson, patchMyCompany);
companyProfileRouter.delete('/me', requireIdentityRecruiter, removeMyCompany);
companyProfileRouter.put('/me/logo', requireIdentityRecruiter, companyLogoBody, putMyCompanyLogo);
companyProfileRouter.get('/:id/logo', fetchCompanyLogo);
companyProfileRouter.get('/:id', getCompany);
companyProfileRouter.use(handleCompanyError);
