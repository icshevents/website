import { z } from 'zod';
import { createEventService } from '@/lib/event-forms/service.js';
import { feedbackResponse } from '@/lib/events-hub/winter-lunch-feedback';
import { limitPortal } from '@/lib/events-hub/session';
import { boundedBody } from '@/lib/payments/server';

const submission = feedbackResponse.extend({ id: z.uuidv4() });
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const reply = (status: number) => Response.json({ ok: status === 200 }, { status, headers });

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply(403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply(415);
  const raw: unknown = await boundedBody(request, 16_000).then(JSON.parse).catch(() => null);
  const result = submission.safeParse(raw);
  if (!result.success) return reply(400);

  try {
    await limitPortal(request.headers, 'winter-lunch-feedback', 20);
    const { id, ratings, comments } = result.data;
    const saved = await createEventService().from('icsh_winter_lunch_feedback')
      .upsert({ id, ratings, comments: comments || null }, { onConflict: 'id', ignoreDuplicates: true });
    return reply(saved.error ? 503 : 200);
  } catch {
    return reply(503);
  }
}
