import { useState } from 'react';
import { Webhook, Send, Check, AlertCircle, Settings2, Euro, Tag } from 'lucide-react';
import Modal from '../ui/Modal';
import Field from '../ui/Field';
import { detectWebhookType, testWebhook } from '../../lib/webhook';
import { DEFAULT_PRICING } from '../../lib/pricing';
import { MATERIALS } from '../../constants/materials';
import { configuredPromotions, isValidPromotion, promotionDraft, readPromotionDraft } from '../../lib/promotions';
import { uid } from '../../lib/utils';
import PromotionSettings from './PromotionSettings';

export default function SettingsModal({ currentUrl, currentPricing, onSave, onClose }) {
  const [tab, setTab] = useState('webhook');
  const [url, setUrl] = useState(currentUrl || '');
  const [pricing, setPricing] = useState({ ...DEFAULT_PRICING, ...(currentPricing || {}) });
  const [promotions, setPromotions] = useState(() => configuredPromotions(currentPricing)
    .map(offer => ({ ...promotionDraft(offer), id: uid() })));
  const [editingPromotion, setEditingPromotion] = useState(null);
  const [promotionError, setPromotionError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const type = detectWebhookType(url);

  const handleTest = async () => {
    if (!url.trim()) return;
    setTesting(true);
    setTestResult(null);
    const ok = await testWebhook(url);
    setTestResult(ok ? 'success' : 'error');
    setTesting(false);
  };

  const handleSave = async () => {
    const offers = promotions.map(draft => ({ ...readPromotionDraft({ ...draft, enabled: true }), enabled: draft.enabled }));
    const invalid = offers.findIndex(offer => !isValidPromotion(offer));
    if (invalid !== -1) {
      setPromotionError(true);
      setEditingPromotion(promotions[invalid].id);
      setTab('promotion');
      return;
    }
    setSaving(true);
    setSaveError(false);
    try {
      await onSave({ webhookUrl: url.trim(), pricing: { ...pricing, promotion: null, promotions: offers } });
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} size="lg">
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-700 mb-2">
        <Settings2 className="w-3.5 h-3.5" aria-hidden="true" /> Paramètres
      </div>
      <h3 className="text-2xl font-semibold tracking-tight text-zinc-900 mb-4">Configuration</h3>

      {/* Onglets */}
      <div className="flex flex-wrap gap-1 mb-5 border-b border-zinc-200">
        <TabBtn active={tab === 'webhook'} onClick={() => setTab('webhook')} icon={Webhook}>Notifications</TabBtn>
        <TabBtn active={tab === 'pricing'} onClick={() => setTab('pricing')} icon={Euro}>Tarifs</TabBtn>
        <TabBtn active={tab === 'promotion'} onClick={() => setTab('promotion')} icon={Tag}>Promotions</TabBtn>
      </div>

      {tab === 'webhook' && (
        <WebhookSettings
          url={url}
          setUrl={(v) => { setUrl(v); setTestResult(null); }}
          type={type}
          testing={testing}
          testResult={testResult}
          onTest={handleTest}
        />
      )}

      {tab === 'pricing' && (
        <PricingSettings pricing={pricing} setPricing={setPricing} />
      )}
      {tab === 'promotion' && (
        <PromotionSettings drafts={promotions} selected={editingPromotion} error={promotionError}
          onSelect={id => { setEditingPromotion(id); setPromotionError(false); }}
          onChange={drafts => { setPromotions(drafts); setPromotionError(false); }} />
      )}

      {saveError && <p role="alert" className="mt-4 text-sm text-rose-700">L’enregistrement a échoué. Réessaie.</p>}
      <div className="flex gap-2 mt-6 justify-end">
        <button onClick={onClose} className="btn btn-secondary">Annuler</button>
        <button onClick={handleSave} disabled={saving} className="btn btn-primary">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>
    </Modal>
  );
}

function TabBtn({ active, onClick, icon: Icon, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition ${
        active
          ? 'text-violet-700 border-violet-600'
          : 'text-zinc-500 border-transparent hover:text-zinc-900'
      }`}
    >
      <Icon className="w-4 h-4" aria-hidden="true" /> {children}
    </button>
  );
}

function WebhookSettings({ url, setUrl, type, testing, testResult, onTest }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs space-y-1.5 text-amber-900">
        <div className="font-semibold">Comment obtenir un webhook ?</div>
        <div><strong>Discord</strong> (recommandé) :</div>
        <ol className="list-decimal list-inside space-y-0.5 ml-1">
          <li>Ouvre/crée un canal sur ton serveur Discord</li>
          <li>Icône ⚙️ du canal → Intégrations → Webhooks → Nouveau webhook</li>
          <li>Copie l'URL du webhook et colle-la ci-dessous</li>
          <li>Active les notifs Discord sur ton tel pour ce canal</li>
        </ol>
        <div className="mt-1"><strong>Slack</strong> : Apps → Incoming Webhooks → Add to workspace → copier l'URL.</div>
      </div>

      <Field label="URL du webhook">
        <input
          type="url"
          className="field font-mono text-sm"
          placeholder="https://discord.com/api/webhooks/…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </Field>

      {url && type && (
        <div className="text-xs flex items-center gap-1.5 text-zinc-600">
          <Webhook className="w-3.5 h-3.5" />
          Type détecté : <span className="font-bold">{type}</span>
        </div>
      )}

      {testResult === 'success' && (
        <div className="rounded-lg p-3 border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm flex items-center gap-2">
          <Check className="w-4 h-4" /> Test envoyé ! Vérifie ton canal.
        </div>
      )}
      {testResult === 'error' && (
        <div className="rounded-lg p-3 border border-rose-200 bg-rose-50 text-rose-800 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <div>Échec de l'envoi. Vérifie l'URL. Sur certains réseaux d'entreprise les webhooks sont bloqués.</div>
        </div>
      )}

      <button onClick={onTest} disabled={!url.trim() || testing} className="btn btn-secondary">
        <Send className={`w-3.5 h-3.5 ${testing ? 'spin-slow' : ''}`} />
        {testing ? 'Envoi…' : 'Tester le webhook'}
      </button>
    </div>
  );
}

function PricingSettings({ pricing, setPricing }) {
  const update = (k, v) => setPricing({ ...pricing, [k]: v });
  const num = (v) => parseFloat(v) || 0;
  const materialPrices = pricing.filamentPricesByMaterial ?? {};

  const updateMaterialPrice = (material, value) => {
    const rates = { ...materialPrices };
    if (value === '') delete rates[material];
    else if (Number.isFinite(Number(value)) && Number(value) >= 0) rates[material] = Number(value);
    update('filamentPricesByMaterial', rates);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-500">
        Ces tarifs servent aux estimations et aux devis.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Prix filament par défaut" htmlFor="pricing-filament" hint="€ par kg">
          <input id="pricing-filament" type="number" step="0.5" className="field" value={pricing.filamentPricePerKg}
            onChange={(e) => update('filamentPricePerKg', num(e.target.value))} />
        </Field>
        <Field label="Tarif machine" hint="€ par heure d'impression">
          <input type="number" step="0.1" className="field" value={pricing.machineHourlyRate}
            onChange={(e) => update('machineHourlyRate', num(e.target.value))} />
        </Field>
        <Field label="Remplissage par défaut" hint="0 à 1 (ex: 0.20 = 20 %)">
          <input type="number" step="0.05" min="0" max="1" className="field" value={pricing.defaultInfill}
            onChange={(e) => update('defaultInfill', num(e.target.value))} />
        </Field>
        <Field label="Densité filament" hint="g/cm³ — PLA ≈ 1.24, PETG ≈ 1.27">
          <input type="number" step="0.01" className="field" value={pricing.defaultDensity}
            onChange={(e) => update('defaultDensity', num(e.target.value))} />
        </Field>
        <Field label="Vitesse" hint="cm³ imprimés par heure">
          <input type="number" step="1" className="field" value={pricing.speedCm3PerHour}
            onChange={(e) => update('speedCm3PerHour', num(e.target.value))} />
        </Field>
        <Field label="Marge" hint="0 à 1 (ex: 0.10 = +10 %)">
          <input type="number" step="0.05" min="0" max="1" className="field" value={pricing.margin}
            onChange={(e) => update('margin', num(e.target.value))} />
        </Field>
      </div>
      <fieldset className="border-t border-zinc-200 pt-3">
        <legend className="font-semibold text-sm">Tarifs par matériau</legend>
        <p className="text-sm text-zinc-600 mb-3">En euros par kilo. Un champ vide reprend le tarif filament par défaut.</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Object.entries(MATERIALS).map(([key, { name }]) => (
            <label key={key} className="flex flex-col gap-1 text-sm">
              {name}
              <input type="number" min="0" step="0.01" className="field"
                placeholder={String(pricing.filamentPricePerKg)}
                value={materialPrices[key] ?? ''}
                onChange={(e) => updateMaterialPrice(key, e.target.value)} />
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
