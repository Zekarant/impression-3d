export function canAttachCompletionPhoto(request) {
  return typeof request?.ownerUid === 'string' && request.ownerUid.length > 0
    && !request.retentionCleanup && !request.detailsPurgedAt
    && ['completed', 'picked_up'].includes(request.status);
}

export function hasPhotoConsent(request, feedback) {
  return request?.hasCompletionPhoto === true && feedback?.photoConsent === true
    && (feedback.photoConsentVersion ?? null) === (request.completionPhotoVersion ?? null);
}
