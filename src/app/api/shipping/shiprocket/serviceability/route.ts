import { NextRequest, NextResponse } from 'next/server';
import { checkServiceability, isShiprocketConfigured } from '@/lib/integrations';
import type { ServiceabilityCheckParams } from '@/lib/integrations/shiprocket/types';
import { consumeRateLimit, getClientIp } from '@/lib/security/rate-limit';

const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const PINCODE_RE = /^[1-9][0-9]{5}$/;

function notConfigured() {
  return NextResponse.json(
    {
      success: false,
      configured: false,
      error: {
        code: 'SERVICE_NOT_CONFIGURED',
        message: 'Delivery checks are temporarily unavailable. Please try again later.',
      },
    },
    { status: 503 }
  );
}

function validationError(message: string) {
  return NextResponse.json(
    { success: false, configured: true, error: { code: 'VALIDATION_ERROR', message } },
    { status: 400 }
  );
}

async function rateLimited(req: NextRequest): Promise<NextResponse | null> {
  const wait = await consumeRateLimit(`shiprocket-serviceability:${getClientIp(req.headers)}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  if (wait <= 0) return null;
  return NextResponse.json(
    {
      success: false,
      error: { code: 'RATE_LIMITED', message: `Too many checks. Please try again in ${Math.ceil(wait / 60)} minute(s).` },
    },
    { status: 429, headers: { 'Retry-After': String(wait) } }
  );
}

/** Builds the only fields passed to Shiprocket: two 6-digit pincodes, a weight in kg and a COD flag. */
function parseParams(raw: {
  pickup: unknown;
  delivery: unknown;
  weight: unknown;
  cod: unknown;
}): ServiceabilityCheckParams | string {
  const pickup = typeof raw.pickup === 'string' || typeof raw.pickup === 'number' ? String(raw.pickup).trim() : '';
  const delivery = typeof raw.delivery === 'string' || typeof raw.delivery === 'number' ? String(raw.delivery).trim() : '';
  if (!PINCODE_RE.test(pickup) || !PINCODE_RE.test(delivery)) {
    return 'Please enter valid 6-digit pickup and delivery pincodes.';
  }

  let weight = 0.5;
  if (raw.weight !== undefined && raw.weight !== null && raw.weight !== '') {
    const w = typeof raw.weight === 'number' ? raw.weight : typeof raw.weight === 'string' ? Number(raw.weight) : NaN;
    if (!Number.isFinite(w) || w <= 0 || w > 100) return 'Please enter a valid package weight in kg.';
    weight = w;
  }

  const cod = raw.cod === true || raw.cod === 1 || raw.cod === '1' || raw.cod === 'true' ? 1 : 0;

  return { pickup_postcode: pickup, delivery_postcode: delivery, weight, cod };
}

async function run(params: ServiceabilityCheckParams) {
  try {
    const result = await checkServiceability(params);
    if (result.success) return NextResponse.json(result, { status: 200 });
    console.warn('[Serviceability Route] check failed:', result.error);
    return NextResponse.json(
      {
        success: false,
        configured: result.configured,
        error: {
          code: result.error?.code || 'EXTERNAL_SERVICE_ERROR',
          message: "We couldn't check delivery for this pincode right now. Please try again.",
        },
      },
      { status: result.error?.code === 'VALIDATION_ERROR' ? 400 : 502 }
    );
  } catch (err) {
    console.error('[Serviceability Route] error:', err);
    return NextResponse.json(
      {
        success: false,
        configured: true,
        error: { code: 'INTERNAL_ERROR', message: "We couldn't check delivery right now. Please try again." },
      },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  if (!isShiprocketConfigured()) return notConfigured();

  const limited = await rateLimited(req);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const params = parseParams({
    pickup: searchParams.get('pickup_postcode'),
    delivery: searchParams.get('delivery_postcode'),
    weight: searchParams.get('weight'),
    cod: searchParams.get('cod'),
  });
  if (typeof params === 'string') return validationError(params);

  return run(params);
}

export async function POST(req: NextRequest) {
  if (!isShiprocketConfigured()) return notConfigured();

  const limited = await rateLimited(req);
  if (limited) return limited;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return validationError('Invalid request payload.');
  }

  const params = parseParams({
    pickup: body.pickup_postcode,
    delivery: body.delivery_postcode,
    weight: body.weight,
    cod: body.cod,
  });
  if (typeof params === 'string') return validationError(params);

  return run(params);
}
