import React, { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { getDataMode } from "@/data/supabase-client";
import { barbers as localBarbers, studios as localStudios } from "@/domain/catalog";
import {
  nextOpenLabel,
  searchBarbers,
  type BarberSearchDetails,
  type BarberSort,
} from "@/domain/barber-search";
import { makeDemoSlots } from "@/domain/date";
import { createSupabaseSearchRepository } from "@/data/supabase-search-repository";
import { useAppStore } from "@/state/app-store";
import { BarberCard } from "@/components/barber-card";
import { useCustomerTheme } from "@/hooks/use-customer-theme";

export default function FindScreen() {
  const router = useRouter();
  const { barbers, studios, catalogLoading, catalogError, refreshCatalog } = useAppStore();
  const theme = useCustomerTheme();
  const styles = createStyles(theme);
  const live = getDataMode() === "supabase";
  const visibleBarbers = live ? barbers : localBarbers;
  const visibleStudios = live ? studios : localStudios;
  const [query, setQuery] = useState("");
  const [openSoon, setOpenSoon] = useState(false);
  const [topRated, setTopRated] = useState(false);
  const [sort, setSort] = useState<BarberSort>("soonest");
  const [details, setDetails] = useState<BarberSearchDetails[]>([]);

  // Open times change as people book, so reload them whenever Find comes back into view.
  useFocusEffect(
    useCallback(() => {
      if (!live) {
        const demoOpen = makeDemoSlots()[0];
        setDetails(
          localBarbers.map((barber) => ({
            barberId: barber.id,
            nextOpenAt: demoOpen,
            // Demo barbers share one sample menu, so services would match everyone.
            serviceNames: [],
          })),
        );
        return;
      }
      let active = true;
      createSupabaseSearchRepository()
        .listSearchDetails()
        .then((list) => {
          if (active) setDetails(list);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [live]),
  );

  const results = useMemo(
    () =>
      searchBarbers(visibleBarbers, visibleStudios, details, {
        query,
        openWithinDays: openSoon ? 7 : undefined,
        minRating: topRated ? 4 : undefined,
        sort,
      }),
    [visibleBarbers, visibleStudios, details, query, openSoon, topRated, sort],
  );
  const filtered = query.trim() !== "" || openSoon || topRated;
  const clearAll = () => {
    setQuery("");
    setOpenSoon(false);
    setTopRated(false);
  };
  const chip = (label: string, on: boolean, onPress: () => void, hint: string) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      accessibilityHint={hint}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: on ? theme.accent : theme.border },
        on && { backgroundColor: theme.surface, borderWidth: 2 },
      ]}
    >
      <Text style={[styles.chipText, { color: on ? theme.text : theme.secondaryText }]}>
        {on ? `✓ ${label}` : label}
      </Text>
    </Pressable>
  );
  if (catalogLoading)
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.empty}>
          <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
            Loading barbers...
          </Text>
        </View>
      </SafeAreaView>
    );
  if (catalogError)
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.empty}>
          <Text
            accessibilityRole="alert"
            style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}
          >
            Barbers could not be loaded
          </Text>
          <Text
            style={[
              styles.subtitle,
              { color: theme.secondaryText, fontSize: 15 * theme.textScale },
            ]}
          >
            {catalogError}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Reloads the barber list"
            onPress={() => void refreshCatalog()}
            style={[
              styles.barberButton,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text
              style={[styles.bookText, { color: theme.accent, fontSize: 14 * theme.textScale }]}
            >
              Try again
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.text, fontSize: 32 * theme.textScale }]}>
          Find a barber
        </Text>
        <Text
          style={[styles.subtitle, { color: theme.secondaryText, fontSize: 15 * theme.textScale }]}
        >
          Search by name, style, shop, area or service.
        </Text>
        <TextInput
          accessibilityLabel="Search barbers"
          value={query}
          onChangeText={setQuery}
          placeholder="Try fade, beard or a street name"
          placeholderTextColor={theme.secondaryText}
          returnKeyType="search"
          autoCorrect={false}
          style={[
            styles.search,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.text,
              fontSize: 15 * theme.textScale,
            },
          ]}
        />
        <View style={styles.chips}>
          {chip(
            "Open in the next 7 days",
            openSoon,
            () => setOpenSoon((on) => !on),
            "Shows only barbers with an open time this week",
          )}
          {chip(
            "4 stars and up",
            topRated,
            () => setTopRated((on) => !on),
            "Shows only barbers rated 4 stars or more",
          )}
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="Sort" style={styles.chips}>
          <Text style={[styles.sortLabel, { color: theme.secondaryText }]}>Sort:</Text>
          {(
            [
              ["soonest", "Soonest open"],
              ["rating", "Top rated"],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked: sort === value }}
              onPress={() => setSort(value)}
              style={styles.sortOption}
            >
              <Text
                style={[
                  styles.chipText,
                  sort === value
                    ? { color: theme.text, textDecorationLine: "underline" }
                    : { color: theme.secondaryText },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.count, { color: theme.secondaryText, fontSize: 13 * theme.textScale }]}
        >
          {visibleBarbers.length === 0
            ? "No barbers are available right now."
            : `${results.length} ${results.length === 1 ? "barber" : "barbers"}`}
        </Text>
        {visibleBarbers.length > 0 && results.length === 0 && (
          <View style={styles.noMatch}>
            <Text style={[styles.subtitle, { color: theme.text }]}>
              No barbers match. Try fewer words or turn off a filter.
            </Text>
            {filtered && (
              <Pressable accessibilityRole="button" onPress={clearAll} style={styles.sortOption}>
                <Text style={[styles.bookText, { color: theme.accent }]}>Clear search</Text>
              </Pressable>
            )}
          </View>
        )}
        <View style={styles.list}>
          {results.map(({ barber, studio, nextOpenAt }) => (
            <BarberCard
              key={barber.id}
              barber={barber}
              studio={studio}
              note={details.length > 0 ? nextOpenLabel(nextOpenAt, studio?.timeZone) : undefined}
              onPress={() => router.push({ pathname: "/book", params: { barberId: barber.id } })}
            />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useCustomerTheme>) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.background },
    container: { padding: 20, paddingTop: 4, paddingBottom: 110 },
    empty: { padding: 20 },
    title: { color: theme.text, fontSize: 32 * theme.textScale, fontWeight: "800", marginTop: 0 },
    subtitle: { color: theme.secondaryText, marginTop: 2, fontSize: 15 * theme.textScale },
    list: { gap: 10, marginTop: 8 },
    search: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      paddingHorizontal: 14,
      marginTop: 12,
    },
    chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 },
    chip: {
      minHeight: 40,
      borderRadius: 20,
      borderWidth: 1,
      paddingHorizontal: 14,
      justifyContent: "center",
    },
    chipText: { fontWeight: "700", fontSize: 13 * theme.textScale },
    sortLabel: { fontSize: 13 * theme.textScale },
    sortOption: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
    count: { marginTop: 10 },
    noMatch: { marginTop: 8, gap: 4 },
    barberButton: {
      minHeight: 84,
      borderRadius: 14,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      padding: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    barberName: { color: theme.text, fontSize: 17 * theme.textScale, fontWeight: "800" },
    barberMeta: { color: theme.secondaryText, marginTop: 4, fontSize: 14 * theme.textScale },
    barberDetail: { color: theme.secondaryText, marginTop: 4, fontSize: 12 * theme.textScale },
    bookText: { color: theme.accent, fontWeight: "800", fontSize: 14 * theme.textScale },
  });
}
