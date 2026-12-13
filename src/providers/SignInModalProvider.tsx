'use client';

import { SignInModal } from '@/components/molecules/SignInModal';
import { SIGN_IN_QUERY_PARAM } from '@/lib/routes/edge-rules';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface SignInModalContextType {
  isOpen: boolean;
  openModal: () => void;
  closeModal: () => void;
}

const SignInModalContext = createContext<SignInModalContextType | undefined>(undefined);

export function useSignInModalContext() {
  const context = useContext(SignInModalContext);
  if (!context) {
    throw new Error('useSignInModalContext must be used within a SignInModalProvider');
  }
  return context;
}

export function SignInModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);

  const openModal = useCallback(() => {
    setIsOpen(true);
  }, []);

  const closeModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  // A signed-out visit to a protected page is redirected to /?signin=1: open the dialog, then tidy the address.
  // The work happens in a timer callback so it also survives React's development double-run of effects.
  useEffect(() => {
    if (new URL(window.location.href).searchParams.get(SIGN_IN_QUERY_PARAM) !== '1') return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete(SIGN_IN_QUERY_PARAM);
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      openModal();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [openModal]);

  const value = useMemo(
    () => ({
      isOpen,
      openModal,
      closeModal,
    }),
    [isOpen, openModal, closeModal]
  );

  return (
    <SignInModalContext.Provider value={value}>
      {children}
      <SignInModal isOpen={isOpen} onClose={closeModal} />
    </SignInModalContext.Provider>
  );
}
