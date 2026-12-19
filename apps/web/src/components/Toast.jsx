import { useEffect } from 'react';
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';

export default function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(onClose, toast.type === 'error' ? 5200 : 4000);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast) return null;
  const Icon = toast.type === 'error' ? CircleAlert : toast.type === 'info' ? Info : CheckCircle2;
  return (
    <div className={`toast toast-${toast.type || 'success'}`} role="status" data-testid="toast">
      <Icon size={18} aria-hidden="true" />
      <span className="toast-text">{toast.message}</span>
      <button type="button" className="toast-close" onClick={onClose} aria-label="关闭提示">
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}