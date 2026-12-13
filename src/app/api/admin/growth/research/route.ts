import { after, NextRequest } from 'next/server';

import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { drainResearchQueue, enqueueResearch, researchQueueStatus } from '@/services/internal/growth/research';
import { researchRequestSchema } from '@/validations/growth';

export const dynamic = 'force-dynamic';

/** How much research is waiting and which lead is being looked at now. */
export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;
    return successResponse(researchQueueStatus());
  } catch (error) {
    console.error('Error reading the research queue:', error);
    return internalServerErrorResponse();
  }
}

/** Queues leads for research. The work runs after the response, one store at a time. */
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const body = researchRequestSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));

    const result = await enqueueResearch(admin.adminId, body.data);
    if (result.accepted > 0) after(() => drainResearchQueue());
    return successResponse(result, 202);
  } catch (error) {
    console.error('Error queueing lead research:', error);
    return internalServerErrorResponse();
  }
}
