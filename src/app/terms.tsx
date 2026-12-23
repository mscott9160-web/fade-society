import React from "react";
import { useRouter } from "expo-router";
import { LegalDocument } from "@/components/legal-document";

/** Also the public web address for the store listings; signed-out visitors can read it too. */
export default function TermsScreen() {
  const router = useRouter();
  return (
    <LegalDocument
      name="terms"
      onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
    />
  );
}
