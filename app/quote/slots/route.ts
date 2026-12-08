import { slotsRoute } from "@/shared/lib/sites-tools/next";
import { booking } from "@/features/quote-form/server";

/** The booking card's slots, fresher than the cached page that drew it. */
export const dynamic = "force-dynamic";
export const GET = slotsRoute({ booking });
