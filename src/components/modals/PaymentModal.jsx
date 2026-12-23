import { officialQuote } from '../../lib/quote-order';
import { useState } from 'react';
import { Euro } from 'lucide-react';
import { PAYMENT_METHODS, paidAmount, paymentMethodLabel } from '../../lib/payments';
import { formatEuros } from '../../lib/utils';
import Modal from '../ui/Modal';
import Field from '../ui/Field';
import RequestPdfButton from '../request/RequestPdfButton';
import { seller } from '../../constants/order-info';
import { ADDRESS_MAX_LENGTH } from '../../lib/invoices';

export default function PaymentModal({ request, onSave, onClose }) {
  const [method, setMethod] = useState(paymentMethodLabel(request.paymentMethod) ? request.paymentMethod : '');
  const [address, setAddress] = useState('');
  const [addressRefused, setAddressRefused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const willInvoice = seller.professional && !request.invoice;
  const ready = Boolean(method) && (!willInvoice || addressRefused || Boolean(address.trim()));
  const amount = paidAmount(request) ?? officialQuote(request)?.total;

  const save = async (nextMethod) => {
    setSaving(true);
    setError('');
    try {
      await onSave(nextMethod, addressRefused ? '' : address);
    } catch (e) {
      setError(e.code === 'request-changed' ? e.message : 'Le paiement n’a pas pu être enregistré. Réessaie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={saving ? undefined : onClose} labelledBy="payment-title">
      <h3 id="payment-title" className="flex items-center gap-2 text-xl font-bold text-zinc-900">
        <Euro size={20} className="text-violet-700" aria-hidden="true" />
        {request.paid ? 'Gérer le paiement' : 'Enregistrer le paiement'}
      </h3>
      <div className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-violet-50 p-3 text-violet-950">
        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{request.partName}</span>
        <strong className="whitespace-nowrap">{formatEuros(amount)}</strong>
      </div>
      <form onSubmit={event => { event.preventDefault(); if (!saving && ready) void save(method); }} className="space-y-4">
        <Field label="Mode de paiement" htmlFor="payment-method">
          <select id="payment-method" className="field" disabled={saving} value={method} required
            onChange={event => setMethod(event.target.value)}>
            <option value="" disabled>Choisir un mode</option>
            {Object.entries(PAYMENT_METHODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        {request.invoice ? (
          <div className="text-sm text-stone-700">
            <p>Facture <strong>{request.invoice.number}</strong> émise. Elle ne change pas si tu modifies ou annules ce paiement. En cas d’erreur, il faut établir un avoir.</p>
            <RequestPdfButton request={request} receipt />
          </div>
        ) : willInvoice && (
          <div className="space-y-3">
            <Field label="Adresse du client" htmlFor="payment-address">
              <textarea id="payment-address" className="field" rows={3} maxLength={ADDRESS_MAX_LENGTH} autoComplete="off"
                disabled={saving || addressRefused} required={!addressRefused} value={addressRefused ? '' : address}
                aria-describedby="payment-invoice" onChange={event => setAddress(event.target.value)} />
            </Field>
            <label className="flex items-start gap-2 text-sm text-stone-700">
              <input type="checkbox" className="mt-0.5 size-4 accent-violet-700" checked={addressRefused} disabled={saving}
                onChange={event => setAddressRefused(event.target.checked)} />
              <span>Le client est un particulier et ne veut pas donner son adresse.</span>
            </label>
            <p id="payment-invoice" className="text-sm text-stone-700">Une facture numérotée sera émise à l’enregistrement du paiement. Elle ne pourra plus être modifiée.</p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Fermer</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !ready}>
            {saving ? 'Enregistrement…' : request.paid ? 'Enregistrer' : 'Marquer comme payé'}
          </button>
        </div>
        {request.paid && <button type="button" className="atelier-link min-h-11 text-sm" disabled={saving} onClick={() => save(null)}>
          Annuler le paiement
        </button>}
      </form>
    </Modal>
  );
}
