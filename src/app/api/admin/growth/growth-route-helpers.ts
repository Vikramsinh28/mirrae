import { NextResponse } from 'next/server';
import { z } from 'zod';

import { notFoundResponse, validationErrorResponse } from '@/lib/utils/response/response';

/** Shared bits of the admin growth routes. Every handler also calls requireAdmin itself. */

const leadIdSchema = z.string().uuid();

export const parseLeadId = (value: string): string | null => {
  const parsed = leadIdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

export const readJson = (request: Request): Promise<unknown> => request.json().catch(() => null);

const conflict = (message: string, code: string) => NextResponse.json({ success: false, message, code }, { status: 409 });
const badInput = (field: string, message: string) => validationErrorResponse('Invalid input data', [{ field, message }]);

/** One HTTP answer per service failure, so every growth route says the same thing for the same problem. */
export function growthFailureResponse(reason: string): NextResponse {
  switch (reason) {
    case 'NOT_FOUND':
      return notFoundResponse('Lead not found');
    case 'LOCKED':
      return conflict('This lead is on the do-not-contact list and cannot be changed', reason);
    case 'ALREADY':
      return conflict('This lead is already on the do-not-contact list', reason);
    case 'INVALID_STAGE':
      return badInput('stage', 'Use "Do not contact" to stop a lead');
    case 'INVALID_EMAIL':
      return badInput('email', 'Not an email address');
    case 'SUPPRESSED':
      return conflict('That address is on the do-not-contact list', reason);
    case 'DUPLICATE':
      return conflict('This lead already has that address', reason);
    case 'INVALID':
      return badInput('value', 'Enter an email address or a website');
    case 'EXISTS':
      return conflict('That is already on the do-not-contact list', reason);
    // Outreach email
    case 'MESSAGE_NOT_FOUND':
      return notFoundResponse('Email not found');
    case 'WRONG_STATUS':
      return conflict('This email has already moved on; reload the page', reason);
    case 'ALREADY_DRAFTED':
      return conflict('This lead already has an email written or sent', reason);
    case 'NOT_RESEARCHED':
      return conflict('Research this lead first', reason);
    case 'DRAFT_FAILED':
      return NextResponse.json({ success: false, message: 'The email could not be written just now; try again', code: reason }, { status: 502 });
    case 'STAGE':
      return conflict('Only qualified leads can be emailed', reason);
    case 'COUNTRY':
      return conflict('We do not email stores in this country yet', reason);
    case 'COMPANY':
      return conflict('A UK store must be confirmed as an active company on Companies House first', reason);
    case 'NO_CONTACT':
      return conflict('This lead has no business address (like info@) that can be emailed', reason);
    default:
      throw new Error(`Unhandled growth failure: ${reason}`);
  }
}
