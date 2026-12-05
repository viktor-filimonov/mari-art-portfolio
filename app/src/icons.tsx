import Svg, { Circle, Path, Rect } from "react-native-svg";
import { theme } from "./theme";

export type IconName =
  | "back"
  | "close"
  | "search"
  | "plus"
  | "check"
  | "hanger"
  | "user"
  | "shirt"
  | "skirt"
  | "shoe"
  | "bag"
  | "sparkle"
  | "bookmark"
  | "sun"
  | "image"
  | "chevron"
  | "pen"
  | "turn"
  | "trash"
  | "board"
  | "undo"
  | "redo"
  | "up"
  | "down"
  | "copy"
  | "flip"
  | "text"
  | "download"
  | "upload";

/** Thin outline icons on a 24 px grid. */
export function Icon({ name, size = 22, color = theme.ink }: { name: IconName; size?: number; color?: string }) {
  const line = { stroke: color, strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "back" ? <Path d="M14.5 5.5L8 12l6.5 6.5" {...line} /> : null}
      {name === "turn" ? (
        <>
          <Path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" {...line} />
          <Path d="M19.8 4.8v3.6h-3.6" {...line} />
        </>
      ) : null}
      {name === "pen" ? <Path d="M4.5 19.5l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5zM14 7l3 3" {...line} /> : null}
      {name === "trash" ? <Path d="M4.5 7h15M9.5 7V5h5v2M6.5 7l.9 12.1a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7M10 11v6M14 11v6" {...line} /> : null}
      {name === "board" ? (
        <>
          <Rect x="3.5" y="4" width="17" height="16" rx="2.5" {...line} />
          <Rect x="6.5" y="7" width="5" height="6.5" rx="1" {...line} />
          <Path d="M14 7.5h3.5M14 11h3.5M6.5 16.5h11" {...line} />
        </>
      ) : null}
      {name === "undo" ? <Path d="M9 7.5L5 11.5l4 4M5.5 11.5h8.5a4.5 4.5 0 0 1 0 9H11" {...line} /> : null}
      {name === "redo" ? <Path d="M15 7.5l4 4-4 4M18.5 11.5H10a4.5 4.5 0 0 0 0 9h3" {...line} /> : null}
      {name === "up" ? (
        <>
          <Rect x="7" y="9" width="10" height="10" rx="1.5" {...line} />
          <Path d="M9 5h9.5a.5.5 0 0 1 .5.5V15" {...line} />
        </>
      ) : null}
      {name === "down" ? (
        <>
          <Rect x="7" y="5" width="10" height="10" rx="1.5" {...line} />
          <Path d="M5 9v9.5a.5.5 0 0 0 .5.5H15" {...line} />
        </>
      ) : null}
      {name === "copy" ? (
        <>
          <Rect x="8.5" y="8.5" width="11" height="11" rx="2" {...line} />
          <Path d="M15.5 5.5V5a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 5v8A1.5 1.5 0 0 0 6 14.5h.5" {...line} />
        </>
      ) : null}
      {name === "flip" ? <Path d="M12 3.5v17M9 7L4 17h5zM15 7l5 10h-5z" {...line} /> : null}
      {name === "text" ? <Path d="M5.5 6.5v-1h13v1M12 5.5v13M9.5 18.5h5" {...line} /> : null}
      {name === "download" ? <Path d="M12 4.5v10.5M7.5 10.5L12 15l4.5-4.5M5 19.5h14" {...line} /> : null}
      {name === "upload" ? <Path d="M12 15V4.5M7.5 9L12 4.5 16.5 9M5 19.5h14" {...line} /> : null}
      {name === "chevron" ? <Path d="M9.5 6l6 6-6 6" {...line} /> : null}
      {name === "close" ? <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...line} /> : null}
      {name === "plus" ? <Path d="M12 5v14M5 12h14" {...line} /> : null}
      {name === "check" ? <Path d="M5.5 12.5l4.2 4.2L18.5 8" {...line} /> : null}
      {name === "search" ? (
        <>
          <Circle cx="11" cy="11" r="6.3" {...line} />
          <Path d="M15.8 15.8L20 20" {...line} />
        </>
      ) : null}
      {name === "hanger" ? (
        <Path
          d="M10 6.6a2 2 0 1 1 2.9 1.8c-.6.3-.9.7-.9 1.3v.6l8 5.4c.9.6.5 2-.6 2H4.6c-1.1 0-1.5-1.4-.6-2l8-5.4"
          {...line}
        />
      ) : null}
      {name === "user" ? (
        <>
          <Circle cx="12" cy="8" r="3.6" {...line} />
          <Path d="M5 20c.7-3.6 3.5-5.8 7-5.8s6.3 2.2 7 5.8" {...line} />
        </>
      ) : null}
      {name === "shirt" ? (
        <Path
          d="M8.6 4.2L4 6.6l1.7 3.9 2.3-1V20h8V9.5l2.3 1L20 6.6l-4.6-2.4c-.5 1.4-1.8 2.3-3.4 2.3s-2.9-.9-3.4-2.3z"
          {...line}
        />
      ) : null}
      {name === "skirt" ? (
        <>
          <Path d="M8 5h8l.7 2.6H7.300L8 5z" {...line} />
          <Path d="M7.3 7.600L4.5 19h15L16.7 7.600M10.3 7.600L9.3 19M13.7 7.600l1 11.4" {...line} />
        </>
      ) : null}
      {name === "shoe" ? (
        <Path
          d="M3.5 9.500c2.6 1 4.6 3.1 5.6 5.5 3.6.3 7.9.9 11.4 2.500V19h-8.600c-1.9 0-3.2-.8-4.4-2.200L6 15.200V19H3.500V9.500z"
          {...line}
        />
      ) : null}
      {name === "bag" ? (
        <>
          <Rect x="5" y="9" width="14" height="11" rx="2.6" {...line} />
          <Path d="M9 9V7.600a3 3 0 0 1 6 0V9" {...line} />
        </>
      ) : null}
      {name === "sparkle" ? (
        <>
          <Path d="M11 4l1.7 4.600L17.3 10.300l-4.6 1.700L11 16.600l-1.7-4.600L4.7 10.300l4.6-1.700L11 4z" {...line} />
          <Path d="M18 15.300l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.800z" {...line} />
        </>
      ) : null}
      {name === "bookmark" ? <Path d="M7 4.500h10v15l-5-3.7-5 3.700v-15z" {...line} /> : null}
      {name === "sun" ? (
        <>
          <Circle cx="12" cy="12" r="3.8" {...line} />
          <Path
            d="M12 3v2.200M12 18.800V21M3 12h2.200M18.8 12H21M5.6 5.600l1.6 1.600M16.8 16.800l1.6 1.600M5.6 18.400l1.6-1.600M16.8 7.200l1.6-1.6"
            {...line}
          />
        </>
      ) : null}
      {name === "image" ? (
        <>
          <Rect x="4" y="5" width="16" height="14" rx="2.6" {...line} />
          <Circle cx="9" cy="10" r="1.5" {...line} />
          <Path d="M4.5 16.800l4.3-3.8 3.4 3 3-2.6 4.3 3.6" {...line} />
        </>
      ) : null}
    </Svg>
  );
}
