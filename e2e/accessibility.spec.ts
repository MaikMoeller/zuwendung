import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { onOverview } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";
import { apiOrigin, webOrigin } from "./ports.ts";
import { chooseRare, closeCase, discardDraft, nextStep, openTab, reject } from "./record-steps.ts";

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
  await expect(page.getByRole("button", { name: "Einladungslink erstellen" })).toBeFocused();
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
  await onOverview(guest, club);
};

const authenticator = {
  protocol: "ctap2",
  transport: "internal",
  hasResidentKey: true,
  hasUserVerification: true,
  isUserVerified: true,
  automaticPresenceSimulation: true,
} as const;

const passkeySignIn = async (guest: Page) => {
  const cdp = await guest.context().newCDPSession(guest);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: authenticator,
  });
  await guest.goto("/personen");
  await guest.getByRole("button", { name: "Passkey hinzufügen" }).click();
  await expect(guest.getByText("Passkey gespeichert.")).toBeVisible();
  await signOut(guest);
  await guest.getByRole("button", { name: "Mit Passkey anmelden" }).click();
  await onOverview(guest, club);
};

test("Verein, zwei Einladungen, Passkey und Barrierefreiheit", async ({
  page,
  context,
  browser,
  request,
}) => {
  expect((await request.post(`${apiOrigin}/__e2e/reset`)).status()).toBe(204);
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
      await onOverview(page, club);
      await page.goto("/");
      await axe(page);
      const closed = await request.post("/api/auth/sign-up/email", {
        headers: { origin: webOrigin },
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
        headers: { origin: webOrigin },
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
        await onOverview(guest, club);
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
      const clock = await request.post(`${apiOrigin}/__e2e/expire-invitations`);
      expect(clock.status()).toBe(204);
      await guest.goto(invitationPage + expired);
      await expect(guest.getByRole("alert")).toContainText("abgelaufen");
      await rejectInvitation(expired);
      await axe(guest);
    });
    await test.step("Passkey und Person mit der Tastatur entfernen", async () => {
      const cdp = await context.newCDPSession(page);
      await cdp.send("WebAuthn.enable");
      await cdp.send("WebAuthn.addVirtualAuthenticator", { options: authenticator });
      const add = page.getByRole("button", { name: "Passkey hinzufügen" });
      await add.press("Enter");
      await expect(page.getByText("Passkey gespeichert.")).toBeVisible();
      await expect(add).toBeFocused();
      await page.getByRole("button", { name: "Passkey entfernen" }).press("Enter");
      await answer(page, true, "nicht mehr anmelden");
      await expect(page.getByText("Passkey entfernt.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Passkeys" })).toBeFocused();

      const remove = page.getByRole("button", { name: `Zugang für ${second.name} entfernen` });
      await remove.press("Enter");
      await answer(page, false);
      await expect(remove).toBeFocused();
      await remove.press("Enter");
      await answer(page, true);
      await expect(page.getByText(`${second.name} wurde entfernt.`)).toBeVisible();
      await expect(remove).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Personen", level: 1 })).toBeFocused();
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

const fundingClub = "Testverein Wiesenkreis";
const leadName = "Fonds für die Testwiese";
const editedName = "Fonds für die große Testwiese";
const manualName = "Zweiter Testfonds";
const apiSource = "https://example.invalid/wiesenfonds";

const login = async (page: Page) => {
  await page.goto("/einrichtung");
  await page.getByLabel("Name des Vereins").fill(fundingClub);
  await page.getByLabel("Einrichtungscode").fill(process.env.ZUWENDUNG_E2E_SETUP ?? "");
  await page.getByLabel("Dein Name").fill("Testperson Wiese");
  await page.getByLabel("E-Mail-Adresse").fill("wiese@example.invalid");
  await page.getByLabel("Passwort", { exact: true }).fill(randomBytes(20).toString("base64"));
  await page.getByRole("button", { name: "Verein einrichten" }).click();
  await onOverview(page, fundingClub);
};

const fields = async (page: Page, name: string) => {
  await page.getByRole("textbox", { name: "Name der Förderung" }).fill(name);
  await page.getByLabel("Fördergeber", { exact: true }).fill("Stiftung Testwiese");
  await page.getByRole("combobox", { name: "Art des Fördergebers" }).selectOption("Stiftung");
};
const actions = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("Treffer und Akten verwalten und alle Fachseiten auf Barrierefreiheit prüfen", async ({
  page,
  request,
}) => {
  expect((await request.post(`${apiOrigin}/__e2e/reset`)).status()).toBe(204);
  await page.goto("/treffer");
  await expect(page).toHaveURL(/\/anmelden$/);
  await expect(page.getByRole("link", { name: "Verein einrichten" })).toBeVisible();
  await login(page);
  const guest = await page.context().browser()?.newContext();
  try {
    const anonymous = await guest?.newPage();
    if (!anonymous) throw new Error("Missing guest context");
    for (const path of [
      "/treffer",
      "/treffer/neu",
      "/treffer/kein-treffer",
      "/suche",
      "/akten",
      "/akten/neu",
      "/akten/keine-akte",
      "/akten/keine-akte/antrag",
      "/akten/keine-akte/bericht/keine-pflicht",
      "/zahlungen",
      "/vereinsunterlagen",
      "/fristen",
      "/verein",
      "/ideen",
      "/ideen/keine-idee",
      "/foerdergeber",
      "/foerdergeber/kein-geber",
      "/mehr",
      "/intern",
    ]) {
      await anonymous.goto(path);
      await expect(anonymous).toHaveURL(/\/anmelden$/);
    }
  } finally {
    await guest?.close();
  }

  await test.step("Leere Zahlungsseite", async () => {
    await page.goto("/zahlungen");
    await axe(page);
  });

  await test.step("Weitere Bereiche", async () => {
    await page.goto("/mehr");
    await axe(page);
  });

  await test.step("Leere Suchseite", async () => {
    await page.goto("/suche");
    await axe(page);
  });

  await test.step("Ungültige Filter öffnen die Listen mit dem Standardfilter", async () => {
    await page.goto("/treffer?status=bogus");
    await expect(page.getByRole("navigation")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("neu");
    await page.goto("/akten?status=neu");
    await expect(page.getByRole("navigation")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("active");
    await page.goto("/treffer");
    const status = page.getByRole("combobox", { name: "Status" });
    await expect(status).toHaveValue("neu");
    const gate = Promise.withResolvers<void>();
    await page.route("**/api/treffer?status=all", async (route) => {
      await gate.promise;
      await route.continue();
    });
    try {
      const requested = page.waitForRequest("**/api/treffer?status=all");
      await status.selectOption("all");
      await requested;
      await page.goBack();
    } finally {
      gate.resolve();
    }
    await expect(page).toHaveURL(/\/treffer$/);
    await expect(status).toHaveValue("neu");
  });
  await test.step("Treffer anlegen, bearbeiten und Konflikt abfangen", async () => {
    await page.goto("/treffer");
    await axe(page);
    await page.getByRole("link", { name: "Treffer anlegen", exact: true }).click();
    await expect(page).toHaveURL(/\/treffer\/neu$/);
    await axe(page);
    await fields(page, leadName);
    await page.getByLabel("Quelle", { exact: true }).fill(apiSource);
    await page.getByLabel("Prüfdatum").fill("2026-12-31");
    await page.getByRole("combobox", { name: "Frist", exact: true }).selectOption("bekannt");
    await page.getByLabel("Datum der Frist").fill("2020-03-20");
    await page.getByRole("combobox", { name: "Förderhöhe" }).selectOption("bekannt");
    await page.getByLabel("Von (Euro)").fill("1.234,56");
    await page.getByLabel("Warum passt die Förderung?").fill("Testprojekt für die Wiesenpflege");
    await actions(page, "Speichern").click();
    await expect(page.getByRole("heading", { name: leadName })).toBeVisible();
    await expect(
      page.getByRole("complementary").getByText("Abgelaufen am", { exact: false }),
    ).toBeVisible();
    await axe(page);
    const secondTab = await page.context().newPage();
    try {
      await secondTab.goto(page.url());
      await chooseRare(secondTab, "Angaben bearbeiten");
      await secondTab
        .getByRole("textbox", { name: "Name der Förderung" })
        .fill("Mein eigener Testname");
      await chooseRare(page, "Angaben bearbeiten");
      await expect(page.getByRole("textbox", { name: "Name der Förderung" })).toBeFocused();
      await axe(page);
      await expect(page.getByLabel("Von (Euro)")).toHaveValue("1.234,56");
      await page.getByRole("textbox", { name: "Name der Förderung" }).fill(editedName);
      await actions(page, "Speichern").click();
      await expect(page.getByRole("heading", { name: editedName })).toBeFocused();
      await actions(secondTab, "Speichern").click();
      await expect(secondTab.getByRole("alert")).toContainText("Deine Eingaben bleiben hier");
      await expect(secondTab.getByRole("textbox", { name: "Name der Förderung" })).toHaveValue(
        "Mein eigener Testname",
      );
    } finally {
      await secondTab.close();
    }
  });

  await test.step("Doppelten melden und ausdrücklich bestätigen", async () => {
    const original = page.url();
    await page.goto("/treffer/neu");
    await fields(page, "Zweiter Testfonds");
    await page
      .getByLabel("Quelle", { exact: true })
      .fill("https://EXAMPLE.invalid/wiesenfonds/?utm_source=test#info");
    await page.getByLabel("Prüfdatum").fill("2026-12-31");
    await page.getByLabel("Warum passt die Förderung?").fill("Zweites Testprojekt");
    await actions(page, "Speichern").click();
    await expect(page.getByRole("alert")).toContainText("doppelt");
    await axe(page);
    await expect(page.getByRole("link", { name: editedName })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Name der Förderung" })).toHaveValue(
      "Zweiter Testfonds",
    );
    await actions(page, "Trotzdem anlegen").click();
    await expect(page.getByRole("heading", { name: "Zweiter Testfonds" })).toBeVisible();
    await page.goto(original);
  });

  await test.step("Ablehnen, filtern, zurücknehmen und verfolgen", async () => {
    await reject(page, "Testgrund für die Ablehnung");
    await expect(
      page.getByText("Testgrund für die Ablehnung", { exact: false }).first(),
    ).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Treffer" }).click();
    await page.getByRole("combobox", { name: "Status" }).selectOption("abgelehnt");
    await expect(page).toHaveURL(/status=abgelehnt/);
    await page.getByRole("link", { name: editedName }).click();
    const stale = await page.context().newPage();
    try {
      await stale.goto(page.url());
      await actions(page, "Ablehnung zurücknehmen").click();
      await expect(page.getByRole("heading", { name: editedName })).toBeFocused();
      await openTab(page, "Verlauf");
      const history = page.getByRole("region", { name: "Verlauf" });
      await expect(history.getByText("Ablehnung zurückgenommen")).toBeVisible();
      await expect(history.getByText("Testgrund für die Ablehnung").first()).toBeVisible();
      await actions(stale, "Ablehnung zurücknehmen").click();
      await expect(stale.getByRole("alert")).toBeFocused();
      await expect(
        stale.getByRole("link", { name: "Aktuellen Eintrag in neuem Tab öffnen" }),
      ).toHaveAttribute("href", new URL(page.url()).pathname);
    } finally {
      await stale.close();
    }
    await nextStep(page).getByRole("button", { name: "Verfolgen" }).click();
    await actions(page, "Verfolgen und Akte öffnen").click();
    await expect(page).toHaveURL(/\/akten\/[a-f0-9-]+$/);
    await expect(page.getByRole("heading", { name: editedName })).toBeVisible();
    await expect(page.getByRole("link", { name: "Zugehörigen Treffer öffnen" })).toBeVisible();
    await axe(page);
    const record = new URL(page.url()).pathname.split("/").at(-1);
    await page.goto(`/akten/${record}/antrag`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const part of await page
      .getByRole("navigation", { name: "Abschnitte" })
      .getByRole("link")
      .all()) {
      await part.click();
      await expect(part).toHaveAttribute("aria-current", "page");
      await axe(page);
    }
    await page.goto("/vereinsunterlagen");
    await expect(page.getByRole("heading", { name: "Vereinsunterlagen", level: 1 })).toBeVisible();
    await axe(page);
    await page.goto("/fristen");
    await expect(page.getByRole("heading", { name: "Fristen", level: 1 })).toBeVisible();
    await axe(page);
    await page.goto(`/akten/${record}`);
  });

  await test.step("Entwurf verwerfen und zurückholen", async () => {
    await discardDraft(page, "Testgrund für das Verwerfen");
    await expect(actions(page, "Entwurf zurückholen")).toBeVisible();
    await actions(page, "Entwurf zurückholen").click();
    await expect(actions(page, "Entwurf zurückholen")).toHaveCount(0);
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await expect(actions(page, "Entwurf verwerfen")).toBeVisible();
    await page.keyboard.press("Escape");
    await openTab(page, "Verlauf");
    await expect(page.getByRole("region", { name: "Verlauf" })).toContainText(
      "Testgrund für das Verwerfen",
    );
  });

  await test.step("Laufende Förderung von Hand aufnehmen", async () => {
    await page.goto("/akten");
    await axe(page);
    await page.getByRole("link", { name: "Akte anlegen" }).click();
    await expect(page).toHaveURL(/\/akten\/neu$/);
    await axe(page);
    await fields(page, manualName);
    await page.getByRole("combobox", { name: "Status" }).selectOption("eingereicht");
    await page.getByLabel("Notizen").fill("Testnotiz zur externen Einreichung");
    await page.getByRole("combobox", { name: "Frist" }).selectOption("bekannt");
    await page.getByLabel("Datum der Frist").fill("2099-12-31");
    await actions(page, "Speichern").click();
    await expect(page.getByRole("alert")).toContainText("doppelt");
    await expect(page.getByRole("link", { name: manualName })).toHaveAttribute(
      "href",
      /\/treffer\//,
    );
    await actions(page, "Trotzdem anlegen").click();
    await expect(page.getByRole("heading", { name: manualName })).toBeVisible();
    await expect(page.getByRole("complementary").getByText("Ohne Quelle")).toBeVisible();
    await expect(
      page.getByText("Der Antrag läuft außerhalb der App.", { exact: false }),
    ).toBeVisible();
    const detail = page.url();
    await page.goto("/");
    // Already submitted, so its date stays in view with the case and is nothing left to do.
    await expect(
      page.getByRole("region", { name: "Laufende Akten" }).getByRole("link", { name: manualName }),
    ).toContainText("31.12.2099");
    await axe(page);
    await page.goto(detail);
    await actions(page, "Als bewilligt markieren").click();
    await closeCase(page, "nicht zurücksetzen");
    await expect(page.getByText("Abgeschlossen", { exact: true }).first()).toBeVisible();
    await page.goto("/akten");
    await expect(page.getByRole("link", { name: manualName })).toHaveCount(0);
    await page.getByRole("combobox", { name: "Status" }).selectOption("abgeschlossen");
    await expect(page.getByRole("link", { name: manualName })).toBeVisible();
  });
  await test.step("Englische Fachseiten öffnen", async () => {
    const browser = page.context().browser();
    if (!browser) throw new Error("Missing browser");
    const context = await browser.newContext({
      locale: "en",
      storageState: await page.context().storageState(),
    });
    try {
      const english = await context.newPage();
      await english.goto("/treffer/neu");
      await expect(english.getByRole("heading", { name: "Add lead" })).toBeVisible();
      await expect(english.getByRole("textbox", { name: "Funding name" })).toBeVisible();
      await english.goto("/akten");
      await expect(english.getByRole("heading", { name: "Cases" })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

test("MCP-Zugang einmal anzeigen, benutzen und sperren", async ({ page, context, request }) => {
  expect((await request.post(`${apiOrigin}/__e2e/reset`)).status()).toBe(204);
  await page.goto("/zugaenge");
  await expect(page).toHaveURL(/\/anmelden$/);
  await login(page);
  await page.getByRole("link", { name: "Zugänge" }).click();
  await expect(page).toHaveURL(/\/zugaenge$/);
  await axe(page);
  const createAccess = page.getByRole("button", { name: "Zugang anlegen" });
  await createAccess.click();
  await expect(page.getByLabel("Name des Zugangs")).toBeFocused();
  await page.getByLabel("Name des Zugangs").fill("Testsuche");
  await page.getByRole("combobox", { name: "Recht", exact: true }).selectOption("suche");
  await page.getByRole("button", { name: "Zugang anlegen" }).click();
  const tokenField = page.getByRole("textbox", { name: "Token", exact: true });
  await expect(tokenField).toHaveValue(/^zw_[A-Za-z0-9_-]{43}$/);
  await expect(tokenField).toBeFocused();
  const token = await tokenField.inputValue();
  const endpoint = await page.getByLabel("Adresse des MCP-Endpunkts").inputValue();
  expect(endpoint).toBe(`${webOrigin}/mcp`);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Token kopieren" }).click();
  await expect(page.getByText("Token kopiert.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(token);
  await axe(page);
  await page.getByRole("button", { name: "Token ausblenden" }).click();
  await expect(tokenField).toHaveCount(0);
  await expect(createAccess).toBeFocused();
  await page.reload();
  await expect(tokenField).toHaveCount(0);
  await expect(page.getByText("Testsuche", { exact: true })).toBeVisible();

  const call = (method: string, params?: object) =>
    request.post(endpoint, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-11-25",
      },
      data: { jsonrpc: "2.0", id: 1, method, params },
    });
  const result = await call("tools/call", {
    name: "treffer_anlegen",
    arguments: {
      name: "MCP Testfonds",
      giver: "Stiftung Testwiese",
      kind: "Stiftung",
      sourceUrl: "https://example.invalid/mcp-testfonds",
      checkedAt: "2026-12-31",
      rationale: "Ein Testprojekt für die Wiesenpflege",
      deadlineState: "unklar",
      deadline: null,
      amountState: "unklar",
      amountFromCents: null,
      amountToCents: null,
    },
  });
  expect(result.status()).toBe(200);
  const { row } = (await result.json()).result.structuredContent;
  await page.getByRole("link", { name: "Treffer", exact: true }).click();
  const entry = page.getByRole("link", { name: "MCP Testfonds" });
  await expect(entry).toHaveAttribute("href", `/treffer/${row.id}`);
  await entry.click();
  await openTab(page, "Verlauf");
  await expect(page.getByText("Testperson Wiese über Testsuche", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Zugänge" }).click();
  await expect(page.getByText("Zuletzt genutzt am", { exact: false })).toBeVisible();
  const revoke = page.getByRole("button", { name: "Sperren: Zugang Testsuche" });
  await revoke.click();
  await answer(page, false);
  await expect(revoke).toBeVisible();
  await revoke.click();
  await answer(page, true);
  await expect(revoke).toHaveCount(0);
  await expect(page.getByText("Zugang Testsuche gesperrt.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Vorhandene Zugänge" })).toBeFocused();
  expect((await call("tools/list")).status()).toBe(401);

  const english = await context.browser()?.newContext({
    locale: "en",
    storageState: await context.storageState(),
  });
  if (!english) throw new Error("Missing browser");
  try {
    const translated = await english.newPage();
    await translated.goto("/zugaenge");
    await expect(
      translated.getByRole("heading", { name: "MCP access", exact: true }),
    ).toBeVisible();
    await translated.getByRole("button", { name: "Create credential" }).click();
    await expect(translated.getByRole("combobox", { name: "Permission" })).toHaveValue("suche");
    await expect(
      translated.getByText("Can read and create leads.", { exact: false }),
    ).toBeVisible();
  } finally {
    await english.close();
  }
});
