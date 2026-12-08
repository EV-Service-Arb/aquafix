import { quoteRoute } from "@/shared/lib/sites-tools/next";
import { copyFor } from "@/entities/content";
import { experimentLeads } from "@/features/experiments/server";
import { contactOf } from "@/entities/place";
import { booking, notifier, webhook } from "@/features/quote-form/server";
import { serverEnv } from "@/shared/config/env";
import { QA_COOKIE } from "@/shared/config/experiments";
import { CARD, site } from "@/shared/config/site";

/**
 * The no-JS path, and the one that has to keep working: a plain form POST
 * answered with a 303, so a refresh does not resubmit.
 */
export const dynamic = "force-dynamic";

// `experiment_lead` for the A/B funnel in PostHog, on the leads kitstart accepts.
const leads = experimentLeads({
  target: () => {
    const env = serverEnv();
    return { key: env.posthogKey, host: env.posthogHost, brandId: site.brand.id };
  },
});

const post = quoteRoute(site, {
  env: serverEnv,
  // A QA browser's lead_form_submit says forced: true, as its page events do.
  qaCookie: QA_COOKIE,
  defer: leads.defer,
  notifier,
  webhook,
  booking,
  // The self-contained 500 when the store refused the lead: the point's phone,
  // in the page's language.
  unavailable: (locale, place) => {
    const { t, f } = copyFor({
      locale,
      place: place?.name[locale] ?? site.brand.name,
      phone: place ? contactOf(place).phone : CARD.phone,
    });
    return {
      title: t.serverError.title,
      heading: t.serverError.headline.join(""),
      body: t.serverError.body(f),
      callLabel: t.callLabel(f),
    };
  },
});

export const POST = leads.wrap(post);
