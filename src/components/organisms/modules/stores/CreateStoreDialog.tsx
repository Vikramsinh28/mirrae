'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateStore } from '@/hooks/useStores';
import { isValidSlug, slugify } from '@/lib/store/slug';

export function CreateStoreDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const create = useCreateStore();
  const [name, setName] = useState('');
  // Follows the shop name until the merchant types their own.
  const [ownSlug, setOwnSlug] = useState<string | null>(null);
  const slug = ownSlug ?? slugify(name);
  const canSubmit = name.trim() !== '' && isValidSlug(slug) && !create.isPending;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    try {
      const { shopId } = await create.mutateAsync({ name, slug });
      onOpenChange(false);
      router.push(`/app/shops/${shopId}`);
    } catch {
      // The reason (link name taken) is shown by the shared API error handling; keep the form open.
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Create a Mirrae store</DialogTitle>
            <DialogDescription>No website needed. Add your clothes, share one link, and customers try them on.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="store-name">Shop name</Label>
            <Input id="store-name" value={name} onChange={event => setName(event.target.value)} placeholder="Riya Boutique" maxLength={80} autoFocus />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="store-slug">Your link</Label>
            <div className="flex items-center gap-1">
              <span className="text-text-muted text-xs">mirrae.org/s/</span>
              <Input id="store-slug" value={slug} onChange={event => setOwnSlug(event.target.value.toLowerCase())} placeholder="riya-boutique" maxLength={40} />
            </div>
            <p className="text-text-muted text-xs">3 to 40 small letters, numbers or dashes. It cannot be changed later.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit} isLoading={create.isPending} loadingText="Creating…">
              Create store
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
