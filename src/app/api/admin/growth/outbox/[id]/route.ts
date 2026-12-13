import { NextRequest } from 'next/server';

import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { growthFailureResponse, parseLeadId, readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, notFoundResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { actOnMessage } from '@/services/internal/growth/outreach';
import { outreachMessageActionSchema } from '@/validations/growth';

export const dynamic = 'force-dynamic';

/** Edit, approve, skip or retry one email. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;
    const id = parseLeadId((await params).id);
    if (!id) return notFoundResponse('Email not found');

    const body = outreachMessageActionSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));

    const result = await actOnMessage(admin.adminId, id, body.data);
    if (result.ok) return successResponse({ done: true });
    return growthFailureResponse(result.reason === 'NOT_FOUND' ? 'MESSAGE_NOT_FOUND' : result.reason);
  } catch (error) {
    console.error('Error changing an outreach email:', error);
    return internalServerErrorResponse();
  }
}
