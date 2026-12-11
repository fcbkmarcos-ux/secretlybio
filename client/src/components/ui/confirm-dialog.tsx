import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export type ConfirmOptions = {
  confirmLabel?: string;
  danger?: boolean;
};

type ConfirmFn = (message: string, opts?: ConfirmOptions) => Promise<boolean>;

type PendingConfirm = {
  message: string;
  confirmLabel: string;
  danger: boolean;
  resolve: (value: boolean) => void;
};

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * Confirmação embutida no app, em vez do diálogo nativo do navegador.
 *
 * O diálogo nativo não aparece em navegadores headless/embutidos (ele é
 * dispensado automaticamente), então a ação era silenciosamente ignorada.
 * Este diálogo é um modal React comum e funciona em qualquer navegador.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  const resolvePending = useCallback((value: boolean) => {
    const current = pendingRef.current;
    if (!current) return;
    pendingRef.current = null;
    setPending(null);
    current.resolve(value);
  }, []);

  const confirm = useCallback<ConfirmFn>((message, opts) => {
    // Só uma confirmação por vez: uma nova substitui a anterior, que é
    // resolvida como cancelada para a promessa nunca ficar pendurada.
    if (pendingRef.current) resolvePending(false);
    return new Promise<boolean>(resolve => {
      const next: PendingConfirm = {
        message,
        confirmLabel: opts?.confirmLabel ?? "Confirmar",
        danger: opts?.danger ?? false,
        resolve,
      };
      pendingRef.current = next;
      setPending(next);
    });
  }, [resolvePending]);

  useEffect(() => {
    if (!pending) return;
    cancelButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") resolvePending(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pending, resolvePending]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) resolvePending(false);
          }}
        >
          <section className="create-dialog" role="alertdialog" aria-modal="true" aria-label="Confirmação">
            <p style={{ margin: 0, whiteSpace: "pre-line", lineHeight: 1.6 }}>{pending.message}</p>
            <div className="dialog-actions">
              <button
                type="button"
                className="studio-secondary"
                ref={cancelButtonRef}
                onClick={() => resolvePending(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={pending.danger ? "danger-action" : "studio-primary"}
                onClick={() => resolvePending(true)}
              >
                {pending.confirmLabel}
              </button>
            </div>
          </section>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm deve ser usado dentro de <ConfirmProvider>");
  return confirm;
}
