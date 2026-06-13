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
import MyRequestsView from './components/views/MyRequestsView';
import AdminView from './components/views/AdminView';
import SubmissionForm from './components/forms/SubmissionForm';
import AuthGate from './components/auth/AuthGate';

import PinModal from './components/modals/PinModal';
import { isAdminEmail, ADMIN_WHITELIST_ENABLED } from './constants/admin';
import ConfirmModal from './components/modals/ConfirmModal';
import RejectModal from './components/modals/RejectModal';
import SettingsModal from './components/modals/SettingsModal';

export default function PrintQueueApp() {
  const {
    data, loading, queuePositions, schedule, spools, stats, unseenCount,
    addRequest, updateRequest, deleteRequest, moveRequest,
    addSpool, updateSpool, deleteSpool,
    setAdminPin, markAdminSeen, setWebhookUrl, setPricing,
  } = useRequests();
  const auth = useAuth();
  const members = useMembers(auth.user);
  const { toast, show: showToast } = useToast();
  const statusNotifs = useStatusNotifications(data.requests, auth.user);

  const [tab, setTab] = useState('queue');
  const [isAdmin, setIsAdmin] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');

  // Modals
  const [pinMode, setPinMode] = useState(null);            // null | 'set' | 'enter'
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);

  // Si l'utilisateur passe en admin, on note qu'il a vu les demandes pending
  useEffect(() => {
    if (isAdmin) markAdminSeen();
  }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quand l'utilisateur ouvre l'onglet "Mes demandes", on remet le compteur
  // de changements de statut à zéro.
  useEffect(() => {
    if (tab === 'mine') statusNotifs.markAllSeen();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredRequests = useMemo(() => {
    return data.requests.filter(r => {
      const matchesSearch = !search ||
        `${r.firstName} ${r.lastName} ${r.partName}`.toLowerCase().includes(search.toLowerCase());
      let matchesStatus = true;
      if (statusFilter === 'active') {
        matchesStatus = r.status === 'pending' || r.status === 'accepted' || r.status === 'printing';
      } else if (statusFilter !== 'all') {
        matchesStatus = r.status === statusFilter;
      }
      return matchesSearch && matchesStatus;
    });
  }, [data.requests, search, statusFilter]);

  // ----- Handlers -----

  const handleAdminToggle = () => {
    if (isAdmin) {
      setIsAdmin(false);
      showToast('Mode propriétaire désactivé');
      return;
    }
    // Si une whitelist d'emails admin est configurée (Firebase actif), elle
    // remplace le PIN : seuls les emails autorisés passent admin, sans PIN.
    if (ADMIN_WHITELIST_ENABLED && auth.enabled) {
      if (!auth.user) {
        showToast('Connecte-toi avec Google pour activer le mode propriétaire', 'error');
        return;
      }
      if (!isAdminEmail(auth.user.email)) {
        showToast("Ton compte n'a pas les droits propriétaire", 'error');
        return;
      }
      setIsAdmin(true);
      showToast('Mode propriétaire activé');
      return;
    }
    // Fallback historique : authentification par PIN
    setPinMode(data.adminPin ? 'enter' : 'set');
  };

  const handlePinSubmit = async (value) => {
    if (pinMode === 'set') {
      await setAdminPin(value);
      setIsAdmin(true);
      setPinMode(null);
      showToast('PIN défini et mode propriétaire activé');
    } else {
      setIsAdmin(true);
      setPinMode(null);
      showToast('Mode propriétaire activé');
    }
  };

  const handleAddRequest = async (req) => {
    try {
      await addRequest(req);
      showToast('Demande envoyée ! Elle sera bientôt validée.');
      setTab('queue');
    } catch (e) {
      console.error('Échec de la soumission:', e);
      showToast("Échec de l'envoi — le fichier est peut-être trop lourd. Réessaie ou utilise un lien.", 'error');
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
    <div className="min-h-screen app-bg">
      <Header
        tab={tab} setTab={setTab}
        isAdmin={isAdmin}
        onAdminToggle={handleAdminToggle}
        onSettings={() => setShowSettings(true)}
        stats={stats}
        unseenCount={unseenCount}
        auth={auth}
        myUnseenChanges={statusNotifs.unseen}
      />

      <main className="max-w-5xl mx-auto px-5 sm:px-8 py-8">
        {tab === 'queue' && (
          <QueueView
            requests={filteredRequests}
            allRequests={data.requests}
            queuePositions={queuePositions}
            schedule={schedule}
            isAdmin={isAdmin}
            search={search} setSearch={setSearch}
            statusFilter={statusFilter} setStatusFilter={setStatusFilter}
            onUpdate={updateRequest}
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
              user={auth.user}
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
            onUpdate={updateRequest}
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
