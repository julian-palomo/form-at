// The People page's words: one sentence per question, returned as parts like
// the Overview's. Every sentence has a form for "nothing recorded" and one
// for "couldn't be read", and the second never contains a figure.
import { MIN_SAMPLE_FOR_RATE } from "~/data/admin-stats";
import type { PushDevices } from "~/data/overview";
import type { InstallSteps, PushAsks } from "~/data/people";
import {
  type Part,
  comparison,
  percentChange,
  plain,
  plural,
  strong,
} from "~/utils/overviewSentences";
import { halves } from "~/utils/period";

/** "once", "twice", "6 times". */
function times(count: number): string {
  if (count === 1) return "once";
  if (count === 2) return "twice";
  return `${count} times`;
}

// The not-nows are a count of their own and never a share of the offers: the
// save-a-set window stores a not-now without any offer.
export function installSentence(steps: InstallSteps | null): Part[] {
  if (!steps) return [plain("The installs couldn't be read just now.")];
  const { offered, notNow, installed } = steps;

  if (offered === 0) {
    const parts = [plain("Installing was not offered in the last 4 weeks.")];
    if (installed > 0) {
      parts.push(plain(" The app was installed "), strong(times(installed)), plain("."));
    }
    if (notNow > 0) {
      parts.push(
        plain(" An install window was closed with not now "),
        strong(times(notNow)),
        plain("."),
      );
    }
    return parts;
  }

  const installs =
    installed === 0
      ? [plain("No install was reported in the last 4 weeks.")]
      : [plain("The app was installed "), strong(times(installed)), plain(" in the last 4 weeks.")];
  return [
    ...installs,
    plain(" Installing was offered "),
    strong(times(offered)),
    plain(", and an install window was closed with not now "),
    strong(times(notNow)),
    plain("."),
  ];
}

function asksParts(asks: PushAsks): Part[] {
  if (asks.asked === 0) return [plain("We did not ask anyone about push in the last 4 weeks.")];
  const parts = [
    plain("People said yes to push "),
    strong(String(asks.yes)),
    plain(" of the "),
    strong(String(asks.asked)),
    plain(` ${plural(asks.asked, "time", "times")} we asked`),
  ];
  // Under this many asks a percentage swings on one answer, so none is shown.
  if (asks.asked >= MIN_SAMPLE_FOR_RATE) {
    parts.push(plain(", "), strong(`${Math.round((asks.yes / asks.asked) * 100)}%`));
  }
  parts.push(plain("."));
  return parts;
}

function devicesParts(devices: PushDevices): Part[] {
  const { today, earlier } = devices;
  const difference = today - earlier;
  const change =
    difference === 0
      ? [strong("the same"), plain(" as 28 days ago.")]
      : [
          strong(`${Math.abs(difference)} ${difference > 0 ? "more" : "fewer"}`),
          plain(" than 28 days ago."),
        ];
  return [
    strong(`${today} ${plural(today, "device", "devices")}`),
    plain(` ${plural(today, "gets", "get")} a push today, `),
    ...change,
  ];
}

export function pushAskSentence(asks: PushAsks | null, devices: PushDevices | null): Part[] {
  if (!asks && !devices) return [plain("The push numbers couldn't be read just now.")];
  const first = asks
    ? asksParts(asks)
    : [plain("The answers to our question about push couldn't be read just now.")];
  const second = devices
    ? devicesParts(devices)
    : [plain("The devices that get a push couldn't be read just now.")];
  return [...first, plain(" "), ...second];
}

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

export function comeBackSentence(appOpens: number[] | null): Part[] {
  if (!appOpens) return [plain("The app opens couldn't be read just now.")];
  const [earlier, later] = halves(appOpens);
  const before = total(earlier);
  const last = total(later);

  if (last === 0 && before === 0) {
    return [plain("The installed app was not opened in these eight weeks.")];
  }
  if (last === 0) {
    return [
      plain("The installed app was not opened in the last 4 weeks. It was opened "),
      strong(times(before)),
      plain(" in the 4 before."),
    ];
  }
  const parts = [
    plain("The installed app was opened "),
    strong(times(last)),
    plain(" in the last 4 weeks"),
    ...comparison(percentChange(last, before)),
  ];
  if (before === 0) parts.push(plain(" It was not opened in the 4 before."));
  return parts;
}

// The "How to read it" note of each block.
export const PEOPLE_HOW_TO_READ = {
  install:
    "Each bar is a number of times in the last 4 weeks, not of people: the site does not identify anyone, so one person can be several visits and several offers. The rows are not strict steps of one path. An install can come from the browser's own menu without any offer, and a not now can come from the window that asks to install before saving a set, which is not counted as an offer, so there can be more not nows than offers. An iPhone does not report an install, so the installs read low.",
  push: "We ask about push only inside the installed app, so every ask is someone who already installed it. Our yes still needs the phone's own yes afterwards, so fewer devices can end up getting a push than said yes. The figure of 28 days ago only counts devices still subscribed today, so it can be a little low.",
  comeBack:
    "Each bar is how many times the installed app was opened. An open is not a person: one person opening it every day counts every day. Gold bars are the last 4 weeks and the darker ones the 4 before. A dotted line marks a night, a push or a new set, so you can see what brought people back.",
} as const;
