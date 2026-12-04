import { useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { categoryLabel, colorLabel, todayISO } from "../copy";
import { Podium } from "../Podium";
import { useStore } from "../store";
import { theme, type } from "../theme";
import type { Item } from "../types";

type Rail = "person" | "top" | "skirt" | "shoes" | "bag";

const rails: { id: Rail; label: string }[] = [
  { id: "person", label: "Figure" },
  { id: "top", label: "Tops" },
  { id: "skirt", label: "Bottoms and dresses" },
  { id: "shoes", label: "Shoes" },
  { id: "bag", label: "Bags" },
];

function matches(item: Item, rail: Rail, query: string): boolean {
  if (rail === "person") return false;
  if (rail === "top" && item.category !== "top" && item.category !== "outerwear") return false;
  if (rail === "skirt" && item.category !== "bottom" && item.category !== "dress") return false;
  if (rail === "shoes" && item.category !== "shoes") return false;
  if (rail === "bag" && item.category !== "bag" && item.category !== "accessory") return false;
  if (!query.trim()) return true;
  const hay = `${categoryLabel[item.category]} ${item.colors.map((color) => colorLabel[color]).join(" ")}`.toLowerCase();
  return hay.includes(query.trim().toLowerCase());
}

export function TryOnScreen() {
  const { items, avatar, adapter, saveOutfit, setScreen } = useStore();
  const { width } = useWindowDimensions();
  const wide = width >= 960;
  const [rail, setRail] = useState<Rail>("top");
  const [query, setQuery] = useState("");
  const [worn, setWorn] = useState<Item[]>([]);
  const [drag, setDrag] = useState<{ item: Item; x: number; y: number } | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const thumbs = items.filter((item) => matches(item, rail, query));

  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);

  const drop = async (item: Item, x: number, y: number) => {
    if (!avatar) return;
    // A tap puts the piece on (or takes it off); a drag must end on the figure.
    const tapped = origin != null && Math.abs(x - origin.x) < 8 && Math.abs(y - origin.y) < 8;
    const inside = box != null && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    if (!tapped && !inside) return;
    if (tapped && worn.some((entry) => entry.id === item.id)) {
      setWorn((current) => current.filter((entry) => entry.id !== item.id));
      return;
    }
    const result = await adapter.tryOn({ avatarUri: avatar.cutoutUri, item });
    setWorn((current) => {
      const without = current.filter((entry) => {
        if (item.category === "dress") return entry.category !== "top" && entry.category !== "bottom" && entry.category !== "dress";
        if (item.category === "top" || item.category === "outerwear") return entry.category !== item.category && entry.category !== "dress";
        return entry.category !== item.category;
      });
      return [...without, item];
    });
    void result;
  };

  const clear = () => setWorn([]);
  const save = () => {
    if (!avatar || worn.length === 0) return;
    saveOutfit({
      itemIds: worn.map((item) => item.id),
      wornDate: todayISO(),
      occasion: "Try-on",
      photoUri: avatar.cutoutUri,
      avatarId: avatar.id,
    });
    setScreen("closet");
  };

  const railView = (
    <View style={wide ? styles.rail : styles.railNarrow}>
      {rails.map((entry) => {
        const active = rail === entry.id;
        return (
          <Pressable
            key={entry.id}
            accessibilityLabel={entry.label}
            onPress={() => setRail(entry.id)}
            style={[styles.railHit, active ? styles.railOn : null]}
          >
            <RailMark id={entry.id} active={active} />
          </Pressable>
        );
      })}
    </View>
  );

  const thumbView = (
    <View style={wide ? styles.thumbs : styles.thumbsNarrow}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search"
        placeholderTextColor={theme.mute}
        style={styles.search}
      />
      <ScrollView
        horizontal={!wide}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={wide ? styles.thumbCol : styles.thumbRow}
      >
        {thumbs.map((item) => (
          <View
            key={item.id}
            style={styles.thumb}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(event) => {
              setOrigin({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
              setDrag({ item, x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
            }}
            onResponderMove={(event) =>
              setDrag({ item, x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })
            }
            onResponderRelease={(event) => {
              void drop(item, event.nativeEvent.pageX, event.nativeEvent.pageY);
              setDrag(null);
            }}
            onResponderTerminate={() => setDrag(null)}
          >
            <Image source={{ uri: item.thumbUri }} style={styles.thumbImage} resizeMode="contain" />
          </View>
        ))}
      </ScrollView>
    </View>
  );

  const look = (
    <View style={[styles.look, wide ? null : styles.lookNarrow]}>
      <View style={styles.lookHead}>
        <Text style={styles.lookTitle}>Your look</Text>
        <Pressable onPress={clear}>
          <Text style={styles.cancel}>Clear</Text>
        </Pressable>
      </View>
      {worn.length === 0 ? <Text style={styles.empty}>Tap a piece, or drag it onto the figure.</Text> : null}
      {worn.map((item) => (
        <View key={item.id} style={styles.row}>
          <Image source={{ uri: item.thumbUri }} style={styles.rowThumb} resizeMode="contain" />
          <View style={styles.rowText}>
            <Text style={styles.rowName}>{categoryLabel[item.category]}</Text>
            <Text style={styles.rowMeta}>{colorLabel[item.colors[0]]}</Text>
          </View>
          <Pressable onPress={() => setWorn((current) => current.filter((entry) => entry.id !== item.id))}>
            <Text style={styles.cancel}>remove</Text>
          </Pressable>
        </View>
      ))}
      <Pressable style={styles.save} onPress={save}>
        <Text style={styles.saveText}>Save look</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.screen}>
      <Pressable onPress={() => setScreen("closet")} style={styles.back} hitSlop={10}>
        <Text style={styles.cancel}>Back</Text>
      </Pressable>
      <Pressable onPress={() => setScreen("avatar")} style={styles.change}>
        <Text style={styles.cancel}>New photo</Text>
      </Pressable>
      {wide ? (
        <View style={styles.wide}>
          {railView}
          <View style={styles.stage}>
            <Podium avatar={avatar} worn={worn} onMeasure={setBox} />
          </View>
          {thumbView}
          {look}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.narrow}>
          <View style={styles.narrowStage}>
            {railView}
            <Podium avatar={avatar} worn={worn} onMeasure={setBox} />
          </View>
          {thumbView}
          {look}
        </ScrollView>
      )}
      {drag ? (
        <View pointerEvents="none" style={[styles.ghost, { left: drag.x - 28, top: drag.y - 36 }]}>
          <Image source={{ uri: drag.item.thumbUri }} style={styles.ghostImage} resizeMode="contain" />
        </View>
      ) : null}
    </View>
  );
}

function RailMark({ id, active }: { id: Rail; active: boolean }) {
  const color = active ? theme.ink : theme.mute;
  if (id === "person") {
    return (
      <View style={styles.mark}>
        <View style={[styles.head, { borderColor: color }]} />
        <View style={[styles.torso, { borderColor: color }]} />
      </View>
    );
  }
  if (id === "top") return <View style={[styles.shirt, { borderColor: color }]} />;
  if (id === "skirt") return <View style={[styles.skirt, { borderTopColor: color }]} />;
  if (id === "shoes") {
    return (
      <View style={styles.mark}>
        <View style={[styles.shoe, { backgroundColor: color }]} />
        <View style={[styles.shoe, { backgroundColor: color, marginLeft: 6 }]} />
      </View>
    );
  }
  return (
    <View style={styles.mark}>
      <View style={[styles.handle, { borderColor: color }]} />
      <View style={[styles.bag, { borderColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.studio },
  back: { position: "absolute", top: 18, left: 22, zIndex: 5 },
  change: { position: "absolute", top: 18, right: 22, zIndex: 5 },
  wide: { flex: 1, flexDirection: "row", alignItems: "stretch", paddingTop: 48, paddingRight: 22, paddingBottom: 22 },
  narrow: { paddingTop: 48, paddingBottom: 28, gap: 12 },
  narrowStage: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center" },
  rail: { width: 64, alignItems: "center", justifyContent: "center", gap: 12 },
  railNarrow: { width: 56, alignItems: "center", justifyContent: "center", gap: 10 },
  railHit: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  railOn: { backgroundColor: "#E7E2DA" },
  stage: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  thumbs: { width: 108, paddingTop: 36 },
  thumbsNarrow: { paddingHorizontal: 22 },
  search: {
    fontFamily: type.sans,
    fontSize: 13,
    color: theme.ink,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.rule,
    paddingVertical: 6,
    marginBottom: 10,
  },
  thumbCol: { gap: 8 },
  thumbRow: { gap: 8 },
  thumb: {
    width: 72,
    height: 88,
    backgroundColor: theme.white,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImage: { width: 60, height: 74 },
  look: {
    width: 300,
    backgroundColor: theme.white,
    borderRadius: 18,
    padding: 18,
    marginTop: 28,
    marginBottom: 8,
  },
  lookNarrow: { width: "auto", marginHorizontal: 22, marginTop: 12 },
  lookHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  lookTitle: { fontFamily: type.serif, fontSize: 28, color: theme.ink },
  cancel: { fontFamily: type.sans, fontSize: 13, color: theme.mute },
  empty: { fontFamily: type.sans, color: theme.mute, marginTop: 18, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  rowThumb: { width: 44, height: 52, backgroundColor: theme.paper },
  rowText: { flex: 1 },
  rowName: { fontFamily: type.sansMed, fontSize: 14, color: theme.ink },
  rowMeta: { fontFamily: type.sans, fontSize: 12, color: theme.mute },
  save: { marginTop: 14, backgroundColor: theme.ink, alignItems: "center", paddingVertical: 14, borderRadius: 8 },
  saveText: {
    color: "#F7F5F2",
    fontFamily: type.sansMed,
    letterSpacing: 0.4,
    fontSize: 14,
  },
  ghost: { position: "absolute", zIndex: 30, width: 56, height: 72 },
  ghostImage: { width: 56, height: 72 },
  mark: { alignItems: "center" },
  head: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.4 },
  torso: { width: 12, height: 8, borderWidth: 1.4, borderTopWidth: 0, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, marginTop: 1 },
  shirt: { width: 16, height: 12, borderWidth: 1.4, borderRadius: 2 },
  skirt: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 12,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
  shoe: { width: 12, height: 4, borderRadius: 2, marginTop: 2 },
  handle: { width: 8, height: 4, borderWidth: 1.4, borderBottomWidth: 0, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  bag: { width: 14, height: 10, borderWidth: 1.4, borderRadius: 2 },
});
