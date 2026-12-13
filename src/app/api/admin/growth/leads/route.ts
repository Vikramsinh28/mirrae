import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { GrowthLeadService } from '@/services/internal/growth/leads';
import { growthLeadsQuerySchema, leadImportSchema } from '@/validations/growth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/** The outreach pipeline: leads with filters and paging, plus how many leads sit in each stage. */
export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const params = request.nextUrl.searchParams;
    const query = growthLeadsQuerySchema.safeParse({
      stage: params.get('stage'),
      country: params.get('country'),
      search: params.get('search'),
      limit: params.get('limit'),
      offset: params.get('offset'),
    });
    if (!query.success) return validationErrorResponse('Invalid input data', formatZodError(query.error));

    return successResponse(await GrowthLeadService.list(query.data));
  } catch (error) {
    console.error('Error listing growth leads:', error);
    return internalServerErrorResponse();
  }
}

/** Adds one lead (from the form) or many (a CSV file read in the browser). Duplicates and do-not-contact stores are skipped. */
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const body = leadImportSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));

    return successResponse(await GrowthLeadService.importLeads(admin.adminId, body.data.source, body.data.leads), 201);
  } catch (error) {
    console.error('Error importing growth leads:', error);
    return internalServerErrorResponse();
  }
}
