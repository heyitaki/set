import { MASKABLE_MODES } from "@set/core";
import { router } from "expo-router";
import { View } from "react-native";
import { MODE_ICONS, MODE_INK, MODE_TITLES, typeName } from "../modes";
import {
  type Accents,
  DRILL_INK,
  ListRow,
  type ListRowProps,
  ListSection,
  useAccents,
} from "../ui";

/** Req 13: a `ListRow` for each drill that can target `mask`, find-all then third card. */
export const practiceLinks = (mask: number, accents: Accents) =>
  MASKABLE_MODES.map(
    (mode) =>
      ({
        testID: `practice-${mask}-${mode}`,
        title: `Practice with ${MODE_TITLES[mode]}`,
        icon: MODE_ICONS[mode],
        tint: accents.fill[MODE_INK[mode]],
        chevron: true,
        onPress: () => router.push(`/start/${mode}?mask=${mask}`),
      }) satisfies ListRowProps,
  );

/** Req 13: practice launches a find-all or third-card drill targeting `mask`. */
export function PracticeCard({ mask, title }: { mask: number; title?: string }) {
  const accents = useAccents();
  return (
    <View testID={`practice-${mask}`} style={{ alignSelf: "stretch" }}>
      <ListSection header={title} headerColor={accents.text[DRILL_INK]}>
        <ListRow title={typeName(mask)} />
        {practiceLinks(mask, accents).map((link) => (
          <ListRow key={link.testID} {...link} />
        ))}
      </ListSection>
    </View>
  );
}
