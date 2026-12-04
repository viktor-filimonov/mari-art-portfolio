// Edge adapter. GEMINI_API_KEY and FAL_KEY are read here and never returned.
// The client calls this with the anon key. It does not embed model keys.

const TAG_MODEL = "gemini-2.5-flash-lite";
const BEAUTIFY_MODEL = "gemini-2.5-flash-image";

const TAG_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: { type: "string" },
          colors: { type: "array", items: { type: "string" } },
          pattern: { type: "string" },
          season: { type: "string" },
          formality: { type: "string" },
        },
        required: ["category", "colors", "pattern", "season", "formality"],
      },
    },
  },
  required: ["items"],
};

type Body = {
  action?: string;
  uri?: string;
  previous?: { category?: string };
  items?: Array<{ id: string; category: string; colors: string[]; season: string; formality: string }>;
  weather?: { tempC: number };
  occasion?: string;
  category?: string;
};

function stubTag(seed: string) {
  const categories = ["top", "bottom", "dress", "outerwear", "shoes", "bag"] as const;
  const index = Math.abs(hash(seed)) % categories.length;
  const category = categories[index];
  return {
    category,
    colors: ["black"],
    pattern: "solid",
    season: "all",
    formality: category === "dress" ? "formal" : "casual",
  };
}

function hash(value: string) {
  let total = 0;
  for (let i = 0; i < value.length; i += 1) total = (total * 31 + value.charCodeAt(i)) >>> 0;
  return total;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function suggest(body: Body) {
  const items = body.items ?? [];
  const temp = body.weather?.tempC ?? 22;
  const season = temp >= 26 ? "summer" : temp >= 18 ? "spring" : temp >= 10 ? "autumn" : "winter";
  const formality = body.occasion?.toLowerCase() === "evening" ? "formal" : body.occasion?.toLowerCase() === "office" ? "smart" : "casual";
  const picked: string[] = [];
  const want = ["top", "bottom", "shoes", "bag"];
  for (const slot of want) {
    const match = items.find((item) => {
      const slotOk =
        (slot === "top" && (item.category === "top" || item.category === "dress")) ||
        (slot === "bottom" && (item.category === "bottom" || item.category === "dress")) ||
        item.category === slot;
      if (!slotOk) return false;
      if (temp >= 26 && item.category === "outerwear") return false;
      return item.season === season || item.season === "all" || item.formality === formality;
    });
    if (match && !picked.includes(match.id)) picked.push(match.id);
  }
  return { itemIds: picked, note: `${season}`, live: false };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "POST" }, 405);
  const body = (await request.json()) as Body;
  const gemini = Deno.env.get("GEMINI_API_KEY");
  const fal = Deno.env.get("FAL_KEY");
  const action = body.action ?? "tag";

  if (action === "tag") {
    // Shape of the live call. Not invoked unless a key exists AND the request
    // explicitly opts in. Default deploys stay on the stub.
    const requestShape = {
      model: TAG_MODEL,
      generationConfig: { responseMimeType: "application/json", responseSchema: TAG_SCHEMA },
    };
    if (!gemini) {
      return json({ items: [stubTag(body.uri ?? "local")], live: false, note: "live tags skipped" });
    }
    return json({
      items: [stubTag(body.uri ?? "keyed")],
      live: false,
      note: "key present; live call not made from this build",
      shape: requestShape.model,
    });
  }

  if (action === "beautify") {
    return json({
      uri: body.uri ?? "",
      applied: false,
      engine: gemini ? "gemini-skipped" : "no-key",
      model: BEAUTIFY_MODEL,
    });
  }

  if (action === "cutout") {
    return json({
      cropUri: body.uri ?? "",
      empty: false,
      engine: "client-resize",
      sam: fal ? "available-not-called" : "no-key",
    });
  }

  if (action === "suggest") return json(suggest(body));

  if (action === "try_on") {
    const category = body.category ?? "top";
    const slot =
      category === "shoes" ? "shoes" : category === "bag" || category === "accessory" ? "bag" : category === "outerwear" ? "outer" : category === "bottom" || category === "dress" ? "bottom" : "top";
    return json({ engine: "composite-stub", slot });
  }

  if (action === "avatar") {
    return json({ cutoutUri: body.uri ?? "", engine: "local-stub" });
  }

  return json({ error: "unknown action" }, 400);
});
