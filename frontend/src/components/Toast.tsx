import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full">
      {toasts.map((toast) => {
        const bgColors = {
          success: 'bg-[#162319] border-[#284932] text-[#34d399]',
          error: 'bg-[#281719] border-[#4d2729] text-[#f87171]',
          info: 'bg-[#161719] border-[#26282c] text-[#ededed]',
        };

        const icons = {
          success: <CheckCircle2 className="w-5 h-5 text-[#34d399] shrink-0" />,
          error: <AlertCircle className="w-5 h-5 text-[#f87171] shrink-0" />,
          info: <Info className="w-5 h-5 text-[#8a8d93] shrink-0" />,
        };

        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 p-3.5 rounded-lg border shadow-lg transition-all ${bgColors[toast.type]}`}
          >
            {icons[toast.type]}
            <div className="flex-1 text-xs font-medium leading-snug">{toast.text}</div>
            <button
              onClick={() => onDismiss(toast.id)}
              className="p-1 text-[#8a8d93] hover:text-[#ededed] transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
