import { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useSettings } from "../settings";
import { themeById } from "../themes";
import { CARD_RATIO, Card } from "./Card";

const GAP = 8;

/**
 * Card width for a 3-column board (req 36): as wide as the columns allow,
 * shrunk when the board's rows (4-7) would overflow the height, so a 21-card
 * board fits on a phone and an iPad scales up.
 */
export function boardCardWidth(width: number, height: number, count: number): number {
  const rows = Math.min(7, Math.max(4, Math.ceil(count / 3)));
  return Math.max(
    0,
    Math.min((width - 2 * GAP) / 3, ((height - (rows - 1) * GAP) / rows) * CARD_RATIO),
  );
}

type Props = {
  cards: number[];
  selected?: number[];
  onPressIn?: (id: number) => void;
};

export function Board({ cards, selected = [], onPressIn }: Props) {
  const settings = useSettings();
  const theme = themeById(settings.theme);
  const window = useWindowDimensions();
  // Window-based guess until the first layout pass reports the real area.
  const [area, setArea] = useState({ width: window.width - 32, height: window.height * 0.7 });
  const cardW = boardCardWidth(area.width, area.height, cards.length);

  return (
    <View
      style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
      onLayout={(e) => setArea(e.nativeEvent.layout)}
    >
      <View
        testID="board"
        style={{ width: 3 * cardW + 2 * GAP, flexDirection: "row", flexWrap: "wrap", gap: GAP }}
      >
        {cards.map((id) => (
          <Card
            key={id}
            id={id}
            theme={theme}
            colorblind={settings.colorblind}
            width={cardW}
            selected={selected.includes(id)}
            onPressIn={onPressIn && (() => onPressIn(id))}
          />
        ))}
      </View>
    </View>
  );
}
