import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { categoryLabel } from "../copy";
import { useStore } from "../store";
import { theme, type } from "../theme";
import type { Weather } from "../types";
import { loadWeather } from "../weather";
import { Label, TextChip, Title } from "../ui";

const occasions = ["Повседневный", "Офис", "Вечер"];

export function DayScreen() {
  const { items, adapter } = useStore();
  const [occasion, setOccasion] = useState("Повседневный");
  const [weather, setWeather] = useState<Weather>({ tempC: 28, label: "ясно", live: false });
  const [ids, setIds] = useState<string[]>([]);
  const [note, setNote] = useState("");

  useEffect(() => {
    void loadWeather().then(setWeather);
  }, []);

  useEffect(() => {
    void adapter.suggest({ items, weather, occasion }).then((result) => {
      setIds(result.itemIds);
      setNote(result.note);
    });
  }, [adapter, items, occasion, weather]);

  const chosen = ids.map((id) => items.find((item) => item.id === id)).filter((item) => item != null);

  return (
    <View style={styles.screen}>
      <Label>День</Label>
      <Title>На сегодня</Title>
      <Text style={styles.weather}>
        {weather.tempC}° · {weather.label}
      </Text>
      <View style={styles.row}>
        {occasions.map((entry) => (
          <TextChip key={entry} label={entry} active={occasion === entry} onPress={() => setOccasion(entry)} />
        ))}
      </View>
      {chosen.length === 0 ? <Text style={styles.note}>Не из чего собрать</Text> : null}
      <View style={styles.stack}>
        {chosen.map((item) => (
          <View key={item.id} style={styles.card}>
            <Image source={{ uri: item.cropUri }} style={styles.image} resizeMode="contain" />
            <Text style={styles.caption}>{categoryLabel[item.category]}</Text>
          </View>
        ))}
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.bg,
    paddingHorizontal: 28,
    paddingTop: 28,
    paddingBottom: 96,
    gap: 10,
  },
  weather: { fontFamily: type.sans, fontSize: 15, color: theme.mute },
  row: { flexDirection: "row" },
  stack: { flexDirection: "row", gap: 10, marginTop: 12 },
  card: { flex: 1, gap: 6 },
  image: { width: "100%", height: 220, backgroundColor: theme.paper },
  caption: {
    fontFamily: type.sansMed,
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: theme.ink,
  },
  note: { fontFamily: type.serif, fontSize: 26, color: theme.ink, marginTop: 8 },
});
