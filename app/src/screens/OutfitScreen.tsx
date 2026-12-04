import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { formatDay, occasions, todayISO } from "../copy";
import { useStore } from "../store";
import { theme, type } from "../theme";
import type { Item } from "../types";
import { Card, Chip, Eyebrow, GhostButton, ItemCard, PrimaryButton, Thumb } from "../ui";

export function OutfitScreen() {
  const { items, outfits, saveOutfit, setScreen, avatar, setWearNext } = useStore();
  const [picked, setPicked] = useState<string[]>([]);
  const [date, setDate] = useState(todayISO());
  const [occasion, setOccasion] = useState<string>(occasions[0]);

  const toggle = (id: string) =>
    setPicked((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));

  const find = (ids: string[]) =>
    ids.map((id) => items.find((item) => item.id === id)).filter((item): item is Item => item != null);

  const wear = (ids: string[]) => {
    setWearNext(ids);
    setScreen(avatar ? "tryon" : "avatar");
  };

  const chosen = find(picked);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Looks</Text>
      <Card style={styles.card}>
        <Eyebrow>New look</Eyebrow>
        <View style={styles.chosen}>
          {chosen.length === 0 ? <Text style={styles.quiet}>Tap pieces below to put a look together.</Text> : null}
          {chosen.map((item) => (
            <Thumb key={item.id} uri={item.thumbUri} size={64} />
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.strip}>
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              width={76}
              compact
              selected={picked.includes(item.id)}
              onPress={() => toggle(item.id)}
            />
          ))}
        </ScrollView>
        <View style={styles.fields}>
          <Text style={styles.quiet}>Worn on</Text>
          <TextInput
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={theme.mute}
            style={styles.input}
            accessibilityLabel="Date worn"
          />
        </View>
        <View style={styles.fields}>
          {occasions.map((entry) => (
            <Chip key={entry} label={entry} active={occasion === entry} onPress={() => setOccasion(entry)} />
          ))}
        </View>
        <PrimaryButton
          label="Save look"
          disabled={picked.length === 0}
          onPress={() => {
            if (!picked.length) return;
            saveOutfit({ itemIds: picked, wornDate: date, occasion });
            setPicked([]);
          }}
        />
      </Card>
      <View style={styles.sectionHead}>
        <Text style={styles.section}>Saved</Text>
        <Text style={styles.quiet}>{outfits.length === 1 ? "1 look" : `${outfits.length} looks`}</Text>
      </View>
      {outfits.length === 0 ? <Text style={styles.quiet}>Looks you save here or from Try on show up in this list.</Text> : null}
      <View style={styles.saved}>
        {outfits.map((outfit) => (
          <Card key={outfit.id} style={styles.savedCard}>
            <View style={styles.sectionHead}>
              <Text style={styles.when}>{formatDay(outfit.wornDate)}</Text>
              <Text style={styles.quiet}>{outfit.occasion}</Text>
            </View>
            <View style={styles.thumbs}>
              {find(outfit.itemIds).map((item) => (
                <Thumb key={item.id} uri={item.thumbUri} size={54} />
              ))}
            </View>
            <GhostButton label="Try it on" icon="user" onPress={() => wear(outfit.itemIds)} />
          </Card>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fixed: { flexGrow: 0, flexShrink: 0 },
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40, gap: 16, width: "100%", maxWidth: 760, alignSelf: "center" },
  title: { fontFamily: type.sansSemi, fontSize: 22, color: theme.ink },
  card: { gap: 14 },
  chosen: { flexDirection: "row", flexWrap: "wrap", gap: 8, minHeight: 76, alignItems: "center" },
  strip: { gap: 8, paddingRight: 8 },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  input: {
    height: 38,
    width: 132,
    borderRadius: 999,
    backgroundColor: theme.tile,
    paddingHorizontal: 14,
    fontFamily: type.sansMed,
    fontSize: 16,
    color: theme.ink,
  },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  section: { fontFamily: type.sansSemi, fontSize: 18, color: theme.ink },
  quiet: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
  saved: { gap: 12 },
  savedCard: { gap: 12 },
  when: { fontFamily: type.sansSemi, fontSize: 16, color: theme.ink },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
