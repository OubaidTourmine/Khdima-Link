// Only the existing technical status response is implemented here.
// Future company use cases belong in this layer, independently of Express.
export function getServiceStatus(serviceName: string) {
  return {
    service: serviceName,
    status: 'starter-ready',
    message: 'Replace this endpoint with the first real service contract.',
  };
}
