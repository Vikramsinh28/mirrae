import { NextRequest } from 'next/server';

import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { internalServerErrorResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { outboxView } from '@/services/internal/growth/outreach';
import { outboxQuerySchema, outboxStatuses } from '@/validations/growth';

export const dynamic = 'force-dynamic';

/** Emails waiting for approval or sending (or sent / skipped), with the sending switches and today's count. */
export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;
    const query = outboxQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!query.success) return validationErrorResponse('Invalid input data', formatZodError(query.error));
    return successResponse(await outboxView(outboxStatuses(query.data.view)));
  } catch (error) {
    console.error('Error reading the outbox:', error);
    return internalServerErrorResponse();
  }
}
