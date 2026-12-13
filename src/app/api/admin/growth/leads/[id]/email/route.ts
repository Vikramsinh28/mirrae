import { NextRequest } from 'next/server';

import { requireAdmin } from '@/app/api/admin/admin-route-helpers';
import { growthFailureResponse, parseLeadId } from '@/app/api/admin/growth/growth-route-helpers';
import { internalServerErrorResponse, notFoundResponse, successResponse } from '@/lib/utils/response/response';
import { draftForLead, outreachFooter } from '@/services/internal/growth/outreach';
import { leadMessages } from '@/services/repositories/growth/outreach';

export const dynamic = 'force-dynamic';

/** The lead's emails, newest first, with the fixed footer they are sent with. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;
    const id = parseLeadId((await params).id);
    if (!id) return notFoundResponse('Lead not found');
    return successResponse({ messages: await leadMessages(id), footer: outreachFooter() });
  } catch (error) {
    console.error('Error reading a lead’s emails:', error);
    return internalServerErrorResponse();
  }
}

/** Has the AI write a first email for this lead. It is only a draft: nothing is sent until an admin approves it. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(request);
    if (!admin.ok) return admin.response;
    const id = parseLeadId((await params).id);
    if (!id) return notFoundResponse('Lead not found');

    const result = await draftForLead(admin.adminId, id);
    return result.ok ? successResponse({ messageId: result.messageId }, 201) : growthFailureResponse(result.reason);
  } catch (error) {
    console.error('Error drafting an outreach email:', error);
    return internalServerErrorResponse();
  }
}
