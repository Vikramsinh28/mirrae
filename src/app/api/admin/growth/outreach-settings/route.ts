import { NextRequest } from 'next/server';

import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { readJson } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, successResponse, validationErrorResponse } from '@/lib/utils/response/response';
import { formatZodError } from '@/lib/utils/validation/validation';
import { updateOutreachSettings } from '@/services/internal/growth/outreach';
import { outreachSettingsSchema } from '@/validations/growth';

export const dynamic = 'force-dynamic';

/** Pause or resume sending, or change the daily cap. */
export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;
    const body = outreachSettingsSchema.safeParse(await readJson(request));
    if (!body.success) return validationErrorResponse('Invalid input data', formatZodError(body.error));
    const settings = await updateOutreachSettings(body.data);
    console.info(`Outreach settings changed by admin ${admin.adminId}: ${JSON.stringify(body.data)}`);
    return successResponse({ paused: settings.paused, pauseNote: settings.pauseNote, dailyCap: settings.dailyCap });
  } catch (error) {
    console.error('Error changing outreach settings:', error);
    return internalServerErrorResponse();
  }
}
