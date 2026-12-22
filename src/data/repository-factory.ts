import type {
  AvailabilityRepository,
  BookingRepository,
  CatalogRepository,
  MessageRepository,
  ScheduleRepository,
  SessionRepository,
} from "./repositories";
import { createSupabaseBookingRepository } from "./supabase-booking-repository";
import { createSupabaseCatalogRepository } from "./supabase-catalog-repository";
import { createSupabaseSessionRepository } from "./supabase-session-repository";
import { createSupabaseMessageRepository } from "./supabase-message-repository";
import { createSupabaseAvailabilityRepository } from "./supabase-availability-repository";
import { createSupabaseScheduleRepository } from "./supabase-schedule-repository";
import {
  createSupabaseReminderRepository,
  type ReminderRepository,
} from "./supabase-reminder-repository";
import {
  createSupabaseSafetyRepository,
  type SafetyRepository,
} from "./supabase-safety-repository";
import {
  createSupabaseReviewRepository,
  type ReviewRepository,
} from "./supabase-review-repository";

export type AppRepositories = {
  booking: BookingRepository;
  availability: AvailabilityRepository;
  catalog: CatalogRepository;
  session: SessionRepository;
  message: MessageRepository;
  schedule: ScheduleRepository;
  reminder: ReminderRepository;
  safety: SafetyRepository;
  review: ReviewRepository;
};

export function createSupabaseRepositories(): AppRepositories {
  return {
    booking: createSupabaseBookingRepository(),
    availability: createSupabaseAvailabilityRepository(),
    catalog: createSupabaseCatalogRepository(),
    session: createSupabaseSessionRepository(),
    message: createSupabaseMessageRepository(),
    schedule: createSupabaseScheduleRepository(),
    reminder: createSupabaseReminderRepository(),
    safety: createSupabaseSafetyRepository(),
    review: createSupabaseReviewRepository(),
  };
}
