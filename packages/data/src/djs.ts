// The DJ roster — a plain, hand-maintained array (docs/TECH_DEBT.md item 24: DJs
// have no D1 table, no admin UI; a new DJ still needs a code edit + deploy).
// Lives in this shared package, not apps/web, ONLY so apps/admin can read
// `{id, name}` pairs for the dj_id dropdown in UploadSetForm/EditSetForm —
// a set's `djId` (packages/data/src/sets.ts) is a foreign key into this
// array's `id`s. That's a plumbing move, not the item-24 migration: there's
// still no way to add or edit a DJ without a deploy, and apps/web is still
// this data's only reader for anything beyond the id/name pair (bio, photo,
// socials).
export type DJ = {
  id: string;
  name: string;
  type: "resident" | "guest";
  bio?: string;
  /**
   * Base path under `/images/`, no size or extension — consumed by `<Image src={dj.photo}>`.
   * e.g. `"djs/julz-lever"` → resolves to the AVIF/WebP variants in `public/images/djs/`.
   * Source file goes in `apps/web/images-source/djs/{id}.jpg`; run `pnpm optimize-images` to generate.
   */
  photo?: string;
  /**
   * External presence — store just the handle/slug (no full URL). The URL
   * builder in ~/utils/socials.ts wraps each into the canonical link.
   * For `website`, store the full URL since there's no canonical host pattern.
   */
  socials?: {
    instagram?: string;
    soundcloud?: string;
    mixcloud?: string;
    facebook?: string;
    residentadvisor?: string;
    bandcamp?: string;
    spotify?: string;
    youtube?: string;
    linktree?: string;
    website?: string;
  };
};

export const djs: DJ[] = [
  // Residents
  {
    id: "julz-lever",
    name: "Julz Lever",
    type: "resident",
    bio: "A DJ and selector since 2004, Julz Lever cut his teeth on Technics turntables across the Spanish club circuit before bringing his raw, hypnotic techno vision to Scotland. Today, he is a central figure in Glasgow's underground architecture as the co-founder and resident of Form:at. A former resident of Edinburgh's Bailando Collective and co-founder of Circuit Control, Julz has left his mark on iconic venues like The Flying Duck and The Poetry Club. Heavily influenced by the hypnotic precision of Rene Wise, Rrose, Border One, Dasha Rush and many more... His sets are built on deep, driving, and uncompromising frequencies.",
    photo: "djs/julz-lever",
    socials: { soundcloud: "julz-lever", residentadvisor: "julzlever", linktree: "julzlever" },
  },

  {
    id: "hubey",
    name: "hubey",
    type: "resident",
    bio: "With a house head and an acid heart, hubey has been dishing out bangers around Glasgow, playing with Luna Roja, OH parties and, of course, as a resident at Form:at. Further afield, she can be found in her home town of Dumfries, and has played at the excellent Eden Festival. Expect house, electro, techno... and a wavey adventure to all the places in between.",
    photo: "djs/hubey",
    socials: {
      soundcloud: "hubeyyy",
      instagram: "_hubey__",
      residentadvisor: "hubey",
    },
  },
  {
    id: "til",
    name: "t.i.l.",
    type: "resident",
    bio: "Newly integrated into the Glasgow network, Valdas is a selector whose focus lies in precise curation. Transitioning from radio transmissions to live operations, he made his foundational debut at Form:at 002. A rising operator within the local architecture.",
    photo: "djs/til",
  },

  // Guests
  {
    id: "dzeko",
    name: "Dzeko",
    type: "guest",
    bio: "Dzeko is a Barcelona-based DJ, originally from Extremadura, and a devoted vinyl collector who plays exclusively on wax. Music sits at the centre of his life, and it shows behind the decks: energetic, eclectic sets built with precision and elegance, always anchored in techno while he keeps digging through its many subgenres. A regular across Barcelona’s clubs, from Moog and Macarena to Nitsa, he closed Marcel Dettmann’s five-hour night at Razzmatazz b2b with Anika Kunst, and has shared lineups with Modeselektor, Colin Benders, Tasha, Sandrien and The Lady Machine. He is also one of the founders of Matriz, the Granada promoter that has brought artists such as The Lady Machine, Umwelt and Peverelist to Sala El Tren. He made his Scottish debut at Form:at 004, at Stereo.",
    photo: "djs/dzeko",
    socials: {
      instagram: "mario_dzk",
      soundcloud: "mariodzeko",
      residentadvisor: "dzeko",
    },
  },
  {
    id: "unreal",
    name: "Unreal",
    type: "guest",
    bio: "Unreal is a Barcelona-based electronic music DJ, known for immersive sets and a carefully crafted atmospheric build. His approach rests on repetition, detail and layering: sessions that evolve progressively and coherently, where narrative and continuity take precedence over immediate impact. A sober, cerebral take on the club, geared towards sustaining prolonged states of attention and towards the collective experience on the floor. A regular of the Barcelona electronic scene, he has taken his sound to venues across Spain. He is one of the co-founders of Node, a collective in which he took an active part in its development and artistic programming, presenting projects within the underground scene.",
    photo: "djs/unreal",
    socials: {
      instagram: "kike_unreal",
      soundcloud: "unrealmusik",
      residentadvisor: "unreal",
    },
  },
  {
    id: "iona-violet",
    name: "Iona Violet",
    type: "guest",
    bio: "Iona Violet is a DJ / Producer based in Glasgow. She has been putting in the work with the local scene over the past few years playing clubs and bars in Glasgow and Edinburgh. She is a resident DJ for the femme techno collective EPIKA and also has a residency radio show on Radio Buena Vida. Her love for electronic music enables her to play with sounds but she has a deep passion for all things techno and acid which have strong foothold in her sets.",
    photo: "djs/iona-violet",
    socials: {
      instagram: "iona.violet",
      soundcloud: "ionaviolet",
      youtube: "@Iona.Violet",
      residentadvisor: "iona.violet",
    },
  },
  {
    id: "brandon-lee-vear",
    name: "Brandon Lee Vear",
    type: "guest",
    bio: "Brandon Lee Vear is an Australian born poet and musician based in Glasgow. As a resident of local artist run space EXIT club, Brandon’s sound is defined by the outer edges of hypnotic and psychedelic techno, electro and experimental. Coming from a background in the DIY punk scene in Chicago, counter culture and independence are central to his artistry. Sharing line-ups with the likes of Rrose, Stanislav Tolkachev and Marco Shuttle, he has become a key figure in Scotland’s experimental scene.",
    photo: "djs/brandon-lee-vear",
    socials: {
      soundcloud: "brandonleevear",
      instagram: "brandonleevear",
      residentadvisor: "brandonleevear",
      linktree: "brandonleevear",
    },
  },
  {
    id: "angel-negrin",
    name: "Ángel Negrín",
    type: "guest",
    bio: "Ángel Negrín is a Venezuelan DJ based in Glasgow. After years of playing in psychedelic, punk and post-rock bands, his focus shifted to selecting and mixing music following his experiences in the rave scenes of Belgium and Scotland. He runs the Luna Roja parties, focused on psychedelic and hypnotic sounds.",
    photo: "djs/angel-negrin",
    socials: {
      soundcloud: "angelnegrin",
      instagram: "angelnegrin",
      residentadvisor: "angelnegrin",
    },
  },
];

export function getDJ(id: string): DJ | undefined {
  return djs.find((d) => d.id === id);
}

export function getResidents(): DJ[] {
  return djs.filter((d) => d.type === "resident");
}

export function getGuests(): DJ[] {
  return djs.filter((d) => d.type === "guest");
}
