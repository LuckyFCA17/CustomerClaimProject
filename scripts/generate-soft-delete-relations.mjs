import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Membangkitkan peta relasi → model dari prisma/schema.prisma.
 *
 * Ekstensi soft delete di `lib/db.ts` perlu tahu model apa yang ditunjuk sebuah relasi
 * bertingkat: `include: { cpars: … }` pada Claim menunjuk model `Cpar`. Prisma dulu
 * menyediakannya lewat `Prisma.dmmf`, tetapi generator `prisma-client` di Prisma 7 tidak
 * lagi mengekspor metadata skema ke runtime — sudah diperiksa, `Prisma.dmmf` undefined.
 *
 * Peta ini sengaja dibangkitkan, bukan ditulis tangan. Daftar yang ditulis tangan akan
 * menyimpang dari skema pada perubahan pertama yang lupa menyentuhnya, dan kelas bug
 * itulah yang justru sedang ditutup.
 *
 *   node scripts/generate-soft-delete-relations.mjs
 */

const SCHEMA = path.resolve("prisma/schema.prisma");
const OUT = path.resolve("src/generated/soft-delete-relations.ts");

const schema = await readFile(SCHEMA, "utf8");

/** Blok `model X { … }`, beserta isinya. */
const blocks = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)].map(([, name, body]) => ({
  name,
  body,
}));

const modelNames = new Set(blocks.map((block) => block.name));

/**
 * Relasi dikenali dari tipenya, bukan dari `@relation`.
 *
 * Sisi daftar sebuah relasi (`cpars Cpar[]`) tidak pernah membawa atribut `@relation`,
 * jadi mencarinya lewat atribut akan melewatkan tepat sisi yang dipakai `include`.
 */
const relations = {};

for (const { name, body } of blocks) {
  const fields = {};

  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("@@")) continue;

    const match = /^(\w+)\s+(\w+)(\[\])?(\?)?/.exec(trimmed);
    if (!match) continue;

    const [, field, type, list] = match;

    /*
     * Sisi daftar dibedakan dari sisi tunggal, dan itu bukan hiasan.
     *
     * Prisma **menolak** `where` pada include relasi to-one: `include: { department: … }`
     * hanya menerima `select`. Menyuntikkan `deletedAt: null` ke sana membuat seluruh
     * query gagal dengan "Unknown argument `where`" — dan itu pernah terjadi: login
     * portal rusak karena `user.findUnique` memuat `department` dan `roles.role`.
     */
    if (modelNames.has(type)) fields[field] = { target: type, list: Boolean(list) };
  }

  if (Object.keys(fields).length > 0) relations[name] = fields;
}

const body = Object.entries(relations)
  .map(([model, fields]) => {
    const entries = Object.entries(fields)
      .map(([field, { target, list }]) => `    ${field}: { target: "${target}", list: ${list} },`)
      .join("\n");
    return `  ${model}: {\n${entries}\n  },`;
  })
  .join("\n");

await writeFile(
  OUT,
  `// Dibangkitkan scripts/generate-soft-delete-relations.mjs — jangan disunting tangan.
// Jalankan ulang bersama \`prisma generate\` setiap kali skema berubah.

/** Satu relasi: model yang ditunjuknya, dan apakah bentuknya daftar. */
export interface RelationTarget {
  readonly target: string;
  /**
   * \`true\` untuk relasi daftar (\`Cpar[]\`), \`false\` untuk to-one.
   *
   * Pembedanya menentukan apakah \`where\` boleh disuntikkan ke dalam include: Prisma
   * menolaknya pada relasi to-one.
   */
  readonly list: boolean;
}

/** Nama relasi pada tiap model, beserta model yang ditunjuknya. */
export const RELATION_TARGETS: Readonly<Record<string, Readonly<Record<string, RelationTarget>>>> = {
${body}
};
`,
);

const count = Object.values(relations).reduce((n, fields) => n + Object.keys(fields).length, 0);
console.log(`${OUT}\n${Object.keys(relations).length} model, ${count} relasi`);
