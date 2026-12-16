import { officialQuote, printEstimate } from './quote-order.js';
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
  const total = officialQuote(request)?.total;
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

const page = (name, paragraphs, appUrl, label) => `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#18181b;max-width:480px;margin:auto">
<p>Bonjour ${escapeHtml(name)},</p>
${paragraphs.map(p => `<p>${p}</p>`).join('\n')}
<p><a href="${escapeHtml(appUrl)}" style="color:#7c3aed">${escapeHtml(label)}</a></p>
</body></html>`;

// E-mail « l'impression a commencé » (la demande vient de passer à « En impression »).
export function buildPrintingEmail(request, appUrl) {
  const name = clip(request.firstName, 40);
  const part = clip(request.partName, 80) || 'ta pièce';
  const hours = Number(printEstimate(request)?.hours);
  const duration = hours > 0 ? ` Durée estimée : ${hours.toFixed(1).replace('.', ',')} h.` : '';
  return {
    subject: `L’impression de « ${part} » a commencé`,
    text: [`Bonjour ${name},`, '', `L’impression de « ${part} » vient de commencer.${duration}`, '', `Suivi : ${appUrl}`].join('\n'),
    html: page(name, [`L’impression de <strong>${escapeHtml(part)}</strong> vient de commencer.${escapeHtml(duration)}`], appUrl, 'Suivre ma demande'),
  };
}

// E-mail « demande refusée », avec le motif saisi par le propriétaire.
export function buildRejectedEmail(request, appUrl) {
  const name = clip(request.firstName, 40);
  const part = clip(request.partName, 80) || 'ta demande';
  const reason = clip(request.ownerNotes, 500);
  return {
    subject: `Ta demande « ${part} » n’a pas pu être acceptée`,
    text: [`Bonjour ${name},`, '', `Ta demande « ${part} » n’a pas pu être acceptée.`, ...(reason ? ['', `Motif : ${reason}`] : []),
      '', `Tu peux envoyer une nouvelle demande : ${appUrl}`].join('\n'),
    html: page(name, [`Ta demande <strong>${escapeHtml(part)}</strong> n’a pas pu être acceptée.`,
      ...(reason ? [`Motif : ${escapeHtml(reason)}`] : [])], appUrl, 'Voir mes demandes'),
  };
}

// E-mail après le retrait : remerciement et invitation à laisser un avis.
export function buildPickedUpEmail(request, appUrl) {
  const name = clip(request.firstName, 40);
  const part = clip(request.partName, 80) || 'ta pièce';
  return {
    subject: `Qu’as-tu pensé de « ${part} » ?`,
    text: [`Bonjour ${name},`, '', `Merci d’avoir récupéré « ${part} » !`,
      'Ta note aide les prochains demandeurs : tu peux la laisser en une minute dans « Mes demandes ».', '', appUrl].join('\n'),
    html: page(name, [`Merci d’avoir récupéré <strong>${escapeHtml(part)}</strong> !`,
      'Ta note aide les prochains demandeurs : tu peux la laisser en une minute dans « Mes demandes ».'], appUrl, 'Donner mon avis'),
  };
}

// request : demande lue dans Firestore (jamais fournie par le client).
export function buildQuoteEmail(request, appUrl) {
  const est = officialQuote(request) || {};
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
