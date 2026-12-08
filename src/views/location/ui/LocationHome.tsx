import { AbSwitcher } from "@/shared/lib/sites-tools/react";
import { JsonLd } from "@evinvest/marketing";
import { withLiveRating, type Copy } from "@/entities/content";
import { freshRating, type PlaceView } from "@/entities/place";
import { locationGraph } from "@/features/seo";
import { CONTROL, QA_COOKIE, type Assignment } from "@/shared/config/experiments";
import { booking } from "@/features/quote-form/server";
import { abSwitcherExperiments } from "@/shared/lib/experiments";
import { leadChannelRunsAt } from "@/shared/lib/lead-channel";
import { CallBar } from "@/widgets/call-bar";
import { Coverage } from "@/widgets/coverage";
import { Faq } from "@/widgets/faq";
import { GuaranteeBand } from "@/widgets/guarantee";
import { Hero } from "@/widgets/hero";
import { InlineCta } from "@/widgets/inline-cta";
import { Reviews } from "@/widgets/reviews";
import { OverlayHeader } from "@/widgets/site-header";
import { QuietFooter } from "@/widgets/site-footer";
import { StatsBand } from "@/widgets/stats-band";
import { Work } from "@/widgets/work";

/**
 * A point's home page. Its rule: text gets a measure and stops, only media may
 * fill the viewport; a band is one heading and one object. The form is in the
 * hero, so every band below argues for an action already on the first screen.
 * `variants` picks the A/B treatments; every one of them lives in the hero.
 * A point whose booking is `native` and whose calendar has slots books in
 * the hero instead, and the header's CTA says so.
 */
export async function LocationHome({
  copy: base,
  point,
  now,
  variants = CONTROL,
}: {
  copy: Copy;
  point: PlaceView;
  now: Date;
  variants?: Assignment;
}) {
  const copy = withLiveRating(base, freshRating(point.place, now));
  const slots = point.place.booking?.default === "native" ? await booking.slots(point.place.slug) : null;
  return (
    <>
      <JsonLd data={locationGraph(point, copy, "home", now)} />
      <div className="relative">
        <OverlayHeader copy={copy} point={point} cta={slots ? copy.t.bookingCard.cta : copy.t.home.cta} />
        <main>
          <Hero copy={copy} point={point} renderedAt={now.getTime()} variants={variants} slots={slots} />
          <StatsBand copy={copy} />
          <Work copy={copy} />
          <GuaranteeBand copy={copy} point={point} />
          <Reviews copy={copy} point={point} />
          <Coverage copy={copy} point={point} />
          <Faq copy={copy} />
          <InlineCta copy={copy} point={point} />
        </main>
        <QuietFooter copy={copy} point={point} />
      </div>
      <CallBar copy={copy} point={point} renderedAt={now.getTime()} />
      {/* The QA menu: here, not in the layout, because the experiments run on
          this page alone. Renders nothing on the server, so the page stays
          static; on a phone it sits above the call bar. Its labels follow
          the card's own rule for whether lead_channel runs here. */}
      <AbSwitcher
        experiments={abSwitcherExperiments(leadChannelRunsAt(point.place))}
        qaCookie={QA_COOKIE}
        className="bottom-24 md:bottom-4"
      />
    </>
  );
}
