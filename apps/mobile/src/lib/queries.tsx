import type { RecipeInput, RecipeFilters } from "@sm/shared";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { type Api, createApi } from "./api";
import { useAuth } from "./auth";

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ children }: { children: ReactNode }) {
  const { getAccessToken } = useAuth();
  const api = useMemo(() => createApi(getAccessToken), [getAccessToken]);
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );
  return (
    <ApiContext.Provider value={api}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </ApiContext.Provider>
  );
}

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) throw new Error("useApi must be used inside <ApiProvider>");
  return api;
}

export const keys = {
  recipes: ["recipes"] as const,
  list: (q: RecipeFilters) => ["recipes", "list", q] as const,
  recipe: (id: string) => ["recipes", "detail", id] as const,
  me: ["me"] as const,
};

export function useRecipes(query: RecipeFilters) {
  const api = useApi();
  return useQuery({ queryKey: keys.list(query), queryFn: () => api.listRecipes(query) });
}

export function useRecipe(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: keys.recipe(id ?? ""),
    queryFn: () => api.getRecipe(id as string),
    enabled: !!id,
  });
}

export function useMe() {
  const api = useApi();
  return useQuery({ queryKey: keys.me, queryFn: () => api.me() });
}

/** Mutations invalidate every recipe query so list and detail screens stay in step. */
export function useRecipeMutations(id?: string) {
  const api = useApi();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.recipes });

  return {
    save: useMutation({
      mutationFn: (input: RecipeInput) =>
        id ? api.updateRecipe(id, input) : api.createRecipe(input),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: () => api.deleteRecipe(id as string),
      onSuccess: refresh,
    }),
    rate: useMutation({
      mutationFn: (rating: number | null) => api.setRating(id as string, rating),
      onSuccess: refresh,
    }),
    addNote: useMutation({
      mutationFn: (body: string) => api.addNote(id as string, body),
      onSuccess: refresh,
    }),
    deleteNote: useMutation({
      mutationFn: (noteId: string) => api.deleteNote(id as string, noteId),
      onSuccess: refresh,
    }),
  };
}
