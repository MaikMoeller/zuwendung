import { Buffer } from "node:buffer";
import { expect, type Page, test } from "@playwright/test";
import { headers, pdf, section, setUp } from "./application-steps.ts";
import { answer } from "./ask.ts";
import { axe } from "./axe.ts";
import { tooSmall } from "./design-steps.ts";

// A style element with classes is what most drawing programs export.
const logo = (color: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><style>.a{fill:${color}}</style>
<rect class="a" width="40" height="20" rx="4"/><circle cx="10" cy="10" r="6" fill="#ffffff"/></svg>`;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const mark = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "Zuwendung", exact: true }).locator("img");

const choose = (page: Page, content: string, name = "logo.svg") =>
  page.getByLabel("SVG-Datei").setInputFiles({
    name,
    mimeType: "image/svg+xml",
    buffer: Buffer.from(content),
  });

/** The color the browser really painted in the middle of the picture */
const painted = (page: Page) =>
  mark(page).evaluate((element) => {
    const image = element as HTMLImageElement;
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 20;
    const context = canvas.getContext("2d");
    context?.drawImage(image, 0, 0, 40, 20);
    return [...(context?.getImageData(30, 10, 1, 1).data ?? [])];
  });

const refuse = async (page: Page, content: string, reason: string) => {
  await choose(page, content);
  await button(page, "Logo hochladen").click();
  const alert = section(page, "Logo").getByRole("alert");
  await expect(alert).toContainText(reason);
  await expect(page.getByLabel("SVG-Datei")).toBeFocused();
};

test("Ein Logo ersetzt das neutrale Zeichen, bis es entfernt wird", async ({ page }) => {
  await setUp(page);
  await page.goto("/verein");
  await expect(mark(page)).toHaveCount(0);
  const entry = section(page, "Logo");
  await expect(entry.getByText("Noch kein Logo.")).toBeVisible();
  await button(page, "Logo hochladen").click();
  await expect(page.getByLabel("SVG-Datei")).toBeFocused();
  await expect(entry.getByText("wer das Logo gestaltet hat")).toBeVisible();

  await refuse(page, "kein Bild", "keine SVG-Datei");
  await refuse(page, logo("#123456").replace("<rect", "<script>1</script><rect"), "„script“");
  await refuse(page, logo("#123456").replace("<rect", '<rect onload="1"'), "„onload“");
  await refuse(page, `${logo("#123456")}${" ".repeat(300 * 1024)}`, "größer als 200 KB");
  await axe(page);
  await expect(mark(page)).toHaveCount(0);

  await choose(page, logo("#123456"));
  await button(page, "Logo hochladen").click();
  await expect(entry.getByText("Gespeichert.")).toBeVisible();
  await expect(button(page, "Logo ersetzen")).toBeFocused();
  await expect(mark(page)).toBeVisible();
  await expect.poll(() => painted(page)).toEqual([0x12, 0x34, 0x56, 255]);
  const first = await mark(page).getAttribute("src");

  await button(page, "Logo ersetzen").click();
  await choose(page, logo("#aa3300"));
  await button(page, "Logo hochladen").click();
  await expect(mark(page)).not.toHaveAttribute("src", String(first));
  await expect.poll(() => painted(page)).toEqual([0xaa, 0x33, 0x00, 255]);
  await axe(page);
  expect(await tooSmall(page.locator("body"))).toEqual([]);

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(mark(page)).toHaveCSS("background-color", "rgb(250, 250, 250)");
  await page.goto("/");
  await expect(mark(page)).toBeVisible();
  const size = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(mark(page)).toBeVisible();
  await expect(mark(page)).toHaveCSS("background-color", "rgb(250, 250, 250)");
  await axe(page);
  if (size) await page.setViewportSize(size);

  // An operator's title font may be wider than the neutral one. The name still keeps to one line.
  const name = await mark(page).evaluate((image) => {
    document.documentElement.style.setProperty("--logo-filter", "invert(1)");
    const text = image.nextElementSibling as HTMLElement;
    text.style.letterSpacing = "3px";
    const range = document.createRange();
    range.selectNodeContents(text);
    const frame = image.closest("a")?.parentElement?.getBoundingClientRect().right ?? 0;
    return {
      lines: range.getClientRects().length,
      inside: range.getBoundingClientRect().right <= frame,
    };
  });
  expect(name).toEqual({ lines: 1, inside: true });
  await expect(mark(page)).toHaveCSS("filter", "invert(1)");

  await page.goto("/verein");
  await button(page, "Logo entfernen").click();
  await answer(page, false, "wieder das neutrale Zeichen");
  await expect(mark(page)).toBeVisible();
  await button(page, "Logo entfernen").click();
  await answer(page, true);
  await expect(mark(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Logo", exact: true })).toBeFocused();
  await page.getByRole("link", { name: "Verlauf", exact: true }).click();
  await expect(section(page, "Verlauf").getByText("Logo entfernt")).toBeVisible();
  await expect(section(page, "Verlauf").getByText("Logo gespeichert")).toHaveCount(2);
});

test("Getippter Text übersteht Reiter und Ausfall, die Markierung fragt nach", async ({ page }) => {
  await setUp(page);
  const upload = await page.request.post("/api/vereinsunterlagen", {
    headers: { origin: new URL(page.url()).origin },
    multipart: {
      file: {
        name: "bescheid.pdf",
        mimeType: "application/pdf",
        buffer: pdf("Bescheid"),
      },
    },
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  await page.goto("/verein");
  await button(page, "Sitz ändern").click();
  const seat = page.getByRole("textbox", { name: "Text zu Sitz" });
  await seat.fill("Wiesenhausen");
  await page.route("**/api/profil**", (route) => route.abort());
  await page.getByRole("link", { name: "Nachweise", exact: true }).click();
  await page.getByRole("link", { name: "Angaben", exact: true }).click();
  await expect(seat).toHaveValue("Wiesenhausen");
  await button(page, "Sitz speichern").click();
  await expect(section(page, "Sitz").getByRole("alert")).toBeVisible();
  await expect(seat).toHaveValue("Wiesenhausen");
  await page.unroute("**/api/profil**");
  await button(page, "Sitz speichern").click();
  await expect(section(page, "Sitz").getByText("Wiesenhausen", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Nachweise", exact: true }).click();
  const proofs = section(page, "Nachweise");
  await button(page, "Als Nachweis markieren: bescheid.pdf").click();
  await expect(proofs.getByText("Als Nachweis markiert", { exact: true })).toBeVisible();
  await axe(page);
  await button(page, "Markierung entfernen: bescheid.pdf").click();
  await answer(page, false, "nicht mehr als Nachweis", "Zugänge für KI-Programme");
  await expect(proofs.getByText("Als Nachweis markiert", { exact: true })).toBeVisible();
  await button(page, "Markierung entfernen: bescheid.pdf").click();
  await answer(page, true);
  await expect(proofs.getByText("Als Nachweis markiert", { exact: true })).toHaveCount(0);
});

/** Holds one answer back until the test lets it go. */
const hold = async (page: Page, url: string, answerFirst: boolean) => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await page.route(
    url,
    async (route) => {
      const response = answerFirst ? await route.fetch() : undefined;
      started.resolve();
      await release.promise;
      await (response ? route.fulfill({ response }) : route.continue());
    },
    { times: 1 },
  );
  return { started: started.promise, release: release.resolve };
};

test("Eine zweite Auswahl und ein entferntes Logo überstehen späte Antworten", async ({ page }) => {
  await setUp(page);
  await page.goto("/verein");
  const entry = section(page, "Logo");
  const field = page.getByLabel("SVG-Datei");
  await button(page, "Logo hochladen").click();
  await button(page, "Logo hochladen").click();
  await expect(entry.getByRole("alert")).toContainText("Wähle zuerst");
  await expect(field).toBeFocused();

  await choose(page, logo("#123456"));
  const upload = await hold(page, "**/api/profil/logo", false);
  await button(page, "Logo hochladen").click();
  await upload.started;
  await choose(page, logo("#aa3300"), "zweites.svg");
  upload.release();
  await expect(entry.getByText("Gespeichert.")).toBeVisible();
  await expect(field).toHaveValue(/zweites\.svg$/);
  await button(page, "Logo hochladen").click();
  await expect(field).toHaveCount(0);
  await expect.poll(() => painted(page)).toEqual([0xaa, 0x33, 0x00, 255]);

  await button(page, "Sitz ändern").click();
  await page.getByRole("textbox", { name: "Text zu Sitz" }).fill("Wiesenhausen");
  const session = await hold(page, "**/api/session", true);
  await button(page, "Sitz speichern").click();
  await session.started;
  await button(page, "Logo entfernen").click();
  await answer(page, true);
  await expect(entry.getByText("Noch kein Logo.")).toBeVisible();
  session.release();
  await expect(section(page, "Sitz").getByText("Gespeichert.")).toBeVisible();
  await expect(mark(page)).toHaveCount(0);
  await expect(entry.getByText("Noch kein Logo.")).toBeVisible();
});

test("Gespeicherten Text löscht erst eine Rückfrage", async ({ page }) => {
  await setUp(page);
  for (const [path, text] of [
    ["felder/sitz", "Wiesenhausen"],
    ["satzung-beschlossen", "Kunst fördern"],
  ]) {
    const saved = await page.request.put(`/api/profil/${path}`, {
      headers,
      data: { version: 1, text },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
  }
  await page.goto("/verein");
  for (const [edit, name, save, place, old, empty] of [
    ["Sitz ändern", "Text zu Sitz", "Sitz speichern", "Sitz", "Wiesenhausen", "unklar"],
    [
      "Beschluss ändern",
      "Beschlossene Satzungszwecke",
      "Beschluss speichern",
      "Beschlossen, noch nicht eingetragen",
      "Kunst fördern",
      "Kein neuer Beschluss",
    ],
  ] as const) {
    const entry = section(page, place);
    const field = page.getByRole("textbox", { name });
    await button(page, edit).click();
    await field.fill(" ");
    await button(page, save).click();
    await answer(page, false, "gespeicherte Text");
    await expect(field).toBeVisible();
    await expect(entry.locator("p", { hasText: old })).toBeVisible();
    await button(page, save).click();
    await answer(page, true);
    await expect(field).toHaveCount(0);
    await expect(entry.getByText(empty)).toBeVisible();
  }
});

test("Ein Logo, das jemand anderes inzwischen hochgeladen hat, bleibt beim Entfernen stehen", async ({
  page,
}) => {
  await setUp(page);
  const url = "/api/profil/logo";
  const put = async (side: number) => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="' +
      side +
      '" height="4"/></svg>';
    const r = await page.request.put(url, {
      headers,
      multipart: {
        file: { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) },
      },
    });
    expect(r.status()).toBe(200);
    return svg;
  };
  await put(1);
  await page.goto("/verein");
  await button(page, "Logo entfernen").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const newer = await put(3);
  await answer(page, true);
  await expect(section(page, "Logo").getByRole("alert")).toBeVisible();
  const r = await page.request.get(url);
  expect(r.status()).toBe(200);
  expect(await r.text()).toEqual(newer);
});
