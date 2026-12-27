export function buildCatalog(modules) {
  return Object.values(modules)
    .filter((g) => g.id && g.name && typeof g.create === "function")
    .map((g) => typeof g.category === "string" && g.category.trim()
      ? g : { ...g, category: "Autres" })
    .sort((a, b) =>
      a.category.localeCompare(b.category, "fr") ||
      a.name.localeCompare(b.name, "fr")
    );
}
