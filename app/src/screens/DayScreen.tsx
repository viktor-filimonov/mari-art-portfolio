import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { occasions, todayISO } from "../copy";
import { Icon } from "../icons";
import { useStore } from "../store";
import { theme, type } from "../theme";
import type { Item, Weather } from "../types";
import { loadWeather } from "../weather";
import { Card, Chip, GhostButton, ItemCard, PrimaryButton, useWidth } from "../ui";

export function DayScreen() {
  const { items, adapter, avatar, setScreen, setWearNext, saveOutfit } = useStore();
  const window = useWindowDimensions();
  const [inner, onGrid] = useWidth(Math.min(window.width, 760) - 40);
  const [occasion, setOccasion] = useState<string>(occasions[0]);
  const [weather, setWeather] = useState<Weather>({ tempC: 28, label: "clear", live: false });
  const [ids, setIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void loadWeather().then(setWeather);
  }, []);

  useEffect(() => {
    void adapter.suggest({ items, weather, occasion }).then((result) => {
      setIds(result.itemIds);
      setNote(result.note);
      setSaved(false);
    });
  }, [adapter, items, occasion, weather]);

  const chosen = ids.map((id) => items.find((item) => item.id === id)).filter((item): item is Item => item != null);
  const columns = Math.max(2, Math.min(4, chosen.length));
  const tile = Math.floor((inner - 12 * (columns - 1)) / columns);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Today</Text>
      <Card style={styles.weather}>
        <View style={styles.sun}>
          <Icon name="sun" size={24} />
        </View>
        <View style={styles.weatherText}>
          <Text style={styles.temp}>{weather.tempC}°</Text>
          <Text style={styles.quiet}>
            {weather.label}
            {weather.live ? " · Dubai" : " · sample weather"}
          </Text>
        </View>
      </Card>
      <View style={styles.row}>
        {occasions.map((entry) => (
          <Chip key={entry} label={entry} active={occasion === entry} onPress={() => setOccasion(entry)} />
        ))}
      </View>
      <Text style={styles.section}>Wear this</Text>
      {chosen.length === 0 ? (
        <Text style={styles.quiet}>Add a few pieces to your closet and a look for the day shows up here.</Text>
      ) : null}
      <View style={styles.grid} onLayout={onGrid}>
        {chosen.map((item) => (
          <ItemCard key={item.id} item={item} width={tile} />
        ))}
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {chosen.length ? (
        <View style={styles.actions}>
          <PrimaryButton
            label="Try it on"
            icon="chevron"
            onPress={() => {
              setWearNext(ids);
              setScreen(avatar ? "tryon" : "avatar");
            }}
          />
          <GhostButton
            label={saved ? "Saved to Looks" : "Save as today's look"}
            icon={saved ? "check" : "bookmark"}
            disabled={saved}
            onPress={() => {
              saveOutfit({ itemIds: ids, wornDate: todayISO(), occasion });
              setSaved(true);
            }}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40, gap: 16, width: "100%", maxWidth: 760, alignSelf: "center" },
  title: { fontFamily: type.sansSemi, fontSize: 22, color: theme.ink },
  weather: { flexDirection: "row", alignItems: "center", gap: 16 },
  sun: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.tile,
    alignItems: "center",
    justifyContent: "center",
  },
  weatherText: { gap: 2 },
  temp: { fontFamily: type.sansSemi, fontSize: 28, color: theme.ink },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  section: { fontFamily: type.sansSemi, fontSize: 18, color: theme.ink, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 18 },
  quiet: { fontFamily: type.sans, fontSize: 14, color: theme.mute },
  note: { fontFamily: type.serif, fontSize: 24, lineHeight: 28, color: theme.ink },
  actions: { gap: 10, marginTop: 4 },
});
