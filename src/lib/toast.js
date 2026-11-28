import { toast as sonnerToast } from 'sonner';

/* ── Toast Notification System (Emil Kowalski's Sonner) ─── */
export const toast = Object.assign(
  (msg, type = 'info', dur = 3200) => {
    if (type === 'success') return sonnerToast.success(msg, { duration: dur });
    if (type === 'error') return sonnerToast.error(msg, { duration: dur });
    if (type === 'warn' || type === 'warning') return sonnerToast.warning(msg, { duration: dur });
    return sonnerToast(msg, { duration: dur });
  },
  sonnerToast
);
