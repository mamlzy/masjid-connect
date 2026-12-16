# Lectures are stored as patterns in the Place's local time; Occurrences are computed, not stored

A Recurring Lecture is stored as a pattern (day, weekly or "Nth week" (pekan ke-N), an exact time or "after prayer X" (ba'da sholat X)) in the **Place's local time**, not as a UTC timestamp. The time zone (WIB/WITA/WIT) is derived from the Place's location. **Occurrences** are computed from the pattern when needed. The only things stored as database rows are **Exceptions** (per-date overrides) and **Attendance**, which refer to a Lecture + date.

The reasons: real-world lecture schedules really are local patterns ("Tuesday after maghrib", "Selasa ba'da Maghrib"), "after prayer" times shift every day, and posters always use local time. Storing UTC or creating an Occurrence row for every date would force a resync every time a pattern changes.

## Consequences

The Occurrence computation logic (pattern + Exceptions + time zone + prayer times) is the core that most needs tests. Display always uses the Place's local time, with a conversion to the User's zone as small text if their zone differs.
