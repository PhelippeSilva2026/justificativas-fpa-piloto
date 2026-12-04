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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [hasLeftHome, setHasLeftHome] = useState(activePage !== 'hub');
  const [litArrowCount, setLitArrowCount] = useState<number>(0);
  const [identifiedUser, setIdentifiedUser] = useState<string>(() => getSavedUserIdentity());
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activePage !== 'hub') {
      setHasLeftHome(true);
      setLitArrowCount(0);
    }
  }, [activePage]);

  // Ao entrar na tela principal: carrega em ~1s as 4 setinhas em verde fluorescente (1 -> 2 -> 3 -> 4) e volta ao branco.
  // Na primeira visita repete a cada 2.4s até sair da home; ao voltar depois, dispara na entrada e a cada 25s.
  useEffect(() => {
    if (activePage !== 'hub' || desktopMenuOpen) {
      setLitArrowCount(0);
      return;
    }

    const activeTimeouts: number[] = [];
    const clearSweepTimeouts = () => {
      while (activeTimeouts.length > 0) {
        const id = activeTimeouts.pop();
        if (id !== undefined) window.clearTimeout(id);
      }
    };

    const runSweep = () => {
      clearSweepTimeouts();
      setLitArrowCount(1);
      activeTimeouts.push(window.setTimeout(() => setLitArrowCount(2), 180));
      activeTimeouts.push(window.setTimeout(() => setLitArrowCount(3), 360));
      activeTimeouts.push(window.setTimeout(() => setLitArrowCount(4), 540));
      activeTimeouts.push(window.setTimeout(() => setLitArrowCount(0), 920));
    };

    const initialTimer = window.setTimeout(runSweep, 120);
    const intervalMs = hasLeftHome ? 25000 : 2400;
    const intervalId = window.setInterval(runSweep, intervalMs);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      clearSweepTimeouts();
    };
  }, [activePage, hasLeftHome, desktopMenuOpen]);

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

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleDesktopMouseEnter = () => {
    clearCloseTimer();
    setDesktopMenuOpen(true);
  };

  const handleDesktopMouseLeave = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setDesktopMenuOpen(false);
    }, 160);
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
          onClick={onBackToHub}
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
              onSelectModule={onSelectModule}
              onSelectHome={onBackToHub}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Menu lateral retrátil no desktop (>= lg): aparece ao passar o mouse na setinha/borda e some ao retirar */}
      <div
        onMouseLeave={handleDesktopMouseLeave}
        className={`hidden lg:block fixed inset-y-0 left-0 z-40 ${
          desktopMenuOpen ? 'w-[285px] pointer-events-auto' : 'w-6 pointer-events-none'
        }`}
      >
        {/* Faixa sensível na borda esquerda quando recolhido */}
        {!desktopMenuOpen && (
          <div
            onMouseEnter={handleDesktopMouseEnter}
            className="pointer-events-auto fixed inset-y-0 left-0 w-2.5 z-40"
          />
        )}

        {/* Botão lateral compacto na esquerda para abrir o menu */}
        <button
          type="button"
          onMouseEnter={handleDesktopMouseEnter}
          onClick={() => {
            clearCloseTimer();
            setDesktopMenuOpen((prev) => !prev);
          }}
          aria-label="Abrir menu de páginas"
          title="Passe o mouse ou clique para abrir o menu"
          className={`pointer-events-auto fixed left-0 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center justify-center gap-1.5 w-14 h-[78px] px-1.5 rounded-r-xl bg-[#1E3A32] hover:bg-[#274D42] text-white border border-l-0 border-white/25 shadow-lg cursor-pointer transition-all duration-200 ${
            desktopMenuOpen
              ? 'opacity-0 -translate-x-2 pointer-events-none'
              : 'opacity-100 translate-x-0'
          }`}
        >
          <span className="text-[13px] font-extrabold tracking-tight leading-none whitespace-nowrap">
            Menu
          </span>

          <div className="flex items-center justify-center" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => {
              const isLit = litArrowCount >= step;
              return (
                <svg
                  key={step}
                  viewBox="0 0 15 26"
                  className="w-[11px] h-[18px] -mx-[1.5px] shrink-0 transition-all duration-150"
                  style={
                    isLit
                      ? { filter: 'drop-shadow(0 0 5px rgba(57, 255, 20, 0.95))' }
                      : undefined
                  }
                >
                  <path
                    d="M 2.5 2.5 L 13 13 L 2.5 23.5 L 0.6 21.6 L 9.1 13 L 0.6 4.4 Z"
                    fill={isLit ? '#39FF14' : '#FFFFFF'}
                  />
                </svg>
              );
            })}
          </div>
        </button>

        {/* Painel deslizante de 285px */}
        <aside
          onMouseEnter={handleDesktopMouseEnter}
          className={`fixed inset-y-0 left-0 z-50 w-[285px] border-r border-[#2B2B2E] shadow-2xl transition-transform duration-200 ease-out ${
            desktopMenuOpen
              ? 'translate-x-0 pointer-events-auto'
              : '-translate-x-full pointer-events-none'
          }`}
        >
          <ModuleMenu
            modules={FINANCIAL_MODULES}
            activePage={activePage}
            onSelectModule={onSelectModule}
            onSelectHome={onBackToHub}
          />
        </aside>
      </div>

      {/* Área principal ocupando 100% da largura disponível */}
      <div
        onClick={() => {
          if (desktopMenuOpen) setDesktopMenuOpen(false);
        }}
        className="relative flex-1 min-w-0 flex flex-col lg:h-full lg:overflow-y-auto bg-[#F3F4F6]"
      >
        <div className="relative z-10 flex-1 w-full px-5 sm:px-7 lg:pl-[70px] lg:pr-8 pt-3.5 pb-5 flex flex-col min-h-0">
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
