import { useState } from 'react';
import { Download, Loader } from 'lucide-react';

// `receipt` : après paiement, télécharge la facture si elle existe, sinon le reçu.
export default function RequestPdfButton({ request, receipt = false }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const invoice = receipt && Boolean(request.invoice);

  const download = async () => {
    setLoading(true);
    setError(false);
    try {
      const { downloadInvoicePdf, downloadQuotePdf, downloadReceiptPdf } = await import('../../lib/quote-pdf');
      (invoice ? downloadInvoicePdf : receipt ? downloadReceiptPdf : downloadQuotePdf)(request);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  const Icon = loading ? Loader : Download;
  const label = invoice ? 'Télécharger la facture PDF' : receipt ? 'Télécharger le reçu PDF' : 'Télécharger le devis PDF';
  return (
    <div className="mt-3">
      <button type="button" className="btn btn-secondary" disabled={loading} onClick={download}>
        <Icon size={16} aria-hidden="true" className={loading ? 'animate-spin' : undefined} />
        {loading ? 'Préparation du PDF…' : label}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-rose-700">Le PDF n’a pas pu être préparé. Réessaie.</p>}
    </div>
  );
}
