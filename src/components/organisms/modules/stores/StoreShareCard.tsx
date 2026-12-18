'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function StoreShareCard({ slug, name }: { slug: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/s/${slug}`;
  const message = encodeURIComponent(`Try our clothes on yourself at ${name} ✨\n${link}`);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt('Copy your store link', link);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your store link</CardTitle>
        <CardDescription>Send this to customers. Every try-on uses your credits.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="bg-muted rounded-md p-3 text-sm font-medium break-all">{link}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void copy()}>{copied ? 'Copied ✓' : 'Copy link'}</Button>
          <Button type="button" variant="outline" asChild>
            <a href={`https://wa.me/?text=${message}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
          </Button>
          <Button type="button" variant="outline" asChild>
            <a href={link} target="_blank" rel="noopener noreferrer">Open store</a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
