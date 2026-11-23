import { Link } from "expo-router";
import { Text, View } from "react-native";
import { useAccount } from "../account";
import { APP_NAME } from "../config";
import { DRILL_MODES, MODE_TITLES, SOLO_BOARD_MODES } from "../modes";

export default function Home() {
  const account = useAccount();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
      <Text>{APP_NAME}</Text>
      <Link testID="play-friends" href="/play">
        Play with friends
      </Link>
      <Link testID="play-daily" href="/daily">
        Daily
      </Link>
      {[...SOLO_BOARD_MODES, ...DRILL_MODES].map((m) => (
        <Link key={m} testID={`play-${m}`} href={`/start/${m}`}>
          {MODE_TITLES[m]}
        </Link>
      ))}
      {!account && (
        <Link testID="sign-in" href="/sign-in">
          Sign in
        </Link>
      )}
      {account && (
        <Link testID="friends" href="/friends">
          Friends
        </Link>
      )}
      <Link href="/settings">Settings</Link>
    </View>
  );
}
