import { Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { colors, fonts } from "@trazagro/shared";
import { Button } from "./kit";

const TAG = "M80 30a11 11 0 0 1 11 11v5h13a8 8 0 0 1 8 8v42a8 8 0 0 1-8 8H56a8 8 0 0 1-8-8V54a8 8 0 0 1 8-8h13v-5a11 11 0 0 1 11-11z";

/**
 * Full-screen message for what should never happen: an address that does not exist and a screen that crashed.
 * It uses no farm data, database or screen insets, so it can still draw when those are what failed.
 */
export function TroubleScreen({ mark, title, text, action, second }: {
  mark: "?" | "!"; title: string; text: string; action: { label: string; onPress: () => void }; second?: { label: string; onPress: () => void };
}) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.crema }}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 28 }}>
        <View style={{ width: "100%", maxWidth: 380, alignItems: "center", gap: 10 }}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Svg width={160} height={150} viewBox="0 0 160 150">
              <Circle cx={80} cy={72} r={64} fill="none" stroke={colors.ring} strokeWidth={2.5} strokeDasharray="3 8" strokeLinecap="round" />
              <Circle cx={133} cy={36} r={6} fill={colors.lima} />
              <Circle cx={20} cy={96} r={6} fill={colors.pasto} />
              <Path d={TAG} fill={colors.selva} />
              <Circle cx={80} cy={41} r={4} fill={colors.crema} />
              {mark === "?" ? (
                <Path d="M71 67a9 9 0 1 1 13 8c-3 1.6-4 3-4 6" fill="none" stroke={colors.lima} strokeWidth={5} strokeLinecap="round" />
              ) : (
                <Path d="M80 60v20" fill="none" stroke={colors.lima} strokeWidth={5} strokeLinecap="round" />
              )}
              <Circle cx={80} cy={92} r={3.4} fill={colors.lima} />
            </Svg>
          </View>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 30, color: colors.text, textAlign: "center" }}>{title}</Text>
          <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.textMuted, textAlign: "center" }}>{text}</Text>
          <Button label={action.label} onPress={action.onPress} style={{ marginTop: 14, alignSelf: "stretch" }} />
          {second ? <Button label={second.label} kind="ghost" onPress={second.onPress} style={{ alignSelf: "stretch" }} /> : null}
        </View>
      </View>
      <Svg width="100%" height={90} viewBox="0 0 390 90" preserveAspectRatio="none">
        <Path d="M0 90V44C90 8 180 12 270 38s90 14 120 4v48z" fill={colors.limaSoft} />
        <Path d="M0 90V62C100 34 190 42 290 62s70 10 100 2v26z" fill={colors.pasto} />
      </Svg>
    </View>
  );
}
