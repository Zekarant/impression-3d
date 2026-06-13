import { useEffect, useState } from 'react';
import { subscribeMembers } from '../lib/members';

// La collection `users` est réservée aux utilisateurs connectés (règles
// Firestore). On ne s'y abonne donc que lorsqu'un user est présent, sinon la
// lecture est refusée au chargement (erreur « insufficient permissions »).
export function useMembers(user) {
  const [members, setMembers] = useState([]);
  useEffect(() => {
    if (!user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMembers([]);
      return;
    }
    return subscribeMembers(setMembers);
  }, [user]);
  return members;
}
