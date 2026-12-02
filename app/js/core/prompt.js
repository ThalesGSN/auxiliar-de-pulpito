// Lighthouse app core: prompt. Pure logic (no DOM). Split from the former single-file core.
import { deepFreeze } from "./helpers.js";
import { getLocale, localeFromTag } from "./locale.js";

export const PROMPT_EXAMPLE = deepFreeze({
  schemaVersion: 1,
  id: "o-bom-pastor",
  title: "O Bom Pastor",
  passage: "João 10.11-18",
  reading: { reference: "João 10.11-18", version: "", verses: [] },
  slides: [
    { type: "cover" },
    { type: "item", label: "", title: "Oração inicial", minutes: 1, points: [] },
    {
      type: "item", label: "Introdução", title: "Quem cuida de você?", minutes: 3,
      points: ["Ovelhas dependem do pastor", "Muitas vozes disputam a nossa atenção"],
      details: [
        { label: "Abertura", text: "Nos tempos bíblicos, as ovelhas dependiam do pastor para tudo: alimento, água e proteção." },
      ],
    },
    { type: "reading", label: "Leitura", title: "João 10.11-18", minutes: 2 },
    {
      type: "item", label: "I · vv. 11-13", title: "O Bom Pastor dá a vida", minutes: 6,
      points: ["Pastor × mercenário", "*Dar a vida* é a marca do Bom Pastor"],
      details: [
        { label: "Explicação", items: ["O mercenário foge quando vem o lobo.", "O Bom Pastor **dá a vida** pelas ovelhas."] },
        { label: "Aplicação", paragraphs: ["Em quem você confia quando o perigo chega?", "Cristo não foge: ele permanece com os seus."] },
      ],
    },
  ],
});

export const PROMPT_EXAMPLE_EN = deepFreeze({
  schemaVersion: 1,
  id: "the-good-shepherd",
  title: "The Good Shepherd",
  passage: "John 10:11-18",
  reading: { reference: "John 10:11-18", version: "", verses: [] },
  slides: [
    { type: "cover" },
    { type: "item", label: "", title: "Opening prayer", minutes: 1, points: [] },
    {
      type: "item", label: "Introduction", title: "Who takes care of you?", minutes: 3,
      points: ["Sheep depend on the shepherd", "Many voices compete for our attention"],
      details: [
        { label: "Opening", text: "In Bible times, sheep depended on the shepherd for everything: food, water and protection." },
      ],
    },
    { type: "reading", label: "Reading", title: "John 10:11-18", minutes: 2 },
    {
      type: "item", label: "I · vv. 11-13", title: "The Good Shepherd lays down his life", minutes: 6,
      points: ["Shepherd × hired hand", "*Laying down his life* is the mark of the Good Shepherd"],
      details: [
        { label: "Explanation", items: ["The hired hand runs away when the wolf comes.", "The Good Shepherd **lays down his life** for the sheep."] },
        { label: "Application", paragraphs: ["Whom do you trust when danger comes?", "Christ does not run away: he stays with his own."] },
      ],
    },
  ],
});

/* ---------- 14. The chatbot prompt ---------- */

export const PROMPT_LINES = [
  "Você vai transformar um sermão em slides para o app \"Lighthouse app\". Durante a pregação, o app mostra um slide por vez, em letras grandes, com até 3 lembretes curtos, e guarda as anotações completas num painel lateral.",
  "",
  "MATERIAL",
  "O texto do sermão acompanha esta mensagem: colado logo depois destas instruções ou enviado junto como anexo. Use somente esse material.",
  "Se nenhum texto de sermão tiver sido fornecido (nem colado nesta mensagem, nem em arquivo anexo), não invente um sermão e não gere JSON: responda apenas com uma frase curta pedindo que o usuário cole o texto do sermão ou envie o arquivo dele.",
  "",
  "RESPOSTA",
  "Responda com um único objeto JSON válido e mais nada: sem comentários, sem explicações antes ou depois, sem blocos de código e sem crases. A resposta deve começar com { e terminar com }.",
  "Use aspas retas (\") em todas as chaves e textos do JSON; nunca use aspas tipográficas para delimitar chaves ou textos. Não deixe vírgula depois do último item de uma lista ou de um objeto.",
  "",
  "IDIOMA",
  "Escreva todo o conteúdo (títulos, rótulos, lembretes e anotações) no mesmo idioma do sermão original, mesmo que estas instruções estejam em português. Os nomes dos campos ficam sempre em inglês, exatamente como abaixo.",
  "",
  "FORMATO (versão 1)",
  "Objeto principal:",
  "- \"schemaVersion\" (número, obrigatório): sempre 1.",
  "- \"id\" (texto, obrigatório): identificador curto feito a partir do título, só com letras minúsculas sem acento, números e hífens. Exemplo: \"o-bom-pastor\".",
  "- \"title\" (texto, obrigatório): título do sermão.",
  "- \"passage\" (texto, opcional): referência bíblica principal, por exemplo \"João 10.11-18\". Use \"\" se não houver.",
  "- \"reading\" (objeto, opcional): a leitura bíblica, com:",
  "  - \"reference\" (texto): referência do trecho lido.",
  "  - \"version\" (texto): sigla da versão da Bíblia, se o material disser qual é; senão \"\".",
  "  - \"verses\" (lista): objetos { \"n\": número inteiro do versículo, \"text\": texto do versículo }. Veja TEXTO BÍBLICO.",
  "- \"slides\" (lista, obrigatória): os slides, na ordem da pregação.",
  "",
  "Tipos de slide (campo \"type\", obrigatório em cada slide):",
  "- \"cover\": a capa. É sempre o primeiro slide e só existe uma. Escreva apenas { \"type\": \"cover\" }: a capa mostra sozinha o título e a passagem.",
  "- \"item\": uma parte do sermão, com os campos:",
  "  - \"label\" (texto, opcional): rótulo pequeno acima do título, por exemplo \"Introdução\" ou \"I · vv. 11-13\". Use \"\" se não houver.",
  "  - \"title\" (texto, obrigatório): frase curta, para ler de relance.",
  "  - \"minutes\" (número, opcional): minutos previstos para este slide.",
  "  - \"points\" (lista de textos, opcional): no máximo 3 lembretes curtos.",
  "  - \"details\" (lista, opcional): anotações completas para o painel lateral.",
  "- \"reading\": o momento da leitura bíblica. O app mostra a referência e o texto de \"reading\". Campos: \"label\", \"title\" (use a referência), \"minutes\" e, se houver anotações, \"details\". Não use \"points\".",
  "",
  "Cada item de \"details\" é um bloco com \"label\" (texto: o título do bloco, por exemplo \"Explicação\", \"Ilustração\" ou \"Aplicação\") e exatamente um destes campos:",
  "- \"items\": lista de textos (aparece como lista a, b, c);",
  "- \"text\": um único parágrafo;",
  "- \"paragraphs\": lista de parágrafos.",
  "",
  "COMO ESCOLHER OS SLIDES",
  "- Comece pela capa.",
  "- Crie um slide para cada momento da pregação, na ordem em que acontecem, quando existirem no sermão: oração inicial, introdução, leitura bíblica (type \"reading\"), contexto, tese ou proposição, um slide para cada ponto principal, conclusão ou apelo, oração final.",
  "- Títulos curtos (até cerca de 8 palavras), fáceis de ler de longe.",
  "- Lembretes: no máximo 3 por slide, com poucas palavras cada. Eles servem para lembrar, não para ler.",
  "- Em \"details\", coloque as anotações completas daquela parte, com as palavras do próprio pregador. Não resuma a ponto de perder conteúdo e não acrescente ideias, citações ou ilustrações que não estejam no sermão.",
  "- Organize as anotações em blocos com rótulos claros, como \"Explicação\", \"Ilustração\", \"Aplicação\" e \"Transição\".",
  "",
  "TEMPO",
  "{{TEMPO}}",
  "",
  "TEXTO BÍBLICO",
  "Nunca escreva o texto bíblico de memória. Preencha \"reading.verses\" somente se o texto do trecho estiver no material fornecido, copiado exatamente, com um objeto por versículo. Caso contrário, use \"verses\": [] (o pregador colará o texto no app).",
  "",
  "FORMATAÇÃO",
  "Nos textos, use apenas *itálico* e **negrito**, com asteriscos. Não use outros recursos de Markdown nem HTML.",
  "",
  "EXEMPLO",
  "O exemplo abaixo mostra apenas o formato; ele é curto de propósito. A sua resposta deve seguir o conteúdo do sermão fornecido.",
  "--- INÍCIO DO EXEMPLO ---",
  "{{EXEMPLO}}",
  "--- FIM DO EXEMPLO ---",
  "",
  "ANTES DE RESPONDER, CONFIRA",
  "- A resposta é um único objeto JSON válido, começando com { e terminando com }, sem nenhum texto fora dele.",
  "- O primeiro slide é { \"type\": \"cover\" } e não há outra capa.",
  "- Todo slide \"item\" tem \"title\", e nenhum slide tem mais de 3 \"points\".",
  "{{CONFERIR_TEMPO}}",
  "- Nenhum texto bíblico foi inventado.",
  "",
  "TEXTO DO SERMÃO (logo abaixo desta linha ou em anexo):",
];

export const PROMPT_LINES_EN = [
  "You will turn a sermon into slides for the \"Lighthouse app\" app. While preaching, the app shows one slide at a time, in large type, with up to 3 short reminders, and keeps the full notes in a side panel.",
  "",
  "MATERIAL",
  "The text of the sermon comes with this message: pasted right after these instructions or sent along as an attachment. Use only that material.",
  "If no sermon text has been provided (neither pasted in this message nor in an attached file), do not make up a sermon and do not produce JSON: reply only with a short sentence asking the user to paste the text of the sermon or upload the file.",
  "",
  "REPLY",
  "Reply with a single valid JSON object and nothing else: no comments, no explanations before or after, no code blocks and no backticks. The reply must start with { and end with }.",
  "Use straight quotes (\") for every key and text in the JSON; never use curly quotes to delimit keys or texts. Do not leave a comma after the last item of a list or an object.",
  "",
  "LANGUAGE",
  "Write all the content (titles, labels, reminders and notes) in the same language as the original sermon, even though these instructions are in English. The field names always stay in English, exactly as below.",
  "",
  "FORMAT (version 1)",
  "Main object:",
  "- \"schemaVersion\" (number, required): always 1.",
  "- \"id\" (text, required): a short identifier made from the title, with only lowercase letters without accents, numbers and hyphens. Example: \"the-good-shepherd\".",
  "- \"title\" (text, required): the title of the sermon.",
  "- \"passage\" (text, optional): the main Bible reference, for example \"John 10:11-18\". Use \"\" if there is none.",
  "- \"reading\" (object, optional): the Bible reading, with:",
  "  - \"reference\" (text): the reference of the passage read.",
  "  - \"version\" (text): the abbreviation of the Bible version, if the material says which one; otherwise \"\".",
  "  - \"verses\" (list): objects { \"n\": whole verse number, \"text\": text of the verse }. See BIBLE TEXT.",
  "- \"slides\" (list, required): the slides, in the order of the sermon.",
  "",
  "Slide types (the \"type\" field, required on every slide):",
  "- \"cover\": the cover. It is always the first slide and there is only one. Write only { \"type\": \"cover\" }: the cover shows the title and the passage by itself.",
  "- \"item\": one part of the sermon, with the fields:",
  "  - \"label\" (text, optional): a small label above the title, for example \"Introduction\" or \"I · vv. 11-13\". Use \"\" if there is none.",
  "  - \"title\" (text, required): a short phrase, to read at a glance.",
  "  - \"minutes\" (number, optional): the minutes planned for this slide.",
  "  - \"points\" (list of texts, optional): at most 3 short reminders.",
  "  - \"details\" (list, optional): the full notes for the side panel.",
  "- \"reading\": the moment of the Bible reading. The app shows the reference and the text from \"reading\". Fields: \"label\", \"title\" (use the reference), \"minutes\" and, if there are notes, \"details\". Do not use \"points\".",
  "",
  "Each entry of \"details\" is a block with \"label\" (text: the title of the block, for example \"Explanation\", \"Illustration\" or \"Application\") and exactly one of these fields:",
  "- \"items\": a list of texts (shown as a list a, b, c);",
  "- \"text\": a single paragraph;",
  "- \"paragraphs\": a list of paragraphs.",
  "",
  "HOW TO CHOOSE THE SLIDES",
  "- Start with the cover.",
  "- Create a slide for each moment of the sermon, in the order they happen, when they are in the sermon: opening prayer, introduction, Bible reading (type \"reading\"), context, thesis or proposition, one slide for each main point, conclusion or appeal, closing prayer.",
  "- Short titles (up to about 8 words), easy to read from a distance.",
  "- Reminders: at most 3 per slide, with few words each. They are there to remind, not to be read.",
  "- In \"details\", put the full notes for that part, in the preacher's own words. Do not summarize so much that content is lost, and do not add ideas, quotes or illustrations that are not in the sermon.",
  "- Organize the notes in blocks with clear labels, such as \"Explanation\", \"Illustration\", \"Application\" and \"Transition\".",
  "",
  "TIME",
  "{{TEMPO}}",
  "",
  "BIBLE TEXT",
  "Never write the Bible text from memory. Fill in \"reading.verses\" only if the text of the passage is in the material provided, copied exactly, with one object per verse. Otherwise, use \"verses\": [] (the preacher will paste the text in the app).",
  "",
  "FORMATTING",
  "In the texts, use only *italic* and **bold**, with asterisks. Do not use any other Markdown features or HTML.",
  "",
  "EXAMPLE",
  "The example below only shows the format; it is short on purpose. Your reply must follow the content of the sermon provided.",
  "--- START OF EXAMPLE ---",
  "{{EXEMPLO}}",
  "--- END OF EXAMPLE ---",
  "",
  "BEFORE REPLYING, CHECK",
  "- The reply is a single valid JSON object, starting with { and ending with }, with no text outside it.",
  "- The first slide is { \"type\": \"cover\" } and there is no other cover.",
  "- Every \"item\" slide has a \"title\", and no slide has more than 3 \"points\".",
  "{{CONFERIR_TEMPO}}",
  "- No Bible text was made up.",
  "",
  "TEXT OF THE SERMON (right below this line or attached):",
];

export const PROMPT_TIME_WITH_TOTAL =
  "O sermão inteiro deve durar {{N}} minutos. Distribua esse tempo entre os slides, exceto a capa, de acordo com a quantidade de conteúdo falado em cada um; orações curtas costumam levar de 1 a 2 minutos. Use múltiplos de 0.5 (por exemplo 1, 1.5, 2), escritos com ponto decimal. A soma de todos os \"minutes\" deve ser exatamente {{N}}.";
export const PROMPT_TIME_ESTIMATED =
  "Estime os minutos de cada slide, exceto a capa, pelo tamanho do que será falado nele: cerca de 130 palavras por minuto; orações curtas costumam levar de 1 a 2 minutos. Use múltiplos de 0.5 (por exemplo 1, 1.5, 2), escritos com ponto decimal.";
export const PROMPT_CHECK_WITH_TOTAL = '- A soma de todos os "minutes" é exatamente {{N}}.';
export const PROMPT_CHECK_ESTIMATED = '- Todo slide, exceto a capa, tem "minutes".';
export const PROMPT_TIME_WITH_TOTAL_EN =
  "The whole sermon must last {{N}} minutes. Split that time among the slides, except the cover, according to how much is said in each one; short prayers usually take 1 to 2 minutes. Use multiples of 0.5 (for example 1, 1.5, 2), written with a decimal point. The sum of all the \"minutes\" must be exactly {{N}}.";
export const PROMPT_TIME_ESTIMATED_EN =
  "Estimate the minutes of each slide, except the cover, from the length of what will be said in it: about 130 words per minute; short prayers usually take 1 to 2 minutes. Use multiples of 0.5 (for example 1, 1.5, 2), written with a decimal point.";
export const PROMPT_CHECK_WITH_TOTAL_EN = '- The sum of all the "minutes" is exactly {{N}}.';
export const PROMPT_CHECK_ESTIMATED_EN = '- Every slide, except the cover, has "minutes".';

/** The chatbot prompt in `options.lang` ("pt" or "en"; the current language when absent). */
export function buildPrompt(options) {
  const total = options ? options.totalMinutes : undefined;
  const hasTotal = Number.isInteger(total) && total >= 1 && total <= 240;
  const english = (localeFromTag(options ? options.lang : undefined) || getLocale()) === "en";
  const fill = (text) => text.replace(/\{\{N\}\}/g, String(total));
  const time = english ? [PROMPT_TIME_WITH_TOTAL_EN, PROMPT_TIME_ESTIMATED_EN] : [PROMPT_TIME_WITH_TOTAL, PROMPT_TIME_ESTIMATED];
  const check = english ? [PROMPT_CHECK_WITH_TOTAL_EN, PROMPT_CHECK_ESTIMATED_EN] : [PROMPT_CHECK_WITH_TOTAL, PROMPT_CHECK_ESTIMATED];
  const replacements = {
    "{{TEMPO}}": hasTotal ? fill(time[0]) : time[1],
    "{{CONFERIR_TEMPO}}": hasTotal ? fill(check[0]) : check[1],
    "{{EXEMPLO}}": JSON.stringify(english ? PROMPT_EXAMPLE_EN : PROMPT_EXAMPLE, null, 2),
  };
  return (english ? PROMPT_LINES_EN : PROMPT_LINES).join("\n").replace(/\{\{(TEMPO|CONFERIR_TEMPO|EXEMPLO)\}\}/g, (token) => replacements[token]) + "\n";
}

/**
 * Where each chatbot can be opened: its home page, to which `?q=` + the text fills the message box (the
 * user still presses send). Only links the visitor clicks; the app never requests them.
 */
export const AI_PROVIDERS = deepFreeze([
  { id: "claude", base: "https://claude.ai/new" },
  { id: "chatgpt", base: "https://chatgpt.com/" },
  { id: "copilot", base: "https://copilot.microsoft.com/" },
]);
export const AI_URL_MAX = 16000;

/** The address that opens `providerId` with `prompt` prefilled, or its home page when that would be too long (`prefilled` tells which). */
export function aiLink(providerId, prompt) {
  const provider = AI_PROVIDERS.find((p) => p.id === providerId);
  if (!provider) return null;
  const url = provider.base + "?q=" + encodeURIComponent(String(prompt));
  return url.length <= AI_URL_MAX ? { url, prefilled: true } : { url: provider.base, prefilled: false };
}
