import type {
  Me,
  Note,
  Page,
  Recipe,
  RecipeInput,
  RecipeFilters,
  RecipeSummary,
} from "@sm/shared";
import { config } from "./config";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type TokenSource = () => Promise<string | null>;

/** Typed client for services/api. Construct with a function that yields a fresh access token. */
export function createApi(getToken: TokenSource, baseUrl: string = config.apiUrl) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = await getToken();
    if (!token) throw new ApiError(401, "Not signed in");
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const message =
        json && typeof json === "object" && "error" in json ? String(json.error) : res.statusText;
      throw new ApiError(res.status, message);
    }
    return json as T;
  }

  const qs = (query: RecipeFilters) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== "") params.set(k, String(v));
    }
    const s = params.toString();
    return s ? `?${s}` : "";
  };

  return {
    me: () => request<Me>("GET", "/me"),
    exportAll: () => request<unknown>("GET", "/me/export"),
    deleteAccount: () => request<void>("DELETE", "/me"),
    listRecipes: (query: RecipeFilters) =>
      request<Page<RecipeSummary>>("GET", `/recipes${qs(query)}`),
    getRecipe: (id: string) => request<Recipe>("GET", `/recipes/${id}`),
    createRecipe: (input: RecipeInput) => request<Recipe>("POST", "/recipes", input),
    updateRecipe: (id: string, input: RecipeInput) =>
      request<Recipe>("PUT", `/recipes/${id}`, input),
    deleteRecipe: (id: string) => request<void>("DELETE", `/recipes/${id}`),
    setRating: (id: string, rating: number | null) =>
      request<{ rating: number | null }>("PUT", `/recipes/${id}/rating`, { rating }),
    addNote: (id: string, body: string) => request<Note>("POST", `/recipes/${id}/notes`, { body }),
    updateNote: (id: string, noteId: string, body: string) =>
      request<Note>("PUT", `/recipes/${id}/notes/${noteId}`, { body }),
    deleteNote: (id: string, noteId: string) =>
      request<void>("DELETE", `/recipes/${id}/notes/${noteId}`),
  };
}

export type Api = ReturnType<typeof createApi>;
