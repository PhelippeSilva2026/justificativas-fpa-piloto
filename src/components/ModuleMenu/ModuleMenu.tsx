import React, { useEffect, useState } from 'react';
import { Check, Home, UserCheck, X } from 'lucide-react';
import { FinancialModuleConfig, FinancialModuleId, PlatformPageId } from '../../config/modules';
import { ModuleCard } from '../ModuleCard';
import {
  getSavedUserIdentity,
  IDENTITY_UPDATED_EVENT,
  syncVisitorIdentityToServer,
} from '../../utils/accessTracker';

interface ModuleMenuProps {
  modules: FinancialModuleConfig[];
  activePage: PlatformPageId;
  onSelectModule: (moduleId: FinancialModuleId) => void;
  onSelectHome: () => void;
  onCloseMobile?: () => void;
}

export const ModuleMenu: React.FC<ModuleMenuProps> = ({
  modules,
  activePage,
  onSelectModule,
  onSelectHome,
  onCloseMobile,
}) => {
  const isHomeActive = activePage === 'hub';
  const [identityInput, setIdentityInput] = useState<string>(() => getSavedUserIdentity());
  const [editingIdentity, setEditingIdentity] = useState<boolean>(false);

  useEffect(() => {
    const syncListener = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string') {
        setIdentityInput(detail);
      }
    };
    window.addEventListener(IDENTITY_UPDATED_EVENT, syncListener);
    return () => window.removeEventListener(IDENTITY_UPDATED_EVENT, syncListener);
  }, []);

  const areaModules = modules.filter((m) => m.id !== 'admin-acessos');
  const adminModule = modules.find((m) => m.id === 'admin-acessos');

  const handleHomeClick = () => {
    onSelectHome();
    onCloseMobile?.();
  };

  const handleModuleClick = (moduleId: FinancialModuleId) => {
    onSelectModule(moduleId);
    onCloseMobile?.();
  };

  const handleSaveIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = identityInput.trim();
    if (cleaned) {
      void syncVisitorIdentityToServer(cleaned);
    }
    setIdentityInput(cleaned);
    setEditingIdentity(false);
  };

  return (
    <aside className="relative bg-gradient-to-b from-[#1F1F21] via-[#1C1C1E] to-[#141416] text-white flex flex-col h-full w-full overflow-hidden select-none">
      {/* Arcos decorativos sutis em tom neutro na base da barra lateral */}
      <svg
        aria-hidden="true"
        viewBox="0 0 285 180"
        fill="none"
        className="pointer-events-none absolute bottom-0 left-0 w-full h-44 opacity-25"
      >
        <path
          d="M-30 165 C 50 95, 160 75, 275 115"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeOpacity="0.16"
        />
        <path
          d="M-20 185 C 65 120, 175 110, 290 150"
          stroke="#FFFFFF"
          strokeWidth="1"
          strokeOpacity="0.09"
        />
      </svg>

      {/* Cabeçalho com as 3 logos lado a lado */}
      <div className="relative z-10 px-4 pt-4 pb-3.5 border-b border-white/10">
        <div className="flex items-center justify-between gap-2 lg:hidden mb-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-neutral-300">
            Plataforma Financeira
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Fechar menu"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleHomeClick}
          title="Ir para o Hub Finanças"
          className="w-full grid grid-cols-3 gap-2 items-center cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-xl"
        >
          <div className="h-10 rounded-lg overflow-hidden bg-[#2FE800] flex items-center justify-center shadow-xs">
            <img
              src="/Logos/nio.png"
              alt="NIO"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="h-10 rounded-lg bg-white/95 px-2 py-1 flex items-center justify-center shadow-xs">
            <img
              src="/Logos/vtal.png"
              alt="V.tal"
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div className="h-10 rounded-lg bg-white/95 px-1.5 py-1 flex items-center justify-center shadow-xs">
            <img
              src="/Logos/tecto.png"
              alt="Tecto Data Centers"
              className="max-h-full max-w-full object-contain"
            />
          </div>
        </button>
      </div>

      {/* Navegação limpa em paleta neutra */}
      <nav
        className="relative z-10 flex-1 overflow-y-auto px-3 py-4 space-y-1.5"
        aria-label="Menu de módulos da Plataforma Financeira"
      >
        <button
          type="button"
          onClick={handleHomeClick}
          aria-current={isHomeActive ? 'page' : undefined}
          className={`w-full text-left group rounded-xl px-4 py-3 transition-all duration-150 cursor-pointer flex items-center gap-3.5 ${
            isHomeActive
              ? 'bg-[#09090B] text-white font-semibold shadow-xs ring-1 ring-white/20'
              : 'text-neutral-300 hover:bg-white/[0.08] hover:text-white font-medium'
          }`}
        >
          <Home
            className={`w-[18px] h-[18px] shrink-0 transition-colors ${
              isHomeActive ? 'text-white' : 'text-neutral-400 group-hover:text-white'
            }`}
          />
          <span className="text-[15px] leading-snug tracking-tight truncate">
            Início
          </span>
        </button>

        <div className="border-t border-white/10 my-2.5" />

        <div className="space-y-1.5">
          {areaModules.map((mod) => (
            <ModuleCard
              key={mod.id}
              module={mod}
              isSelected={activePage === mod.id}
              onSelect={handleModuleClick}
            />
          ))}
        </div>

        {adminModule && (
          <>
            <div className="border-t border-white/10 my-2.5" />
            <ModuleCard
              module={adminModule}
              isSelected={activePage === adminModule.id}
              onSelect={handleModuleClick}
            />
          </>
        )}
      </nav>

      {/* Identificação opcional do usuário no portal */}
      <div className="relative z-10 px-3.5 py-3 border-t border-white/10 bg-black/20">
        {editingIdentity ? (
          <form onSubmit={handleSaveIdentity} className="space-y-1.5">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
              Seu nome ou e-mail
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={identityInput}
                onChange={(e) => setIdentityInput(e.target.value)}
                placeholder="ex: nome@vtal.com"
                maxLength={120}
                autoFocus
                className="flex-1 min-w-0 h-8 rounded-lg bg-white/10 border border-white/20 px-2.5 text-xs text-white placeholder:text-neutral-400 outline-none focus:border-white/50"
              />
              <button
                type="submit"
                aria-label="Salvar identificação"
                className="h-8 w-8 rounded-lg bg-[#315F52] hover:bg-[#3D7565] text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setEditingIdentity(true)}
            className="w-full flex items-center gap-2.5 text-left rounded-lg px-2 py-1.5 hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="Clique para informar seu nome ou e-mail"
          >
            <UserCheck className="w-4 h-4 text-neutral-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">
                Identificação
              </p>
              <p className="text-xs text-neutral-200 font-medium truncate">
                {identityInput || 'Informar nome / e-mail'}
              </p>
            </div>
          </button>
        )}
      </div>
    </aside>
  );
};
