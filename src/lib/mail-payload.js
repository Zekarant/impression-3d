// Contenu de l'e-mail « ton devis est prêt ». Module pur (aucune variable d'env,
// aucun accès réseau) : utilisé par la route serveur api/notify et testable seul.

// Les noms viennent du demandeur : on les borne pour qu'un texte long ou gênant
// ne remplisse pas un e-mail envoyé depuis l'adresse du propriétaire.
export const clip = (s, max) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

const euros = (n) => `${Number(n).toFixed(2).replace('.', ',')} €`;

// E-mail « ta pièce est prête » (la demande vient de passer à « Terminé »).
export function buildReadyEmail(request, appUrl) {
  const total = Number(request.estimate?.total);
  const due = total > 0 && !request.paid ? ` Montant à régler : ${euros(total)}.` : '';
  const name = clip(request.firstName, 40);
  const part = clip(request.partName, 80) || 'ta pièce';
  const subject = `« ${part} » est prête à être récupérée`;
  const text = [
    `Bonjour ${name},`,
    '',
    `Ta pièce « ${part} » est imprimée : tu peux venir la récupérer.${due}`,
    '',
    `Suivi : ${appUrl}`,
  ].join('\n');
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#18181b;max-width:480px;margin:auto">
<p>Bonjour ${escapeHtml(name)},</p>
<p>Ta pièce <strong>${escapeHtml(part)}</strong> est imprimée : tu peux venir la récupérer.</p>
${due ? `<p style="font-size:18px;font-weight:bold">${escapeHtml(due.trim())}</p>` : ''}
<p><a href="${escapeHtml(appUrl)}" style="color:#7c3aed">Voir ma demande</a></p>
</body></html>`;
  return { subject, text, html };
}

// request : demande lue dans Firestore (jamais fournie par le client).
export function buildQuoteEmail(request, appUrl) {
  const est = request.estimate || {};
  const price = euros(est.total);
  const details = [
    est.grams > 0 ? `${Number(est.grams).toFixed(0)} g` : null,
    est.hours > 0 ? `${Number(est.hours).toFixed(1)} h d'impression` : null,
  ].filter(Boolean).join(' · ');
  const name = clip(request.firstName, 40);
  const part = clip(request.partName, 80) || 'ta demande';

  const subject = `Ton devis pour « ${part} » : ${price}`;
  const text = [
    `Bonjour ${name},`,
    '',
    `Le prix proposé pour « ${part} » est de ${price}${details ? ` (${details})` : ''}.`,
    '',
    `Ouvre « Mes demandes » pour l'accepter ou le refuser : ${appUrl}`,
    "Ta demande n'entrera en file qu'après ton accord.",
  ].join('\n');
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#18181b;max-width:480px;margin:auto">
<p>Bonjour ${escapeHtml(name)},</p>
<p>Le prix proposé pour <strong>${escapeHtml(part)}</strong> :</p>
<p style="font-size:32px;font-weight:bold;margin:8px 0">${escapeHtml(price)}</p>
${details ? `<p style="color:#71717a;margin-top:0">${escapeHtml(details)}</p>` : ''}
<p><a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#7c3aed;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Accepter ou refuser le prix</a></p>
<p style="color:#71717a;font-size:13px">Ta demande n'entrera en file d'attente qu'après ton accord.</p>
</body></html>`;
  return { subject, text, html };
}
