# Live Tracking, Chat & Calling

## Access model (one rule, one place)
`BookingAccessService.resolve()` — only the booking's passenger or the listing's publisher/operator owner can touch tracking, chat or calling. Everyone else gets **404**, so existence of a booking is not leaked.

## Live tracking
- **Publish:** `POST /tracking/listings/:id/location` by the publisher/operator, only while the trip is `SCHEDULED` (within 60 min of departure) or `STARTED`. Throttled to one update / 1.5 s; invalid coordinates rejected.
- **View:** `GET /tracking/bookings/:id` (snapshot) and `GET /tracking/bookings/:id/stream` (SSE). Passenger needs a **confirmed + paid** booking. Stream ends automatically when the trip ends.
- **ETA:** comes from a `RoutingProvider`. The default is a straight-line fallback that is **always labelled** `estimated: true, source: HAVERSINE_ESTIMATE` — plug in a real maps/traffic provider for true ETAs. The snapshot also flags `stale` if no update for 60 s so the UI never shows an old position as live.
- **End:** `POST /tracking/listings/:id/end` requires all picked-up bookings to be completed first, then deletes the live position. Breadcrumbs (`trip_location_points`) are kept only for safety/dispute review; add a 30-day purge job.

## Realtime bus
`RealtimeBus` abstraction: in-memory for local dev, **Redis pub/sub** when `REDIS_URL` is set (required if you run more than one API instance). Delivery to apps is Server-Sent Events with 25 s keep-alives.

## Chat
Booking-scoped; open for `REQUESTED`/`CONFIRMED` bookings and 24 h after completion; read access remains afterwards for dispute review. 1–1000 chars, max 20/minute, blocked users cannot message. Push notifications are generic (no message text). Any message can be reported into the same investigation workflow.

## Masked calling
`CallProvider` interface for a telephony provider with number masking. **Not configured by default** (returns 501) — real phone numbers are never exposed. Window: 2 h before departure to 6 h after, confirmed + paid bookings only.

## Mobile note
React Native has no built-in `EventSource`; use a library that supports auth headers for SSE (or fetch streaming), and fall back to polling `GET /tracking/bookings/:id` every ~5 s.
