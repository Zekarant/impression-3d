import { useState } from 'react';
import { Download, Loader } from 'lucide-react';

export default function RequestPdfButton({ request, receipt = false }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const download = async () => {
    setLoading(true);
    setError(false);
    try {
      const { downloadQuotePdf, downloadReceiptPdf } = await import('../../lib/quote-pdf');
      (receipt ? downloadReceiptPdf : downloadQuotePdf)(request);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  const Icon = loading ? Loader : Download;
  return (
    <div className="mt-3">
      <button type="button" className="btn btn-secondary" disabled={loading} onClick={download}>
        <Icon size={16} aria-hidden="true" className={loading ? 'animate-spin' : undefined} />
        {loading ? 'Préparation du PDF…' : receipt ? 'Télécharger le reçu PDF' : 'Télécharger le devis PDF'}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-rose-700">Le PDF n’a pas pu être préparé. Réessaie.</p>}
    </div>
  );
}
