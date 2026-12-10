// Orchestrateur principal de l'app.
// Logique métier déléguée à useRequests / useAuth / useToast,
// rendu délégué aux composants Header / Footer / views / modals.

import { useState, useMemo, useEffect } from 'react';

import { useRequests } from './hooks/useRequests';
import { useAuth } from './hooks/useAuth';
import { useMembers } from './hooks/useMembers';
import { useToast } from './hooks/useToast';
import { useStatusNotifications } from './hooks/useStatusNotifications';

import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import Toast from './components/ui/Toast';

import QueueView from './components/views/QueueView';
import HomeView from './components/views/HomeView';
import PricingView from './components/views/PricingView';
import MyRequestsView from './components/views/MyRequestsView';
import AdminView from './components/views/AdminView';
import SubmissionForm from './components/forms/SubmissionForm';
import AuthGate from './components/auth/AuthGate';

import PinModal from './components/modals/PinModal';
import { isAdminEmail, ADMIN_WHITELIST_ENABLED } from './constants/admin';
import { getCurrentView, VIEW_LINKS } from './constants/views';
import ConfirmModal from './components/modals/ConfirmModal';
import RejectModal from './components/modals/RejectModal';
import SettingsModal from './components/modals/SettingsModal';
import CompleteModal from './components/modals/CompleteModal';
import QuoteModal from './components/modals/QuoteModal';
import { formatEuros } from './lib/utils';
import { computeDeductions, computeRefunds, isLow } from './lib/spools';

export default function PrintQueueApp() {
  const auth = useAuth();
  // En mode cloud, seul un email autorisé (et présent dans firestore.rules) peut
  // lire/écrire les données réservées au propriétaire.
  const canAdmin = auth.enabled && auth.user?.emailVerified === true && isAdminEmail(auth.user.email);
  const {
    data, loading, publicQueue, queuePositions, schedule, spools, stockColors, stats, unseenCount,
    addRequest, updateRequest, deleteRequest, cancelRequest, moveRequest, notifyServerEvent,
    addSpool, updateSpool, deleteSpool,
    setAdminPin, markAdminSeen, setWebhookUrl, setPricing,
  } = useRequests({ admin: canAdmin, ownerUid: auth.user?.uid });
  const members = useMembers(canAdmin ? auth.user : null);
  const { toast, show: showToast } = useToast();
  const statusNotifs = useStatusNotifications(data.requests, auth.user);

  const [currentView, setCurrentView] = useState(getCurrentView);
  const [repeatSource, setRepeatSource] = useState(null);
  const [adminOn, setAdminOn] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  // Le mode propriétaire retombe tout seul si l'utilisateur se déconnecte.
  const isAdmin = adminOn && (!auth.enabled || canAdmin);
  const tab = currentView === 'admin' && !isAdmin ? 'home' : currentView;

  useEffect(() => {
    const handleNavigation = () => {
      const nextView = getCurrentView();
      setCurrentView(nextView);
      if (nextView !== 'new') setRepeatSource(null);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', handleNavigation);
    return () => window.removeEventListener('hashchange', handleNavigation);
  }, []);

  // Modals
  const [pinMode, setPinMode] = useState(null);            // null | 'set' | 'enter'
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [completingId, setCompletingId] = useState(null);
  const [quotingId, setQuotingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  // Si l'utilisateur passe en admin, on note qu'il a vu les demandes pending
  useEffect(() => {
    if (isAdmin) markAdminSeen();
  }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quand l'utilisateur ouvre l'onglet "Mes demandes", on remet le compteur
  // de changements de statut à zéro.
  useEffect(() => {
    if (tab === 'mine') statusNotifs.markAllSeen();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const queueRequests = isAdmin ? data.requests : publicQueue;
  const filteredRequests = useMemo(() => {
    return queueRequests.filter(r => {
      const matchesSearch = !isAdmin || !search ||
        `${r.firstName} ${r.lastName} ${r.partName}`.toLowerCase().includes(search.toLowerCase());
      let matchesStatus = true;
      if (statusFilter === 'active') {
        matchesStatus = r.status === 'pending' || r.status === 'quoted' || r.status === 'accepted' || r.status === 'printing';
      } else if (statusFilter !== 'all') {
        matchesStatus = r.status === statusFilter;
      }
      return matchesSearch && matchesStatus;
    });
  }, [queueRequests, isAdmin, search, statusFilter]);

  // ----- Handlers -----

  const handleAdminToggle = () => {
    if (isAdmin) {
      setAdminOn(false);
      showToast('Mode propriétaire désactivé');
      return;
    }
    // Mode cloud : le droit propriétaire est porté par l'email Google (vérifié
    // aussi côté serveur par firestore.rules). Plus de PIN : il ne protégerait
    // rien puisque les règles ne le connaissent pas.
    if (auth.enabled) {
      if (!auth.user) {
        showToast('Connecte-toi avec Google pour activer le mode propriétaire', 'error');
        return;
      }
      if (!canAdmin) {
        showToast(
          ADMIN_WHITELIST_ENABLED
            ? "Ton compte n'a pas les droits propriétaire"
            : "Aucun email propriétaire configuré (VITE_ADMIN_EMAILS)",
          'error',
        );
        return;
      }
      setAdminOn(true);
      showToast('Mode propriétaire activé');
      return;
    }
    // Mode local (sans Firebase, mono-utilisateur) : authentification par PIN
    setPinMode(data.adminPin ? 'enter' : 'set');
  };

  const handlePinSubmit = async (value) => {
    if (pinMode === 'set') {
      await setAdminPin(value);
      setAdminOn(true);
      setPinMode(null);
      showToast('PIN défini et mode propriétaire activé');
    } else {
      setAdminOn(true);
      setPinMode(null);
      showToast('Mode propriétaire activé');
    }
  };

  const handleAddRequest = async (req) => {
    try {
      await addRequest(req);
      showToast('Demande envoyée.');
      window.location.hash = VIEW_LINKS.queue;
    } catch (e) {
      console.error('Échec de la soumission:', e);
      showToast(e.code === 'repeat-file-missing'
        ? 'Le fichier d’origine est introuvable. Retire-le et ajoute un fichier ou un lien.'
        : "Échec de l'envoi — réessaie ou utilise un lien si le fichier est trop lourd.", 'error');
    }
  };

  // Point d'entrée unique des changements de demande côté propriétaire, pour
  // brancher le stock de filament sur le cycle de vie :
  //   - passer à « Terminé » ouvre la saisie de consommation (si des bobines existent)
  //   - revenir en arrière sur une demande déjà décomptée restitue le filament
  const handleUpdate = async (id, rawPatch) => {
    const req = data.requests.find(r => r.id === id);
    // Horodatage de fin (statistiques) : posé à « Terminé », effacé si on revient en arrière.
    const patch = 'paid' in rawPatch
      ? { ...rawPatch, paidAt: rawPatch.paid ? Date.now() : null } // suivi du paiement
      : rawPatch.status === 'completed'
      ? { ...rawPatch, completedAt: Date.now() }
      : req?.completedAt && rawPatch.status && rawPatch.status !== 'picked_up'
        ? { ...rawPatch, completedAt: null }
        : rawPatch;
    // Valider une demande en attente = établir son prix (poids/durée lus dans le slicer).
    if (req?.status === 'pending' && patch.status === 'accepted') {
      setQuotingId(id);
      return;
    }
    if (req && patch.status === 'completed' && spools.length > 0 && !req.filamentUsed?.length) {
      setCompletingId(id);
      return;
    }
    if (req?.filamentUsed?.length && patch.status && !['completed', 'picked_up'].includes(patch.status)) {
      for (const p of computeRefunds(req.filamentUsed, spools)) {
        await updateSpool(p.id, { remainingGrams: p.remainingGrams });
      }
      await updateRequest(id, { ...patch, filamentUsed: [] });
      showToast('Filament restitué au stock');
      return;
    }
    await updateRequest(id, patch);
    if (patch.status === 'completed') notifyServerEvent(id, 'ready'); // sans bobine à décompter
  };

  // `quote` : devis { total, grams, hours, source: 'quote', … } ou null (validation sans prix).
  const acceptRequest = async (quote) => {
    const id = quotingId;
    setQuotingId(null);
    try {
      // Avec un prix > 0 : le demandeur doit l'accepter avant d'entrer en file (« quoted »).
      // Sans prix ou gratuit (0 €) : rien à accepter, la demande est validée directement.
      const paid = quote && quote.total > 0;
      await updateRequest(id, paid
        ? { status: 'quoted', estimate: quote, quotedAt: Date.now() }
        : quote ? { status: 'accepted', estimate: quote } : { status: 'accepted' });
      if (paid) notifyServerEvent(id, 'quote_sent'); // e-mail au demandeur
      showToast(paid
        ? `Devis envoyé · ${formatEuros(quote.total)}, en attente de réponse`
        : quote ? 'Demande validée · gratuit' : 'Demande validée');
    } catch (e) {
      console.error('Échec de la validation:', e);
      showToast("Échec de l'enregistrement, réessaie.", 'error');
    }
  };

  const finishRequest = async (rows) => {
    const id = completingId;
    // `rows` = null : on termine sans toucher au stock.
    const { patches, used } = rows ? computeDeductions(rows, spools) : { patches: [], used: [] };
    setCompletingId(null);
    try {
      for (const p of patches) await updateSpool(p.id, { remainingGrams: p.remainingGrams });
      await updateRequest(id, { status: 'completed', filamentUsed: used, completedAt: Date.now() });
      notifyServerEvent(id, 'ready'); // e-mail « à récupérer »
      const low = patches.map(p => spools.find(s => s.id === p.id))
        .filter(s => s && isLow({ ...s, remainingGrams: patches.find(p => p.id === s.id).remainingGrams }));
      showToast(
        low.length
          ? `Terminé · stock bas : ${low.map(s => s.name).join(', ')}`
          : used.length ? 'Terminé · stock mis à jour' : 'Impression terminée',
      );
    } catch (e) {
      console.error('Échec de la clôture:', e);
      showToast("Échec de l'enregistrement, réessaie.", 'error');
    }
  };

  const handleCancel = async () => {
    const id = cancellingId;
    setCancellingId(null);
    try {
      await cancelRequest(id);
      showToast('Demande annulée');
    } catch (e) {
      // Typiquement : l'impression vient de démarrer (règles Firestore).
      console.warn('Annulation refusée:', e);
      showToast("Impossible d'annuler : l'impression vient sans doute de démarrer.", 'error');
    }
  };

  // Réponse du demandeur au prix proposé : accepter → en file ; refuser → annulée.
  const respondToQuote = async (id, accept) => {
    try {
      await updateRequest(id, { status: accept ? 'accepted' : 'cancelled' });
      notifyServerEvent(id, 'quote_answered'); // alerte Discord/Slack au propriétaire
      showToast(accept ? 'Prix accepté · ta demande est en file' : 'Prix refusé · demande annulée');
    } catch (e) {
      console.warn('Réponse au devis refusée:', e);
      showToast("Impossible d'enregistrer ta réponse, réessaie.", 'error');
    }
  };

  const handleDelete = async (id) => {
    await deleteRequest(id);
    setConfirmDeleteId(null);
    showToast('Demande supprimée');
  };

  const handleReject = async (reason) => {
    await updateRequest(rejectingId, { status: 'rejected', ownerNotes: reason });
    setRejectingId(null);
    showToast('Demande refusée');
  };

  const handleSaveSettings = async ({ webhookUrl, pricing }) => {
    // Sauvegarde le webhook ET les tarifs en une seule passe
    await setWebhookUrl(webhookUrl);
    await setPricing(pricing);
    setShowSettings(false);
    showToast('Paramètres enregistrés');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center app-bg">
        <div className="font-mono text-sm tracking-wider text-zinc-500">INITIALISATION…</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg flex flex-col">
      <Header
        tab={tab}
        isAdmin={isAdmin}
        onAdminToggle={handleAdminToggle}
        onSettings={() => setShowSettings(true)}
        stats={stats}
        unseenCount={unseenCount}
        auth={auth}
        myUnseenChanges={statusNotifs.unseen}
      />

      <main className="atelier-container py-8 sm:py-10">
        {tab === 'home' && <HomeView stats={stats} />}
        {tab === 'pricing' && <PricingView pricing={data.pricing} />}
        {tab === 'queue' && (
          <QueueView
            requests={filteredRequests}
            hasRequests={queueRequests.length > 0}
            queuePositions={queuePositions}
            schedule={schedule}
            isAdmin={isAdmin}
            search={search} setSearch={setSearch}
            statusFilter={statusFilter} setStatusFilter={setStatusFilter}
            onUpdate={handleUpdate}
            onDelete={(id) => setConfirmDeleteId(id)}
            onMove={moveRequest}
            onReject={(id) => setRejectingId(id)}
          />
        )}
        {tab === 'new' && (
          <AuthGate
            auth={auth}
            title="Connecte-toi pour soumettre une demande"
            desc="La connexion Google permet d'associer ta demande à ton profil et de la retrouver dans « Mes demandes »."
          >
            <SubmissionForm
              onSubmit={handleAddRequest}
              pricing={data.pricing}
              stockColors={stockColors}
              user={auth.user}
              repeatSource={!auth.enabled || repeatSource?.ownerUid === auth.user?.uid ? repeatSource : null}
            />
          </AuthGate>
        )}
        {tab === 'mine' && (
          <AuthGate
            auth={auth}
            title="Connecte-toi pour voir tes demandes"
            desc="Tes demandes sont liées à ton compte Google. Connecte-toi pour les retrouver automatiquement."
          >
            <MyRequestsView
              requests={data.requests}
              queuePositions={queuePositions}
              schedule={schedule}
              user={auth.user}
              onCancel={(id) => setCancellingId(id)}
              onRespondQuote={respondToQuote}
              onRepeat={(request) => {
                setRepeatSource(request);
                window.location.hash = VIEW_LINKS.new;
              }}
            />
          </AuthGate>
        )}
        {tab === 'admin' && isAdmin && (
          <AdminView
            requests={data.requests}
            queuePositions={queuePositions}
            schedule={schedule}
            members={members}
            spools={spools}
            onAddSpool={addSpool}
            onUpdateSpool={updateSpool}
            onDeleteSpool={deleteSpool}
            onUpdate={handleUpdate}
            onQuote={(id) => setQuotingId(id)}
            onRemind={(id) => {
              notifyServerEvent(id, 'quote_sent');
              showToast(auth.enabled ? 'Relance envoyée par e-mail' : "Relance impossible en mode local", auth.enabled ? undefined : 'error');
            }}
            onDelete={(id) => setConfirmDeleteId(id)}
            onMove={moveRequest}
            onReject={(id) => setRejectingId(id)}
          />
        )}
      </main>

      <Footer />

      {pinMode && (
        <PinModal
          mode={pinMode}
          currentPin={data.adminPin}
          onSubmit={handlePinSubmit}
          onClose={() => setPinMode(null)}
        />
      )}

      {confirmDeleteId && (
        <ConfirmModal
          title="Supprimer cette demande ?"
          message="Cette action est définitive."
          confirmLabel="SUPPRIMER"
          danger
          onConfirm={() => handleDelete(confirmDeleteId)}
          onClose={() => setConfirmDeleteId(null)}
        />
      )}

      {cancellingId && (
        <ConfirmModal
          title="Annuler cette demande ?"
          message="Elle sera retirée de la file d'attente. Tu pourras en soumettre une nouvelle à tout moment."
          confirmLabel="ANNULER LA DEMANDE"
          danger
          onConfirm={handleCancel}
          onClose={() => setCancellingId(null)}
        />
      )}

      {quotingId && (
        <QuoteModal
          request={data.requests.find(r => r.id === quotingId)}
          pricing={data.pricing}
          onConfirm={acceptRequest}
          onSkip={() => acceptRequest(null)}
          onClose={() => setQuotingId(null)}
        />
      )}

      {completingId && (
        <CompleteModal
          request={data.requests.find(r => r.id === completingId)}
          spools={spools}
          onConfirm={finishRequest}
          onSkip={() => finishRequest(null)}
          onClose={() => setCompletingId(null)}
        />
      )}

      {rejectingId && (
        <RejectModal
          onConfirm={handleReject}
          onClose={() => setRejectingId(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          currentUrl={data.webhookUrl}
          currentPricing={data.pricing}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      <Toast toast={toast} />
    </div>
  );
}
