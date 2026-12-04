import { useEffect, useRef, type ComponentRef } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, View } from "react-native";
import { theme } from "./theme";
import type { Item } from "./types";

const TURN_MS = 18000;

const TURN_CSS = `
#podium-turn { animation: podium-scale ${TURN_MS}ms linear infinite; transform-origin: 50% 72%; }
@keyframes podium-scale {
  0% { transform: scaleX(1); }
  25% { transform: scaleX(0.045); }
  50% { transform: scaleX(1); }
  75% { transform: scaleX(0.045); }
  100% { transform: scaleX(1); }
}
#podium-front { animation: podium-front ${TURN_MS}ms linear infinite; }
@keyframes podium-front {
  0%, 16% { opacity: 1; }
  30%, 70% { opacity: 0; }
  84%, 100% { opacity: 1; }
}
#podium-back { opacity: 0; animation: podium-back ${TURN_MS}ms linear infinite; }
@keyframes podium-back {
  0%, 16% { opacity: 0; }
  30%, 70% { opacity: 1; }
  84%, 100% { opacity: 0; }
}
#podium-shadow { animation: podium-shadow ${TURN_MS}ms linear infinite; transform-origin: center center; }
@keyframes podium-shadow {
  0% { transform: translateX(0px) scaleX(1); opacity: 0.32; }
  25% { transform: translateX(18px) scaleX(0.22); opacity: 0.18; }
  50% { transform: translateX(0px) scaleX(1); opacity: 0.32; }
  75% { transform: translateX(-18px) scaleX(0.22); opacity: 0.18; }
  100% { transform: translateX(0px) scaleX(1); opacity: 0.32; }
}
`;

function useTurntableCss() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const node = document.createElement("style");
    node.setAttribute("data-podium", "1");
    node.textContent = TURN_CSS;
    document.head.appendChild(node);
    return () => node.remove();
  }, []);
}

function frameFor(item: Item) {
  if (item.category === "dress") return { top: "22%", height: "48%", left: "16%", width: "68%" } as const;
  if (item.category === "outerwear") return { top: "20%", height: "34%", left: "12%", width: "76%" } as const;
  if (item.category === "top") return { top: "24%", height: "26%", left: "18%", width: "64%" } as const;
  if (item.category === "bottom") return { top: "46%", height: "24%", left: "14%", width: "72%" } as const;
  if (item.category === "shoes") return { top: "86%", height: "12%", left: "28%", width: "44%" } as const;
  return { top: "44%", height: "18%", left: "0%", width: "28%" } as const;
}

export function Podium({
  cutoutUri,
  backUri,
  worn,
  onMeasure,
}: {
  cutoutUri?: string;
  backUri?: string;
  worn: Item[];
  onMeasure?: (box: { x: number; y: number; w: number; h: number }) => void;
}) {
  useTurntableCss();
  const host = useRef<ComponentRef<typeof View>>(null);
  const turn = useRef(new Animated.Value(0)).current;
  const web = Platform.OS === "web";

  useEffect(() => {
    if (web) return;
    const anim = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: TURN_MS,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [turn, web]);

  const scaleX = turn.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [1, 0.045, 1, 0.045, 1],
  });
  const frontOpacity = turn.interpolate({
    inputRange: [0, 0.16, 0.3, 0.7, 0.84, 1],
    outputRange: [1, 1, 0, 0, 1, 1],
  });
  const backOpacity = turn.interpolate({
    inputRange: [0, 0.16, 0.3, 0.7, 0.84, 1],
    outputRange: [0, 0, 1, 1, 0, 0],
  });
  const shadowX = turn.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, 18, 0, -18, 0],
  });
  const shadowScale = turn.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [1, 0.22, 1, 0.22, 1],
  });

  const measure = () => {
    host.current?.measureInWindow((x: number, y: number, w: number, h: number) =>
      onMeasure?.({ x, y, w, h }),
    );
  };

  const figure = (
    <View style={styles.figure} nativeID={web ? "podium-turn" : undefined} testID="podium-figure">
      <View style={styles.layer} nativeID={web ? "podium-front" : undefined}>
        {cutoutUri ? (
          <Image source={{ uri: cutoutUri }} style={styles.photo} resizeMode="contain" />
        ) : null}
        {worn.map((item) => (
          <Image
            key={item.id}
            source={{ uri: item.cropUri }}
            style={[styles.worn, frameFor(item)]}
            resizeMode="contain"
          />
        ))}
      </View>
      <View
        style={[styles.backLayer, web ? null : styles.hiddenBack]}
        nativeID={web ? "podium-back" : undefined}
        pointerEvents="none"
      >
        {backUri ? (
          <Image source={{ uri: backUri }} style={styles.photo} resizeMode="contain" />
        ) : (
          <View style={styles.inkBack} />
        )}
      </View>
    </View>
  );

  return (
    <View ref={host} onLayout={measure} style={styles.stage}>
      {web ? (
        figure
      ) : (
        <Animated.View style={{ transform: [{ scaleX }] }}>
          <Animated.View style={{ opacity: frontOpacity }}>{figure}</Animated.View>
        </Animated.View>
      )}
      {!web && backUri ? (
        <Animated.View pointerEvents="none" style={[styles.nativeBack, { opacity: backOpacity, transform: [{ scaleX }] }]}>
          <Image source={{ uri: backUri }} style={styles.photo} resizeMode="contain" />
        </Animated.View>
      ) : null}
      <View style={styles.disc}>
        {web ? (
          <View nativeID="podium-shadow" style={styles.shadow} />
        ) : (
          <Animated.View style={[styles.shadow, { transform: [{ translateX: shadowX }, { scaleX: shadowScale }] }]} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: "center",
    justifyContent: "flex-end",
    minHeight: 520,
  },
  figure: {
    width: 230,
    height: 500,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  layer: {
    width: 230,
    height: 500,
  },
  backLayer: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 230,
    height: 500,
  },
  hiddenBack: { opacity: 0 },
  nativeBack: {
    position: "absolute",
    top: 0,
    width: 230,
    height: 500,
  },
  photo: {
    width: 230,
    height: 500,
  },
  worn: {
    position: "absolute",
  },
  inkBack: {
    alignSelf: "center",
    marginTop: 36,
    width: 86,
    height: 420,
    borderRadius: 40,
    backgroundColor: "#2A2422",
  },
  disc: {
    marginTop: -8,
    width: 210,
    height: 28,
    borderRadius: 105,
    backgroundColor: theme.disc,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(22,19,17,0.08)",
  },
  shadow: {
    width: 120,
    height: 12,
    borderRadius: 60,
    backgroundColor: "rgba(22,19,17,0.28)",
  },
});
