import { CormorantGaramond_500Medium } from "@expo-google-fonts/cormorant-garamond/500Medium";
import { CormorantGaramond_600SemiBold } from "@expo-google-fonts/cormorant-garamond/600SemiBold";
import { Manrope_400Regular } from "@expo-google-fonts/manrope/400Regular";
import { Manrope_500Medium } from "@expo-google-fonts/manrope/500Medium";
import { Manrope_600SemiBold } from "@expo-google-fonts/manrope/600SemiBold";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon, type IconName } from "./src/icons";
import { AddScreen } from "./src/screens/AddScreen";
import { ScreenshotScreen } from "./src/screens/ScreenshotScreen";
import { BoardScreen } from "./src/screens/BoardScreen";
import { AvatarCreateScreen } from "./src/screens/AvatarCreateScreen";
import { ClosetScreen } from "./src/screens/ClosetScreen";
import { DayScreen } from "./src/screens/DayScreen";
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
  const { screen, ready } = useStore();
  if (!ready) return <View style={styles.boot} />;
  const showNav = screen === "closet" || screen === "outfit" || screen === "day" || screen === "tryon" || screen === "board";
  return (
    <View style={styles.shell}>
      <View style={styles.page}>
        {screen === "closet" ? <ClosetScreen /> : null}
        {screen === "add" ? <AddScreen /> : null}
        {screen === "screenshot" ? <ScreenshotScreen /> : null}
        {screen === "review" ? <ReviewScreen /> : null}
        {screen === "outfit" ? <OutfitScreen /> : null}
        {screen === "day" ? <DayScreen /> : null}
        {screen === "avatar" ? <AvatarCreateScreen /> : null}
        {screen === "tryon" ? <TryOnScreen /> : null}
        {screen === "board" ? <BoardScreen /> : null}
      </View>
      {showNav ? <TabBar current={screen} /> : null}
    </View>
  );
}

function TabBar({ current }: { current: ScreenName }) {
  const { setScreen, avatar } = useStore();
  const tabs: { id: ScreenName; label: string; icon: IconName }[] = [
    { id: "closet", label: "Closet", icon: "hanger" },
    { id: "board", label: "Canvas", icon: "board" },
    { id: avatar ? "tryon" : "avatar", label: "Try on", icon: "user" },
    { id: "outfit", label: "Looks", icon: "bookmark" },
    { id: "day", label: "Today", icon: "sun" },
  ];
  return (
    <View style={styles.nav}>
      <View style={styles.navRow}>
        {tabs.map((tab) => {
          const on = current === tab.id;
          return (
            <Pressable key={tab.label} onPress={() => setScreen(tab.id)} style={styles.navHit} accessibilityRole="button">
              <Icon name={tab.icon} size={22} color={on ? theme.ink : theme.mute} />
              <Text style={[styles.navText, on ? styles.navOn : null]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, backgroundColor: theme.bg },
  shell: { flex: 1, backgroundColor: theme.bg },
  page: { flex: 1, width: "100%", maxWidth: 1240, alignSelf: "center" },
  nav: {
    backgroundColor: theme.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.line,
    paddingTop: 10,
    paddingBottom: 14,
  },
  navRow: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    flexDirection: "row",
    justifyContent: "space-around",
  },
  navHit: { alignItems: "center", gap: 4, minWidth: 64, paddingVertical: 2 },
  navText: { fontFamily: type.sansMed, fontSize: 11, color: theme.mute },
  navOn: { fontFamily: type.sansSemi, color: theme.ink },
});
