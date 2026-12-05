import { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  categories,
  categoryLabel,
  categoryPlural,
  colorLabel,
  colorSwatch,
  formalityLabel,
  seasonLabel,
  seasons,
} from "../copy";
import { useStore } from "../store";
import { theme, type } from "../theme";
import type { Category, ColorName, Item, Season } from "../types";
import { Chip, GhostButton, Heading, IconButton, ItemCard, PrimaryButton, SearchField, Tabs, useWidth, Wordmark } from "../ui";

export function ClosetScreen() {
  const { items, setScreen, setWearNext, removeItem } = useStore();
  const [open, setOpen] = useState<Item | null>(null);
  const [sure, setSure] = useState(false);
  const close = () => {
    setOpen(null);
    setSure(false);
  };
  const window = useWindowDimensions();
  const [inner, onGrid] = useWidth(Math.min(window.width, 1240) - 40);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [color, setColor] = useState<ColorName | "all">("all");
  const [season, setSeason] = useState<Season | "all">("all");

  const colors = useMemo(() => {
    const found = new Set<ColorName>();
    items.forEach((item) => item.colors.forEach((entry) => found.add(entry)));
    return [...found];
  }, [items]);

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
    if (color !== "all" && !item.colors.includes(color)) return false;
    if (season !== "all" && item.season !== season) return false;
    if (!query.trim()) return true;
    const hay = [
      categoryLabel[item.category],
      ...item.colors.map((entry) => colorLabel[entry]),
      seasonLabel[item.season],
      formalityLabel[item.formality],
      item.pattern,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  });

  const columns = inner >= 900 ? 5 : inner >= 640 ? 4 : inner >= 460 ? 3 : 2;
  const tile = Math.floor((inner - 12 * (columns - 1)) / columns);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <Wordmark />
        <IconButton icon="plus" label="Add pieces" active onPress={() => setScreen("add")} />
      </View>
      <SearchField value={query} onChange={setQuery} placeholder="Search your closet" />
      <Tabs items={tabs} value={category} onChange={setCategory} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.chips}>
        {colors.map((entry) => (
          <Chip
            key={entry}
            label={colorLabel[entry]}
            dot={colorSwatch[entry]}
            active={color === entry}
            onPress={() => setColor(color === entry ? "all" : entry)}
          />
        ))}
        {seasons
          .filter((entry) => entry !== "all")
          .map((entry) => (
            <Chip
              key={entry}
              label={seasonLabel[entry]}
              active={season === entry}
              onPress={() => setSeason(season === entry ? "all" : entry)}
            />
          ))}
      </ScrollView>
      <View style={styles.sectionHead}>
        <Heading>{category === "all" ? "Your pieces" : categoryPlural[category]}</Heading>
        <Text style={styles.count}>{shown.length === 1 ? "1 piece" : `${shown.length} pieces`}</Text>
      </View>
      {shown.length === 0 ? (
        <Text style={styles.empty}>
          {items.length === 0 ? "Your closet is empty. Add an outfit photo to start." : "Nothing matches these filters."}
        </Text>
      ) : null}
      <View style={styles.grid} onLayout={onGrid}>
        {shown.map((item) => (
          <ItemCard key={item.id} item={item} width={tile} onPress={() => setOpen(item)} />
        ))}
      </View>
      <Modal visible={open != null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.veil} onPress={close} accessibilityLabel="Close">
          {open ? (
            <Pressable style={styles.sheet} onPress={() => undefined}>
              <View style={styles.sheetHead}>
                <View>
                  <Text style={styles.sheetName}>{categoryLabel[open.category]}</Text>
                  <Text style={styles.count}>
                    {[colorLabel[open.colors[0]], seasonLabel[open.season], formalityLabel[open.formality]].join(" · ")}
                  </Text>
                </View>
                <IconButton icon="close" label="Close" size={36} onPress={close} />
              </View>
              <Image source={{ uri: open.cropUri }} style={styles.sheetImage} resizeMode="contain" />
              <PrimaryButton
                label="Try it on"
                icon="user"
                onPress={() => {
                  setWearNext([open.id]);
                  close();
                  setScreen("tryon");
                }}
              />
              <GhostButton
                label={sure ? "Tap again to remove it" : "Remove from closet"}
                icon="trash"
                onPress={() => {
                  if (!sure) {
                    setSure(true);
                    return;
                  }
                  removeItem(open.id);
                  close();
                }}
              />
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fixed: { flexGrow: 0, flexShrink: 0 },
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40, gap: 16 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chips: { gap: 8, paddingRight: 8 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 4 },
  count: { fontFamily: type.sans, fontSize: 13, color: theme.mute },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 20 },
  veil: { flex: 1, backgroundColor: "rgba(28,28,30,0.35)", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { width: "100%", maxWidth: 420, backgroundColor: theme.card, borderRadius: 24, padding: 20, gap: 12 },
  sheetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  sheetName: { fontFamily: type.sansSemi, fontSize: 18, color: theme.ink },
  sheetImage: { width: "100%", height: 320, borderRadius: 16, backgroundColor: theme.tile },
  empty: { fontFamily: type.sans, fontSize: 15, color: theme.mute, paddingVertical: 24 },
});
