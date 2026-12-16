import type { RequestHandler } from 'express';
import { getServiceStatus } from './company.service.js';

export function createStatusController(serviceName: string): RequestHandler {
  return (_request, response) => {
    response.json(getServiceStatus(serviceName));
  };
}
