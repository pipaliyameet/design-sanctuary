import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { getCollection } from "../config/database.js";
import { ActivityLogDoc, SiteSettingsDoc, UserDoc } from "../models/types.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { invalidatePublicCache } from "./public.controller.js";
import { invalidateAuthUserCache } from "../middleware/auth.middleware.js";

const DEFAULT_FALLBACK_PHONE = "+91 95375 86804";

export interface NormalizedContactSettings {
  phoneNumber: string;
  countryCode: string;
  displayPhoneNumber: string;
  whatsappNumber: string;
}

/**
 * Normalizes a phone string into E.164 phoneNumber, countryCode,
 * user-friendly displayPhoneNumber, and digits-only whatsappNumber.
 */
export function normalizeContactPhone(
  rawInput: string,
  preferredCountryCode = "+91",
): NormalizedContactSettings | null {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return null;

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }

  const cleanCc = preferredCountryCode.startsWith("+")
    ? preferredCountryCode
    : `+${preferredCountryCode.replace(/\D/g, "") || "91"}`;
  const ccDigits = cleanCc.replace(/\D/g, "") || "91";

  let fullDigits = digits;
  let countryCode = cleanCc;

  if (digits.length === 10) {
    fullDigits = `${ccDigits}${digits}`;
  } else if (trimmed.startsWith("+") || digits.length > 10) {
    if (digits.startsWith(ccDigits) && digits.length === ccDigits.length + 10) {
      countryCode = `+${ccDigits}`;
    } else if (digits.length > 10) {
      const prefixLen = digits.length - 10;
      countryCode = `+${digits.slice(0, prefixLen)}`;
    }
  }

  const localNumber = fullDigits.slice(fullDigits.length - 10);
  const phoneNumber = `+${fullDigits}`;
  const displayPhoneNumber =
    localNumber.length === 10
      ? `${countryCode} ${localNumber.slice(0, 5)} ${localNumber.slice(5)}`
      : phoneNumber;

  return {
    phoneNumber,
    countryCode,
    displayPhoneNumber,
    whatsappNumber: fullDigits,
  };
}

const updateSettingSchema = z.object({
  key: z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9_.-]+$/),
  value: z.unknown(),
});

const contactUpdateSchema = z.object({
  phoneNumber: z.string().trim().min(7, "Phone number is too short").max(25, "Phone number is too long"),
  countryCode: z.string().trim().max(6).optional(),
  whatsappNumber: z.string().trim().max(25).optional(),
});

export async function listActivity(req: Request, res: Response, next: NextFunction) {
  try {
    const { projectId } = req.query;
    const col = await getCollection<ActivityLogDoc>("activityLogs");
    const query = projectId ? { projectId } : {};
    const items = await col.find(query).sort({ createdAt: -1 }).limit(100).toArray();
    return sendSuccess(res, items.map((a) => ({ ...a, id: String(a._id) })));
  } catch (err) {
    next(err);
  }
}

export async function getSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const col = await getCollection<SiteSettingsDoc>("siteSettings");
    const docs = await col.find({}).toArray();
    const map: Record<string, any> = {};
    for (const d of docs) {
      map[d.key] = d.value;
    }
    return sendSuccess(res, map);
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = updateSettingSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, "Invalid setting key or payload.", 400, "VALIDATION_ERROR");
    }
    const { key, value } = parsed.data;
    const col = await getCollection<SiteSettingsDoc>("siteSettings");

    await col.updateOne(
      { key },
      { $set: { key, value, updatedAt: new Date() } },
      { upsert: true },
    );

    invalidatePublicCache();
    return sendSuccess(res, { key, value }, "Settings updated.");
  } catch (err) {
    next(err);
  }
}

export async function getPublicContactSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    const col = await getCollection<SiteSettingsDoc>("siteSettings");
    const docs = await col.find({ key: { $in: ["contact", "consultationPhone", "studio_profile"] } }).toArray();

    const map: Record<string, any> = {};
    let contactUpdatedAt: Date | null = null;
    for (const d of docs) {
      map[d.key] = d.value;
      if ((d.key === "contact" || d.key === "consultationPhone") && d.updatedAt) {
        const dt = new Date(d.updatedAt);
        if (!contactUpdatedAt || dt > contactUpdatedAt) contactUpdatedAt = dt;
      }
    }

    const extractStr = (val: any): string => {
      if (typeof val === "string") return val.trim();
      if (val && typeof val === "object" && typeof val.value === "string") return val.value.trim();
      return "";
    };

    const contactDoc = map.contact && typeof map.contact === "object" ? map.contact : null;
    const rawPrimary =
      extractStr(contactDoc?.displayPhoneNumber) ||
      extractStr(contactDoc?.phoneNumber) ||
      extractStr(map.consultationPhone) ||
      extractStr(map.studio_profile?.phone) ||
      DEFAULT_FALLBACK_PHONE;

    const usersCol = await getCollection<UserDoc>("users");
    const latestStaff = await usersCol.findOne(
      { isStaff: true, phone: { $exists: true, $ne: "" } },
      { sort: { updatedAt: -1 }, projection: { phone: 1, updatedAt: 1 } },
    );
    const staffPhone = extractStr(latestStaff?.phone);
    const staffUpdatedAt = latestStaff?.updatedAt ? new Date(latestStaff.updatedAt) : null;
    const useStaffPhone =
      Boolean(staffPhone) &&
      (!contactUpdatedAt || (staffUpdatedAt !== null && staffUpdatedAt > contactUpdatedAt));

    const chosenPhone = useStaffPhone ? staffPhone : rawPrimary;
    const normalized =
      normalizeContactPhone(chosenPhone, extractStr(contactDoc?.countryCode) || "+91") ||
      normalizeContactPhone(DEFAULT_FALLBACK_PHONE, "+91")!;

    const rawWa = extractStr(contactDoc?.whatsappNumber);
    const normalizedWa = rawWa ? normalizeContactPhone(rawWa, normalized.countryCode)?.whatsappNumber : undefined;

    return sendSuccess(res, {
      contact: {
        phoneNumber: normalized.phoneNumber,
        countryCode: normalized.countryCode,
        displayPhoneNumber: normalized.displayPhoneNumber,
        whatsappNumber: normalizedWa || normalized.whatsappNumber,
      },
      updatedAt: contactUpdatedAt || staffUpdatedAt || null,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateAdminContactSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = contactUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        parsed.error.issues[0]?.message || "Please enter a valid business phone number.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const { phoneNumber, countryCode, whatsappNumber } = parsed.data;
    const normalized = normalizeContactPhone(phoneNumber, countryCode || "+91");
    if (!normalized) {
      return sendError(
        res,
        "Invalid phone number format. Please enter a valid 10 to 15 digit phone number.",
        400,
        "VALIDATION_ERROR",
      );
    }

    let finalWhatsappDigits = normalized.whatsappNumber;
    if (whatsappNumber && whatsappNumber.trim()) {
      const normalizedWa = normalizeContactPhone(whatsappNumber, normalized.countryCode);
      if (!normalizedWa) {
        return sendError(
          res,
          "Invalid WhatsApp number format. Please enter a valid 10 to 15 digit number.",
          400,
          "VALIDATION_ERROR",
        );
      }
      finalWhatsappDigits = normalizedWa.whatsappNumber;
    }

    const now = new Date();
    const contactValue: NormalizedContactSettings = {
      phoneNumber: normalized.phoneNumber,
      countryCode: normalized.countryCode,
      displayPhoneNumber: normalized.displayPhoneNumber,
      whatsappNumber: finalWhatsappDigits,
    };

    const settingsCol = await getCollection<SiteSettingsDoc>("siteSettings");
    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");
    const usersCol = await getCollection<UserDoc>("users");

    await Promise.all([
      settingsCol.updateOne(
        { key: "contact" },
        {
          $set: {
            key: "contact",
            value: contactValue,
            updatedAt: now,
            updatedBy: req.user?.id || null,
          },
        },
        { upsert: true },
      ),
      settingsCol.updateOne(
        { key: "consultationPhone" },
        { $set: { key: "consultationPhone", value: contactValue.displayPhoneNumber, updatedAt: now } },
        { upsert: true },
      ),
      settingsCol.updateOne(
        { key: "studio_profile" },
        { $set: { key: "studio_profile", "value.phone": contactValue.displayPhoneNumber, updatedAt: now } },
        { upsert: true },
      ),
      ...(req.user?.id
        ? [
            usersCol.updateOne(
              { _id: (ObjectId.isValid(req.user.id) ? new ObjectId(req.user.id) : req.user.id) as any },
              { $set: { phone: contactValue.displayPhoneNumber, updatedAt: now } },
            ),
          ]
        : []),
      activityCol.insertOne({
        projectId: null,
        actorId: req.user?.id || null,
        actorLabel: req.user?.fullName || "Studio Admin",
        action: "Updated Business Contact Phone",
        entity: "settings",
        entityId: "contact",
        entityTitle: "Business Contact Settings",
        detail: `Updated site-wide phone number to ${contactValue.displayPhoneNumber}`,
        createdAt: now,
      }),
    ]);

    if (req.user?.id) {
      invalidateAuthUserCache(String(req.user.id));
    }
    invalidatePublicCache();

    return sendSuccess(
      res,
      { contact: contactValue, updatedAt: now },
      "Business contact settings updated successfully.",
    );
  } catch (err) {
    next(err);
  }
}
