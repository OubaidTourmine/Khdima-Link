import { Router } from 'express';
import { createStatusController } from './company.controller.js';

export function createCompanyRouter(serviceName: string) {
  const router = Router();
  router.get('/status', createStatusController(serviceName));
  return router;
}
