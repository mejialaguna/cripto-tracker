/** Small jobs the app does itself because the chat's model gets them wrong. Pure. */

const HOUR_MS = 60 * 60 * 1000;
const OLD_AFTER_HOURS = 2;

/**
 * How old data is, in words to copy, or null while it is fresh. The model once
 * called data of 34 minutes "about two and a half hours" old.
 */
export function dataAge(asOf: Date, now: Date): string | null {
  const hours = (now.getTime() - asOf.getTime()) / HOUR_MS;
  if (hours <= OLD_AFTER_HOURS) {
    return null;
  }
  return hours < 48
    ? `more than ${Math.floor(hours)} hours old`
    : `more than ${Math.floor(hours / 24)} days old`;
}

/** The space keeps "-5%" and "1.5" as they are. */
const BULLET = /^[ \t]*[-*•–—][ \t]+(?=\S)/gm;
const NUMBER_MARK = /^[ \t]*(\d{1,2})[.)][ \t]+(?=\S)/gm;

/**
 * Take the list marks off: the page shows plain text, so they would stay visible.
 * Numbers go only when they count up from 1, because "48. That is the RSI" starts
 * with the answer itself.
 */
export function withoutListMarks(text: string): string {
  const numbers = [...text.matchAll(NUMBER_MARK)].map(([, digits]) =>
    Number(digits),
  );
  let at = -1;
  let inList = false;
  return text
    .replaceAll(NUMBER_MARK, (mark) => {
      at += 1;
      const number = numbers[at];
      inList =
        number === 1
          ? numbers[at + 1] === 2
          : inList && number === (numbers[at - 1] ?? 0) + 1;
      return inList ? '' : mark;
    })
    .replaceAll(BULLET, '');
}
