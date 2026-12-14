export const DEFAULT_STATE = {
  requests: [],
  publicQueue: [],
  publicReviews: [],
  spools: [],
  printRecipes: {},
  adminPin: null,
  webhookUrl: '',
  lastAdminSeen: 0,
  pricing: null,
  stockColors: null,
  queuePausedUntil: null,
};

export const isFilamentRefund = (request, patch) => request?.filamentUsed?.length && patch.filamentUsed?.length === 0;
