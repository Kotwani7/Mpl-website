import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

// Keep errors and receipts available until the user edits or retries.
export default function Notice({ message, error = false, persistent = false }) {
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    setDismissed(false);
    if (!message || error || persistent) return;
    const timer = setTimeout(() => setDismissed(true), 6000);
    return () => clearTimeout(timer);
  }, [message, error, persistent]);

  if (!message || dismissed) return null;
  const Icon = error ? AlertCircle : CheckCircle2;
  return <div className="league-notice" role={error ? 'alert' : 'status'} aria-atomic="true">
    <Icon aria-hidden="true" size={18} />
    <span>{message}</span>
  </div>;
}
