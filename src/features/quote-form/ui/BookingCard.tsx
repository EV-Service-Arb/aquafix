import { LEAD_CAPTURE_TEXT, type Slots } from "@/shared/lib/sites-tools";
import { LeadCapture } from "@/shared/lib/sites-tools/react";
import type { CopyOf, Text } from "@/entities/content";
import { contactOf, type PlaceView } from "@/entities/place";
import { ADDRESS_FIELD, ISSUE_FIELD, LEAD, NAME_FIELD } from "@/shared/config/lead";
import { STEPS } from "./parts";

export type BookingCardCopy = CopyOf<Pick<Text, "quoteForm" | "bookingCard" | "jobs">>;

/** The job, where (the address posted as itself, `ADDRESS_FIELD`; its postcode narrows the starts), the slot, then who. */
const SCREENS = [{ ask: ["need"] }, { ask: ["locality"] }, { ask: ["slot"] }, { ask: ["name", "phone"] }];

/**
 * The hero's card at a point that books in its calendar: kitstart's
 * `LeadCapture` in `steps` with the point's free starts (`native`) — the
 * job, a day and a time, the contact and what is wrong, then booked on the
 * panel's word (or the deposit's page). Posts to `/quote` as the quote card
 * does, every screen at once without a script. Carries no experiment: it is
 * not an arm of `lead_form`.
 */
export function BookingCard({ copy, point, renderedAt, slots }: { copy: BookingCardCopy; point: PlaceView; renderedAt: number; slots: Slots }) {
  const q = copy.t.quoteForm;
  const b = copy.t.bookingCard;
  return (
    <LeadCapture
      place={point.place}
      contact={{ phone: null, whatsapp: null }}
      native={{ slots, phone: contactOf(point.place).phone }}
      locale={copy.locale}
      renderedAt={renderedAt}
      wire={{ ...LEAD.wire, locality: ADDRESS_FIELD }}
      needs={LEAD.subjects.map(id => ({ value: id, label: copy.t.jobs[id] }))}
      formId="book"
      layout="steps"
      needDisplay="tiles"
      screens={SCREENS}
      name={{ field: NAME_FIELD, required: true }}
      locality={{ ask: "address" }}
      extras={
        <label className="flex flex-col gap-2">
          <span className="text-[14px] font-medium text-ink">{b.issueLabel}</span>
          <textarea
            name={ISSUE_FIELD}
            rows={2}
            maxLength={500}
            placeholder={b.issuePlaceholder}
            className="w-full rounded-[var(--corner-control)] border border-input bg-card px-3 py-[13px] text-[16px] text-ink"
          />
        </label>
      }
      channelsDisplay="row"
      channelIcons={{ callback: q.callbackAsk }}
      text={{
        ...LEAD_CAPTURE_TEXT[copy.locale],
        title: b.title,
        lede: b.lede,
        needLabel: q.jobLabel,
        localityLabel: b.addressLabel,
        localityPlaceholder: b.addressPlaceholder,
        nameLabel: b.nameLabel,
        phoneLabel: q.mobileLabel,
        phonePlaceholder: q.mobilePlaceholder,
        privacy: "",
        callback: q.callback,
        stepBack: q.back,
        stepNext: q.next,
        honeypotLabel: q.honeypotLabel,
        bookedLede: b.bookedLede,
      }}
      head={
        <div className="flex flex-col gap-[7px]">
          <p className="font-serif text-[24px] font-bold leading-[1.1] text-ink md:text-[30px]">{b.title}</p>
          <p className="text-[15px] leading-[18px] text-ink-soft">{b.lede}</p>
        </div>
      }
      classNames={STEPS}
    />
  );
}
