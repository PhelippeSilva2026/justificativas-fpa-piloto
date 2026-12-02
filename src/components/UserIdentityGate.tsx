import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import {
  IDENTITY_UPDATED_EVENT,
  resolveInitialUserIdentity,
  syncVisitorIdentityToServer,
} from '../utils/accessTracker';

export const UserIdentityGate: React.FC = () => {
  const [checked, setChecked] = useState<boolean>(false);
  const [needsPrompt, setNeedsPrompt] = useState<boolean>(false);
  const [value, setValue] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    resolveInitialUserIdentity().then((res) => {
      if (!active) return;
      if (res.source === 'none') {
        setNeedsPrompt(true);
      } else {
        setNeedsPrompt(false);
      }
      setChecked(true);
    });

    const handlePostMessage = (event: MessageEvent) => {
      try {
        const data = event.data as Record<string, unknown> | null;
        if (!data || typeof data !== 'object') return;
        const candidate =
          (typeof data.email === 'string' && data.email) ||
          (typeof data.userPrincipalName === 'string' && data.userPrincipalName) ||
          (typeof data.upn === 'string' && data.upn) ||
          (typeof data.user === 'string' && data.user) ||
          '';
        if (candidate.trim().length >= 3) {
          void syncVisitorIdentityToServer(candidate.trim()).then(() => {
            setNeedsPrompt(false);
          });
        }
      } catch {}
    };

    const handleIdentityUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail && detail.trim()) {
        setNeedsPrompt(false);
      }
    };

    window.addEventListener('message', handlePostMessage);
    window.addEventListener(IDENTITY_UPDATED_EVENT, handleIdentityUpdated);
    return () => {
      active = false;
      window.removeEventListener('message', handlePostMessage);
      window.removeEventListener(IDENTITY_UPDATED_EVENT, handleIdentityUpdated);
    };
  }, []);

  if (!checked || !needsPrompt) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (trimmed.length < 3) {
      setError('Informe seu e-mail corporativo ou nome completo (mín. 3 caracteres).');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await syncVisitorIdentityToServer(trimmed);
      setNeedsPrompt(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F1714]/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="identity-gate-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#D5DCD2] shadow-2xl p-6 sm:p-7">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-xl bg-[#1E5C46] text-white flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 id="identity-gate-title" className="text-lg font-extrabold text-[#1E3A32] tracking-tight">
              Identificação de Acesso
            </h2>
            <p className="text-xs text-[#52605A] font-medium">
              Solicitado apenas uma vez neste navegador
            </p>
          </div>
        </div>

        <p className="text-xs text-[#3F4D47] leading-relaxed mb-4">
          Para registrar seu acesso à <strong>Plataforma Financeira</strong>, informe seu e-mail corporativo ou nome:
        </p>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="portal-user-identity-input" className="block text-[11px] font-bold text-[#1E3A32] mb-1">
              E-mail corporativo ou Nome
            </label>
            <input
              id="portal-user-identity-input"
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="ex: seu.nome@vtal.com"
              maxLength={120}
              autoFocus
              className="w-full h-10 rounded-xl border border-[#CCD8C7] bg-[#FAFBF9] focus:bg-white px-3.5 text-sm text-[#1E3A32] outline-none focus:border-[#1E5C46]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 rounded-xl bg-[#1E5C46] hover:bg-[#174837] text-white text-xs font-bold tracking-wide transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <span>Confirmar e Acessar</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="mt-4 pt-3 border-t border-[#E6EBE4] flex items-center gap-2 text-[11px] text-[#68756E]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#1E5C46] shrink-0" />
          <span>Fica salvo automaticamente para seus próximos acessos.</span>
        </div>
      </div>
    </div>
  );
};
