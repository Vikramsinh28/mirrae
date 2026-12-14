'use client';

import { Check } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { PlanId, PlanOption, PlanSummary } from '@/services/api/shopify-admin';

type Props = {
  summary: PlanSummary;
  isChanging: boolean;
  error: string | null;
  onChoose: (planId: PlanId) => void;
};

const renewDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

type PlanOptionCardProps = {
  option: PlanOption;
  isCurrent: boolean;
  /** A smaller paid plan than the current one: reached through Free (the server refuses a direct switch). */
  isSmallerPaid: boolean;
  isChanging: boolean;
  onChoose: () => void;
};

function PlanOptionCard({ option, isCurrent, isSmallerPaid, isChanging, onChoose }: PlanOptionCardProps) {
  const price = option.priceUsd === 0 ? 'Free' : `$${option.priceUsd}/mo`;
  const views = option.multiView ? 'Front, side and back views' : 'Front view only';
  const label = option.priceUsd === 0 ? 'Switch to Free' : `Choose ${option.name}`;

  if (isSmallerPaid && !isCurrent) {
    return (
      <div className="grid content-between gap-3 rounded-lg border p-3">
        <div className="grid gap-1">
          <p className="text-text text-sm font-semibold">{option.name}</p>
          <p className="text-text text-lg font-semibold">{price}</p>
          <p className="text-text-muted text-xs">{option.monthlyCredits} credits every month</p>
          <p className="text-text-muted text-xs">{views}</p>
        </div>
        <p className="text-text-muted text-xs">Switch to Free first to choose a smaller plan.</p>
      </div>
    );
  }

  return (
    <div className={`grid content-between gap-3 rounded-lg border p-3 ${isCurrent ? 'border-primary ring-primary/30 ring-2' : ''}`}>
      <div className="grid gap-1">
        <p className="text-text text-sm font-semibold">{option.name}</p>
        <p className="text-text text-lg font-semibold">{price}</p>
        <p className="text-text-muted text-xs">{option.monthlyCredits} credits every month</p>
        <p className="text-text-muted text-xs">{views}</p>
      </div>
      {isCurrent ? (
        <p className="text-primary flex items-center gap-1 text-xs font-medium">
          <Check className="size-4" aria-hidden="true" /> Your plan
        </p>
      ) : (
        <Button type="button" size="sm" variant={option.priceUsd === 0 ? 'outline' : 'default'} disabled={isChanging} onClick={onChoose}>
          {label}
        </Button>
      )}
    </div>
  );
}

/** The shop's monthly plan: what is left this month, and the plans it can move to. */
export function PlanCard({ summary, isChanging, error, onChoose }: Props) {
  // Going back to Free ends the paid plan straight away, so it asks once more before doing it
  const [confirmingFree, setConfirmingFree] = useState(false);
  const usedPercent = summary.allowance > 0 ? Math.min(100, Math.round((summary.used / summary.allowance) * 100)) : 0;
  const currentIndex = summary.plans.findIndex(option => option.id === summary.plan);
  const current = summary.plans[currentIndex];

  const handleChoose = (planId: PlanId) => {
    if (planId === 'FREE' && !confirmingFree) {
      setConfirmingFree(true);
      return;
    }
    setConfirmingFree(false);
    onChoose(planId);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Plan: {current?.name ?? summary.plan}</CardTitle>
        <CardDescription>
          Try-ons use your monthly plan credits first, then any extra credits you bought. Renews on {renewDate(summary.renewsAt)}.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1">
          <div className="text-text flex justify-between text-xs">
            <span>
              {summary.used} of {summary.allowance} plan credits used
            </span>
            <span>{summary.left} left</span>
          </div>
          <div
            className="bg-muted h-2 overflow-hidden rounded-full"
            role="progressbar"
            aria-label="Plan credits used this month"
            aria-valuenow={usedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="bg-primary h-full" style={{ width: `${usedPercent}%` }} />
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {summary.plans.map((option, index) => (
            <PlanOptionCard
              key={option.id}
              option={option}
              isCurrent={option.id === summary.plan}
              isSmallerPaid={option.priceUsd > 0 && index < currentIndex}
              isChanging={isChanging}
              onChoose={() => handleChoose(option.id)}
            />
          ))}
        </div>

        {confirmingFree && (
          <div role="alert" className="grid gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-300">
            <p>
              Your paid plan ends now, with no refund for the rest of this period. Shoppers get the front view only, and plan credits
              already used this period still count.
            </p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" disabled={isChanging} onClick={() => handleChoose('FREE')}>
                Yes, switch to Free
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmingFree(false)}>
                Keep my plan
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-800 dark:bg-red-400/10 dark:text-red-400">
            {error}
          </p>
        )}
        <p className="text-text-muted text-xs">
          You approve a paid plan on Shopify, and it is billed every 30 days on your Shopify bill. Upgrading takes effect at once; going back to
          Free is not refunded.
        </p>
      </CardContent>
    </Card>
  );
}
