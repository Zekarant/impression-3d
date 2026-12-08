import {
  Clock, Loader, CheckCircle2, XCircle, Package, FileText, Ban, Euro,
} from 'lucide-react';

export const STATUSES = {
  pending: {
    label: 'En attente de validation',
    shortLabel: 'À valider',
    icon: Clock,
    tone: 'amber',
  },
  quoted: {
    label: 'Devis envoyé · réponse attendue',
    shortLabel: 'Devis',
    icon: Euro,
    tone: 'violet',
  },
  accepted: {
    label: 'Validé · en file',
    shortLabel: 'En file',
    icon: FileText,
    tone: 'sky',
  },
  printing: {
    label: 'En impression',
    shortLabel: 'Impression',
    icon: Loader,
    tone: 'indigo',
  },
  completed: {
    label: 'Terminé',
    shortLabel: 'Terminé',
    icon: CheckCircle2,
    tone: 'emerald',
  },
  picked_up: {
    label: 'Récupéré',
    shortLabel: 'Récupéré',
    icon: Package,
    tone: 'zinc',
  },
  rejected: {
    label: 'Refusé',
    shortLabel: 'Refusé',
    icon: XCircle,
    tone: 'rose',
  },
  cancelled: {
    label: 'Annulée par le demandeur',
    shortLabel: 'Annulée',
    icon: Ban,
    tone: 'zinc',
  },
};

export const STATUS_TONES = {
  amber:   { bg: 'bg-amber-50',   border: 'border-amber-200',   text: 'text-amber-700',   dot: 'bg-amber-400' },
  violet:  { bg: 'bg-violet-50',  border: 'border-violet-200',  text: 'text-violet-700',  dot: 'bg-violet-500' },
  sky:     { bg: 'bg-sky-50',     border: 'border-sky-200',     text: 'text-sky-700',     dot: 'bg-sky-400' },
  indigo:  { bg: 'bg-indigo-50',  border: 'border-indigo-200',  text: 'text-indigo-700',  dot: 'bg-indigo-500' },
  emerald: { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  zinc:    { bg: 'bg-zinc-100',   border: 'border-zinc-200',    text: 'text-zinc-600',    dot: 'bg-zinc-400' },
  rose:    { bg: 'bg-rose-50',    border: 'border-rose-200',    text: 'text-rose-700',    dot: 'bg-rose-400' },
};

export const isActive = (status) => status === 'accepted' || status === 'printing';
export const isPending = (status) => status === 'pending';
export const isTerminal = (status) => status === 'picked_up' || status === 'rejected' || status === 'cancelled';
