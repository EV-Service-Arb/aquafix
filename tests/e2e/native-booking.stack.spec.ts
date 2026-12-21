import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { freshMobile } from "./support/mobile";

/**
 * Native booking end to end (Figma 18f): Lyon Est books in the calendar
 * "Plumbing · Lyon" (two workers); a visitor books through the card and the
 * conductor's sites API shows the lead booked with a worker; a start taken
 * by both workers at once is refused `slot_taken` to the second asker, and
 * the card sends the visitor back to the times, the taken one struck.
 */
const conductor = process.env["SA_CONDUCTOR_ORIGIN"];
const port = process.env["AQUAFIX_STACK_PORT"];
if (!conductor || !port) throw new Error("SA_CONDUCTOR_ORIGIN and AQUAFIX_STACK_PORT: the local stack's (stack.config.ts)");
const POINT = `http://lyon-est.localhost:${port}`;
const CALENDAR = "Plumbing · Lyon";
const PLACES = ["desgenettes", "la-mouche", "lyon-est", "lyon-nord"];
const WORKERS = [
  { name: "Yanis B.", email: "yanis@example.com", phone: "+33611111111" },
  { name: "Marc D.", email: "marc@example.com", phone: "+33622222222" },
];
const HOURS = [{ days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], opens: "08:00", closes: "19:00" }];

type Calendar = { id: number; brand: string; name: string; time_zone: string; workers: { worker_id: number }[] };
type Slots = { time_zone: string; days: { date: string; starts: string[] }[] };

/** The sites API through the conductor, as the dev sign-in's admin: a write echoes the CSRF cookie. */
async function sitesApi(request: APIRequestContext) {
  await request.get(`${conductor}/auth/login`);
  const csrf = (await request.storageState()).cookies.find(c => c.name === "sa_csrf")?.value;
  if (!csrf) throw new Error("no sa_csrf cookie after the dev sign-in");
  return async <T>(method: "GET" | "POST" | "PUT", path: string, data?: unknown): Promise<T> => {
    const res = await request.fetch(`${conductor}/api/sites${path}`, { method, headers: { "x-sa-csrf": csrf }, ...(data === undefined ? {} : { data }) });
    if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()} ${await res.text()}`);
    return (await res.json()) as T;
  };
}

/** The calendar, its two workers and Lyon Est booking natively — made once, found after. */
async function calendar(request: APIRequestContext): Promise<Calendar> {
  const api = await sitesApi(request);
  const { calendars } = await api<{ calendars: Calendar[] }>("GET", "/calendars");
  const cal =
    calendars.find(c => c.brand === "aquafix" && c.name === CALENDAR) ??
    (await api<Calendar>("POST", "/calendars", {
      brand: "aquafix",
      name: CALENDAR,
      time_zone: "Europe/Paris",
      settings: { duration_minutes: 60, step_minutes: 30, buffer_minutes: 30, notice_minutes: 120, horizon_days: 14, prepay: null },
      places: PLACES,
    }));
  const { workers } = await api<{ workers: (typeof WORKERS[number] & { id: number })[] }>("GET", "/workers");
  for (const w of WORKERS) {
    const id = workers.find(x => x.email === w.email)?.id ?? (await api<{ id: number }>("POST", "/workers", w)).id;
    if (!cal.workers.some(m => m.worker_id === id)) await api("PUT", `/calendars/${cal.id}/workers/${id}`, { hours: HOURS, time_off: [], active: true, expected_updated_at: null });
  }
  const place = await api<{ settings: { booking?: { default: string } }; updated_at: string | null }>("GET", "/places/aquafix/lyon-est/settings");
  if (place.settings.booking?.default !== "native") {
    await api("PUT", "/places/aquafix/lyon-est/settings", { settings: { ...place.settings, booking: { default: "native", providers: {} } }, expected_updated_at: place.updated_at });
  }
  return api<Calendar>("GET", `/calendars/${cal.id}`);
}

/** The free starts the landing offers now, as the card reads them. */
async function slots(request: APIRequestContext): Promise<Slots> {
  const res = await request.get(`${POINT}/quote/slots?location=lyon-est`);
  const body = (await res.json()) as Slots;
  expect(body.days.length, "lyon-est has slots: the calendar is set").toBeGreaterThan(0);
  return body;
}

/** A start's instant, as the card posts it: `HH:MM` on `date` in Paris (UTC+1 in winter). */
const instant = (date: string, time: string) => new Date(`${date}T${time}:00+01:00`).toISOString().replace(".000Z", "Z");

/** The no-script post of the card, as a person's (five seconds after the render). */
function plainBooking(request: APIRequestContext, start: string) {
  return request.post(`${POINT}/quote`, {
    form: { location: "lyon-est", locale: "fr", form_id: "book", card: "quote", t: String(Date.now() - 5000), job: "blocked_drain", name: "Course", address: "1 rue de la Course, 69008 Lyon", mobile: freshMobile("06"), start_at: start },
    maxRedirects: 0,
  });
}

/**
 * Starts both workers are free at, latest first: none of the calendar's appointments within an
 * appointment and its buffer (90 min) — earlier runs of this spec leave theirs.
 */
async function quietStarts(request: APIRequestContext, cal: Calendar, free: Slots): Promise<string[]> {
  const first = free.days[0];
  const last = free.days.at(-1);
  if (!first || !last) throw new Error("no slot days");
  const api = await sitesApi(request);
  const from = new Date(Date.parse(`${first.date}T00:00:00Z`) - 86_400_000).toISOString();
  const to = new Date(Date.parse(`${last.date}T00:00:00Z`) + 2 * 86_400_000).toISOString();
  const { appointments } = await api<{ appointments: { booking: { start_at?: string | null } }[] }>("GET", `/calendars/${cal.id}/appointments?from=${from}&to=${to}`);
  const taken = appointments.flatMap(a => (a.booking.start_at ? [Date.parse(a.booking.start_at)] : []));
  return free.days
    .flatMap(d => d.starts.map(t => instant(d.date, t)))
    .filter(s => taken.every(t => Math.abs(Date.parse(s) - t) >= 90 * 60_000))
    .reverse();
}

async function pickStart(page: Page, at: string) {
  const radio = page.locator(`input[name=start_at][value="${at}"]`);
  const day = await radio.evaluate(el => el.closest("[data-native-day]")?.getAttribute("data-native-day"));
  await page.locator("[data-native-strip] button").nth(await page.locator("[data-native-day]").evaluateAll((els, d) => els.findIndex(e => e.getAttribute("data-native-day") === d), day)).click();
  await radio.check();
}

test("a visitor books a slot through the card; the lead is booked with a worker", async ({ page, request }) => {
  const cal = await calendar(request);
  const [at] = await quietStarts(request, cal, await slots(request));
  if (!at) throw new Error("no start left free: the calendar is full, --reset the stack");
  const mobile = freshMobile("06");

  await page.goto(`${POINT}/fr#quote`);
  const card = page.locator("#quote");
  const form = page.locator("#quote-form");
  await expect(card.getByText("Réservez votre plombier")).toBeVisible();
  await card.locator("input[name=job][value=blocked_drain]").click();
  await form.locator("input[name=address]").fill("12 rue Paul Bert, 69003 Lyon");
  await card.getByRole("button", { name: /^Continuer/ }).click();
  await pickStart(page, at);
  await card.getByRole("button", { name: /^Continuer · / }).click();
  await form.locator("input[name=name]").fill("Léa Martin");
  await form.locator("input[name=mobile]").fill(mobile);
  await form.locator("textarea[name=issue]").fill("L’évier ne se vide plus.");
  // The time trap: a person takes longer than the minimum.
  await page.waitForTimeout(2500);
  await card.getByRole("button", { name: /^Réserver · / }).click();
  await expect(card.locator("[data-native-booked=booked]")).toBeVisible({ timeout: 20_000 });
  await expect(card.getByText("C’est réservé.")).toBeVisible();

  const api = await sitesApi(request);
  const day = new Date(at);
  const { appointments } = await api<{ appointments: { lead_id: string; booking: { status: string; start_at: string; worker_id?: number; worker?: { id: number } } ; pii?: { phone?: string } }[] }>(
    "GET",
    `/calendars/${cal.id}/appointments?from=${new Date(day.getTime() - 3_600_000).toISOString()}&to=${new Date(day.getTime() + 3_600_000).toISOString()}`,
  );
  const mine = appointments.find(a => a.booking.start_at === at && a.pii?.phone?.endsWith(mobile.slice(1)));
  expect(mine, JSON.stringify(appointments)).toBeDefined();
  expect(mine?.booking.status).toBe("booked");
  expect(JSON.stringify(mine?.booking)).toMatch(/"worker/);
});

test("the last free start: two askers at once, one booked, the other slot_taken; the card goes back to the times", async ({ page, request }) => {
  const cal = await calendar(request);
  const quiet = await quietStarts(request, cal, await slots(request));
  const contested = quiet[0];
  // Clear of the contested one's appointments and their buffer.
  const other = quiet.find(s => contested !== undefined && Math.abs(Date.parse(s) - Date.parse(contested)) >= 90 * 60_000);
  if (!contested || !other) throw new Error("not two starts left free: the calendar is full, --reset the stack");

  // The visitor's card is on the contested start, contact filled, not sent yet.
  await page.goto(`${POINT}/fr#quote`);
  const card = page.locator("#quote");
  const form = page.locator("#quote-form");
  await card.locator("input[name=job][value=blocked_drain]").click();
  await form.locator("input[name=address]").fill("12 rue Paul Bert, 69003 Lyon");
  await card.getByRole("button", { name: /^Continuer/ }).click();
  await pickStart(page, contested);
  await card.getByRole("button", { name: /^Continuer · / }).click();
  await form.locator("input[name=name]").fill("Léa Martin");
  await form.locator("input[name=mobile]").fill(freshMobile("06"));

  // One worker takes it; then two ask for the last of it at once.
  expect((await plainBooking(request, contested)).headers()["location"]).toContain("booked=");
  const raced = await Promise.all([plainBooking(request, contested), plainBooking(request, contested)]);
  const where = raced.map(r => r.headers()["location"] ?? "");
  expect(where.filter(l => l.includes("booked=")), where.join(" | ")).toHaveLength(1);
  expect(where.filter(l => l.includes("lead_error=start_at")), where.join(" | ")).toHaveLength(1);

  // The visitor sends: taken — back to the times, the start struck, the contact kept.
  await page.waitForTimeout(2500);
  await card.getByRole("button", { name: /^Réserver · / }).click();
  await expect(card.getByRole("alert").filter({ hasText: "vient d’être réservé" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(`input[name=start_at][value="${contested}"]`)).toBeDisabled();
  await pickStart(page, other);
  await card.getByRole("button", { name: /^Continuer · / }).click();
  await expect(form.locator("input[name=name]")).toHaveValue("Léa Martin");
  await card.getByRole("button", { name: /^Réserver · / }).click();
  await expect(card.locator("[data-native-booked=booked]")).toBeVisible({ timeout: 20_000 });
});
