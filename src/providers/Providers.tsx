'use client';

import { Toaster } from '@/components/atom/Toast';
import { GOOGLE_CLIENT_ID, isGoogleSignInConfigured } from '@/lib/auth/google-config';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React, { useState } from 'react';

import { AuthProvider } from './AuthProvider';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  const app = (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {children}
        <Toaster position="bottom-right" />
      </AuthProvider>
    </QueryClientProvider>
  );

  // The Google provider is only mounted when a client id was built in (see lib/auth/google-config.ts)
  return isGoogleSignInConfigured() ? <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>{app}</GoogleOAuthProvider> : app;
}
