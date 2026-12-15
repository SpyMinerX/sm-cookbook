import { z } from "zod";

export const PLATFORMS = ["instagram", "tiktok", "facebook", "manual"] as const;
export const Platform = z.enum(PLATFORMS);
export type Platform = z.infer<typeof Platform>;

export const RECIPE_STATUSES = ["processing", "ready", "failed", "needs_review"] as const;
export const RecipeStatus = z.enum(RECIPE_STATUSES);
export type RecipeStatus = z.infer<typeof RecipeStatus>;

export const IngredientInput = z.object({
  groupName: z.string().trim().max(80).nullish(),
  quantity: z.number().positive().nullish(),
  unit: z.string().trim().max(32).nullish(),
  item: z.string().trim().min(1).max(200),
  note: z.string().trim().max(200).nullish(),
  rawText: z.string().trim().max(300).nullish(),
});
export type IngredientInput = z.infer<typeof IngredientInput>;

export const StepInput = z.object({
  text: z.string().trim().min(1).max(2000),
  timerSec: z.number().int().positive().max(86_400).nullish(),
});
export type StepInput = z.infer<typeof StepInput>;

const minutes = z.number().int().min(0).max(10_000).nullish();

/** Body for creating or fully replacing a recipe (manual entry or edit screen). */
export const RecipeInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullish(),
  servings: z.number().int().positive().max(100).nullish(),
  prepMin: minutes,
  cookMin: minutes,
  totalMin: minutes,
  cuisine: z.string().trim().max(60).nullish(),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
  sourceUrl: z.url().nullish(),
  sourceAuthor: z.string().trim().max(120).nullish(),
  ingredients: z.array(IngredientInput).max(100).default([]),
  steps: z.array(StepInput).max(100).default([]),
});
export type RecipeInput = z.input<typeof RecipeInput>;
export type RecipeInputParsed = z.output<typeof RecipeInput>;

export const RatingInput = z.object({
  rating: z.number().int().min(1).max(5).nullable(),
});

export const NoteInput = z.object({
  body: z.string().trim().min(1).max(5000),
});

export const ImportInput = z.object({
  url: z.string().trim().min(1).max(2000),
});

export const RECIPE_SORTS = ["recent", "rating", "title", "time", "relevance"] as const;

export const RecipeQuery = z.object({
  q: z.string().trim().max(200).optional(),
  platform: Platform.optional(),
  minRating: z.coerce.number().int().min(1).max(5).optional(),
  maxTime: z.coerce.number().int().positive().optional(),
  tag: z.string().trim().max(40).optional(),
  ingredient: z.string().trim().max(80).optional(),
  sort: z.enum(RECIPE_SORTS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.coerce.number().int().min(0).default(0),
});
/** Query as the app builds it (z.coerce makes the schema's own input type `unknown`). */
export interface RecipeFilters {
  q?: string | undefined;
  platform?: Platform | undefined;
  minRating?: number | undefined;
  maxTime?: number | undefined;
  tag?: string | undefined;
  ingredient?: string | undefined;
  sort?: (typeof RECIPE_SORTS)[number] | undefined;
  limit?: number | undefined;
  cursor?: number | undefined;
}

// ---- API response shapes (what the mobile app consumes) ----

export interface Ingredient {
  id: string;
  position: number;
  groupName: string | null;
  quantity: number | null;
  unit: string | null;
  item: string;
  note: string | null;
  rawText: string | null;
}

export interface Step {
  id: string;
  position: number;
  text: string;
  timerSec: number | null;
}

export interface Note {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeSummary {
  id: string;
  title: string;
  platform: Platform;
  sourceAuthor: string | null;
  thumbnailUrl: string | null;
  totalMin: number | null;
  rating: number | null;
  tags: string[];
  status: RecipeStatus;
  createdAt: string;
}

export interface Recipe extends RecipeSummary {
  description: string | null;
  servings: number | null;
  prepMin: number | null;
  cookMin: number | null;
  cuisine: string | null;
  sourceUrl: string | null;
  aiConfidence: Record<string, number> | null;
  ingredients: Ingredient[];
  steps: Step[];
  notes: Note[];
  updatedAt: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: number | null;
}

export interface Me {
  id: string;
  displayName: string | null;
  plan: "free" | "pro";
  importsThisPeriod: number;
  importLimit: number | null;
}
