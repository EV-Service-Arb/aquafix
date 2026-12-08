import type { Metadata } from "next";
import { statusMetadata } from "@/features/seo";
import { DEFAULT_TIME_ZONE, thanksBooked, thanksChannel, thanksSuffix } from "@/shared/lib/sites-tools";
import type { Copy } from "@/entities/content";
import { LocationStatus } from "@/views/location/status";
import { loadPoint, type LocationParams } from "@/views/location/server";

/**
 * Per request: the text follows `?channel=`. Next cannot tell at build — the
 * points are rendered on demand — and a static render that met
 * `searchParams` failed with DYNAMIC_SERVER_USAGE. Noindex and reached only by
 * a lead, so nothing is lost by not caching it.
 */
export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;
type Props = { params: Promise<LocationParams>; searchParams: Promise<Search> };

// A callback's 303 says so (`?channel=callback`): it is promised a call, not
// the quote's SMS; a native slot's (`?booked=`) names the slot.
function statusFor(copy: Copy, search: Search) {
  const booked = thanksBooked(search);
  if (booked !== null) {
    const when = new Intl.DateTimeFormat(copy.locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: DEFAULT_TIME_ZONE }).format(new Date(booked));
    const status = copy.t.thanksBooked;
    return { ...status, body: (f: Parameters<typeof status.body>[0]) => `${when.charAt(0).toLocaleUpperCase(copy.locale)}${when.slice(1)}. ${status.body(f)}` };
  }
  return thanksChannel(search) === "callback" ? copy.t.thanksCallback : copy.t.thanks;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { copy } = await loadPoint(params);
  return statusMetadata(statusFor(copy, await searchParams).title);
}

/** Where the form's 303 lands. A real, successful page — and never indexed. */
export default async function ThanksPage({ params, searchParams }: Props) {
  const { point, copy } = await loadPoint(params);
  const search = await searchParams;
  return (
    <LocationStatus
      copy={copy}
      point={point}
      status={statusFor(copy, search)}
      suffix={thanksSuffix(thanksChannel(search))}
    />
  );
}
