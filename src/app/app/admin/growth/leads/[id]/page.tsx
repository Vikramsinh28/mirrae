'use client';

import { use } from 'react';

import { GrowthLeadPage } from '@/components/organisms/modules/admin/growth/GrowthLeadPage';

export default function AdminGrowthLeadRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <GrowthLeadPage leadId={id} />;
}
