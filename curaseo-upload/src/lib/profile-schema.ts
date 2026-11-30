import { z } from "zod";
import { BUSINESS_TYPES } from "@/lib/scanner/profile";

const types = BUSINESS_TYPES.map(([, t]) => t) as [string, ...string[]];
const opt = (s: z.ZodString) => s.trim().optional().transform((v) => (v ? v : null));

/** Validation for the owner-confirmed business profile. */
export const ProfileInput = z.object({
  name: z.string().trim().min(1, "Enter your business name.").max(100),
  schemaType: z.enum(types),
  phone: opt(z.string().max(25).regex(/^$|^\+?[0-9][0-9 ()-]{6,22}$/, "Enter a phone number with digits only, like +91 98123 45678.")),
  email: opt(z.string().max(200).regex(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address.")),
  address: opt(z.string().max(200)),
  city: opt(z.string().max(80)),
}).strict();

export type ProfileInputT = z.infer<typeof ProfileInput>;
