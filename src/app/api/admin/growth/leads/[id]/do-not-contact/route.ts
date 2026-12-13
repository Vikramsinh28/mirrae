import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { growthFailureResponse, parseLeadId, readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, notFoundResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { GrowthLeadService } from '@/services/internal/growth/leads';
import { reasonSchema } from '@/validations/growth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/** Stops all contact with a lead for good. Needs a reason; the lead's domain and addresses go on the do-not-contact list. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const id = parseLeadId((await params).id);
    if (!id) return notFoundResponse('Lead not found');

    const body = reasonSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));

    const result = await GrowthLeadService.doNotContact(admin.adminId, id, body.data.reason);
    return result.ok ? successResponse({ stopped: true }) : growthFailureResponse(result.reason);
  } catch (error) {
    console.error('Error marking a growth lead do-not-contact:', error);
    return internalServerErrorResponse();
  }
}
