import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { Icon, type IconName } from "../icons";
import { lookKey } from "../looks";
import { useStore } from "../store";
import { radius, shadow, theme, type } from "../theme";
import type { Category, Item } from "../types";
import { LookPreview } from "./LookPreview";

/**
 * Dress Me: the closet as rows that swipe sideways, tops over bottoms over shoes. The piece in
 * the middle of each row is the one chosen; together they are the look, put on the figure.
 */

type RowSpec = { key: string; holds: Category[] };
const SEPARATES: RowSpec[] = [
  { key: "top", holds: ["outerwear", "top"] },
  { key: "bottom", holds: ["bottom"] },
  { key: "shoes", holds: ["shoes"] },
];
const DRESS: RowSpec[] = [
  { key: "dress", holds: ["dress"] },
  { key: "shoes", holds: ["shoes"] },
];
const BAG: RowSpec = { key: "bag", holds: ["bag", "accessory"] };

const snapRow = { scrollSnapType: "x mandatory" } as object;
const snapItem = { scrollSnapAlign: "center" } as object;

function Row({
  items,
  width,
  height,
  itemWidth,
  index,
  onIndex,
  shuffled,
}: {
  items: Item[];
  width: number;
  height: number;
  itemWidth: number;
  index: number;
  onIndex: (index: number) => void;
  shuffled: number;
}) {
  const ref = useRef<{ scrollTo: (to: { x: number; animated?: boolean }) => void } | null>(null);
  const at = useRef(index);
  // Scroll to the chosen piece when it is set from outside (first show, shuffle).
  useEffect(() => {
    at.current = index;
    ref.current?.scrollTo({ x: index * itemWidth, animated: shuffled > 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shuffled, itemWidth]);
  const side = Math.max(0, (width - itemWidth) / 2);
  return (
    <ScrollView
      ref={ref as never}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.row, { width, height }, snapRow]}
      contentContainerStyle={{ paddingHorizontal: side }}
      scrollEventThrottle={32}
      onScroll={(event) => {
        const next = Math.max(0, Math.min(items.length - 1, Math.round(event.nativeEvent.contentOffset.x / itemWidth)));
        if (next !== at.current) {
          at.current = next;
          onIndex(next);
        }
      }}
    >
      {items.map((item, i) => (
        <Pressable
          key={item.id}
          onPress={() => ref.current?.scrollTo({ x: i * itemWidth, animated: true })}
          style={[{ width: itemWidth, height }, styles.cell, snapItem]}
          accessibilityLabel={i === index ? "Chosen" : "Choose this piece"}
        >
          <Image source={{ uri: item.cropUri }} resizeMode="contain" style={styles.piece} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function DressMe({ wide, onToCanvas }: { wide: boolean; onToCanvas: (worn: Item[]) => void }) {
  const { items, avatar, looks, setScreen } = useStore();
  const [dress, setDress] = useState(false);
  // On a phone three rows fit large; the bag row is one tap away.
  const [bag, setBag] = useState(wide);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const onArea = (event: LayoutChangeEvent) => setArea({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height });

  const rows = useMemo(
    () =>
      [...(dress ? DRESS : SEPARATES), ...(bag ? [BAG] : [])]
        .map((spec) => ({ ...spec, items: items.filter((item) => spec.holds.includes(item.category)) }))
        .filter((row) => row.items.length > 0),
    [items, dress, bag],
  );
  // The chosen piece in each row, by row key; a row starts on its middle piece.
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [shuffled, setShuffled] = useState(0);
  const indexOf = (row: (typeof rows)[number]) => Math.min(chosen[row.key] ?? Math.floor((row.items.length - 1) / 2), row.items.length - 1);
  const worn = rows.map((row) => row.items[indexOf(row)]).filter(Boolean);
  const shuffle = () => {
    setChosen(Object.fromEntries(rows.map((row) => [row.key, Math.floor(Math.random() * row.items.length)])));
    setShuffled((n) => n + 1);
  };
  const [sheet, setSheet] = useState(false);
  const ready = Boolean(worn.length && looks[lookKey(avatar ?? null, worn)]);

  if (!items.length) {
    return (
      <View style={styles.empty}>
        <Pressable onPress={() => setScreen("add")} style={styles.emptyRing} accessibilityLabel="Add pieces">
          <View style={styles.emptyDot}>
            <Icon name="plus" size={30} color={theme.onInk} />
          </View>
        </Pressable>
        <Text style={styles.emptyTitle}>No pieces in your closet yet.</Text>
        <Text style={styles.emptyText}>Add pieces to start dressing.</Text>
      </View>
    );
  }

  const barH = wide ? 0 : 76;
  const modeH = 52;
  const rowW = area.w;
  const rowH = rows.length ? Math.max(110, (area.h - modeH - barH - 8) / rows.length) : 0;
  const itemWidth = Math.min(wide ? 300 : rowW * 0.52, rowH * 0.95);

  const chip = (label: string, on: boolean, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} style={[styles.mode, on ? styles.modeOn : null]} accessibilityRole="button">
      <Text style={[styles.modeText, on ? styles.modeTextOn : null]}>{label}</Text>
    </Pressable>
  );
  const action = (icon: IconName, label: string, onPress: () => void, primary = false) => (
    <Pressable
      key={label}
      onPress={onPress}
      style={[styles.action, primary ? styles.actionMain : null]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name={icon} size={19} color={primary ? theme.onInk : theme.ink} />
      <Text style={[styles.actionText, primary ? styles.actionTextMain : null]}>{label}</Text>
      {primary && ready ? <View style={styles.readyDot} /> : null}
    </Pressable>
  );

  const stage = (
    <View style={styles.stage} onLayout={onArea}>
      <View style={[styles.modes, { height: modeH }]}>
        {chip("Separates", !dress, () => setDress(false))}
        {chip("Dress", dress, () => setDress(true))}
        <View style={styles.modeRule} />
        {chip("Bag", bag, () => setBag(!bag))}
        {wide ? (
          <View style={styles.modesEnd}>
            {action("sparkle", "Shuffle", shuffle)}
            {action("board", "To canvas", () => onToCanvas(worn))}
          </View>
        ) : null}
      </View>
      {rowW > 0
        ? rows.map((row) => (
            <Row
              key={`${row.key}-${dress}`}
              items={row.items}
              width={rowW}
              height={rowH}
              itemWidth={itemWidth}
              index={indexOf(row)}
              shuffled={shuffled}
              onIndex={(index) => setChosen((current) => ({ ...current, [row.key]: index }))}
            />
          ))
        : null}
      {!wide ? (
        <View style={styles.bar}>
          {action("sparkle", "Shuffle", shuffle)}
          {action("board", "Canvas", () => onToCanvas(worn))}
          {action("user", "Try on", () => setSheet(true), true)}
        </View>
      ) : null}
    </View>
  );

  if (wide) {
    return (
      <View style={styles.wide}>
        <View style={styles.wideStage}>{stage}</View>
        <ScrollView style={styles.side} showsVerticalScrollIndicator={false}>
          <LookPreview worn={worn} name="Dress me" watching figureHeight={Math.min(340, Math.max(220, area.h - 300))} />
        </ScrollView>
      </View>
    );
  }

  return (
    <>
      {stage}
      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <Pressable style={styles.veil} onPress={() => setSheet(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <View style={styles.grabber} />
            <LookPreview worn={worn} name="Dress me" watching={sheet} figureHeight={360} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: "#FFFFFF", overflow: "hidden" },
  wide: { flex: 1, flexDirection: "row", gap: 18, padding: 20 },
  wideStage: { flex: 1, borderRadius: radius.card, overflow: "hidden", boxShadow: shadow.card },
  side: { width: 300, flexGrow: 0, backgroundColor: theme.card, borderRadius: radius.card, boxShadow: shadow.card },
  row: { flexGrow: 0 },
  cell: { alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 10 },
  piece: { width: "100%", height: "100%" },

  modes: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16 },
  modesEnd: { marginLeft: "auto", flexDirection: "row", gap: 6 },
  modeRule: { width: 1, height: 18, backgroundColor: theme.line, marginHorizontal: 4 },
  mode: { height: 30, paddingHorizontal: 13, borderRadius: radius.pill, justifyContent: "center", borderWidth: 1, borderColor: theme.line },
  modeOn: { backgroundColor: theme.ink, borderColor: theme.ink },
  modeText: { fontFamily: type.sansMed, fontSize: 12, color: theme.ink },
  modeTextOn: { color: theme.onInk },

  bar: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 14,
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 5,
    borderRadius: radius.pill,
    backgroundColor: theme.card,
    boxShadow: "0 10px 30px rgba(28,28,30,0.14)",
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    flexGrow: 1,
  },
  actionMain: { backgroundColor: theme.ink, flexGrow: 1.4 },
  actionText: { fontFamily: type.sansMed, fontSize: 13, color: theme.ink },
  actionTextMain: { fontFamily: type.sansSemi, color: theme.onInk },
  readyDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#7BC67E" },

  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 32 },
  emptyRing: {
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: "rgba(28,28,30,0.05)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyDot: { width: 80, height: 80, borderRadius: 40, backgroundColor: theme.ink, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontFamily: type.sansMed, fontSize: 15, color: theme.ink },
  emptyText: { fontFamily: type.sans, fontSize: 14, color: theme.mute },

  veil: { flex: 1, backgroundColor: "rgba(28,28,30,0.35)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingBottom: 18,
    maxHeight: "92%",
  },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(28,28,30,0.15)" },
});
