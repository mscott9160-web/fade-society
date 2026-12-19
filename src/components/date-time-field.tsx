import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Pressable, Text, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

export type DateTimeFieldProps = {
  label: string;
  mode: "date" | "time";
  value: Date;
  displayValue: string;
  onChange: (value: Date) => void;
  style: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
};

export function DateTimeField(props: DateTimeFieldProps) {
  const { label, mode, value, displayValue, onChange, style, textStyle } = props;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={style}
      >
        <Text style={textStyle}>{displayValue}</Text>
      </Pressable>
      {open && (
        <DateTimePicker
          accessibilityLabel={`${label} picker`}
          value={value}
          mode={mode}
          onChange={(event, next) => {
            setOpen(false);
            if (event.type !== "dismissed" && next) onChange(next);
          }}
        />
      )}
    </>
  );
}
