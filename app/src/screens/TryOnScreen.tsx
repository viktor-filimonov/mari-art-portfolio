import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { categories, categoryLabel, categoryPlural, colorLabel, todayISO } from "../copy";
import { Icon, type IconName } from "../icons";
import { Podium } from "../Podium";
import { useStore } from "../store";
import { radius, theme, type } from "../theme";
import type { Category, Item } from "../types";
import { Card, Chip, Eyebrow, GhostButton, IconButton, ItemCard, PrimaryButton, SearchField, Tabs, Thumb, Working } from "../ui";
import type { Turn } from "../types";
import { clearWhite, renderLook, serverAvailable, turnAround } from "../vision";
import { keep, recall } from "../keep";

/** Putting a piece on takes off whatever it cannot be worn with. */
function putOn(current: Item[], item: Item): Item[] {
  const kept = current.filter((entry) => {
    if (item.category === "dress") return entry.category !== "top" && entry.category !== "bottom" && entry.category !== "dress";
    if (item.category === "top" || item.category === "bottom") return entry.category !== item.category && entry.category !== "dress";
    return entry.category !== item.category;
  });
  return [...kept, item];
}

const slots: { label: string; icon: IconName; holds: Category[] }[] = [
  { label: "Top", icon: "shirt", holds: ["top", "outerwear", "dress"] },
  { label: "Bottom", icon: "skirt", holds: ["bottom"] },
  { label: "Shoes", icon: "shoe", holds: ["shoes"] },
  { label: "Bag", icon: "bag", holds: ["bag", "accessory"] },
];

/** Bumped when the drawing itself changes, so looks kept from before are drawn afresh. */
const LOOKS_VERSION = "v2";

export function TryOnScreen() {
  const { items, avatar, adapter, saveOutfit, setScreen, wearNext, setWearNext, drawAvatar, showDrawnFigure, busy, progress } =
    useStore();
  const { width, height } = useWindowDimensions();
  const wide = width >= 980;
  const [category, setCategory] = useState<Category | "all">("all");
  const [query, setQuery] = useState("");
  const [worn, setWorn] = useState<Item[]>([]);
  const [saved, setSaved] = useState(false);
  // Drawn pictures of the figure, one per look, and whether the drawing is on show (photo figure only).
  const [renders, setRenders] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<Record<string, true>>({});
  const [showRender, setShowRender] = useState(true);
  // Looks being drawn right now; a new look does not wait for an older one.
  const [inFlight, setInFlight] = useState<Record<string, true>>({});
  // Each drawn look from all round, once it has been turned.
  const [turns, setTurns] = useState<Record<string, Turn>>({});

  // Drawn looks and turntables are kept on this device: a look drawn once is never drawn again.
  const [recalled, setRecalled] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.all([recall<Record<string, string>>("looks"), recall<Record<string, Turn>>("turns")]).then(([looks, turned]) => {
      if (!live) return;
      if (looks) setRenders((current) => ({ ...looks, ...current }));
      if (turned) setTurns((current) => ({ ...turned, ...current }));
      setRecalled(true);
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (recalled) void keep("looks", renders);
  }, [recalled, renders]);
  useEffect(() => {
    if (recalled) void keep("turns", turns);
  }, [recalled, turns]);

  // Arriving from Today or Looks with an outfit to put on.
  useEffect(() => {
    if (!wearNext.length) return;
    const next = wearNext
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is Item => item != null);
    setWorn(next.reduce(putOn, [] as Item[]));
    setWearNext([]);
  }, [wearNext, items, setWearNext]);

  const tabs = useMemo(
    () => [
      { id: "all" as const, label: "All" },
      ...categories
        .filter((entry) => items.some((item) => item.category === entry))
        .map((entry) => ({ id: entry, label: categoryPlural[entry] })),
    ],
    [items],
  );

  const shown = items.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (!query.trim()) return true;
    const hay = `${categoryLabel[item.category]} ${item.colors.map((color) => colorLabel[color]).join(" ")}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  // A drawn look belongs to the figure it was drawn on.
  const figurePrint = avatar ? `${avatar.cutoutUri.length}${avatar.cutoutUri.slice(-12).replace(/[:+]/g, "")}` : "";
  const lookKey = `${LOOKS_VERSION}.${avatar?.id ?? ""}.${figurePrint}:${avatar?.drawn ? "drawn" : "photo"}:${worn.map((item) => item.id).sort().join("+")}`;
  const drawnMode = Boolean(avatar?.drawn) && serverAvailable();
  // What the drawing gets: the top or dress first, then bottom, shoes, bag; three at most.
  const order: Category[] = ["dress", "top", "outerwear", "bottom", "shoes", "bag", "accessory"];
  const lookPieces = [...worn].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)).slice(0, 3);
  const renderedNow = renders[lookKey] && (drawnMode || showRender) ? renders[lookKey] : undefined;
  const canRender = serverAvailable() && Boolean(avatar) && lookPieces.length > 0 && !busy;
  const canDrawFigure = serverAvailable() && Boolean(avatar) && !avatar?.drawn && !busy;
  const canSwitchFigure = Boolean(avatar?.drawnUri && avatar?.photoUri);
  // No colour in the name: a wrong guess would win over the picture.
  const pieceName = (item: Item) => (item.kind === "pants" ? "trousers" : (item.kind ?? categoryLabel[item.category])).toLowerCase();

  // A look already drawn with some of these pieces (the most of them) is dressed further, so
  // what was on stays as it was drawn. It may also wear pieces now swapped for others of the same
  // kind (other shoes, another bag): the new piece replaces them. Otherwise the bare figure is dressed.
  const lookPrefix = lookKey.slice(0, lookKey.lastIndexOf(":") + 1);
  const startFrom = () => {
    const wanted = new Map(lookPieces.map((item) => [item.id, item]));
    let best: { uri: string; ids: string[]; shared: number } | null = null;
    for (const [key, uri] of Object.entries(renders)) {
      if (!key.startsWith(lookPrefix)) continue;
      const ids = key.slice(lookPrefix.length).split("+").filter(Boolean);
      const shared = ids.filter((id) => wanted.has(id));
      if (!shared.length || shared.length >= wanted.size) continue;
      const adding = new Set(lookPieces.filter((item) => !ids.includes(item.id)).map((item) => item.category));
      const swapped = ids.filter((id) => !wanted.has(id)).map((id) => items.find((item) => item.id === id)?.category);
      if (!swapped.every((category) => category && adding.has(category))) continue;
      if (!best || shared.length > best.shared) best = { uri, ids, shared: shared.length };
    }
    return best;
  };

  const render = async () => {
    if (!avatar || !lookPieces.length || inFlight[lookKey]) return;
    const key = lookKey;
    const drawn = Boolean(avatar.drawn);
    setInFlight((current) => ({ ...current, [key]: true }));
    const from = startFrom();
    const adding = from ? lookPieces.filter((item) => !from.ids.includes(item.id)) : lookPieces;
    const answer = await renderLook(
      from ? from.uri : avatar.cutoutUri,
      adding.map((item) => ({ uri: item.cropUri, name: pieceName(item) })),
      drawn ? "illustrated" : "photo",
      Boolean(from),
    );
    // A drawing comes back on white; the white around the figure is cleared here.
    const uri = answer && drawn ? await clearWhite(answer, true) : answer;
    setInFlight((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    if (uri) {
      setRenders((current) => ({ ...current, [key]: uri }));
      setShowRender(true);
    } else {
      setFailed((current) => ({ ...current, [key]: true }));
    }
  };

  // With the drawn figure there is no collage: the figure is redrawn in each look once the choice settles.
  const waiting = drawnMode && recalled && canRender && !renders[lookKey] && !failed[lookKey];
  useEffect(() => {
    if (!waiting || inFlight[lookKey]) return;
    const timer = setTimeout(() => void render(), 700);
    return () => clearTimeout(timer);
    // render reads the same values; listing it would restart the wait on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, lookKey, inFlight]);

  const renderNote = failed[lookKey]
    ? drawnMode
      ? "Could not draw this look right now. Try again in a minute."
      : "Could not draw this look right now. The collage stays."
    : "";
  const drawingThis = waiting || Boolean(inFlight[lookKey]);

  // While the next look is drawn, the last one stays on the figure rather than the bare figure.
  const [lastLook, setLastLook] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!drawnMode || !worn.length) setLastLook(undefined);
    else if (renderedNow) setLastLook(renderedNow);
  }, [drawnMode, worn.length, renderedNow]);
  const onStage = renderedNow ?? (drawnMode && drawingThis ? lastLook : undefined);

  // The turntable is drawn only when asked for, once per look, and shown while it is switched on.
  const [spinKey, setSpinKey] = useState<string | null>(null);
  const [turning, setTurning] = useState<string | null>(null);
  const shownTurn = worn.length ? turns[lookKey] : (turns[lookKey] ?? avatar?.turn);
  const spinning = spinKey === lookKey && Boolean(shownTurn);
  const turnFigure = renders[lookKey] ?? (worn.length ? undefined : avatar?.cutoutUri);
  const canTurn = drawnMode && Boolean(turnFigure) && !drawingThis;
  const toggleTurn = async () => {
    if (spinKey === lookKey) {
      setSpinKey(null);
      return;
    }
    setSpinKey(lookKey);
    if (shownTurn || !turnFigure || turning) return;
    const key = lookKey;
    setTurning(key);
    const turn = await turnAround(turnFigure);
    setTurning(null);
    if (turn) setTurns((current) => ({ ...current, [key]: turn }));
    else setSpinKey(null);
  };

  const isOn = (item: Item) => worn.some((entry) => entry.id === item.id);
  const toggle = (item: Item) => {
    setSaved(false);
    setWorn((current) => (current.some((entry) => entry.id === item.id) ? current.filter((entry) => entry.id !== item.id) : putOn(current, item)));
  };

  const styleMe = async () => {
    const result = await adapter.suggest({ items, weather: { tempC: 26, label: "clear", live: false }, occasion: "Everyday" });
    const next = result.itemIds
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is Item => item != null);
    setSaved(false);
    setWorn(next.reduce(putOn, [] as Item[]));
  };

  const save = () => {
    if (!avatar || worn.length === 0) return;
    saveOutfit({
      itemIds: worn.map((item) => item.id),
      wornDate: todayISO(),
      occasion: "Try-on",
      photoUri: avatar.cutoutUri,
      avatarId: avatar.id,
    });
    setSaved(true);
  };

  const figureHeight = wide
    ? Math.max(380, Math.min(620, height - 250))
    : Math.max(340, Math.min(460, height - 420));

  const stage = (
    <View style={[styles.stage, wide ? styles.stageWide : null]}>
      <View style={styles.rail}>
        <IconButton icon="user" label="Change your photo" onPress={() => setScreen("avatar")} />
        <IconButton icon="sparkle" label="Style me" onPress={() => void styleMe()} disabled={items.length === 0} />
        {canDrawFigure ? <IconButton icon="pen" label="Draw my figure" onPress={() => void drawAvatar()} /> : null}
        {canTurn ? (
          <IconButton
            icon="turn"
            label={spinKey === lookKey ? "Stop turning" : "Turn the figure around"}
            active={spinKey === lookKey}
            onPress={() => void toggleTurn()}
            disabled={turning !== null && turning !== lookKey}
          />
        ) : null}
        {canRender && !drawnMode ? (
          <IconButton icon="image" label="Draw me in this look" onPress={() => void render()} disabled={Boolean(inFlight[lookKey])} />
        ) : null}
        <IconButton
          icon="close"
          label="Take everything off"
          onPress={() => {
            setWorn([]);
            setSaved(false);
          }}
          disabled={worn.length === 0}
        />
      </View>
      <Podium
        avatar={avatar}
        worn={onStage || drawnMode ? [] : worn}
        previewUri={onStage}
        height={figureHeight}
        views={drawnMode && spinning ? shownTurn : undefined}
      />
      {drawingThis && drawnMode ? (
        <View style={styles.drawing}>
          <Working label="Dressing your figure, about 10 seconds" />
        </View>
      ) : turning === lookKey ? (
        <View style={styles.drawing}>
          <Working label="Turning your figure, about half a minute" />
        </View>
      ) : null}
      <View style={styles.wornStrip}>
        {worn.map((item) => (
          <Pressable key={item.id} onPress={() => toggle(item)} accessibilityLabel={`Take off ${categoryLabel[item.category]}`}>
            <Thumb uri={item.thumbUri} size={46} />
          </Pressable>
        ))}
      </View>
    </View>
  );

  const cardWidth = wide ? 138 : 104;
  const browseHead = (
    <>
      {wide ? <SearchField value={query} onChange={setQuery} placeholder="Search your closet" /> : null}
      <Tabs items={tabs} value={category} onChange={setCategory} />
    </>
  );
  const cards = shown.map((item) => (
    <ItemCard key={item.id} item={item} width={cardWidth} selected={isOn(item)} onPress={() => toggle(item)} />
  ));
  const none = shown.length === 0 ? <Text style={styles.quiet}>Nothing here yet.</Text> : null;

  const look = (
    <Card style={wide ? styles.lookWide : styles.look}>
      <View style={styles.lookHead}>
        <Eyebrow>Your look</Eyebrow>
        <Text style={styles.quiet}>{worn.length === 1 ? "1 piece" : `${worn.length} pieces`}</Text>
      </View>
      {slots.map((slot) => {
        const item = worn.find((entry) => slot.holds.includes(entry.category));
        return (
          <View key={slot.label} style={styles.row}>
            {item ? (
              <Thumb uri={item.thumbUri} size={48} />
            ) : (
              <View style={styles.slotEmpty}>
                <Icon name={slot.icon} size={20} color={theme.mute} />
              </View>
            )}
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{item ? categoryLabel[item.category] : slot.label}</Text>
              <Text style={styles.quiet}>{item ? colorLabel[item.colors[0]] : "Not chosen"}</Text>
            </View>
            {item ? <IconButton icon="close" label={`Remove ${categoryLabel[item.category]}`} size={32} onPress={() => toggle(item)} /> : null}
          </View>
        );
      })}
      {inFlight[lookKey] && !drawnMode ? <Working label="Drawing you in this look, about a minute" /> : null}
      {busy && progress ? <Working label={progress} /> : null}
      {canSwitchFigure ? (
        <View style={styles.renderRow}>
          <Chip label="Drawn figure" active={Boolean(avatar?.drawn)} onPress={() => showDrawnFigure(true)} />
          <Chip label="Photo figure" active={!avatar?.drawn} onPress={() => showDrawnFigure(false)} />
        </View>
      ) : null}
      {renderNote ? <Text style={styles.quiet}>{renderNote}</Text> : null}
      {renders[lookKey] && !drawnMode ? (
        <View style={styles.renderRow}>
          <Chip label="Drawn" active={showRender} onPress={() => setShowRender(true)} />
          <Chip label="Collage" active={!showRender} onPress={() => setShowRender(false)} />
        </View>
      ) : null}
      <View style={styles.lookActions}>
        <PrimaryButton
          label={saved ? "Saved to Looks" : "Save look"}
          icon={saved ? "check" : undefined}
          onPress={save}
          disabled={worn.length === 0 || saved}
        />
        {canRender && (!drawnMode || failed[lookKey]) ? (
          <GhostButton
            label={inFlight[lookKey] ? "Drawing…" : drawnMode ? "Try drawing again" : "Draw me in this look"}
            icon="image"
            onPress={() => {
              setFailed((current) => {
                const next = { ...current };
                delete next[lookKey];
                return next;
              });
              if (!drawnMode) void render();
            }}
            disabled={Boolean(inFlight[lookKey])}
          />
        ) : null}
        {canDrawFigure ? <GhostButton label="Draw my figure" icon="pen" onPress={() => void drawAvatar()} /> : null}
        <GhostButton label="Style me" icon="sparkle" onPress={() => void styleMe()} disabled={items.length === 0} />
      </View>
    </Card>
  );

  if (wide) {
    return (
      <View style={styles.wide}>
        <Card style={styles.browseWide}>
          <Text style={styles.title}>Try on</Text>
          {browseHead}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.gridWide}>
            {cards}
            {none}
          </ScrollView>
        </Card>
        <View style={styles.centre}>{stage}</View>
        <ScrollView style={styles.sideWide} showsVerticalScrollIndicator={false}>
          {look}
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.narrow}>
      <Text style={[styles.title, styles.pad]}>Try on</Text>
      {stage}
      <View style={styles.pad}>{browseHead}</View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.strip}>
        {cards}
        {none}
      </ScrollView>
      <View style={styles.pad}>{look}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fixed: { flexGrow: 0, flexShrink: 0 },
  scroll: { flex: 1 },
  narrow: { paddingTop: 18, paddingBottom: 32, gap: 16 },
  pad: { paddingHorizontal: 20, gap: 14 },
  title: { fontFamily: type.sansSemi, fontSize: 22, color: theme.ink },
  stage: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  stageWide: { flex: 1 },
  rail: { width: 52, gap: 12, alignItems: "center" },
  wornStrip: { width: 52, gap: 8, alignItems: "center", minHeight: 40 },
  strip: { gap: 12, paddingHorizontal: 20 },
  quiet: { fontFamily: type.sans, fontSize: 13, color: theme.mute },
  look: { gap: 12 },
  lookWide: { gap: 12 },
  lookHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowText: { flex: 1, gap: 1 },
  rowName: { fontFamily: type.sansSemi, fontSize: 14, color: theme.ink },
  slotEmpty: {
    width: 48,
    height: 48 * 1.18,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(28,28,30,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  lookActions: { gap: 10, marginTop: 6 },
  renderRow: { flexDirection: "row", gap: 8 },
  drawing: { position: "absolute", top: 12, left: 0, right: 0, alignItems: "center" },
  wide: { flex: 1, flexDirection: "row", gap: 20, padding: 20 },
  browseWide: { width: 348, gap: 16, borderRadius: radius.card },
  gridWide: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 18, paddingBottom: 8 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center" },
  sideWide: { width: 320, flexGrow: 0 },
});
