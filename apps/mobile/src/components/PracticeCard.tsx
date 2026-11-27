import { router } from "expo-router";
import { View } from "react-native";
import { MODE_ICONS, MODE_INK, MODE_TITLES, typeName } from "../modes";
import { DRILL_INK, ListRow, ListSection, useAccents } from "../ui";

/** Req 13: practice launches a find-all or third-card drill targeting `mask`. */
export function PracticeCard({ mask, title }: { mask: number; title?: string }) {
  const accents = useAccents();
  return (
    <View testID={`practice-${mask}`} style={{ alignSelf: "stretch" }}>
      <ListSection header={title} headerColor={accents.text[DRILL_INK]}>
        <ListRow title={typeName(mask)} />
        {(["findall", "third"] as const).map((mode) => (
          <ListRow
            key={mode}
            testID={`practice-${mask}-${mode}`}
            title={`Practice with ${MODE_TITLES[mode]}`}
            icon={MODE_ICONS[mode]}
            tint={accents.fill[MODE_INK[mode]]}
            chevron
            onPress={() => router.push(`/start/${mode}?mask=${mask}`)}
          />
        ))}
      </ListSection>
    </View>
  );
}
