import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const invitationPage = "/einladung";
const club = "Sternwiesenrunde";
const person = (name: string, local: string) => ({
  name,
  email: `${local}@example.invalid`,
  password: randomBytes(20).toString("base64"),
});
const owner = person("Testperson Alpha", "alpha");
const first = person("Testperson Beta", "beta");
const second = person("Testperson Gamma", "gamma");

const axe = async (page: Page) => {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      expect(
        (await new AxeBuilder({ page }).analyze()).violations,
        `${page.url()} ${width} ${colorScheme}`,
      ).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
  }
};

const fillCredentials = async (page: Page, entry: ReturnType<typeof person>) => {
  await page.getByLabel("Dein Name").fill(entry.name);
  await page.getByLabel("E-Mail-Adresse").fill(entry.email);
  await page.getByLabel("Passwort", { exact: true }).fill(entry.password);
};

const issue = async (page: Page) => {
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/invitations" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Einladungslink erstellen" }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { token } = await response.json();
  const link = page.getByRole("textbox", { name: "Einladungslink" });
  await expect(link).toHaveValue(new RegExp(`/einladung#${token}$`));
  return new URL(await link.inputValue()).hash;
};

const signOut = async (page: Page) => {
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
};

const passwordSignIn = async (guest: Page, entry: ReturnType<typeof person>) => {
  await signOut(guest);
  await guest.getByLabel("E-Mail-Adresse").fill(entry.email);
  await guest.getByLabel("Passwort", { exact: true }).fill(entry.password);
  await guest.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(guest.getByRole("heading", { name: club })).toBeVisible();
};

const passkeySignIn = async (guest: Page) => {
  const cdp = await guest.context().newCDPSession(guest);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await guest.goto("/personen");
  await guest.getByRole("button", { name: "Passkey hinzufügen" }).click();
  await expect(guest.getByText("Passkey gespeichert.")).toBeVisible();
  await signOut(guest);
  await guest.getByRole("button", { name: "Mit Passkey anmelden" }).click();
  await expect(guest.getByRole("heading", { name: club })).toBeVisible();
};

test("Verein, zwei Einladungen, Passkey und Barrierefreiheit", async ({
  page,
  browser,
  request,
}) => {
  const other = await browser.newContext({ locale: "de" });
  try {
    const guest = await other.newPage();
    await test.step("Einrichten und öffentliche Registrierung sperren", async () => {
      await page.goto("/einrichtung");
      await axe(page);
      await page.getByLabel("Name des Vereins").fill(club);
      await page.getByLabel("Einrichtungscode").fill(process.env.ZUWENDUNG_E2E_SETUP ?? "");
      await fillCredentials(page, owner);
      await page.getByRole("button", { name: "Verein einrichten" }).click();
      await expect(page.getByRole("heading", { name: club })).toBeVisible();
      await page.goto("/");
      await axe(page);
      const closed = await request.post("/api/auth/sign-up/email", {
        headers: { origin: "http://localhost:5188" },
        data: first,
      });
      expect(closed.status()).toBe(403);
      await guest.goto("/einrichtung");
      await expect(guest.getByText("Die Einrichtung ist bereits abgeschlossen.")).toBeVisible();
      await guest.goto("/anmelden");
      await axe(guest);
    });
    const rejectInvitation = async (hash: string) => {
      const response = await request.post("/api/invitations/accept", {
        headers: { origin: "http://localhost:5188" },
        data: { ...person("Testperson Delta", "delta"), token: hash.slice(1) },
      });
      expect(response.status()).toBe(410);
    };
    await test.step("Zwei Personen einladen und anmelden", async () => {
      await page.goto("/personen");
      for (const member of [first, second]) {
        const hash = await issue(page);
        await guest.goto(invitationPage + hash);
        if (member === first) await axe(guest);
        await fillCredentials(guest, member);
        const loggedIn = guest.waitForResponse(
          (response) => new URL(response.url()).pathname === "/api/auth/sign-in/email",
          { timeout: 10000 },
        );
        await guest.getByRole("button", { name: "Einladung annehmen" }).click();
        expect((await loggedIn).status()).toBe(200);
        await expect(guest.getByRole("heading", { name: club })).toBeVisible();
        if (member === first)
          await test.step("Mit Passwort anmelden", () => passwordSignIn(guest, member));
        else await test.step("Mit Passkey anmelden", () => passkeySignIn(guest));
        await signOut(guest);
        await guest.goto(invitationPage + hash);
        await expect(guest.getByRole("alert")).toContainText("bereits verwendet");
        await rejectInvitation(hash);
      }
      await page.reload();
      for (const member of [owner, first, second])
        await expect(page.getByText(member.name, { exact: true })).toBeVisible();
      const expired = await issue(page);
      await axe(page);
      const clock = await request.post("http://127.0.0.1:28210/__e2e/expire-invitations");
      expect(clock.status()).toBe(204);
      await guest.goto(invitationPage + expired);
      await expect(guest.getByRole("alert")).toContainText("abgelaufen");
      await rejectInvitation(expired);
      await axe(guest);
    });
    await test.step("Rechtliches öffnen", async () => {
      await guest.goto("/rechtliches");
      await expect(guest.getByRole("link", { name: "Soll by Tristan Teufel" })).toBeVisible();
      await axe(guest);
    });
  } finally {
    await other.close();
  }
});
