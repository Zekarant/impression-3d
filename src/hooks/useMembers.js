import { useEffect, useState } from 'react';
import { subscribeMembers } from '../lib/members';

export function useMembers() {
  const [members, setMembers] = useState([]);
  useEffect(() => subscribeMembers(setMembers), []);
  return members;
}
