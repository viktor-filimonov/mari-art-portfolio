import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { categoryLabel, colorLabel, formatDay, todayISO } from "../copy";
import { useStore } from "../store";
import { theme, type } from "../theme";
import { Label, TextChip, Title } from "../ui";

const occasions = ["Повседневный", "Офис", "Вечер"];

export function OutfitScreen() {
  const { items, outfits, saveOutfit, setScreen, adapter } = useStore();
  const [picked, setPicked] = useState<string[]>([]);
  const [date, setDate] = useState(todayISO());
  const [occasion, setOccasion] = useState("Повседневный");
  const [hint, setHint] = useState("");

  const toggle = async (id: string) => {
    const item = items.find((entry) => entry.id === id);
    if (!item) return;
    if (picked.includes(id)) {
      setPicked(picked.filter((entry) => entry !== id));
      return;
    }
    const dupes = await adapter.duplicates(item, items.filter((entry) => entry.id !== id && picked.includes(entry.id) === false && items.some((saved) => saved.id === entry.id)));
    const others = items.filter((entry) => entry.id !== id);
    const match = await adapter.duplicates(item, others);
    setHint(match.length ? "Похоже на уже сохранённое" : "");
    setPicked([...picked, id]);
    void dupes;
  };

  const chosen = picked.map((id) => items.find((item) => item.id === id)).filter((item) => item != null);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable onPress={() => setScreen("closet")}>
        <Label>Назад</Label>
      </Pressable>
      <Title>Образ</Title>
      <View style={styles.canvas}>
        {chosen.length === 0 ? <Text style={styles.quiet}>Соберите из шкафа.</Text> : null}
        {chosen.map((item) => (
          <Image key={item.id} source={{ uri: item.cropUri }} style={styles.piece} resizeMode="contain" />
        ))}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {items.map((item) => (
          <Pressable key={item.id} onPress={() => void toggle(item.id)}>
            <Image
              source={{ uri: item.thumbUri }}
              style={[styles.thumb, picked.includes(item.id) ? styles.thumbOn : null]}
              resizeMode="contain"
            />
          </Pressable>
        ))}
      </ScrollView>
      <TextInput value={date} onChangeText={setDate} style={styles.input} />
      <View style={styles.row}>
        {occasions.map((entry) => (
          <TextChip key={entry} label={entry} active={occasion === entry} onPress={() => setOccasion(entry)} />
        ))}
      </View>
      <Pressable
        style={styles.bar}
        onPress={() => {
          if (!picked.length) return;
          saveOutfit({ itemIds: picked, wornDate: date, occasion });
          setPicked([]);
          setHint("");
        }}
      >
        <Text style={styles.barText}>Сохранить образ</Text>
      </Pressable>
      <Label>Носили</Label>
      {outfits.length === 0 ? <Text style={styles.quiet}>Пока ни одного.</Text> : null}
      {outfits.map((outfit) => (
        <View key={outfit.id} style={styles.worn}>
          <Text style={styles.when}>
            {formatDay(outfit.wornDate)}
            {outfit.occasion ? `  ·  ${outfit.occasion}` : ""}
          </Text>
          <View style={styles.row}>
            {outfit.itemIds.map((id) => {
              const item = items.find((entry) => entry.id === id);
              if (!item) return null;
              return (
                <Text key={id} style={styles.quiet}>
                  {categoryLabel[item.category]} {colorLabel[item.colors[0]]}
                </Text>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  content: { padding: 28, paddingBottom: 120, gap: 14 },
  canvas: {
    minHeight: 220,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: theme.rule,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingVertical: 12,
    alignItems: "flex-end",
  },
  piece: { width: 90, height: 140, backgroundColor: theme.paper },
  thumb: { width: 56, height: 72, backgroundColor: theme.paper, marginRight: 8 },
  thumbOn: { borderBottomWidth: 1, borderBottomColor: theme.oxblood },
  strip: { paddingVertical: 4 },
  input: {
    fontFamily: type.sans,
    fontSize: 16,
    color: theme.ink,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.rule,
    paddingVertical: 8,
  },
  row: { flexDirection: "row", flexWrap: "wrap" },
  bar: { backgroundColor: theme.ink, alignItems: "center", paddingVertical: 16 },
  barText: {
    color: "#F3EEE6",
    fontFamily: type.sansMed,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    fontSize: 13,
  },
  quiet: { fontFamily: type.sans, color: theme.mute, fontSize: 14 },
  hint: { fontFamily: type.sans, color: theme.oxblood, fontSize: 13 },
  worn: { gap: 4, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.rule },
  when: { fontFamily: type.serif, fontSize: 22, color: theme.ink },
});
