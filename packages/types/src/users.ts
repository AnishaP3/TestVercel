import { z } from "zod";
import { SelfAssignableRole, UserRole, UserStatus } from "./enums";
import { IsoDateTime, Uuid } from "./common";

export const PhoneNumber = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid mobile number with country code");

export const PasswordSchema = z
  .string()
  .min(8, "At least 8 characters")
  .max(72)
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number");

/** Payload sent to Supabase `signUp` as user_metadata and to `POST /auth/sync`. */
export const RegistrationMetadata = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: PhoneNumber,
  country: z.string().min(2).max(100),
  countryCode: z.string().length(2),
  state: z.string().max(120).nullable().optional(),
  stateCode: z.string().max(10).nullable().optional(),
  city: z.string().max(120).nullable().optional(),
  language: z.string().min(2).max(10).default("en"),
  roles: z.array(SelfAssignableRole).min(1, "Select at least one role").max(9),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});
export type RegistrationMetadata = z.infer<typeof RegistrationMetadata>;

export const RegisterInput = RegistrationMetadata.extend({
  email: z.string().trim().email().toLowerCase(),
  password: PasswordSchema,
  acceptTerms: z.literal(true, { errorMap: () => ({ message: "You must accept the terms" }) }),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const UserSchema = z.object({
  id: Uuid,
  email: z.string().email(),
  fullName: z.string(),
  phone: z.string().nullable(),
  avatarUrl: z.string().url().nullable(),
  country: z.string().nullable(),
  countryCode: z.string().nullable(),
  state: z.string().nullable(),
  stateCode: z.string().nullable(),
  city: z.string().nullable(),
  language: z.string(),
  dateOfBirth: z.string().nullable(),
  isMinor: z.boolean(),
  status: UserStatus,
  roles: z.array(UserRole),
  emailVerified: z.boolean(),
  onboardingCompleted: z.boolean(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type User = z.infer<typeof UserSchema>;

export const UpdateUserInput = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: PhoneNumber.optional().nullable(),
  avatarUrl: z.string().url().optional().nullable(),
  country: z.string().min(2).max(100).optional(),
  countryCode: z.string().length(2).optional(),
  state: z.string().max(120).optional().nullable(),
  stateCode: z.string().max(10).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  language: z.string().min(2).max(10).optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  onboardingCompleted: z.boolean().optional(),
});
export type UpdateUserInput = z.infer<typeof UpdateUserInput>;

export const AddRoleInput = z.object({ role: SelfAssignableRole });
export type AddRoleInput = z.infer<typeof AddRoleInput>;

export const UserSummary = z.object({
  id: Uuid,
  fullName: z.string(),
  avatarUrl: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string().nullable(),
});
export type UserSummary = z.infer<typeof UserSummary>;
