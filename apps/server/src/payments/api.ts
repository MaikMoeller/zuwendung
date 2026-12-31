import { maxCsvBytes } from "@zuwendung/foerderung";
import { type Context, Hono } from "hono";
import type { z } from "zod";
import { type ApiEnv, data } from "../api-input.ts";
import { uploadedFile, uploadForm } from "../application/api.ts";
import type { Db } from "../db/open.ts";
import { download } from "../dispatch/routes.ts";
import { editAllocation, proposeAllocation, readAllocations } from "./allocations.ts";
import { explainReceipt, readExpense, readExpenses } from "./expenses.ts";
import { imports } from "./import.ts";
import * as input from "./input.ts";
import { plans, readPlan } from "./plan.ts";
import { editReceiptLink, receiptFile, receiptTypes, uploadReceipts } from "./receipts.ts";

const statuses = {
  unauthorized: 401,
  not_found: 404,
  invalid_csv: 400,
  invalid_input: 400,
  invalid_selection: 400,
  expense_required: 400,
  stale_preview: 409,
  stale_version: 409,
  exceeds_payment: 409,
  position_in_use: 409,
  locked: 409,
  payment_missing: 409,
} as const;

const respond = (c: Context<ApiEnv>, result: object, ok: 200 | 201 = 200) =>
  "error" in result
    ? c.json(result, statuses[result.error as keyof typeof statuses])
    : c.json(result, ok);
const invalid = (c: Context<ApiEnv>) => respond(c, { error: "invalid_input" });
const param = (c: Context<ApiEnv>, key = "id") => c.req.param(key) ?? "";
const actor = (c: Context<ApiEnv>) => c.get("actor");

const handle =
  <T>(schema: z.ZodType<T>, action: (c: Context<ApiEnv>, value: T) => object, status?: 201) =>
  async (c: Context<ApiEnv>) => {
    const value = await data(c, schema);
    return value ? respond(c, action(c, value), status) : invalid(c);
  };

const parsedField = (field: FormDataEntryValue | null): unknown => {
  if (typeof field !== "string") return undefined;
  try {
    return JSON.parse(field);
  } catch {
    return undefined;
  }
};

const readCsv = async (value: FormDataEntryValue | null) =>
  value instanceof File && value.size > 0 && value.size <= maxCsvBytes
    ? new Uint8Array(await value.arrayBuffer())
    : null;

const importRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const service = imports(db, now);
  const route = (preview: boolean) => async (c: Context<ApiEnv>) => {
    const form = await uploadForm(c);
    if (!form) return invalid(c);
    const bookings = await readCsv(form.get("bookings"));
    const receiptField = form.get("receipts");
    const receipts = await readCsv(receiptField);
    if (!bookings || (receiptField !== null && !receipts)) return invalid(c);
    const files = receipts ? { bookings, receipts } : { bookings };
    if (preview) return respond(c, service.preview(files));
    const selection = input.importSelection.safeParse(parsedField(form.get("selection")));
    return selection.success
      ? respond(c, service.take(actor(c), files, selection.data))
      : invalid(c);
  };
  api.post("/zahlungen/import/vorschau", route(true));
  api.post("/zahlungen/import", route(false));
};

const expenseRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const expenses = "/zahlungen/ausgaben";
  api.get(expenses, (c) => {
    const filters = input.expenseFilters.safeParse(c.req.query());
    return filters.success ? respond(c, readExpenses(db, filters.data)) : invalid(c);
  });
  api.get(`${expenses}/:id`, (c) => respond(c, readExpense(db, param(c))));
  api.put(
    `${expenses}/:id/begruendung`,
    handle(input.withoutReceipt, (c, value) => explainReceipt(db, now, actor(c), param(c), value)),
  );
  api.post("/zahlungen/belege", async (c) => {
    const form = await uploadForm(c);
    const entries = form?.getAll("file") ?? [];
    const links = input.uploadLinks.safeParse(
      form?.has("links") ? parsedField(form.get("links")) : [],
    );
    if (!entries.length || !links.success) return invalid(c);
    const files = [];
    for (const entry of entries) {
      const file = await uploadedFile(entry);
      if (!file || !receiptTypes.has(file.type)) return invalid(c);
      files.push(file);
    }
    return respond(c, uploadReceipts(db, now, actor(c), files, links.data), 201);
  });
  api.get("/zahlungen/belege/:id/datei", (c) => download(c, receiptFile(db, param(c))));
  const link = "/zahlungen/buchungen/:id/belege/:receiptId";
  api.put(
    link,
    handle(input.withVersion, (c, value) =>
      editReceiptLink(db, now, actor(c), param(c), param(c, "receiptId"), value.version, false),
    ),
  );
  api.delete(
    link,
    handle(input.withVersion, (c, value) =>
      editReceiptLink(db, now, actor(c), param(c), param(c, "receiptId"), value.version, true),
    ),
  );
};

const caseRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const service = plans(db, now);
  const plan = "/akten/:id/kostenplan";
  api.get(plan, (c) => respond(c, readPlan(db, param(c))));
  api.put(
    plan,
    handle(input.writePlan, (c, value) => service.save(actor(c), param(c), value)),
  );
  api.post(
    `${plan}/aus-antrag`,
    handle(input.copyPlan, (c, value) => service.copy(actor(c), param(c), value)),
  );

  const allocations = "/akten/:id/zuordnungen";
  api.get(allocations, (c) => respond(c, readAllocations(db, param(c))));
  api.post(
    allocations,
    handle(input.propose, (c, value) => proposeAllocation(db, now, actor(c), param(c), value), 201),
  );
  const entry = `${allocations}/:allocationId`;
  api.put(
    entry,
    handle(input.changeAllocation, (c, value) =>
      editAllocation(db, now, actor(c), param(c), param(c, "allocationId"), {
        kind: "change",
        value,
      }),
    ),
  );
  api.put(
    `${entry}/bestaetigung`,
    handle(input.confirm, (c, value) =>
      editAllocation(db, now, actor(c), param(c), param(c, "allocationId"), {
        kind: "confirm",
        value,
      }),
    ),
  );
  api.delete(
    entry,
    handle(input.withVersion, (c, value) =>
      editAllocation(db, now, actor(c), param(c), param(c, "allocationId"), {
        kind: "remove",
        value,
      }),
    ),
  );
};

export const paymentsApi = (db: Db, now: () => number) => {
  const api = new Hono<ApiEnv>();
  importRoutes(api, db, now);
  expenseRoutes(api, db, now);
  caseRoutes(api, db, now);
  return api;
};
