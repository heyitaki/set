import { shuffledDeck } from "@trios/core";
import { Redirect } from "expo-router";
import { Text, View } from "react-native";

/** Dev-only `trios://dev/golden`: req 3's golden vector as computed on this JS engine (Hermes). */
export default function DevGolden() {
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <View style={{ alignItems: "center", flex: 1, justifyContent: "center" }}>
      <Text testID="golden-vector">{shuffledDeck("golden").slice(0, 12).join(",")}</Text>
    </View>
  );
}
