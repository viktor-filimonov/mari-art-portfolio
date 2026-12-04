import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { categories, categoryLabel, categoryPlural, colorLabel, todayISO } from "../copy";
import { Icon, type IconName } from "../icons";
import { Podium } from "../Podium";
import { useStore } from "../store";
import { radius, theme, type } from "../theme";
import type { Category, Item } from "../types";
import { Card, Chip, Eyebrow, GhostButton, IconButton, ItemCard, PrimaryButton, SearchField, Tabs, Thumb, Working } from "../ui";
import { renderLook, serverAvailable } from "../vision";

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

export function TryOnScreen() {
  const { items, avatar, adapter, saveOutfit, setScreen, wearNext, setWearNext, drawAvatar, showDrawnFigure, busy, progress } =
    useStore();
  const { width, height } = useWindowDimensions();
  const wide = width >= 980;
  const [category, setCategory] = useState<Category | "all">("all");
  const [query, setQuery] = useState("");
  const [worn, setWorn] = useState<Item[]>([]);
  const [saved, setSaved] = useState(false);
  // A generated picture of the figure in the current look, and whether it is on show.
  const [rendered, setRendered] = useState<{ key: string; uri: string } | null>(null);
  const [showRender, setShowRender] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [renderNote, setRenderNote] = useState("");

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
  const lookKey = `${avatar?.cutoutUri.length ?? 0}:${worn.map((item) => item.id).sort().join("+")}`;
  const renderedNow = rendered && rendered.key === lookKey && showRender ? rendered.uri : undefined;
  const dress = worn.find((item) => item.category === "dress");
  const upper = dress ?? worn.find((item) => item.category === "top" || item.category === "outerwear");
  const lower = dress ? undefined : worn.find((item) => item.category === "bottom");
  const canRender = serverAvailable() && Boolean(avatar) && Boolean(upper) && !busy;
  const canDrawFigure = serverAvailable() && Boolean(avatar) && !avatar?.drawn && !busy;
  const canSwitchFigure = Boolean(avatar?.drawnUri && avatar?.photoUri);
  const pieceName = (item: Item) => `${colorLabel[item.colors[0]]} ${item.kind ?? categoryLabel[item.category]}`.toLowerCase();

  const render = async () => {
    if (!avatar || !upper || rendering) return;
    setRendering(true);
    setRenderNote("");
    const key = lookKey;
    const uri = await renderLook(
      avatar.cutoutUri,
      { uri: upper.cropUri, name: pieceName(upper) },
      lower ? { uri: lower.cropUri, name: pieceName(lower) } : undefined,
      avatar.drawn ? "illustrated" : "photo",
    );
    setRendering(false);
    if (uri) {
      setRendered({ key, uri });
      setShowRender(true);
    } else {
      setRenderNote("Could not draw this look right now. The collage stays.");
    }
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
        {canRender ? (
          <IconButton icon="image" label="Draw me in this look" onPress={() => void render()} disabled={rendering} />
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
      <Podium avatar={avatar} worn={renderedNow ? [] : worn} previewUri={renderedNow} height={figureHeight} />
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
      {rendering ? <Working label="Drawing you in this look, about a minute" /> : null}
      {busy && progress ? <Working label={progress} /> : null}
      {canSwitchFigure ? (
        <View style={styles.renderRow}>
          <Chip label="Drawn figure" active={Boolean(avatar?.drawn)} onPress={() => showDrawnFigure(true)} />
          <Chip label="Photo figure" active={!avatar?.drawn} onPress={() => showDrawnFigure(false)} />
        </View>
      ) : null}
      {renderNote ? <Text style={styles.quiet}>{renderNote}</Text> : null}
      {rendered && rendered.key === lookKey ? (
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
        {canRender ? (
          <GhostButton
            label={rendering ? "Drawing…" : "Draw me in this look"}
            icon="image"
            onPress={() => void render()}
            disabled={rendering}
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
  wide: { flex: 1, flexDirection: "row", gap: 20, padding: 20 },
  browseWide: { width: 348, gap: 16, borderRadius: radius.card },
  gridWide: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 18, paddingBottom: 8 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center" },
  sideWide: { width: 320, flexGrow: 0 },
});
