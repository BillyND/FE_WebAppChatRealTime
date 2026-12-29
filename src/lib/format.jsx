const TIME = { hour: "2-digit", minute: "2-digit", hour12: false };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const two = (number) => String(number).padStart(2, "0");

/** 14:05 today, "14:05, Tue" this week, then with the date. */
export function formatTimeAgo(value) {
  if (!value) return "";
  const time = new Date(value);
  const now = new Date();
  const clock = time.toLocaleTimeString([], TIME);
  if (time.toDateString() === now.toDateString()) return clock;
  if (now - time < 6 * 86_400_000 && now.getDay() > time.getDay()) return `${clock}, ${DAYS[time.getDay()]}`;
  const date = `${two(time.getDate())}-${two(time.getMonth() + 1)}`;
  return time.getFullYear() === now.getFullYear() ? `${clock}, ${date}` : `${clock} ${date}-${time.getFullYear()}`;
}

export const formatMonthYear = (value) => (value ? new Date(value).toLocaleDateString("en-US", { month: "long", year: "numeric" }) : "");

export const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;

const URL_PATTERN = /(https?:\/\/[^\s<>"']+)/g;

/** User text as React nodes: links become anchors, everything else stays plain text (no HTML). */
export function RichText({ text }) {
  return String(text || "")
    .split(URL_PATTERN)
    .map((part, i) =>
      i % 2 ? (
        <a key={i} className="text-link" href={part} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()}>
          {part}
        </a>
      ) : (
        part
      ),
    );
}
