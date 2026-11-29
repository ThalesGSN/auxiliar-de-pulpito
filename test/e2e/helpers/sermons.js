"use strict";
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

const sessionState = (over = {}) => ({ i: 0, started: false, acc: 0, runSince: null, mark: null, sAcc: {}, pinned: false, ...over });

module.exports = { cover, item, reading, sermon, emptySlidesSermon, numberedSermon, richSermon, sessionState };
