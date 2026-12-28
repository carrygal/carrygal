import { expect, test } from "@playwright/test";

/**
 * The core promise of the app in one pass: an organizer creates an event and invites a guest,
 * the guest answers through their personal link without an account, and the organizer seats
 * them in the seating plan – which is saved on the server and survives a reload.
 */
test("invite → RSVP → seat", async ({ browser }) => {
  const organizer = await browser.newContext();
  await organizer.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await organizer.newPage();

  // Sign in with E2E_EMAIL / E2E_PASSWORD, or register a fresh organizer.
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (email && password) {
    await page.goto("/prijava");
    await page.getByLabel("E-poštni naslov").fill(email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Prijava" }).click();
  } else {
    await page.goto("/registracija");
    await page.getByLabel("Ime in priimek").fill("Eva Testna");
    await page.getByLabel("E-poštni naslov").fill(`e2e-${Date.now()}@example.test`);
    await page.getByLabel("Geslo").fill("dolgo-testno-geslo-2099");
    await page.getByRole("button", { name: "Ustvari račun" }).click();
  }
  const signedIn = page.waitForURL(/\/(pregled|dogodki)/).then(() => "ok" as const);
  const alert = page.getByRole("alert").filter({ hasText: /\S/ });
  const refused = alert.waitFor().then(() => "alert" as const);
  if ((await Promise.race([signedIn, refused])) === "alert") {
    throw new Error(`Prijava/registracija ni uspela: »${await alert.innerText()}« Nastavite E2E_EMAIL in E2E_PASSWORD ali počakajte, da poteče omejitev registracij.`);
  }

  // Create an event
  await page.goto("/dogodki/nov");
  await page.getByLabel("Naziv dogodka").fill("Poletni piknik");
  await page.getByLabel("Datum").fill("2099-07-01");
  await page.getByRole("button", { name: "Ustvari dogodek" }).click();
  await page.waitForURL(/\/dogodki\/[0-9a-f-]{36}/);
  const eventId = page.url().match(/dogodki\/([0-9a-f-]{36})/)![1];

  // Invite a guest
  await page.goto(`/dogodki/${eventId}/gostje`);
  await page.getByRole("button", { name: "Dodaj gosta" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Oseba 1").fill("Gregor Gost");
  await dialog.getByRole("button", { name: "Dodaj gosta" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Kopiraj povezavo" }).first().click();
  await expect(page.getByText("Povezava za Gregor Gost je kopirana.")).toBeVisible();
  const inviteUrl = await page.evaluate(() => navigator.clipboard.readText());
  expect(inviteUrl).toMatch(/\/v\/[A-Za-z0-9_-]+$/);

  // The guest answers without an account
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const g = await guest.newPage();
  await g.goto(new URL(inviteUrl).pathname);
  await g.getByRole("radio", { name: /Prihajam/ }).click();
  await g.getByRole("button", { name: "Pošlji odgovor" }).click();
  await expect(g.getByText("Hvala, se vidimo!")).toBeVisible();
  await guest.close();

  // The organizer seats the guest
  await page.goto(`/dogodki/${eventId}/sedezni-red`);
  await page.getByRole("button", { name: "Dodaj mizo" }).click();
  await page.getByRole("menuitem", { name: /Okrogla miza/ }).click();
  const panel = page.locator("[data-guest-panel]");
  await panel.getByText("Gregor Gost", { exact: true }).click(); // arms the guest
  await expect(page.getByText(/Izberite sedež za/)).toBeVisible();
  await page.locator("[data-seat-id]").first().click();
  await expect(panel.getByText("Vsi gostje imajo sedež")).toBeVisible();
  await expect(page.getByText("Shranjeno", { exact: true })).toBeVisible({ timeout: 15_000 });

  // Saved on the server: still seated after a reload
  await page.reload();
  await expect(page.locator("[data-guest-panel]").getByText("Vsi gostje imajo sedež")).toBeVisible();
  await organizer.close();
});
