import { CormorantGaramond_500Medium } from "@expo-google-fonts/cormorant-garamond/500Medium";
import { CormorantGaramond_600SemiBold } from "@expo-google-fonts/cormorant-garamond/600SemiBold";
import { Manrope_400Regular } from "@expo-google-fonts/manrope/400Regular";
import { Manrope_500Medium } from "@expo-google-fonts/manrope/500Medium";
import { Manrope_600SemiBold } from "@expo-google-fonts/manrope/600SemiBold";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AddScreen } from "./src/screens/AddScreen";
import { AvatarCreateScreen } from "./src/screens/AvatarCreateScreen";
import { ClosetScreen } from "./src/screens/ClosetScreen";
import { DayScreen } from "./src/screens/DayScreen";
import { EnterScreen } from "./src/screens/EnterScreen";
import { OutfitScreen } from "./src/screens/OutfitScreen";
import { ReviewScreen } from "./src/screens/ReviewScreen";
import { TryOnScreen } from "./src/screens/TryOnScreen";
import { StoreProvider, useStore } from "./src/store";
import { theme, type } from "./src/theme";
import type { ScreenName } from "./src/types";

export default function App() {
  const [loaded, error] = useFonts({
    CormorantGaramond_500Medium,
    CormorantGaramond_600SemiBold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
  });
  if (!loaded && !error) return <View style={styles.boot} />;
  return (
    <StoreProvider>
      <StatusBar style="dark" />
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { screen } = useStore();
  const studio = screen === "tryon" || screen === "avatar";
  const showNav = screen === "closet" || screen === "add" || screen === "outfit" || screen === "day";
  return (
    <View style={[styles.shell, { backgroundColor: studio ? theme.studio : theme.bg }]}>
      {screen === "enter" ? <EnterScreen /> : null}
      {screen === "closet" ? <ClosetScreen /> : null}
      {screen === "add" ? <AddScreen /> : null}
      {screen === "review" ? <ReviewScreen /> : null}
      {screen === "outfit" ? <OutfitScreen /> : null}
      {screen === "day" ? <DayScreen /> : null}
      {screen === "avatar" ? <AvatarCreateScreen /> : null}
      {screen === "tryon" ? <TryOnScreen /> : null}
      {showNav ? <WordNav current={screen} /> : null}
    </View>
  );
}

function WordNav({ current }: { current: ScreenName }) {
  const { setScreen, avatar } = useStore();
  const items: { id: ScreenName; label: string }[] = [
    { id: "closet", label: "Closet" },
    { id: "day", label: "Today" },
    { id: avatar ? "tryon" : "avatar", label: "Try on" },
  ];
  return (
    <View style={styles.nav}>
      {items.map((item) => {
        const on = current === item.id || (item.id === "closet" && (current === "add" || current === "outfit"));
        return (
          <Pressable key={item.label} onPress={() => setScreen(item.id)} style={styles.navHit}>
            <Text style={[styles.navText, on ? styles.navOn : null]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, backgroundColor: theme.bg },
  shell: { flex: 1 },
  nav: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 28,
    paddingTop: 12,
    paddingBottom: 18,
    backgroundColor: theme.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.rule,
  },
  navHit: { paddingVertical: 6 },
  navText: {
    fontFamily: type.sans,
    fontSize: 13,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: theme.mute,
  },
  navOn: { color: theme.ink },
});
