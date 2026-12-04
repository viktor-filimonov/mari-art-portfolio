import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { categoryLabel, colorLabel, colorSwatch } from "./copy";
import { Icon, type IconName } from "./icons";
import { radius, shadow, theme, type } from "./theme";
import type { Item } from "./types";

/**
 * Width of the view that gets `onLayout`. Grids size their tiles from this,
 * not from the window, so a scrollbar or a side panel cannot break a row.
 */
export function useWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const next = Math.floor(event.nativeEvent.layout.width);
    if (next > 0) setWidth(next);
  }, []);
  return [width, onLayout] as const;
}

export function Wordmark({ size = 24 }: { size?: number }) {
  return <Text style={[styles.wordmark, { fontSize: size }]}>WARDROBE</Text>;
}

/** Small tracked caps, for panel headings. */
export function Eyebrow({ children }: { children: string }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function Heading({ children }: { children: string }) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function Body({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <Text style={[styles.body, style as never]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function IconButton({
  icon,
  onPress,
  label,
  active,
  size = 44,
  disabled,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  active?: boolean;
  size?: number;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={[
        styles.iconButton,
        { width: size, height: size, borderRadius: size / 2 },
        active ? styles.iconButtonOn : null,
        disabled ? styles.off : null,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={active ? theme.onInk : theme.ink} />
    </Pressable>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: IconName;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={[styles.primary, disabled ? styles.off : null]}
    >
      <Text style={styles.primaryText}>{label}</Text>
      {icon ? <Icon name={icon} size={18} color={theme.onInk} /> : null}
    </Pressable>
  );
}

export function GhostButton({
  label,
  onPress,
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: IconName;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={[styles.ghost, disabled ? styles.off : null]}
    >
      {icon ? <Icon name={icon} size={18} /> : null}
      <Text style={styles.ghostText}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  dot,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  dot?: string;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.chip, active ? styles.chipOn : null]}>
      {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
      <Text style={[styles.chipText, active ? styles.chipTextOn : null]}>{label}</Text>
    </Pressable>
  );
}

/** Text tabs with a rule under the current one. */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixed} contentContainerStyle={styles.tabs}>
      {items.map((item) => {
        const on = item.id === value;
        return (
          <Pressable key={item.id} onPress={() => onChange(item.id)} accessibilityRole="button" style={styles.tab}>
            <Text style={[styles.tabText, on ? styles.tabTextOn : null]}>{item.label}</Text>
            <View style={[styles.tabRule, on ? styles.tabRuleOn : null]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
}) {
  return (
    <View style={styles.search}>
      <Icon name="search" size={18} color={theme.mute} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.mute}
        style={styles.searchInput}
      />
    </View>
  );
}

/** Screen top: round back button, title, optional action on the right. */
export function TopBar({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <View style={styles.topBar}>
      {onBack ? <IconButton icon="back" label="Back" onPress={onBack} /> : null}
      <Text style={styles.topTitle}>{title}</Text>
      <View style={styles.topRight}>{right}</View>
    </View>
  );
}

/** A piece on a soft tile, with its name underneath. */
export function ItemCard({
  item,
  width,
  onPress,
  selected,
  compact,
}: {
  item: Item;
  width: number;
  onPress?: () => void;
  selected?: boolean;
  compact?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ width }} accessibilityRole={onPress ? "button" : undefined}>
      <View style={[styles.tile, { height: width * 1.18 }, selected ? styles.tileOn : null]}>
        <Image source={{ uri: item.thumbUri }} style={styles.tileImage} resizeMode="contain" />
        {selected ? (
          <View style={styles.badge}>
            <Icon name="check" size={13} color={theme.onInk} />
          </View>
        ) : null}
      </View>
      {compact ? null : (
        <>
          <Text style={styles.itemName}>{categoryLabel[item.category]}</Text>
          <Text style={styles.itemMeta}>{colorLabel[item.colors[0]]}</Text>
        </>
      )}
    </Pressable>
  );
}

/** A small square thumb of a piece. */
export function Thumb({ uri, size = 56, on }: { uri: string; size?: number; on?: boolean }) {
  return (
    <View style={[styles.thumb, { width: size, height: size * 1.18 }, on ? styles.tileOn : null]}>
      <Image source={{ uri }} style={styles.tileImage} resizeMode="contain" />
    </View>
  );
}

export function ColorDot({ item }: { item: Item }) {
  return <View style={[styles.dot, { backgroundColor: colorSwatch[item.colors[0]] }]} />;
}

/** A thin bar that keeps moving while the models work. */
export function Working({ label }: { label: string }) {
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(slide, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [slide]);
  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [-90, 250] });
  return (
    <View style={styles.working}>
      <View style={styles.track}>
        <Animated.View style={[styles.runner, { transform: [{ translateX }] }]} />
      </View>
      <Text style={styles.workingText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fixed: { flexGrow: 0, flexShrink: 0 },
  wordmark: { fontFamily: type.serifSemi, letterSpacing: 3, color: theme.ink },
  eyebrow: { fontFamily: type.sansSemi, fontSize: 12, letterSpacing: 2, textTransform: "uppercase", color: theme.ink },
  heading: { fontFamily: type.sansSemi, fontSize: 18, color: theme.ink },
  body: { fontFamily: type.sans, fontSize: 14, lineHeight: 20, color: theme.mute },
  card: { backgroundColor: theme.card, borderRadius: radius.card, padding: 18, boxShadow: shadow.card },
  iconButton: {
    backgroundColor: theme.card,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: shadow.float,
  },
  iconButtonOn: { backgroundColor: theme.ink },
  off: { opacity: 0.4 },
  primary: {
    height: 54,
    borderRadius: 16,
    backgroundColor: theme.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryText: { fontFamily: type.sansSemi, fontSize: 15, color: theme.onInk },
  ghost: {
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.card,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ghostText: { fontFamily: type.sansSemi, fontSize: 15, color: theme.ink },
  chip: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: theme.card,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  chipOn: { backgroundColor: theme.ink },
  chipText: { fontFamily: type.sansMed, fontSize: 13, color: theme.ink },
  chipTextOn: { color: theme.onInk },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: theme.line },
  tabs: { gap: 22, paddingRight: 8 },
  tab: { paddingTop: 6 },
  tabText: { fontFamily: type.sansMed, fontSize: 14, color: theme.mute },
  tabTextOn: { fontFamily: type.sansSemi, color: theme.ink },
  tabRule: { height: 2, borderRadius: 1, marginTop: 8, backgroundColor: "transparent" },
  tabRuleOn: { backgroundColor: theme.ink },
  search: {
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: theme.card,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  searchInput: { flex: 1, fontFamily: type.sans, fontSize: 16, color: theme.ink, outlineStyle: "none" } as never,
  topBar: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 44 },
  topTitle: { flex: 1, fontFamily: type.sansSemi, fontSize: 20, color: theme.ink },
  topRight: { flexDirection: "row", gap: 10, alignItems: "center" },
  tile: {
    backgroundColor: theme.tile,
    borderRadius: radius.tile,
    padding: "9%",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  tileOn: { borderColor: theme.ink },
  tileImage: { width: "100%", height: "100%" },
  badge: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: theme.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  itemName: {
    marginTop: 10,
    fontFamily: type.sansSemi,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: theme.ink,
  },
  itemMeta: { marginTop: 2, fontFamily: type.sans, fontSize: 13, color: theme.mute },
  thumb: {
    backgroundColor: theme.tile,
    borderRadius: 12,
    padding: 6,
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  working: { gap: 10 },
  track: { height: 3, borderRadius: 2, backgroundColor: theme.line, overflow: "hidden", width: "100%" },
  runner: { width: 90, height: 3, borderRadius: 2, backgroundColor: theme.ink },
  workingText: { fontFamily: type.sansMed, fontSize: 14, color: theme.ink },
});
