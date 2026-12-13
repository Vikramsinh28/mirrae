import type { Metadata } from 'next';
import React from 'react';

// The contact page is a client component, so its title has to come from a layout
export const metadata: Metadata = {
  title: 'Contact',
  description: 'Send Mirrae a message: questions, a demo request, billing help or a bug report.',
  alternates: { canonical: '/contact' },
};

export default function ContactLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
