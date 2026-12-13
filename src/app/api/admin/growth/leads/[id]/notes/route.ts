import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { growthFailureResponse, parseLeadId, readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, notFoundResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { GrowthLeadService } from '@/services/internal/growth/leads';
import { leadNoteSchema } from '@/validations/growth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/** Adds a note to a lead's timeline. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;

    const id = parseLeadId((await params).id);
    if (!id) return notFoundResponse('Lead not found');

    const body = leadNoteSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));

    const result = await GrowthLeadService.addNote(admin.adminId, id, body.data.text);
    return result.ok ? successResponse({ added: true }, 201) : growthFailureResponse(result.reason);
  } catch (error) {
    console.error('Error adding a growth lead note:', error);
    return internalServerErrorResponse();
  }
}
