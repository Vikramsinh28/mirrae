import { Badge } from '@/components/ui/badge';
import { LEAD_STAGE_LABELS, type LeadStage } from '@/lib/growth/stages';

type BadgeVariant = 'default' | 'secondary' | 'success' | 'warning' | 'error' | 'info' | 'outline';

const VARIANT: Record<LeadStage, BadgeVariant> = {
  NEW: 'outline',
  RESEARCHED: 'secondary',
  QUALIFIED: 'secondary',
  DEMO_READY: 'info',
  CONTACTED: 'info',
  REPLIED: 'warning',
  INTERESTED: 'warning',
  INSTALLED: 'success',
  PAYING: 'success',
  LOST: 'outline',
  DO_NOT_CONTACT: 'error',
};

export function LeadStageBadge({ stage }: { stage: LeadStage }) {
  return <Badge variant={VARIANT[stage]}>{LEAD_STAGE_LABELS[stage]}</Badge>;
}
