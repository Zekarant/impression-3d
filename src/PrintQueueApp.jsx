// Orchestrateur principal de l'app.
// Logique métier déléguée à useRequests / useAuth / useToast,
// rendu délégué aux composants Header / Footer / views / modals.

import { useState, useMemo, useEffect, lazy, Suspense } from 'react';

import { useRequests } from './hooks/useRequests';
import { useAuth } from './hooks/useAuth';
import { useMembers } from './hooks/useMembers';
import { useToast } from './hooks/useToast';
import { useStatusNotifications } from './hooks/useStatusNotifications';
import { useInAppNotifications } from './hooks/useInAppNotifications';
import { useActivePromotions } from './hooks/useActivePromotions';

import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import MobileTabBar from './components/layout/MobileTabBar';
import Toast from './components/ui/Toast';

import QueueView from './components/views/QueueView';
import HomeView from './components/views/HomeView';
import AuthGate from './components/auth/AuthGate';

import PinModal from './components/modals/PinModal';
import NotificationsModal from './components/modals/NotificationsModal';
import { isAdminEmail, ADMIN_WHITELIST_ENABLED } from './constants/admin';
import { appCheckHeaders } from './firebase/config';
import { getAdminSection, getCurrentView, VIEW_LINKS } from './constants/views';
import AdminGate from './components/auth/AdminGate';

import ConfirmModal from './components/modals/ConfirmModal';
import RejectModal from './components/modals/RejectModal';
import { formatEuros } from './lib/utils';
import { needsNewQuote } from './lib/request-edits';
import { quoteSubmissionPatch } from './lib/quote-order';
import { batchQuantity } from './lib/batch-progress';
import { paymentPatch } from './lib/payments';
import { seller } from './constants/order-info';

// L'accueil et la file s'affichent tout de suite ; le reste se charge à l'ouverture.
const SubmissionForm = lazy(() => import('./components/forms/SubmissionForm'));
const MyRequestsView = lazy(() => import('./components/views/MyRequestsView'));
const PricingView = lazy(() => import('./components/views/PricingView'));
const GalleryView = lazy(() => import('./components/views/GalleryView'));
const PrivacyView = lazy(() => import('./components/views/PrivacyView'));
const OrderInfoView = lazy(() => import('./components/views/OrderInfoView'));
const AdminView = lazy(() => import('./components/views/AdminView'));
const RequestDiscussionModal = lazy(() => import('./components/modals/RequestDiscussionModal'));
const EditRequestModal = lazy(() => import('./components/modals/EditRequestModal'));
const SettingsModal = lazy(() => import('./components/modals/SettingsModal'));
const CompleteModal = lazy(() => import('./components/modals/CompleteModal'));
const QuoteModal = lazy(() => import('./components/modals/QuoteModal'));
const PaymentModal = lazy(() => import('./components/modals/PaymentModal'));

const LOCAL_ADMIN_KEY = 'impression3d_local_admin';

export default function PrintQueueApp() {
  const auth = useAuth();
  // En mode cloud, seul un email autorisé (et présent dans firestore.rules) peut
  // lire/écrire les données réservées au propriétaire.
  const canAdmin = auth.enabled && auth.user?.emailVerified === true && isAdminEmail(auth.user.email);
  const {
    data, loading, publicQueue, publicReviews, queuePositions, schedule, pausedUntil, spools, stockColors, stats, unseenCount,
    addRequest, updateRequest, editRequest, recordPrintOutcome, setPrintedQuantity, deleteRequest, issueInvoice, cancelRequest, reorderQueue, notifyServerEvent,
    addSpool, updateSpool, deleteSpool,
    setAdminPin, markAdminSeen, setPricing, setQueuePause,
  } = useRequests({ admin: canAdmin, ownerUid: auth.user?.uid });
  const promotions = useActivePromotions(data.pricing);
  const members = useMembers(canAdmin ? auth.user : null);
  const { toast, show: showToast } = useToast();
  useStatusNotifications(data.requests, auth.user);
  const notifications = useInAppNotifications(data.requests, auth.user?.uid);

  const [currentView, setCurrentView] = useState(getCurrentView);
  const [adminSection, setAdminSection] = useState(getAdminSection);
  const [repeatSource, setRepeatSource] = useState(null);
  // Mode local uniquement (PIN) : gardé pour l'onglet, y compris après un rechargement.
  const [localAdminOn, setLocalAdminOn] = useState(() => !auth.enabled && sessionStorage.getItem(LOCAL_ADMIN_KEY) === '1');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  // Mode cloud : le compte Google propriétaire suffit (vérifié aussi par firestore.rules),
  // sans bouton à réactiver. Le mode retombe tout seul à la déconnexion.
  const isAdmin = auth.enabled ? canAdmin : localAdminOn;
  const tab = currentView === 'admin' && !isAdmin ? 'admin-gate' : currentView;

  const setLocalAdmin = (on) => {
    if (on) sessionStorage.setItem(LOCAL_ADMIN_KEY, '1');
    else sessionStorage.removeItem(LOCAL_ADMIN_KEY);
    setLocalAdminOn(on);
  };

  useEffect(() => {
    const handleNavigation = () => {
      const nextView = getCurrentView();
      setCurrentView(current => {
        if (current !== nextView) window.scrollTo(0, 0);
        return nextView;
      });
      setAdminSection(getAdminSection());
      if (nextView !== 'new') setRepeatSource(null);
    };
    window.addEventListener('hashchange', handleNavigation);
    return () => window.removeEventListener('hashchange', handleNavigation);
  }, []);

  // Modals
  const [pinMode, setPinMode] = useState(null);            // null | 'set' | 'enter'
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingRequest, setDeletingRequest] = useState(false);
  const [rejectingId, setRejectingId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [printOutcome, setPrintOutcome] = useState(null);
  const [quoteSource, setQuoteSource] = useState(null);
  const [savingQuote, setSavingQuote] = useState(false);
  const [paymentSource, setPaymentSource] = useState(null);
  const [editSource, setEditSource] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [discussion, setDiscussion] = useState(null);
  const [notificationsUid, setNotificationsUid] = useState(null);
  const discussionRequest = auth.user && discussion && data.requests.find(r =>
    r.id === discussion.id && !r.retentionCleanup && !r.detailsPurgedAt
      && (discussion.role === 'owner' ? isAdmin : r.ownerUid === auth.user.uid),
  );

  // Ouvrir l'administration marque les nouvelles demandes comme vues.
  useEffect(() => {
    if (tab === 'admin') markAdminSeen();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const queueRequests = isAdmin ? data.requests : publicQueue;
  // Demandes de l'utilisateur connecté, pour les repérer dans la file publique.
  const ownRequests = useMemo(() => auth.user
    ? Object.fromEntries(data.requests.filter(r => r.ownerUid === auth.user.uid).map(r => [r.id, r]))
    : {}, [data.requests, auth.user]);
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

  // Mode local (sans Firebase, mono-utilisateur) : entrée et sortie par PIN.
  const handleAdminToggle = () => {
    if (isAdmin) {
      setLocalAdmin(false);
      if (tab === 'admin') window.location.hash = VIEW_LINKS.home;
      showToast('Mode propriétaire désactivé');
      return;
    }
    setPinMode(data.adminPin ? 'enter' : 'set');
  };

  const handlePinSubmit = async (value) => {
    if (pinMode === 'set') await setAdminPin(value);
    setLocalAdmin(true);
    setPinMode(null);
    showToast(pinMode === 'set' ? 'PIN défini et mode propriétaire activé' : 'Mode propriétaire activé');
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
    // Retrait horodaté aussi (statistiques, invitation à donner un avis).
    const patch = rawPatch.status === 'completed'
      ? { ...rawPatch, completedAt: Date.now() }
      : rawPatch.status === 'picked_up'
        ? { ...rawPatch, pickedUpAt: Date.now() }
        : req?.completedAt && rawPatch.status
          ? { ...rawPatch, completedAt: null }
          : rawPatch;
    // Valider une demande en attente = établir son prix (poids/durée lus dans le slicer).
    if (req?.status === 'pending' && patch.status === 'accepted') {
      setQuoteSource(req);
      return;
    }
    if (req && patch.status === 'completed') {
      if (req.status === 'completed') return;
      if (batchQuantity(req) > 1 || (spools.length > 0 && !req.filamentUsed?.length) || (auth.enabled && req.ownerUid)) {
        setPrintOutcome({ request: req, failed: false });
        return;
      }
    }
    const refundFilament = req?.filamentUsed?.length && patch.status && !['completed', 'picked_up'].includes(patch.status);
    const expected = patch.status || 'urgent' in patch ? req : undefined;
    try {
      await updateRequest(id, refundFilament ? { ...patch, filamentUsed: [] } : patch, expected);
      if (refundFilament) showToast('Filament restitué au stock');
      // E-mail et push au demandeur (sans bobine à décompter pour « Terminé »).
      const event = { completed: 'ready', printing: 'printing', picked_up: 'picked_up' }[patch.status];
      if (event && patch.status !== req?.status) notifyServerEvent(id, event);
    } catch (e) {
      console.error('Échec de la mise à jour:', e);
      showToast(['request-changed', 'queue-paused'].includes(e.code) ? e.message : 'Impossible de modifier la demande. Réessaie.', 'error');
    }
  };

  const savePayment = async (method, address) => {
    const patch = paymentPatch(paymentSource, method);
    await updateRequest(paymentSource.id, patch, paymentSource);
    setPaymentSource(null);
    if (!patch.paid || !seller.professional || paymentSource.invoice) {
      showToast(patch.paid ? 'Paiement enregistré' : 'Paiement annulé');
      return;
    }
    try {
      const invoice = await issueInvoice(paymentSource.id, seller, address);
      showToast(invoice ? `Paiement enregistré · facture ${invoice.number}` : 'Paiement enregistré');
    } catch (e) {
      console.error('Échec de la facture:', e);
      showToast('Paiement enregistré, mais la facture n’a pas pu être émise. Rouvre le paiement et enregistre-le à nouveau.', 'error');
    }
  };

  const acceptRequest = async (draft, localQuote = null) => {
    if (!quoteSource || savingQuote) return;
    const id = quoteSource.id;
    setSavingQuote(true);
    try {
      let status;
      let total;
      if (auth.enabled) {
        const response = await fetch('/api/quote', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + await auth.user.getIdToken(),
            ...await appCheckHeaders(),
          },
          body: JSON.stringify({ requestId: id, draft, expected: {
            status: quoteSource.status, editVersion: quoteSource.editVersion ?? 0, quotedAt: quoteSource.quotedAt ?? null,
          } }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !['quoted', 'accepted'].includes(result?.status)) {
          throw Object.assign(new Error('quote-write-failed'), { code: result?.error });
        }
        ({ status, total } = result);
      } else {
        const patch = quoteSubmissionPatch(localQuote, Date.now());
        await updateRequest(id, patch, quoteSource);
        status = patch.status;
        total = localQuote?.total;
      }
      setQuoteSource(null);
      if (status === 'quoted') notifyServerEvent(id, 'quote_sent');
      showToast(status === 'quoted' ? 'Devis disponible · ' + formatEuros(total) + ', en attente de réponse'
        : draft ? 'Demande validée · gratuit' : 'Demande validée');
    } catch (error) {
      const messages = {
        'request-changed': 'La demande a changé. Rouvre-la avant d’envoyer le devis.',
        'quote-price-changed': 'Le prix a changé. Rouvre le devis pour vérifier le nouveau total.',
        'quote-service-not-configured': 'Le service de devis doit être configuré sur le serveur.',
        'invalid-quantity': 'La quantité doit être un nombre entier entre 1 et 1 000.',
        'invalid-quote': 'Vérifie les mesures, le prix et les conditions du devis.',
      };
      showToast(messages[error.code] ?? 'Impossible d’enregistrer le devis. Réessaie.', 'error');
    } finally {
      setSavingQuote(false);
    }
  };

  const savePrintOutcome = async (rows, photo) => {
    const { request, failed } = printOutcome;
    try {
      const { lowSpools, used } = await recordPrintOutcome(request, rows, failed, photo);
      setPrintOutcome(null);
      if (!failed) notifyServerEvent(request.id, 'ready');
      const part = batchQuantity(request) > 1 ? 'lot remis en file' : 'pièce remise en file';
      const status = failed ? `Échec enregistré · ${part}` : 'Impression terminée';
      showToast(status + (lowSpools.length ? ` · stock bas : ${lowSpools.join(', ')}` : used.length ? ' · stock mis à jour' : ''));
    } catch (e) {
      console.error('Échec de l’enregistrement de la tentative :', e);
      showToast(['request-changed', 'invalid-usage'].includes(e.code) ? e.message : 'Impossible d’enregistrer la tentative. Réessaie.', 'error');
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
  const respondToQuote = async (request, accept) => {
    const id = request.id;
    try {
      await updateRequest(id, { status: accept ? 'accepted' : 'cancelled' }, request);
      notifyServerEvent(id, 'quote_answered'); // alerte Discord/Slack au propriétaire
      showToast(accept ? 'Prix accepté · ta demande est en file' : 'Prix refusé · demande annulée');
    } catch (e) {
      console.warn('Réponse au devis refusée:', e);
      showToast(e.code === 'request-changed' ? e.message : "Impossible d'enregistrer ta réponse, réessaie.", 'error');
    }
  };

  const handleDelete = async (id) => {
    setDeletingRequest(true);
    try {
      await deleteRequest(id);
      setConfirmDeleteId(null);
      showToast('Demande supprimée');
    } catch (error) {
      console.warn('Suppression de la demande incomplète', error);
      if (error.code === 'invoice-locked') setConfirmDeleteId(null);
      showToast(error.code === 'invoice-locked' ? error.message
        : 'Suppression incomplète. Tu peux reprendre le nettoyage dans l’historique.', 'error');
    } finally {
      setDeletingRequest(false);
    }
  };

  const handleReject = async (reason) => {
    try {
      await updateRequest(rejectingId, { status: 'rejected', ownerNotes: reason });
      notifyServerEvent(rejectingId, 'rejected');
      setRejectingId(null);
      showToast('Demande refusée');
    } catch (e) {
      console.error('Échec du refus :', e);
      showToast('Impossible de refuser la demande. Réessaie.', 'error');
    }
  };

  const remindQuote = async (id) => {
    if (!auth.enabled) {
      showToast('Relance impossible en mode local', 'error');
      return;
    }
    const result = await notifyServerEvent(id, 'quote_sent');
    const { email, push } = result?.delivery ?? {};
    if (email === 'sent' || push === 'sent') {
      const sent = [email === 'sent' && 'e-mail', push === 'sent' && 'push'].filter(Boolean).join(' et ');
      const failed = [email === 'failed' && 'e-mail', push === 'failed' && 'push'].filter(Boolean).join(' et ');
      const journal = result.journalError ? ' · suivi incomplet' : '';
      showToast(`Relance transmise · ${sent}${failed ? ` · échec ${failed}` : ''}${journal}`);
      return;
    }
    const reason = {
      mail_not_configured: 'Aucun canal de notification configuré.',
      no_email: 'Aucun canal disponible pour ce demandeur.',
      not_quoted: 'Ce devis n’est plus en attente de réponse.',
      delivery_in_progress: 'Une relance est déjà en cours.',
      retry_obsolete: 'Une autre relance vient de modifier le suivi.',
      journal_unavailable: 'Le suivi est momentanément indisponible.',
      mail_failed: push === 'failed' ? 'Échec de la relance par e-mail et push.' : 'Échec de la relance par e-mail.',
      push_failed: 'Échec de la relance par push.',
    }[result?.error];
    showToast(reason || (email === 'none' && push === 'none'
      ? 'Aucun appareil disponible pour la relance.'
      : 'Relance non confirmée. Réessaie.'), 'error');
  };

  const handleSaveSettings = async ({ pricing }) => {
    await setPricing(pricing);
    setShowSettings(false);
    showToast('Paramètres enregistrés');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center app-bg">
        <p role="status" className="flex items-center gap-3 text-sm text-zinc-600">
          <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-[var(--brand-solid)]" />
          Chargement de l’atelier…
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-bg flex flex-col has-mobile-tabbar">
      <Header
        tab={tab}
        isAdmin={isAdmin}
        onAdminToggle={auth.enabled ? undefined : handleAdminToggle}
        stats={stats}
        unseenCount={unseenCount}
        auth={auth}
        unreadNotifications={notifications.unreadCount}
        onNotifications={() => setNotificationsUid(auth.user.uid)}
      />

      <main className="atelier-container py-8 sm:py-10">
        <Suspense fallback={<p role="status" className="card p-8 text-center text-sm text-zinc-600">Chargement…</p>}>
        {tab === 'home' && <HomeView stats={stats} pausedUntil={pausedUntil} promotions={promotions} reviews={publicReviews} />}
        {tab === 'privacy' && <PrivacyView />}
        {tab === 'orderInfo' && <OrderInfoView />}
        {tab === 'pricing' && <PricingView pricing={data.pricing} promotions={promotions} />}
        {tab === 'gallery' && <GalleryView onRequest={(source) => {
          setRepeatSource(source);
          window.location.hash = VIEW_LINKS.new;
        }} />}
        {tab === 'queue' && (
          <QueueView
            pausedUntil={pausedUntil}
            requests={filteredRequests}
            allEntries={queueRequests}
            hasRequests={queueRequests.length > 0}
            queuePositions={queuePositions}
            schedule={schedule}
            isAdmin={isAdmin}
            ownRequests={ownRequests}
            search={search} setSearch={setSearch}
            statusFilter={statusFilter} setStatusFilter={setStatusFilter}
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
              promotions={promotions}
              stockColors={stockColors}
              user={auth.user}
              repeatSource={!auth.enabled || repeatSource?.fromGallery || repeatSource?.ownerUid === auth.user?.uid ? repeatSource : null}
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
              pausedUntil={pausedUntil}
              requests={data.requests}
              queuePositions={queuePositions}
              schedule={schedule}
              user={auth.user}
              onCancel={(id) => setCancellingId(id)}
              onRespondQuote={respondToQuote}
              onEdit={setEditSource}
              onDiscussion={(id) => setDiscussion({ id, role: 'requester' })}
              onRepeat={(request) => {
                setRepeatSource(request);
                window.location.hash = VIEW_LINKS.new;
              }}
            />
          </AuthGate>
        )}
        {tab === 'admin-gate' && (
          <AdminGate auth={auth} canAdmin={canAdmin} whitelistEnabled={ADMIN_WHITELIST_ENABLED} onLocalUnlock={handleAdminToggle} />
        )}
        {tab === 'admin' && isAdmin && (
          <AdminView
            section={adminSection}
            stats={stats}
            onSettings={() => setShowSettings(true)}
            pausedUntil={pausedUntil}
            onQueuePause={setQueuePause}
            requests={data.requests}
            queuePositions={queuePositions}
            schedule={schedule}
            members={members}
            spools={spools}
            onAddSpool={addSpool}
            onUpdateSpool={updateSpool}
            onDeleteSpool={deleteSpool}
            onUpdate={handleUpdate}
            onQuote={(id) => setQuoteSource(data.requests.find(req => req.id === id) ?? null)}
            onPayment={setPaymentSource}
            onPrintFailure={(request) => setPrintOutcome({ request, failed: true })}
            onPrintedQuantity={setPrintedQuantity}
            onDiscussion={auth.enabled ? (id) => setDiscussion({ id, role: 'owner' }) : undefined}
            onRemind={remindQuote}
            onDelete={(id) => setConfirmDeleteId(id)}
            onReorder={reorderQueue}
            onReject={(id) => setRejectingId(id)}
          />
        )}
        </Suspense>
      </main>

      <Footer />

      <MobileTabBar tab={tab} isAdmin={isAdmin} pendingCount={stats.pending} />

      {auth.user && notificationsUid === auth.user.uid && (
        <NotificationsModal entries={notifications.entries} onRead={notifications.markRead}
          onClose={() => setNotificationsUid(null)}
          onDiscussion={(id) => {
            window.location.hash = VIEW_LINKS.mine;
            setDiscussion({ id, role: 'requester' });
          }} />
      )}
      <Suspense fallback={null}>
      {discussionRequest && (
        <RequestDiscussionModal key={discussionRequest.id} request={discussionRequest}
          role={discussion.role} onClose={() => setDiscussion(null)} />
      )}
      {auth.user && editSource?.ownerUid === auth.user.uid && (
        <EditRequestModal key={editSource.id} request={editSource} stockColors={stockColors}
          onClose={() => setEditSource(null)}
          onSave={async (request, changes) => {
            await editRequest(request, changes);
            setEditSource(null);
            showToast(needsNewQuote(changes) && request.status !== 'pending'
              ? 'Demande modifiée · retour en attente de validation'
              : 'Demande modifiée');
          }} />
      )}
      </Suspense>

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
          confirmLabel="Supprimer"
          danger busy={deletingRequest}
          onConfirm={() => handleDelete(confirmDeleteId)}
          onClose={() => setConfirmDeleteId(null)}
        />
      )}

      {cancellingId && (
        <ConfirmModal
          title="Annuler cette demande ?"
          message="Elle sera retirée de la file d'attente. Tu pourras en soumettre une nouvelle à tout moment."
          confirmLabel="Annuler la demande"
          danger
          onConfirm={handleCancel}
          onClose={() => setCancellingId(null)}
        />
      )}

      <Suspense fallback={null}>
      {quoteSource && isAdmin && (
        <QuoteModal
          request={quoteSource}
          pricing={data.pricing}
          promotions={promotions}
          spools={spools}
          requests={data.requests}
          saving={savingQuote}
          onConfirm={acceptRequest}
          onSkip={() => acceptRequest(null)}
          onClose={() => setQuoteSource(null)}
        />
      )}
      {paymentSource && isAdmin && (
        <PaymentModal request={paymentSource} onSave={savePayment} onClose={() => setPaymentSource(null)} />
      )}

      {printOutcome && isAdmin && (
        <CompleteModal
          request={printOutcome.request}
            spools={printOutcome.failed || !printOutcome.request.filamentUsed?.length ? spools : []}
          failed={printOutcome.failed}
            canAttachPhoto={auth.enabled && Boolean(printOutcome.request.ownerUid)}
          onConfirm={savePrintOutcome}
          onClose={() => setPrintOutcome(null)}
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
          currentPricing={data.pricing}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
      </Suspense>

      <Toast toast={toast} />
    </div>
  );
}
