import { NextRequest, NextResponse } from 'next/server';

import { isTickAuthorised } from '@/lib/growth/tick-secret';
import { internalServerErrorResponse, successResponse } from '@/lib/utils/response/response';
import { sendNextApproved } from '@/services/internal/growth/outreach';

export const dynamic = 'force-dynamic';

/** Called by Cloud Scheduler every few minutes: sends at most one approved outreach email. */
export async function POST(request: NextRequest) {
  if (!isTickAuthorised(request.headers.get('authorization'))) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  try {
    return successResponse(await sendNextApproved());
  } catch (error) {
    console.error('Outreach tick failed:', error);
    return internalServerErrorResponse();
  }
}
