import { router } from "expo-router";
import { View } from "react-native";
import { MODE_TITLES, typeName } from "../modes";
import { ListRow, ListSection } from "../ui";

/** Req 13: practice launches a find-all or third-card drill targeting `mask`. */
export function PracticeCard({ mask, title }: { mask: number; title?: string }) {
  return (
    <View testID={`practice-${mask}`} style={{ alignSelf: "stretch" }}>
      <ListSection header={title}>
        <ListRow title={typeName(mask)} />
        {(["findall", "third"] as const).map((mode) => (
          <ListRow
            key={mode}
            testID={`practice-${mask}-${mode}`}
            title={`Practice with ${MODE_TITLES[mode]}`}
            chevron
            onPress={() => router.push(`/start/${mode}?mask=${mask}`)}
          />
        ))}
      </ListSection>
    </View>
  );
}
