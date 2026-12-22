import express from 'express';
import { errorHandler } from './middleware/error-handler.js';
import { companyProfileRouter } from './modules/company/company.routes.js';
import { companyInvitationRouter, invitationRouter } from './modules/invitations/invitation-routes.js';
import jobsRouter, { internalJobRouter, internalJobSummaryRouter } from './modules/jobs/job-routes.js';
import {
  internalMembershipRouter,
  internalRecruiterRouter,
  membershipRouter,
} from './modules/memberships/membership-routes.js';
import { recruiterJobRouter } from './modules/jobs/job-routes.js';

export function createApp(serviceName = 'company-jobs') {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (_request, response) => {
    response.json({ status: 'ok', service: serviceName });
  });
  app.use('/api/company-jobs/jobs', jobsRouter);
  app.use('/api/company-jobs/companies', companyInvitationRouter, companyProfileRouter, membershipRouter);
  app.use('/api/company-jobs/invitations', invitationRouter);
  app.use('/internal/companies', internalMembershipRouter, internalJobRouter);
  app.use('/internal/jobs', internalJobSummaryRouter);
  app.use('/internal/recruiters', internalRecruiterRouter);
  app.use('/api/company-jobs/recruiter/jobs', recruiterJobRouter);

  app.use(express.json({ limit: '100kb' }));
  app.use((_request, response) => {
    response.status(404).json({ error: 'not_found' });
  });
  app.use(errorHandler);
  return app;
}

export default createApp(process.env.SERVICE_NAME || 'company-jobs');
