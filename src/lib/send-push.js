import { sendNotification } from 'web-push';

function pushEndpoint(value) {
  try {
    const url = new URL(value);
    const trustedHost = url.hostname === 'fcm.googleapis.com'
      || url.hostname === 'updates.push.services.mozilla.com'
      || url.hostname.endsWith('.push.apple.com')
      || url.hostname.endsWith('.notify.windows.com');
    return url.protocol === 'https:' && trustedHost && !url.port && !url.username && !url.password
      && !url.hash && url.pathname !== '/' ? url.href : null;
  } catch {
    return null;
  }
}

// `headers` : jeton Firebase de l'appelant (et son jeton App Check s'il en a un).
export async function sendRequestPush({ documentsUrl, headers, ownerUid, requestId, event, vapidDetails }) {
  const devicesUrl = `${documentsUrl}/pushSubscriptions/${encodeURIComponent(ownerUid)}/devices`;
  try {
    const response = await fetch(`${devicesUrl}?pageSize=50`, { headers });
    if (!response.ok) return 'failed';
    const { documents = [] } = await response.json();
    const results = await Promise.all(documents.map(async device => {
      const { fields } = device;
      const endpoint = pushEndpoint(fields?.endpoint?.stringValue);
      const p256dh = fields?.p256dh?.stringValue;
      const auth = fields?.auth?.stringValue;
      if (!endpoint || !p256dh || !auth) return 'none';
      try {
        await sendNotification({ endpoint, keys: { p256dh, auth } },
          JSON.stringify({ event, requestId }), { vapidDetails, TTL: 86_400, timeout: 5000 });
        return 'sent';
      } catch (error) {
        const id = device.name?.split('/').pop();
        if ([404, 410].includes(error.statusCode) && /^[a-f0-9]{64}$/.test(id ?? '')) {
          await fetch(`${devicesUrl}/${id}`, { method: 'DELETE', headers }).catch(() => {});
          return 'none';
        }
        return 'failed';
      }
    }));
    if (results.includes('sent')) return 'sent';
    return results.includes('failed') ? 'failed' : 'none';
  } catch {
    return 'failed';
  }
}
