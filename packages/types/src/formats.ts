import { z } from "zod";
import { GroundType, SkillLevel } from "./enums";
import { PaginationQuery, Uuid } from "./common";
import { FormatModifiers } from "./scoring";

export const Intensity = z.enum(["relaxed", "balanced", "intense"]);
export type Intensity = z.infer<typeof Intensity>;

export const RuleVariationLevel = z.enum(["classic", "light", "wild"]);
export type RuleVariationLevel = z.infer<typeof RuleVariationLevel>;

export const FormatGeneratorInput = z.object({
  players: z.number().int().min(4).max(30),
  /** Total time available in minutes. */
  timeMinutes: z.number().int().min(20).max(600),
  groundType: GroundType,
  skillLevel: SkillLevel,
  /** Desired overs per innings; when omitted the generator derives it from time and players. */
  overs: z.number().int().min(1).max(50).optional().nullable(),
  intensity: Intensity.default("balanced"),
  variation: RuleVariationLevel.default("light"),
  /** Deterministic seed for reproducible results (regenerate = new seed). */
  seed: z.number().int().optional(),
});
export type FormatGeneratorInput = z.infer<typeof FormatGeneratorInput>;

export const FormatRuleCategory = z.enum(["structure", "batting", "bowling", "fielding", "players", "special"]);
export type FormatRuleCategory = z.infer<typeof FormatRuleCategory>;

export const FormatRuleSchema = z.object({
  id: z.string(),
  category: FormatRuleCategory,
  title: z.string(),
  description: z.string(),
  /** Rule IDs that cannot coexist with this one. */
  incompatibleWith: z.array(z.string()).default([]),
  /** Rule IDs that must be present for this one. */
  requires: z.array(z.string()).default([]),
  minPlayersPerSide: z.number().int().optional(),
  maxPlayersPerSide: z.number().int().optional(),
  minOvers: z.number().int().optional(),
  maxOvers: z.number().int().optional(),
  skillLevels: z.array(SkillLevel).optional(),
  groundTypes: z.array(GroundType).optional(),
  /** Minimum variation level at which this rule may be selected. */
  minVariation: RuleVariationLevel.default("classic"),
  /** Engine modifiers applied when this rule is active. */
  modifiers: FormatModifiers.default({}),
  /** Engine-level config overrides (e.g. ballsPerOver). */
  configOverrides: z
    .object({
      ballsPerOver: z.number().int().min(4).max(10).optional(),
      maxOversPerBowler: z.number().int().min(1).optional().nullable(),
      freeHitOnNoBall: z.boolean().optional(),
      superOverOnTie: z.boolean().optional(),
    })
    .default({}),
});
export type FormatRule = z.infer<typeof FormatRuleSchema>;

export const GeneratedFormatSchema = z.object({
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  explanation: z.array(z.string()),
  playersPerSide: z.number().int(),
  oversPerInnings: z.number().int(),
  ballsPerOver: z.number().int(),
  maxOversPerBowler: z.number().int().nullable(),
  estimatedMinutes: z.number().int(),
  ruleIds: z.array(z.string()),
  rules: z.array(FormatRuleSchema),
  modifiers: FormatModifiers,
  input: FormatGeneratorInput,
  seed: z.number().int(),
  /** True if the name/description came from the AI provider; false means deterministic fallback. */
  aiGenerated: z.boolean(),
});
export type GeneratedFormat = z.infer<typeof GeneratedFormatSchema>;

export const SaveFormatInput = z.object({
  name: z.string().trim().min(3).max(80),
  tagline: z.string().trim().max(140).optional().nullable(),
  description: z.string().trim().max(2000),
  playersPerSide: z.number().int().min(2).max(15),
  oversPerInnings: z.number().int().min(1).max(50),
  ballsPerOver: z.number().int().min(4).max(10).default(6),
  maxOversPerBowler: z.number().int().min(1).max(50).nullable().default(null),
  ruleIds: z.array(z.string()).min(1).max(12),
  modifiers: FormatModifiers.default({}),
  generatorInput: FormatGeneratorInput.optional().nullable(),
  isPublic: z.boolean().default(true),
});
export type SaveFormatInput = z.infer<typeof SaveFormatInput>;

export const UpdateFormatInput = SaveFormatInput.partial();

export const RateFormatInput = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});

export const FormatListQuery = PaginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  mine: z.coerce.boolean().optional(),
  sort: z.enum(["popular", "recent", "rating"]).default("popular"),
  players: z.coerce.number().int().optional(),
  maxOvers: z.coerce.number().int().optional(),
});

export const GenerateFormatRequest = z.object({
  input: FormatGeneratorInput,
  /** Pass the previous seed to regenerate a different result deterministically. */
  previousSeed: z.number().int().optional(),
});

export const ListingIdParam = z.object({ id: Uuid });
