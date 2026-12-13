import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { growthFailureResponse, parseLeadId, readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, notFoundResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { GrowthLeadService } from '@/services/internal/growth/leads';
import { leadUpdateSchema } from '@/validations/growth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** One lead with its contacts and timeline. */
export async function GET(request: NextRequest, { params }: Context) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const id = parseLeadId((await params).id);
    if (!id) return notFoundResponse('Lead not found');

    const result = await GrowthLeadService.detail(id);
    return result.ok ? successResponse({ lead: result.lead }) : growthFailureResponse(result.reason);
  } catch (error) {
    console.error('Error loading growth lead:', error);
    return internalServerErrorResponse();
  }
}

/** Moves a lead to another stage or corrects its details. Every change lands on the lead's timeline. */
export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const id = parseLeadId((await params).id);
    if (!id) return notFoundResponse('Lead not found');

    const body = leadUpdateSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));

    const result = await GrowthLeadService.update(admin.adminId, id, body.data);
    return result.ok ? successResponse({ updated: true }) : growthFailureResponse(result.reason);
  } catch (error) {
    console.error('Error updating growth lead:', error);
    return internalServerErrorResponse();
  }
}
