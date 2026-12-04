import React, { useEffect, useRef, useState } from 'react';
import { Clock, Menu, UserCheck } from 'lucide-react';
import { FINANCIAL_MODULES, FinancialModuleId, PlatformPageId } from '../../config/modules';
import { ModuleMenu } from '../ModuleMenu';
import { getSavedUserIdentity, IDENTITY_UPDATED_EVENT } from '../../utils/accessTracker';

interface PlatformShellProps {
  activePage: PlatformPageId;
  onSelectModule: (moduleId: FinancialModuleId) => void;
  onBackToHub: () => void;
  children: React.ReactNode;
}

export const PlatformShell: React.FC<PlatformShellProps> = ({
  activePage,
  onSelectModule,
  onBackToHub,
  children,
}) => {
  const isHome = activePage === 'hub';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [identifiedUser, setIdentifiedUser] = useState<string>(() => getSavedUserIdentity());
  const closeTimerRef = useRef<number | null>(null);

  const isDesktopMenuVisible = isHome || desktopMenuOpen;

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    clearCloseTimer();
    setDesktopMenuOpen(false);
    setMobileMenuOpen(false);
  }, [activePage]);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (typeof detail === 'string') {
        setIdentifiedUser(detail);
      }
    };
    window.addEventListener(IDENTITY_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(IDENTITY_UPDATED_EVENT, onUpdated);
  }, []);

  const handleDesktopMouseEnter = () => {
    clearCloseTimer();
    if (!isHome) {
      setDesktopMenuOpen(true);
    }
  };

  const handleDesktopMouseLeave = () => {
    clearCloseTimer();
    if (isHome) return;
    closeTimerRef.current = window.setTimeout(() => {
      setDesktopMenuOpen(false);
    }, 160);
  };

  const handleSelectModuleFromShell = (moduleId: FinancialModuleId) => {
    clearCloseTimer();
    setDesktopMenuOpen(false);
    setMobileMenuOpen(false);
    onSelectModule(moduleId);
  };

  const handleBackToHubFromShell = () => {
    clearCloseTimer();
    setDesktopMenuOpen(false);
    setMobileMenuOpen(false);
    onBackToHub();
  };

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  return (
    <div className="min-h-screen lg:h-screen w-full bg-[#F3F4F6] text-[#18181B] flex flex-col lg:flex-row font-sans lg:overflow-hidden">
      {/* Barra superior mobile/tablet (< lg) */}
      <div className="lg:hidden sticky top-0 z-30 bg-[#1C1C1E] text-white px-4 py-2.5 flex items-center justify-between gap-3 border-b border-white/10 shadow-sm">
        <button
          type="button"
          onClick={handleBackToHubFromShell}
          className="flex items-center gap-1.5 cursor-pointer"
          title="Ir para o Hub Finanças"
        >
          <div className="h-7 w-9 rounded-md overflow-hidden bg-[#2FE800] flex items-center justify-center">
            <img src="/Logos/nio.png" alt="NIO" className="w-full h-full object-cover" />
          </div>
          <div className="h-7 w-11 rounded-md bg-white/95 px-1 py-0.5 flex items-center justify-center">
            <img src="/Logos/vtal.png" alt="V.tal" className="max-h-full max-w-full object-contain" />
          </div>
          <div className="h-7 w-11 rounded-md bg-white/95 px-1 py-0.5 flex items-center justify-center">
            <img src="/Logos/tecto.png" alt="Tecto" className="max-h-full max-w-full object-contain" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Abrir menu de módulos"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          <span>Módulos</span>
        </button>
      </div>

      {/* Drawer mobile (< lg) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-2xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-[285px] max-w-[85vw] h-full shadow-2xl">
            <ModuleMenu
              modules={FINANCIAL_MODULES}
              activePage={activePage}
              onSelectModule={handleSelectModuleFromShell}
              onSelectHome={handleBackToHubFromShell}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Menu lateral desktop (>= lg): fixo e ativo na tela inicial (chat), retrátil nas demais páginas */}
      <div
        onMouseLeave={handleDesktopMouseLeave}
        className={`hidden lg:block fixed inset-y-0 left-0 z-40 ${
          isDesktopMenuVisible ? 'w-[285px] pointer-events-auto' : 'w-6 pointer-events-none'
        }`}
      >
        {/* Faixa sensível na borda esquerda quando recolhido */}
        {!isDesktopMenuVisible && (
          <div
            onMouseEnter={handleDesktopMouseEnter}
            className="pointer-events-auto fixed inset-y-0 left-0 w-2.5 z-40"
          />
        )}

        {/* Botão lateral compacto na esquerda para abrir o menu nas páginas dos módulos */}
        <button
          type="button"
          onMouseEnter={handleDesktopMouseEnter}
          onClick={() => {
            clearCloseTimer();
            if (!isHome) {
              setDesktopMenuOpen((prev) => !prev);
            }
          }}
          aria-label="Abrir menu de páginas"
          title="Passe o mouse ou clique para abrir o menu"
          className={`pointer-events-auto fixed left-0 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center justify-center gap-1.5 w-14 h-[78px] px-1.5 rounded-r-xl bg-[#1E3A32] hover:bg-[#274D42] text-white border border-l-0 border-white/25 shadow-lg cursor-pointer transition-all duration-200 ${
            isDesktopMenuVisible
              ? 'opacity-0 -translate-x-2 pointer-events-none'
              : 'opacity-100 translate-x-0'
          }`}
        >
          <span className="text-[13px] font-extrabold tracking-tight leading-none whitespace-nowrap">
            Menu
          </span>

          <div className="flex items-center justify-center" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => (
              <svg
                key={step}
                viewBox="0 0 15 26"
                className="w-[11px] h-[18px] -mx-[1.5px] shrink-0"
              >
                <path
                  d="M 2.5 2.5 L 13 13 L 2.5 23.5 L 0.6 21.6 L 9.1 13 L 0.6 4.4 Z"
                  fill="#FFFFFF"
                />
              </svg>
            ))}
          </div>
        </button>

        {/* Painel lateral de 285px */}
        <aside
          onMouseEnter={handleDesktopMouseEnter}
          className={`fixed inset-y-0 left-0 z-50 w-[285px] border-r border-[#2B2B2E] shadow-2xl transition-transform duration-200 ease-out ${
            isDesktopMenuVisible
              ? 'translate-x-0 pointer-events-auto'
              : '-translate-x-full pointer-events-none'
          }`}
        >
          <ModuleMenu
            modules={FINANCIAL_MODULES}
            activePage={activePage}
            onSelectModule={handleSelectModuleFromShell}
            onSelectHome={handleBackToHubFromShell}
          />
        </aside>
      </div>

      {/* Área principal: à direita do menu na tela inicial (chat) e 100% livre com botão de setinha nas demais páginas */}
      <div
        onClick={() => {
          if (!isHome && desktopMenuOpen) setDesktopMenuOpen(false);
        }}
        className={`relative flex-1 min-w-0 flex flex-col lg:h-full lg:overflow-y-auto bg-[#F3F4F6] transition-[padding] duration-200 ${
          isHome ? 'lg:pl-[285px]' : ''
        }`}
      >
        <div
          className={`relative z-10 flex-1 w-full px-5 sm:px-7 pt-3.5 pb-5 flex flex-col min-h-0 ${
            isHome ? 'lg:px-8' : 'lg:pl-[70px] lg:pr-8'
          }`}
        >
          <div className="w-full flex flex-wrap items-center justify-end gap-4 mb-2.5 shrink-0">
            {identifiedUser && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A32] bg-white border border-[#D5DCD2] px-2.5 py-1 rounded-lg">
                <UserCheck className="w-3.5 h-3.5 text-[#1E5C46] shrink-0" />
                <span className="truncate max-w-[220px]">{identifiedUser}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#3F3F46] tracking-tight">
              <Clock className="w-3.5 h-3.5 text-[#52525B] shrink-0" />
              <span>Atualização automática diária às 10h e às 14h</span>
            </span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
};
