import { StyleSheet, View } from "react-native";
import { parseInputValue, toInputValue } from "@/domain/date";
import type { DateTimeFieldProps } from "./date-time-field";

// The native picker renders nothing on web, so use the browser's own date and time inputs.
export function DateTimeField({
  label,
  mode,
  value,
  onChange,
  style,
  textStyle,
}: DateTimeFieldProps) {
  const text = StyleSheet.flatten(textStyle);
  return (
    <View style={style}>
      <input
        type={mode}
        aria-label={label}
        value={toInputValue(value, mode)}
        onChange={(event) => {
          const next = parseInputValue(event.target.value, mode, value);
          if (next) onChange(next);
        }}
        style={{
          width: "100%",
          border: 0,
          background: "transparent",
          color: text?.color as string | undefined,
          colorScheme: "light dark",
          font: "inherit",
          fontSize: text?.fontSize,
        }}
      />
    </View>
  );
}
