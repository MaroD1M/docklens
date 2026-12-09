import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, TriangleAlert, X } from "lucide-react";

type ToastKind = "success" | "warning";

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastContextValue {
  push: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue>({ push: () => undefined });

const TOAST_DURATION = 4200;

export function useToast() {
  return useContext(ToastContext);
}

function ToastCard({ item, onClose }: { item: ToastItem; onClose: (id: number) => void }) {
  const timerRef = useRef<number | null>(null);
  const startedRef = useRef(Date.now());
  const remainingRef = useRef(TOAST_DURATION);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedule = useCallback(() => {
    startedRef.current = Date.now();
    timerRef.current = window.setTimeout(
      () => onClose(item.id),
      Math.max(remainingRef.current, 0),
    );
  }, [item.id, onClose]);

  useEffect(() => {
    if (paused) {
      if (timerRef.current !== null) {
        clearTimer();
        remainingRef.current = Math.max(
          0,
          remainingRef.current - (Date.now() - startedRef.current),
        );
      }
    } else {
      schedule();
    }
  }, [paused, clearTimer, schedule]);

  useEffect(() => clearTimer, [clearTimer]);

  return (
    <div
      className={`toast toast-${item.kind}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {item.kind === "success" ? <CheckCircle2 size={16} /> : <TriangleAlert size={16} />}
      <span>{item.message}</span>
      <button
        type="button"
        className="toast-close"
        aria-label="关闭提示"
        onClick={() => onClose(item.id)}
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((message: string, kind: ToastKind = "success") => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current.slice(-3), { id, message, kind }]);
  }, []);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite" aria-atomic="true">
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onClose={remove} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
