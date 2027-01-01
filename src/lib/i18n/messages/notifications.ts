import type { Locale } from "../locale.ts";
import { notifications as en, type NotificationsMessages } from "./en/notifications.ts";
import { notifications as pl } from "./pl/notifications.ts";

export const notificationsMessages: Record<Locale, NotificationsMessages> = { en, pl };
