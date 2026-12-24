import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-lg border border-[#6e5222] bg-[#2a2112]/95 px-3 py-1.5 text-xs font-medium text-[#f6cf7f] shadow-lg pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — local controller ready</span>
    </div>
  );
}
