import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { growthFailureResponse, readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { GrowthLeadService } from '@/services/internal/growth/leads';
import { suppressionCreateSchema, suppressionsQuerySchema } from '@/validations/growth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/** The do-not-contact list. */
export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const params = request.nextUrl.searchParams;
    const query = suppressionsQuerySchema.safeParse({ search: params.get('search'), limit: params.get('limit'), offset: params.get('offset') });
    if (!query.success) return validationErrorResponse('Invalid input data', formatZodError(query.error));

    return successResponse(await GrowthLeadService.listSuppressions(query.data));
  } catch (error) {
    console.error('Error listing suppressions:', error);
    return internalServerErrorResponse();
  }
}

/** Adds an email address or a website to the do-not-contact list. Entries are permanent (there is no remove). */
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const body = suppressionCreateSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));

    const result = await GrowthLeadService.addSuppression(admin.adminId, body.data.value, body.data.reason);
    return result.ok ? successResponse(result, 201) : growthFailureResponse(result.reason);
  } catch (error) {
    console.error('Error adding a suppression:', error);
    return internalServerErrorResponse();
  }
}
