import { useEffect, useRef, useState, useCallback } from 'react';
import { notify } from '../lib/notifications';
import { hasWebPush } from '../lib/web-push';
import { STATUSES } from '../constants/statuses';
import { formatEuros } from '../lib/utils';

// Observe les demandes de l'utilisateur connecté et déclenche une
// notification navigateur à chaque CHANGEMENT de statut (pas à la création).
//
// Maintient également un compteur `unseen` qui sert au badge sur l'onglet
// "Mes demandes". Le compteur est remis à zéro via `markAllSeen()`.

export function useStatusNotifications(requests, user) {
  // Map { reqId: status } observée au render précédent.
  // - null tant qu'aucun user n'est connecté
  // - réinitialisée à chaque changement de user
  const prevRef = useRef(null);
  const lastUidRef = useRef(null);

  const [unseen, setUnseen] = useState(0);

  useEffect(() => {
    if (!user) {
      prevRef.current = null;
      lastUidRef.current = null;
      // Reset du compteur quand l'utilisateur se déconnecte.
      // setState dans un effect est volontaire ici : on synchronise un compteur
      // d'état UI avec un store externe (les demandes Firestore) qui change
      // indépendamment du cycle de rendu React.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUnseen(0);
      return;
    }

    const mine = requests.filter(r => r.ownerUid === user.uid);
    const currentMap = Object.fromEntries(mine.map(r => [r.id, r.status]));

    // Premier render pour ce user → on capture l'état comme baseline,
    // sans notifier (évite le spam au chargement initial).
    if (prevRef.current === null || lastUidRef.current !== user.uid) {
      prevRef.current = currentMap;
      lastUidRef.current = user.uid;
      return;
    }

    let changes = 0;
    for (const id of Object.keys(currentMap)) {
      const curr = currentMap[id];
      const prev = prevRef.current[id];
      // On notifie uniquement les transitions (id existait déjà avec un autre statut).
      // Les nouvelles soumissions (prev === undefined) ne déclenchent rien.
      // (sauf l'annulation : c'est l'utilisateur lui-même qui vient de la faire)
      // (sauf l'acceptation du devis : c'est aussi l'utilisateur qui vient de la faire)
      if (prev !== undefined && prev !== curr && curr !== 'cancelled'
          && !(prev === 'quoted' && curr === 'accepted')) {
        const req = mine.find(r => r.id === id);
        const statusLabel = STATUSES[curr]?.label || curr;
        // Devis : le prix proposé est dans la notification, le demandeur doit répondre.
        const body = curr === 'quoted' && req?.estimate?.total != null
          ? `Prix proposé : ${formatEuros(req.estimate.total)} · ouvre « Mes demandes » pour accepter ou refuser`
          : `Nouveau statut : ${statusLabel}`;
        // Ces statuts arrivent déjà par push (voir api/notify) : pas de doublon.
        if (!(hasWebPush(user.uid) && ['quoted', 'printing', 'completed', 'rejected', 'picked_up'].includes(curr))) {
          notify(`🖨️ ${req?.partName || 'Ta demande'}`, { body, tag: `req-${id}` });
        }
        changes += 1;
      }
    }

    prevRef.current = currentMap;
    if (changes > 0) setUnseen(u => u + changes);
  }, [requests, user]);

  const markAllSeen = useCallback(() => setUnseen(0), []);

  return { unseen, markAllSeen };
}
