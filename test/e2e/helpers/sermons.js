"use strict";
const { exampleJson } = require("./fixtures");
// Small sermon builders for seeding the working copy. They need not be canonical:
// the app re-validates whatever it reads (readWorkingCopy).

const cover = () => ({ type: "cover" });
const item = (title, extra = {}) => ({ type: "item", label: "", title, points: [], ...extra });
const reading = (extra = {}) => ({ type: "reading", label: "Leitura", title: "Sl 1", ...extra });

function sermon({ id = "teste-simples", title = "Estudo simples", passage = "Sl 1", version = "TST", verses = [], slides } = {}) {
  return {
    schemaVersion: 1,
    id,
    title,
    passage,
    reading: { reference: passage, version, verses },
    slides: slides ?? [cover(), item("Primeiro"), item("Segundo")],
  };
}

/** A sermon with n empty item slides (no content: removing one needs no confirm). */
function emptySlidesSermon(n, id = "muitos-vazios") {
  return sermon({ id, title: "Muitos slides vazios", slides: [cover(), ...Array.from({ length: n }, () => item(""))] });
}

/** A sermon whose slides are titled S1..Sn, for ordering tests. */
function numberedSermon(n, id = "numerado") {
  return sermon({
    id,
    title: "Slides numerados",
    slides: [cover(), ...Array.from({ length: n }, (_, k) => item(`S${k + 1}`))],
  });
}

/** One item with points and a details block of every kind, to exercise the editor. */
function richSermon() {
  return sermon({
    id: "rico",
    title: "Sermão rico",
    slides: [
      cover(),
      item("Primeiro", {
        label: "Parte um",
        points: ["alfa", "beta", "gama"],
        details: [
          { label: "Notas", items: ["x1", "x2"] },
          { label: "Texto", text: "Um parágrafo único." },
        ],
      }),
      item("Segundo", { minutes: 1 }),
    ],
  });
}

/** Id, and reading-override key, of the example without Bible text (PLAN 15.2). */
const EMPTY_READING_ID = "exemplo-sem-texto";
const EMPTY_READING_KEY = `pulpito:${EMPTY_READING_ID}:leitura`;

/**
 * The example sermon as it was before it carried Bible text: a deep copy with another id, version NAA,
 * no verses and no details on the reading slide. It shows "Colar texto NAA" and the "Ler o texto em voz alta."
 * placeholder, so the paste flow can be tested on it. Seed it as the working copy.
 */
function emptyReadingExample() {
  const s = exampleJson();
  s.id = EMPTY_READING_ID;
  s.reading.version = "NAA";
  s.reading.verses = [];
  s.slides = s.slides.map((slide) => {
    if (slide.type !== "reading") return slide;
    const { details, ...rest } = slide; // eslint-disable-line no-unused-vars
    return rest;
  });
  return s;
}

const sessionState = (over = {}) => ({ i: 0, started: false, acc: 0, runSince: null, mark: null, sAcc: {}, pinned: false, ...over });

module.exports = {
  emptyReadingExample, EMPTY_READING_ID, EMPTY_READING_KEY, cover, item, reading, sermon, emptySlidesSermon, numberedSermon, richSermon, sessionState };
