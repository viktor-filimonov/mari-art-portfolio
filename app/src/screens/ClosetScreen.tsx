import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import {
  categories,
  categoryLabel,
  colorLabel,
  formalityLabel,
  formalities,
  seasonLabel,
  seasons,
} from "../copy";
import { useStore } from "../store";
import { theme, type } from "../theme";
import type { Category, ColorName, Formality, Item, Season } from "../types";
import { Label, TextChip, Title } from "../ui";

export function ClosetScreen() {
  const { items, setScreen } = useStore();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [color, setColor] = useState<ColorName | "all">("all");
  const [season, setSeason] = useState<Season | "all">("all");
  const [formality, setFormality] = useState<Formality | "all">("all");
  const colors = useMemo(() => {
    const found = new Set<ColorName>();
    items.forEach((item) => item.colors.forEach((entry) => found.add(entry)));
    return [...found];
  }, [items]);
  const shown = items.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (color !== "all" && !item.colors.includes(color)) return false;
    if (season !== "all" && item.season !== season) return false;
    if (formality !== "all" && item.formality !== formality) return false;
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
  const tile = Math.max(150, Math.min(280, (width - 56 - 24) / 3));

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <View>
          <Label>Closet</Label>
          <Title>Wardrobe</Title>
        </View>
        <View style={styles.links}>
          <Pressable onPress={() => setScreen("add")}>
            <Text style={styles.link}>Add</Text>
          </Pressable>
          <Pressable onPress={() => setScreen("outfit")}>
            <Text style={styles.link}>Build a look</Text>
          </Pressable>
        </View>
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search"
        placeholderTextColor={theme.mute}
        style={styles.search}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <TextChip label="All" active={category === "all"} onPress={() => setCategory("all")} />
        {categories.map((entry) => (
          <TextChip
            key={entry}
            label={categoryLabel[entry]}
            active={category === entry}
            onPress={() => setCategory(entry)}
          />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <TextChip label="Colour" active={color === "all"} onPress={() => setColor("all")} />
        {colors.map((entry) => (
          <TextChip key={entry} label={colorLabel[entry]} active={color === entry} onPress={() => setColor(entry)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <TextChip label="Season" active={season === "all"} onPress={() => setSeason("all")} />
        {seasons.filter((entry) => entry !== "all").map((entry) => (
          <TextChip
            key={entry}
            label={seasonLabel[entry]}
            active={season === entry}
            onPress={() => setSeason(entry)}
          />
        ))}
        {formalities.map((entry) => (
          <TextChip
            key={entry}
            label={formalityLabel[entry]}
            active={formality === entry}
            onPress={() => setFormality(entry)}
          />
        ))}
      </ScrollView>
      {shown.length === 0 ? <Text style={styles.empty}>Nothing here yet</Text> : null}
      <View style={styles.grid}>
        {shown.map((item, index) => (
          <Tile key={item.id} item={item} featured={index === 0} width={index === 0 ? Math.min(width - 56, tile * 2 + 12) : tile} />
        ))}
      </View>
    </ScrollView>
  );
}

function Tile({ item, featured, width }: { item: Item; featured: boolean; width: number }) {
  const height = featured ? Math.min(width * 0.62, 440) : width * 1.2;
  return (
    <View style={{ width }}>
      <View style={[styles.photo, { height }]}>
        <Image source={{ uri: item.thumbUri }} style={styles.fill} resizeMode="contain" />
      </View>
      <Text style={styles.caption}>{categoryLabel[item.category]}</Text>
      <Text style={styles.sub}>{colorLabel[item.colors[0]]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  content: { paddingHorizontal: 28, paddingTop: 24, paddingBottom: 110, gap: 8 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  links: { gap: 8, alignItems: "flex-end" },
  link: { fontFamily: type.sans, fontSize: 14, color: theme.ink },
  search: {
    fontFamily: type.sans,
    fontSize: 16,
    color: theme.ink,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.rule,
    paddingVertical: 8,
    marginTop: 8,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  photo: { backgroundColor: theme.paper, borderRadius: 2 },
  fill: { width: "100%", height: "100%" },
  caption: {
    marginTop: 8,
    fontFamily: type.sansMed,
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: theme.ink,
  },
  sub: { fontFamily: type.sans, fontSize: 13, color: theme.mute, marginTop: 2 },
  empty: { fontFamily: type.serif, fontSize: 28, color: theme.ink, marginTop: 24 },
});
