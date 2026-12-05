import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastContext = createContext(() => {});

// Short messages that pop up for a few seconds, e.g. "Room removed."
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState('');
  const timer = useRef(null);

  const say = useCallback((text) => {
    clearTimeout(timer.current);
    setMsg(text);
    timer.current = setTimeout(() => setMsg(''), 3200);
  }, []);

  return (
    <ToastContext.Provider value={say}>
      {children}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
